from datetime import datetime, timedelta, timezone
import uuid
import jwt
from app.core.config import settings


class ShareValidationError(Exception):
    """Raised when a share token or share record fails validation."""

    def __init__(self, status_code: int, detail: str) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.detail = detail


def build_workspace_summary(
    tasks: list[dict],
    notes: list[dict],
    events: list[dict],
    max_length: int = 10000,
) -> str:
    """Build a concise workspace summary from tasks, notes, and events."""
    open_tasks = [t for t in tasks if t.get("status") != "done"]
    done_tasks = [t for t in tasks if t.get("status") == "done"]

    lines: list[str] = [
        f"Tasks: {len(open_tasks)} open, {len(done_tasks)} completed.",
    ]
    for task in open_tasks[:5]:
        lines.append(f"- [Task | {task.get('priority', 'medium')}] {task.get('title', 'Untitled')}")

    lines.append(f"Notes: {len(notes)} total.")
    for note in notes[:5]:
        lines.append(f"- [Note] {note.get('title', 'Untitled')}")

    lines.append(f"Events: {len(events)} scheduled.")
    for event in events[:5]:
        lines.append(f"- [Event | {event.get('starts_at', '')}] {event.get('title', 'Untitled')}")

    summary = "\n".join(lines).strip()
    if not summary:
        summary = "Workspace summary: no tasks, notes, or upcoming events recorded yet."
    return summary[:max_length]


def create_share_token(share_id: str, expires_at: datetime) -> str:
    """Create a signed JWT scoped strictly to reading a shared summary."""
    exp = expires_at if expires_at.tzinfo else expires_at.replace(tzinfo=timezone.utc)
    payload = {
        "purpose": "share_summary",
        "sub": share_id,
        "exp": exp,
    }
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def is_share_expired(expires_at: datetime | None, now: datetime | None = None) -> bool:
    """Return True if expires_at is set and now has reached or passed it."""
    if expires_at is None:
        return False

    normalized_exp = (
        expires_at if expires_at.tzinfo is not None else expires_at.replace(tzinfo=timezone.utc)
    )
    current = now if now is not None else datetime.now(timezone.utc)
    if current.tzinfo is None:
        current = current.replace(tzinfo=timezone.utc)

    return current >= normalized_exp


def validate_share_token(token: str) -> str:
    """Decode and validate a share token, returning its canonical UUID share_id."""
    if not token or not token.strip():
        raise ShareValidationError(401, "Missing share token.")

    try:
        payload = jwt.decode(
            token.strip(),
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
        )
    except jwt.ExpiredSignatureError:
        raise ShareValidationError(410, "Share link has expired.")
    except jwt.PyJWTError:
        raise ShareValidationError(401, "Invalid share token.")

    if payload.get("purpose") != "share_summary":
        raise ShareValidationError(401, "Invalid share token purpose.")

    raw_sub = payload.get("sub")
    if not raw_sub:
        raise ShareValidationError(401, "Invalid share token subject.")

    try:
        parsed_uuid = uuid.UUID(str(raw_sub))
    except ValueError:
        raise ShareValidationError(401, "Invalid share token subject.")

    return str(parsed_uuid)


def validate_share_record(
    share_doc: dict | None,
    token_share_id: str,
    now: datetime | None = None,
) -> dict:
    """Validate that the stored share record exists, is active, matches the token, and is unexpired."""
    if share_doc is None:
        raise ShareValidationError(404, "Share link not found.")

    if share_doc.get("revoked", False):
        raise ShareValidationError(410, "Share link has been revoked.")

    if share_doc.get("share_id") != token_share_id:
        raise ShareValidationError(403, "Share token does not match this link.")

    if is_share_expired(share_doc.get("expires_at"), now=now):
        raise ShareValidationError(410, "Share link has expired.")

    return share_doc


def compute_expiration(expires_in_minutes: int, now: datetime | None = None) -> datetime:
    """Return a UTC expiration timestamp offset by expires_in_minutes."""
    base = now if now is not None else datetime.now(timezone.utc)
    if base.tzinfo is None:
        base = base.replace(tzinfo=timezone.utc)
    return base + timedelta(minutes=expires_in_minutes)
