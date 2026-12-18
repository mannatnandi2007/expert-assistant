from __future__ import annotations

from datetime import datetime, timedelta, timezone
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

# Ensure test env vars are set before importing app settings/main
os.environ.setdefault("MONGODB_URI", "mongodb://localhost:27017")
os.environ.setdefault("JWT_SECRET_KEY", "test-secret-key-at-least-32-bytes-long")

from fastapi.testclient import TestClient

from app.core.config import Settings, settings
from app.main import app
from app.routers.auth import create_access_token
from app.services.share_summary import create_share_token
from tests.fake_db import FakeDatabase


class SecurityAndRoutesTests(unittest.TestCase):
    def setUp(self) -> None:
        self.db = FakeDatabase()
        self.tmp_dir = tempfile.TemporaryDirectory()
        self.db_patcher = patch("app.db.mongo.mongo.db", self.db)
        self.upload_patcher = patch.object(settings, "UPLOAD_DIR", self.tmp_dir.name)
        self.db_patcher.start()
        self.upload_patcher.start()
        self.client = TestClient(app)

    def tearDown(self) -> None:
        self.db_patcher.stop()
        self.upload_patcher.stop()
        self.tmp_dir.cleanup()

    def _register_user(self, email: str = "alice@example.com", password: str = "secret123") -> str:
        res = self.client.post(
            "/api/auth/register",
            json={"full_name": "Alice", "email": email, "password": password},
        )
        self.assertEqual(res.status_code, 201, res.text)
        return res.json()["id"]

    def test_empty_jwt_secret_rejected(self) -> None:
        with self.assertRaises(ValueError):
            Settings(MONGODB_URI="mongodb://localhost:27017", JWT_SECRET_KEY="   ")

    def test_share_token_cannot_authenticate_api_routes(self) -> None:
        share_token = create_share_token(
            "11111111-1111-1111-1111-111111111111",
            datetime.now(timezone.utc) + timedelta(minutes=30),
        )
        for method, path, kwargs in [
            ("get", "/api/tasks", {}),
            ("get", "/api/auth/me", {}),
            ("post", "/api/chat", {"json": {"message": "hello"}}),
        ]:
            resp = getattr(self.client, method)(
                path,
                headers={"Authorization": f"Bearer {share_token}"},
                **kwargs,
            )
            self.assertEqual(resp.status_code, 401, f"{path} accepted share token: {resp.text}")

    def test_access_token_works_and_fails_share_endpoint(self) -> None:
        user_id = self._register_user()
        access_token = create_access_token(user_id, "alice@example.com")
        me_resp = self.client.get(
            "/api/auth/me",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        self.assertEqual(me_resp.status_code, 200)
        self.assertEqual(me_resp.json()["email"], "alice@example.com")

        share_resp = self.client.get(
            f"/api/shares/11111111-1111-1111-1111-111111111111?token={access_token}"
        )
        self.assertEqual(share_resp.status_code, 401)

    def test_password_over_72_bytes_returns_422(self) -> None:
        ascii_long = "a" * 73
        emoji_long = "🔒" * 19  # 76 UTF-8 bytes
        for bad_pw in (ascii_long, emoji_long):
            reg = self.client.post(
                "/api/auth/register",
                json={"full_name": "Bob", "email": "bob@example.com", "password": bad_pw},
            )
            self.assertEqual(reg.status_code, 422)
            login = self.client.post(
                "/api/auth/login",
                json={"email": "bob@example.com", "password": bad_pw},
            )
            self.assertEqual(login.status_code, 422)

    def test_blank_full_name_rejected(self) -> None:
        res = self.client.post(
            "/api/auth/register",
            json={"full_name": "   ", "email": "blank@example.com", "password": "password123"},
        )
        self.assertEqual(res.status_code, 422)

    def test_patch_rejects_null_required_fields_but_allows_clearing_nullable_fields(self) -> None:
        self._register_user()
        created = self.client.post(
            "/api/tasks",
            json={
                "title": "Write report",
                "description": "Draft v1",
                "due_date": "2026-12-20T10:00:00Z",
            },
        )
        self.assertEqual(created.status_code, 201)
        task_id = created.json()["id"]

        for bad_payload in ({"title": None}, {"status": None}, {"priority": None}):
            res = self.client.patch(f"/api/tasks/{task_id}", json=bad_payload)
            self.assertEqual(res.status_code, 422)

        # Clearing nullable fields works and GET /api/tasks remains healthy
        cleared = self.client.patch(
            f"/api/tasks/{task_id}",
            json={"description": None, "due_date": None},
        )
        self.assertEqual(cleared.status_code, 200)
        self.assertIsNone(cleared.json()["description"])
        self.assertIsNone(cleared.json()["due_date"])

        listed = self.client.get("/api/tasks")
        self.assertEqual(listed.status_code, 200)
        self.assertEqual(len(listed.json()), 1)

    def test_notes_events_preferences_reject_null_required_fields(self) -> None:
        self._register_user()
        note = self.client.post(
            "/api/notes",
            json={"title": "N1", "content": "Body", "tags": [" work ", "", "urgent"]},
        )
        self.assertEqual(note.status_code, 201)
        self.assertEqual(note.json()["tags"], ["work", "urgent"])
        note_id = note.json()["id"]

        self.assertEqual(
            self.client.patch(f"/api/notes/{note_id}", json={"title": None}).status_code,
            422,
        )
        self.assertEqual(
            self.client.patch(f"/api/notes/{note_id}", json={"tags": None}).status_code,
            422,
        )

        ev = self.client.post(
            "/api/events",
            json={"title": "Sync", "starts_at": "2026-12-20T09:00:00+05:30"},
        )
        self.assertEqual(ev.status_code, 201)
        ev_id = ev.json()["id"]
        self.assertEqual(
            self.client.patch(f"/api/events/{ev_id}", json={"starts_at": None}).status_code,
            422,
        )

        self.assertEqual(
            self.client.patch("/api/preferences", json={"theme": None}).status_code,
            422,
        )
        self.assertEqual(
            self.client.patch("/api/preferences", json={}).status_code,
            400,
        )

    def test_events_sort_chronologically_across_timezones(self) -> None:
        self._register_user()
        # 09:00+05:30 is 03:30Z (earlier than 08:00Z)
        e1 = self.client.post(
            "/api/events",
            json={"title": "Later UTC", "starts_at": "2026-12-20T08:00:00Z"},
        )
        e2 = self.client.post(
            "/api/events",
            json={"title": "Earlier IST", "starts_at": "2026-12-20T09:00:00+05:30"},
        )
        self.assertEqual(e1.status_code, 201)
        self.assertEqual(e2.status_code, 201)

        bad_range = self.client.post(
            "/api/events",
            json={
                "title": "Backwards",
                "starts_at": "2026-12-20T10:00:00Z",
                "ends_at": "2026-12-20T09:00:00Z",
            },
        )
        self.assertEqual(bad_range.status_code, 422)

        listed = self.client.get("/api/events")
        self.assertEqual(listed.status_code, 200)
        self.assertEqual([item["title"] for item in listed.json()], ["Earlier IST", "Later UTC"])

    def test_upload_streams_size_limit_handles_charset_and_cleans_up_on_db_error(self) -> None:
        user_id = self._register_user()
        ok = self.client.post(
            "/api/documents/upload",
            files={"file": ("notes.txt", b"hello world", "text/plain; charset=utf-8")},
        )
        self.assertEqual(ok.status_code, 201, ok.text)

        too_big = self.client.post(
            "/api/documents/upload",
            files={"file": ("big.txt", b"x" * (5 * 1024 * 1024 + 1), "text/plain")},
        )
        self.assertEqual(too_big.status_code, 413)

        self.db.documents.fail_next_insert = RuntimeError("DB write failed")
        with self.assertRaises(RuntimeError):
            self.client.post(
                "/api/documents/upload",
                files={"file": ("orphan.txt", b"data", "text/plain")},
            )
        user_files = list((Path(self.tmp_dir.name) / user_id).glob("*"))
        self.assertEqual(len(user_files), 1)  # Only the successful upload remains


if __name__ == "__main__":
    unittest.main()
