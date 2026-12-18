from datetime import datetime, timezone
from typing import Optional
from uuid import UUID, uuid4
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field

from app.core.config import settings
from app.db.mongo import get_db
from app.dependencies import get_current_user
from app.services.ai_service import (
    AIProviderError,
    build_workspace_context_async,
    generate_completion,
    load_user_workspace,
)
from app.services.share_summary import (
    ShareValidationError,
    build_workspace_summary,
    compute_expiration,
    create_share_token,
    validate_share_record,
    validate_share_token,
)

summaries_router = APIRouter(prefix="/api/summaries", tags=["Summaries"])
shares_router = APIRouter(prefix="/api/shares", tags=["Shares"])


class SummaryCreate(BaseModel):
    title: str = Field(default="Workspace Summary", min_length=1, max_length=160)
    content: Optional[str] = Field(default=None, min_length=1, max_length=10000)


class SummaryOut(BaseModel):
    id: str
    title: str
    content: str
    owner_id: str
    created_at: datetime


class ShareCreate(BaseModel):
    summary_id: UUID
    expires_in_minutes: int = Field(default=60, ge=1, le=10080)


class ShareOut(BaseModel):
    share_id: str
    summary_id: str
    token: str
    share_path: str
    expires_at: datetime
    created_at: datetime


class PublicSharedSummaryOut(BaseModel):
    share_id: str
    title: str
    content: str
    created_at: datetime
    expires_at: datetime


def serialize_summary(doc: dict) -> SummaryOut:
    return SummaryOut(
        id=doc["id"],
        title=doc["title"],
        content=doc["content"],
        owner_id=doc["owner_id"],
        created_at=doc["created_at"],
    )


@summaries_router.post("", response_model=SummaryOut, status_code=status.HTTP_201_CREATED)
async def create_summary(
    payload: SummaryCreate,
    current_user: dict = Depends(get_current_user),
):
    db = get_db()
    if payload.content is not None and payload.content.strip():
        content = payload.content.strip()
    else:
        tasks, notes, events, documents = await load_user_workspace(
            current_user["id"],
            task_limit=50,
            note_limit=50,
            event_limit=50,
            document_limit=20,
        )
        try:
            ctx = await build_workspace_context_async(tasks, notes, events, documents)
            ai_res = await generate_completion(
                system_prompt=(
                    "Create a concise, structured workspace summary covering open tasks, "
                    "upcoming events, and key notes."
                ),
                messages=[{"role": "user", "content": ctx}],
                provider=settings.AI_DEFAULT_PROVIDER,
                temperature=0.3,
            )
            content = ai_res["reply"][:10000]
        except AIProviderError:
            content = build_workspace_summary(tasks, notes, events)

    now = datetime.now(timezone.utc)
    doc = {
        "id": str(uuid4()),
        "title": payload.title.strip() or "Workspace Summary",
        "content": content,
        "owner_id": current_user["id"],
        "created_at": now,
    }
    await db.summaries.insert_one(doc)
    return serialize_summary(doc)


@summaries_router.get("", response_model=list[SummaryOut])
async def list_summaries(current_user: dict = Depends(get_current_user)):
    db = get_db()
    docs = (
        await db.summaries.find({"owner_id": current_user["id"]})
        .sort("created_at", -1)
        .to_list(length=50)
    )
    return [serialize_summary(d) for d in docs]


@shares_router.post("", response_model=ShareOut, status_code=status.HTTP_201_CREATED)
async def create_share_link(
    payload: ShareCreate,
    current_user: dict = Depends(get_current_user),
):
    db = get_db()
    summary_id_str = str(payload.summary_id)
    summary = await db.summaries.find_one(
        {"id": summary_id_str, "owner_id": current_user["id"]}
    )
    if not summary:
        raise HTTPException(status_code=404, detail="Summary not found.")

    now = datetime.now(timezone.utc)
    expires_at = compute_expiration(payload.expires_in_minutes, now=now)
    share_id = str(uuid4())
    token = create_share_token(share_id, expires_at)

    share_doc = {
        "share_id": share_id,
        "summary_id": summary_id_str,
        "owner_id": current_user["id"],
        "expires_at": expires_at,
        "revoked": False,
        "created_at": now,
    }
    await db.summary_shares.insert_one(share_doc)
    return ShareOut(
        share_id=share_id,
        summary_id=summary_id_str,
        token=token,
        share_path=f"/share/{share_id}?token={token}",
        expires_at=expires_at,
        created_at=now,
    )


@shares_router.get("/{share_id}", response_model=PublicSharedSummaryOut)
async def get_shared_summary(
    share_id: UUID,
    token: str = Query(..., min_length=1),
):
    try:
        token_share_id = validate_share_token(token)
        db = get_db()
        share_doc = await db.summary_shares.find_one({"share_id": str(share_id)})
        validated = validate_share_record(share_doc, token_share_id)
    except ShareValidationError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.detail)

    summary_doc = await db.summaries.find_one({"id": validated["summary_id"]})
    if not summary_doc:
        raise HTTPException(status_code=404, detail="Shared summary no longer exists.")

    return PublicSharedSummaryOut(
        share_id=validated["share_id"],
        title=summary_doc["title"],
        content=summary_doc["content"],
        created_at=summary_doc["created_at"],
        expires_at=validated["expires_at"],
    )


@shares_router.delete("/{share_id}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_share_link(
    share_id: UUID,
    current_user: dict = Depends(get_current_user),
):
    db = get_db()
    res = await db.summary_shares.update_one(
        {"share_id": str(share_id), "owner_id": current_user["id"]},
        {"$set": {"revoked": True}},
    )
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Share link not found.")
