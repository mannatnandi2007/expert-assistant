from bson import ObjectId
import jwt
from fastapi import HTTPException, Request, status
from app.core.config import settings


def parse_object_id(
    raw_id: str,
    detail: str = "Invalid resource ID format.",
    status_code: int = status.HTTP_400_BAD_REQUEST,
) -> ObjectId:
    """Validate and convert a string ID into a MongoDB ObjectId."""
    if not ObjectId.is_valid(raw_id):
        raise HTTPException(status_code=status_code, detail=detail)
    return ObjectId(raw_id)


async def get_current_user(request: Request) -> dict:
    token = request.cookies.get("access_token")
    if not token:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.startswith("Bearer "):
            token = auth_header.removeprefix("Bearer ").strip()

    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated.",
        )

    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
        )
    except jwt.PyJWTError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token.",
        )

    if payload.get("purpose") != "access":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token purpose.",
        )

    user_id = payload.get("sub")
    if not user_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token payload.",
        )

    return {"id": str(user_id), "email": payload.get("email")}
