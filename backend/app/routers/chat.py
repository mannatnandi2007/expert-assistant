from typing import Literal, Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.core.config import settings
from app.dependencies import get_current_user
from app.services.ai_service import (
    AIProviderError,
    ProviderName,
    build_workspace_context_async,
    extract_tasks_from_text,
    generate_completion,
    load_user_workspace,
)

router = APIRouter(prefix="/api/chat", tags=["AI Assistant"])


class ChatHistoryItem(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=4000)


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)
    provider: Optional[ProviderName] = None
    model: Optional[str] = None
    history: list[ChatHistoryItem] = Field(default_factory=list, max_length=12)


class SummarizeRequest(BaseModel):
    text: Optional[str] = Field(default=None, max_length=12000)
    provider: Optional[ProviderName] = None
    model: Optional[str] = None


class ExtractTasksRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=8000)
    provider: Optional[ProviderName] = None
    model: Optional[str] = None


@router.post("")
async def chat_with_workspace(
    payload: ChatRequest,
    current_user: dict = Depends(get_current_user),
):
    tasks, notes, events, documents = await load_user_workspace(current_user["id"])
    context_text = await build_workspace_context_async(
        tasks, notes, events, documents, query=payload.message
    )

    system_prompt = (
        "You are Expert Assistant, a concise, helpful personal productivity AI. "
        "Use the user's workspace context below (tasks, notes, calendar events, and uploaded documents) "
        "to answer accurately. If something is not in the workspace context, say so clearly instead of inventing it.\n\n"
        f"{context_text}"
    )

    messages = [{"role": h.role, "content": h.content} for h in payload.history]
    messages.append({"role": "user", "content": payload.message.strip()})

    try:
        result = await generate_completion(
            system_prompt=system_prompt,
            messages=messages,
            provider=payload.provider or settings.AI_DEFAULT_PROVIDER,
            model=payload.model,
        )
    except AIProviderError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message)

    return {
        "reply": result["reply"],
        "context_counts": {
            "tasks": len(tasks),
            "notes": len(notes),
            "events": len(events),
            "documents": len(documents),
        },
    }


@router.post("/summarize")
async def summarize_workspace_or_text(
    payload: SummarizeRequest,
    current_user: dict = Depends(get_current_user),
):
    if payload.text and payload.text.strip():
        target_text = payload.text.strip()
        system_prompt = "Summarize the following text into clear, concise bullet points."
    else:
        tasks, notes, events, documents = await load_user_workspace(current_user["id"])
        target_text = await build_workspace_context_async(tasks, notes, events, documents)
        system_prompt = (
            "Create a crisp executive summary of the user's current workspace: "
            "highlight urgent/open tasks, upcoming events, and key themes from notes/documents."
        )

    try:
        result = await generate_completion(
            system_prompt=system_prompt,
            messages=[{"role": "user", "content": target_text}],
            provider=payload.provider or settings.AI_DEFAULT_PROVIDER,
            model=payload.model,
            temperature=0.3,
        )
    except AIProviderError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message)

    return {
        "summary": result["reply"],
    }


@router.post("/extract-tasks")
async def extract_tasks(
    payload: ExtractTasksRequest,
    current_user: dict = Depends(get_current_user),
):
    try:
        return await extract_tasks_from_text(
            text=payload.text.strip(),
            provider=payload.provider or settings.AI_DEFAULT_PROVIDER,
            model=payload.model,
        )
    except AIProviderError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message)
