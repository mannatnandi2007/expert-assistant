from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, field_validator, model_validator
from app.db.mongo import get_db
from app.dependencies import get_current_user, parse_object_id

router = APIRouter(prefix="/api/events", tags=["Events"])


def _to_utc_datetime(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


class EventCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=160)
    description: Optional[str] = Field(default=None, max_length=1000)
    starts_at: datetime
    ends_at: Optional[datetime] = None
    location: Optional[str] = Field(default=None, max_length=160)

    @field_validator("ends_at", mode="before")
    @classmethod
    def empty_ends_at_to_none(cls, value):
        if value == "":
            return None
        return value

    @field_validator("starts_at", "ends_at")
    @classmethod
    def normalize_utc(cls, value: Optional[datetime]) -> Optional[datetime]:
        return _to_utc_datetime(value)

    @model_validator(mode="after")
    def check_time_range(self):
        if self.ends_at is not None and self.ends_at < self.starts_at:
            raise ValueError("ends_at cannot be earlier than starts_at.")
        return self


class EventUpdate(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=160)
    description: Optional[str] = Field(default=None, max_length=1000)
    starts_at: Optional[datetime] = None
    ends_at: Optional[datetime] = None
    location: Optional[str] = Field(default=None, max_length=160)

    @field_validator("title", "starts_at", mode="before")
    @classmethod
    def reject_null_required_fields(cls, value):
        if value is None:
            raise ValueError("Field cannot be null.")
        return value

    @field_validator("ends_at", mode="before")
    @classmethod
    def empty_ends_at_to_none(cls, value):
        if value == "":
            return None
        return value

    @field_validator("starts_at", "ends_at")
    @classmethod
    def normalize_utc(cls, value: Optional[datetime]) -> Optional[datetime]:
        return _to_utc_datetime(value)


def serialize_event(doc: dict) -> dict:
    return {
        "id": str(doc["_id"]),
        "title": doc["title"],
        "description": doc.get("description"),
        "starts_at": doc["starts_at"],
        "ends_at": doc.get("ends_at"),
        "location": doc.get("location"),
        "owner_id": doc["owner_id"],
        "created_at": doc["created_at"],
    }


@router.get("")
async def list_events(current_user: dict = Depends(get_current_user)):
    db = get_db()
    cursor = db.events.find({"owner_id": current_user["id"]}).sort("starts_at", 1)
    docs = await cursor.to_list(length=200)
    return [serialize_event(d) for d in docs]


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_event(payload: EventCreate, current_user: dict = Depends(get_current_user)):
    db = get_db()
    now = datetime.now(timezone.utc)
    doc = {
        **payload.model_dump(),
        "owner_id": current_user["id"],
        "created_at": now,
    }
    res = await db.events.insert_one(doc)
    doc["_id"] = res.inserted_id
    return serialize_event(doc)


@router.patch("/{event_id}")
async def update_event(
    event_id: str,
    payload: EventUpdate,
    current_user: dict = Depends(get_current_user),
):
    oid = parse_object_id(event_id, detail="Invalid event ID.")
    updates = {k: v for k, v in payload.model_dump(exclude_unset=True).items()}
    if not updates:
        raise HTTPException(status_code=400, detail="No fields provided for update.")

    db = get_db()
    doc = await db.events.find_one_and_update(
        {"_id": oid, "owner_id": current_user["id"]},
        {"$set": updates},
        return_document=True,
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Event not found.")
    return serialize_event(doc)


@router.delete("/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_event(event_id: str, current_user: dict = Depends(get_current_user)):
    oid = parse_object_id(event_id, detail="Invalid event ID.")
    db = get_db()
    res = await db.events.delete_one({"_id": oid, "owner_id": current_user["id"]})
    if res.deleted_count == 0:
        raise HTTPException(status_code=404, detail="Event not found.")