from datetime import datetime, timezone
from typing import Literal, Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, field_validator
from app.db.mongo import get_db
from app.dependencies import get_current_user

router = APIRouter(prefix="/api/preferences", tags=["Preferences"])


class PreferencesUpdate(BaseModel):
    theme: Optional[Literal["light", "dark", "system"]] = None
    compact_mode: Optional[bool] = None
    default_task_priority: Optional[Literal["low", "medium", "high"]] = None
    daily_digest_enabled: Optional[bool] = None

    @field_validator(
        "theme",
        "compact_mode",
        "default_task_priority",
        "daily_digest_enabled",
        mode="before",
    )
    @classmethod
    def reject_null_fields(cls, value):
        if value is None:
            raise ValueError("Field cannot be null.")
        return value


DEFAULT_PREFS = {
    "theme": "light",
    "compact_mode": False,
    "default_task_priority": "medium",
    "daily_digest_enabled": True,
}


@router.get("")
async def get_preferences(current_user: dict = Depends(get_current_user)):
    db = get_db()
    doc = await db.preferences.find_one({"owner_id": current_user["id"]})
    if not doc:
        return DEFAULT_PREFS
    return {
        "theme": doc.get("theme", "light"),
        "compact_mode": doc.get("compact_mode", False),
        "default_task_priority": doc.get("default_task_priority", "medium"),
        "daily_digest_enabled": doc.get("daily_digest_enabled", True),
    }


@router.patch("")
async def update_preferences(
    payload: PreferencesUpdate,
    current_user: dict = Depends(get_current_user),
):
    updates = {k: v for k, v in payload.model_dump(exclude_unset=True).items()}
    if not updates:
        raise HTTPException(status_code=400, detail="No fields provided for update.")
    updates["updated_at"] = datetime.now(timezone.utc)

    db = get_db()
    doc = await db.preferences.find_one_and_update(
        {"owner_id": current_user["id"]},
        {
            "$set": updates,
            "$setOnInsert": {"owner_id": current_user["id"]},
        },
        upsert=True,
        return_document=True,
    )
    return {
        "theme": doc.get("theme", "light"),
        "compact_mode": doc.get("compact_mode", False),
        "default_task_priority": doc.get("default_task_priority", "medium"),
        "daily_digest_enabled": doc.get("daily_digest_enabled", True),
    }