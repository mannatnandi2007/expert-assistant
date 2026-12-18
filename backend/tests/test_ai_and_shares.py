from __future__ import annotations

from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import AsyncMock, patch

os.environ.setdefault("MONGODB_URI", "mongodb://localhost:27017")
os.environ.setdefault("JWT_SECRET_KEY", "test-secret-key-at-least-32-bytes-long")

from fastapi.testclient import TestClient

from app.core.config import settings
from app.db.mongo import connect_to_mongo
from app.main import app
from app.services import ai_service
from app.services.share_summary import (
    ShareValidationError,
    compute_expiration,
    create_share_token,
    validate_share_record,
    validate_share_token,
)
from tests.fake_db import FakeDatabase


class AIServiceAndSharesTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        self.db = FakeDatabase()
        self.db_patcher = patch("app.db.mongo.mongo.db", self.db)
        self.db_patcher.start()
        self.client = TestClient(app)

    def tearDown(self) -> None:
        self.db_patcher.stop()

    def _register_user(self) -> None:
        res = self.client.post(
            "/api/auth/register",
            json={"full_name": "Tester", "email": "tester@example.com", "password": "password123"},
        )
        self.assertEqual(res.status_code, 201)

    async def test_model_validation_blocks_path_traversal(self) -> None:
        with patch.object(settings, "GEMINI_API_KEY", "fake-gemini-key"):
            with self.assertRaises(ai_service.AIProviderError) as ctx:
                await ai_service.generate_completion(
                    system_prompt="sys",
                    messages=[{"role": "user", "content": "hi"}],
                    provider="gemini",
                    model="../../files?pageSize=100#",
                )
            self.assertEqual(ctx.exception.status_code, 400)

    async def test_gemini_uses_header_not_query_param_and_sanitizes_errors(self) -> None:
        captured: dict = {}

        class FakeResp:
            status_code = 500
            text = "internal stack trace with sensitive details"

        class FakeClient:
            async def post(self, url, headers=None, json=None):
                captured["url"] = url
                captured["headers"] = headers
                return FakeResp()

        with (
            patch.object(settings, "GEMINI_API_KEY", "super-secret-gemini-key"),
            patch("app.services.ai_service._get_http_client", return_value=FakeClient()),
        ):
            with self.assertRaises(ai_service.AIProviderError) as ctx:
                await ai_service._call_gemini(
                    system_prompt="sys",
                    messages=[{"role": "user", "content": "hi"}],
                )

        self.assertNotIn("key=", captured["url"])
        self.assertEqual(captured["headers"]["x-goog-api-key"], "super-secret-gemini-key")
        self.assertNotIn("sensitive details", ctx.exception.message)

    async def test_extract_tasks_parses_or_raises_on_invalid_json(self) -> None:
        with patch(
            "app.services.ai_service.generate_completion",
            new=AsyncMock(
                return_value={
                    "reply": 'Here are your tasks:\n```json\n[{"title": "Ship fix", "priority": "high"}]\n```',
                    "provider": "gemini",
                    "model": "gemini-3.8-flash",
                }
            ),
        ):
            parsed = await ai_service.extract_tasks_from_text("Ship fix today")
        self.assertEqual(len(parsed["tasks"]), 1)
        self.assertEqual(parsed["tasks"][0]["title"], "Ship fix")

        with patch(
            "app.services.ai_service.generate_completion",
            new=AsyncMock(
                return_value={
                    "reply": "Sorry, I could not understand that.",
                    "provider": "gemini",
                    "model": "gemini-3.8-flash",
                }
            ),
        ):
            with self.assertRaises(ai_service.AIProviderError) as ctx:
                await ai_service.extract_tasks_from_text("broken output")
            self.assertEqual(ctx.exception.status_code, 502)

    def test_document_excerpt_is_bounded(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            doc_path = Path(tmp) / "huge.txt"
            doc_path.write_text("A" * 5000, encoding="utf-8")
            excerpt = ai_service._read_document_excerpt(
                {"filename": "huge.txt", "storage_key": str(doc_path)},
                max_chars=100,
            )
            self.assertIn("A" * 100 + "...", excerpt)
            self.assertLess(len(excerpt), 150)

    def test_blank_summary_content_generates_workspace_summary(self) -> None:
        self._register_user()
        self.client.post("/api/tasks", json={"title": "Deploy API"})
        with patch(
            "app.routers.summaries.generate_completion",
            new=AsyncMock(side_effect=ai_service.AIProviderError("offline", status_code=503)),
        ):
            res = self.client.post(
                "/api/summaries",
                json={"title": "Daily", "content": "   "},
            )
        self.assertEqual(res.status_code, 201)
        self.assertIn("Deploy API", res.json()["content"])

    def test_health_and_chat_endpoints(self) -> None:
        health = self.client.get("/api/health")
        self.assertEqual(health.status_code, 200)
        self.assertEqual(health.json()["status"], "ok")

        self._register_user()
        with patch(
            "app.routers.chat.generate_completion",
            new=AsyncMock(
                return_value={"reply": "You have 0 tasks.", "provider": "gemini", "model": "gemini-3.8-flash"}
            ),
        ):
            chat_res = self.client.post("/api/chat", json={"message": "What is due?"})
        self.assertEqual(chat_res.status_code, 200)
        self.assertEqual(chat_res.json()["reply"], "You have 0 tasks.")

    def test_share_link_create_read_and_revoke(self) -> None:
        self._register_user()
        summary = self.client.post(
            "/api/summaries",
            json={"title": "Sprint", "content": "All green"},
        )
        self.assertEqual(summary.status_code, 201)
        summary_id = summary.json()["id"]

        share = self.client.post(
            "/api/shares",
            json={"summary_id": summary_id, "expires_in_minutes": 30},
        )
        self.assertEqual(share.status_code, 201)
        share_data = share.json()

        public_get = self.client.get(
            f"/api/shares/{share_data['share_id']}?token={share_data['token']}"
        )
        self.assertEqual(public_get.status_code, 200)
        self.assertEqual(public_get.json()["content"], "All green")

        revoke = self.client.delete(f"/api/shares/{share_data['share_id']}")
        self.assertEqual(revoke.status_code, 204)

        after_revoke = self.client.get(
            f"/api/shares/{share_data['share_id']}?token={share_data['token']}"
        )
        self.assertEqual(after_revoke.status_code, 410)

    def test_share_validation_helpers(self) -> None:
        now = datetime(2026, 12, 18, 12, 0, tzinfo=timezone.utc)
        sid = "22222222-2222-2222-2222-222222222222"
        token = create_share_token(sid, compute_expiration(60, now=now))
        self.assertEqual(validate_share_token(token), sid)

        with self.assertRaises(ShareValidationError) as exp_err:
            validate_share_record(
                {"share_id": sid, "revoked": False, "expires_at": now - timedelta(minutes=1)},
                sid,
                now=now,
            )
        self.assertEqual(exp_err.exception.status_code, 410)

        with self.assertRaises(ShareValidationError) as mismatch_err:
            validate_share_record(
                {"share_id": sid, "revoked": False, "expires_at": now + timedelta(minutes=5)},
                "33333333-3333-3333-3333-333333333333",
                now=now,
            )
        self.assertEqual(mismatch_err.exception.status_code, 403)

    async def test_connect_to_mongo_creates_all_required_indexes(self) -> None:
        fake_db = FakeDatabase()

        class FakeAdmin:
            async def command(self, name: str) -> dict[str, int]:
                return {"ok": 1}

        class FakeClient:
            admin = FakeAdmin()

            def __getitem__(self, name: str) -> FakeDatabase:
                return fake_db

        with patch("app.db.mongo.AsyncMongoClient", return_value=FakeClient()):
            await connect_to_mongo()

        self.assertEqual(fake_db.preferences.indexes, [("owner_id", {"unique": True})])
        self.assertTrue(fake_db.tasks.indexes)
        self.assertTrue(fake_db.notes.indexes)
        self.assertTrue(fake_db.events.indexes)
        self.assertTrue(fake_db.documents.indexes)


if __name__ == "__main__":
    unittest.main()
