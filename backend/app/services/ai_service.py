from __future__ import annotations

import asyncio
import json
import logging
from pathlib import Path
import re
from typing import Any, Literal, Optional
import httpx

from app.core.config import settings
from app.db.mongo import get_db

logger = logging.getLogger(__name__)

ProviderName = Literal["auto", "gemini", "groq"]

_SAFE_MODEL_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$")
_SAFE_GEMINI_MODEL_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")
_HTTP_TIMEOUT = httpx.Timeout(connect=10.0, read=45.0, write=15.0, pool=10.0)
_http_client: Optional[httpx.AsyncClient] = None


class AIProviderError(Exception):
    """Raised when an AI provider call fails or no provider is configured."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def _get_http_client() -> httpx.AsyncClient:
    global _http_client
    if _http_client is None or _http_client.is_closed:
        _http_client = httpx.AsyncClient(timeout=_HTTP_TIMEOUT)
    return _http_client


async def close_ai_client() -> None:
    """Close the shared HTTP client during app shutdown."""
    global _http_client
    if _http_client is not None and not _http_client.is_closed:
        await _http_client.aclose()
    _http_client = None


def _validate_model_name(model: Optional[str]) -> Optional[str]:
    if model is None:
        return None
    cleaned = model.strip()
    if not cleaned:
        return None
    if ".." in cleaned or "//" in cleaned or not _SAFE_MODEL_RE.fullmatch(cleaned):
        raise AIProviderError("Invalid model name.", status_code=400)
    return cleaned


def _read_document_excerpt(doc: dict, max_chars: int = 1500) -> str:
    """Read a bounded text excerpt from uploaded .txt/.md files if present on disk."""
    storage_key = doc.get("storage_key")
    filename = doc.get("filename", "document")
    if not storage_key:
        return f"- {filename} ({doc.get('content_type', 'file')})"

    path = Path(storage_key)
    suffix = path.suffix.lower()
    if suffix in {".txt", ".md"} and path.exists() and path.is_file():
        try:
            with path.open("r", encoding="utf-8", errors="ignore") as handle:
                raw = handle.read(max_chars + 1)
            text = raw.strip()
            if text:
                snippet = text[:max_chars]
                if len(raw) > max_chars:
                    snippet += "..."
                return f"- {filename}:\n  {snippet}"
        except OSError:
            pass
    return f"- {filename} ({doc.get('content_type', 'file')}, {doc.get('size_bytes', 0)} bytes)"


async def load_user_workspace(
    user_id: str,
    task_limit: int = 25,
    note_limit: int = 15,
    event_limit: int = 20,
    document_limit: int = 10,
) -> tuple[list[dict], list[dict], list[dict], list[dict]]:
    """Fetch bounded user workspace records concurrently for AI context and summaries."""
    db = get_db()
    tasks, notes, events, documents = await asyncio.gather(
        db.tasks.find({"owner_id": user_id}).sort("created_at", -1).to_list(length=task_limit),
        db.notes.find({"owner_id": user_id}).sort("created_at", -1).to_list(length=note_limit),
        db.events.find({"owner_id": user_id}).sort("starts_at", 1).to_list(length=event_limit),
        db.documents.find({"owner_id": user_id}).sort("created_at", -1).to_list(length=document_limit),
    )
    return tasks, notes, events, documents


def build_workspace_context(
    tasks: list[dict],
    notes: list[dict],
    events: list[dict],
    documents: list[dict],
) -> str:
    """Format the user's workspace records into a concise prompt context."""
    sections: list[str] = []

    if tasks:
        task_lines = []
        for t in tasks[:25]:
            due = f" | due: {t['due_date']}" if t.get("due_date") else ""
            task_lines.append(
                f"- [{t.get('status', 'todo')} | {t.get('priority', 'medium')}{due}] {t.get('title', 'Untitled')}"
                + (f": {t['description']}" if t.get("description") else "")
            )
        sections.append("TASKS:\n" + "\n".join(task_lines))
    else:
        sections.append("TASKS: None")

    if notes:
        note_lines = []
        for n in notes[:15]:
            content = (n.get("content") or "").strip()[:500]
            note_lines.append(f"- {n.get('title', 'Untitled')}: {content}")
        sections.append("NOTES:\n" + "\n".join(note_lines))
    else:
        sections.append("NOTES: None")

    if events:
        event_lines = []
        for e in events[:20]:
            loc = f" @ {e['location']}" if e.get("location") else ""
            event_lines.append(
                f"- {e.get('starts_at', '')}{loc}: {e.get('title', 'Untitled')}"
                + (f" ({e['description']})" if e.get("description") else "")
            )
        sections.append("EVENTS:\n" + "\n".join(event_lines))
    else:
        sections.append("EVENTS: None")

    if documents:
        doc_lines = [_read_document_excerpt(d) for d in documents[:10]]
        sections.append("DOCUMENTS:\n" + "\n".join(doc_lines))
    else:
        sections.append("DOCUMENTS: None")

    return "\n\n".join(sections)


async def build_workspace_context_async(
    tasks: list[dict],
    notes: list[dict],
    events: list[dict],
    documents: list[dict],
) -> str:
    """Offload document disk reads to a worker thread when building workspace context."""
    return await asyncio.to_thread(build_workspace_context, tasks, notes, events, documents)


async def _post_json(
    provider_label: str,
    url: str,
    headers: dict[str, str],
    payload: dict[str, Any],
) -> dict[str, Any]:
    client = _get_http_client()
    try:
        resp = await client.post(url, headers=headers, json=payload)
    except httpx.TimeoutException as exc:
        logger.warning("%s request timed out", provider_label)
        raise AIProviderError(f"{provider_label} request timed out.", status_code=504) from exc
    except httpx.HTTPError as exc:
        logger.warning("%s network error: %s", provider_label, type(exc).__name__)
        raise AIProviderError(f"{provider_label} network error.", status_code=502) from exc

    if resp.status_code >= 400:
        logger.warning("%s API error (%s): %s", provider_label, resp.status_code, resp.text[:300])
        raise AIProviderError(f"{provider_label} API error ({resp.status_code}).", status_code=502)

    try:
        return resp.json()
    except ValueError as exc:
        raise AIProviderError(f"{provider_label} returned invalid JSON.", status_code=502) from exc


async def _call_gemini(
    system_prompt: str,
    messages: list[dict[str, str]],
    model: Optional[str] = None,
    temperature: float = 0.4,
) -> tuple[str, str]:
    api_key = settings.GEMINI_API_KEY.strip()
    if not api_key:
        raise AIProviderError("GEMINI_API_KEY is not configured.", status_code=503)

    target_model = _validate_model_name(model) or settings.GEMINI_MODEL.strip() or "gemini-3.8-flash"
    if ".." in target_model or not _SAFE_GEMINI_MODEL_RE.fullmatch(target_model):
        raise AIProviderError("Invalid Gemini model name.", status_code=400)

    url = f"https://generativelanguage.googleapis.com/v1beta/models/{target_model}:generateContent"
    contents = [
        {
            "role": "model" if msg["role"] == "assistant" else "user",
            "parts": [{"text": msg["content"]}],
        }
        for msg in messages
    ]
    payload = {
        "system_instruction": {"parts": [{"text": system_prompt}]},
        "contents": contents,
        "generationConfig": {
            "temperature": temperature,
            "maxOutputTokens": 1536,
        },
    }

    data = await _post_json(
        "Gemini",
        url,
        headers={"x-goog-api-key": api_key, "Content-Type": "application/json"},
        payload=payload,
    )
    candidates = data.get("candidates") or []
    if not candidates:
        raise AIProviderError("Gemini returned no candidates.", status_code=502)

    parts = candidates[0].get("content", {}).get("parts") or []
    text = "".join(p.get("text", "") for p in parts).strip()
    if not text:
        raise AIProviderError("Gemini returned an empty response.", status_code=502)

    return text, target_model


async def _call_groq(
    system_prompt: str,
    messages: list[dict[str, str]],
    model: Optional[str] = None,
    temperature: float = 0.4,
) -> tuple[str, str]:
    api_key = settings.GROQ_API_KEY.strip()
    if not api_key:
        raise AIProviderError("GROQ_API_KEY is not configured.", status_code=503)

    target_model = _validate_model_name(model) or settings.GROQ_MODEL.strip() or "openai/gpt-oss-120b"
    url = "https://api.groq.com/openai/v1/chat/completions"
    payload = {
        "model": target_model,
        "messages": [{"role": "system", "content": system_prompt}, *messages],
        "temperature": temperature,
        "max_tokens": 1536,
    }

    data = await _post_json(
        "Groq",
        url,
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        payload=payload,
    )
    choices = data.get("choices") or []
    if not choices:
        raise AIProviderError("Groq returned no choices.", status_code=502)

    text = (choices[0].get("message", {}).get("content") or "").strip()
    if not text:
        raise AIProviderError("Groq returned an empty response.", status_code=502)

    return text, target_model


def _resolve_provider_order(preferred: ProviderName) -> list[Literal["gemini", "groq"]]:
    has_gemini = bool(settings.GEMINI_API_KEY.strip())
    has_groq = bool(settings.GROQ_API_KEY.strip())

    if preferred == "gemini":
        order: list[Literal["gemini", "groq"]] = ["gemini"]
        if has_groq:
            order.append("groq")
        return order
    if preferred == "groq":
        order = ["groq"]
        if has_gemini:
            order.append("gemini")
        return order

    order = []
    if has_gemini:
        order.append("gemini")
    if has_groq:
        order.append("groq")
    return order


async def generate_completion(
    system_prompt: str,
    messages: list[dict[str, str]],
    provider: ProviderName = "auto",
    model: Optional[str] = None,
    temperature: float = 0.4,
) -> dict[str, str]:
    """Call the selected free AI provider (Gemini or Groq) with automatic fallback."""
    validated_model = _validate_model_name(model)
    order = _resolve_provider_order(provider)
    if not order:
        raise AIProviderError(
            "No AI API key configured. Set GEMINI_API_KEY or GROQ_API_KEY in backend/.env.",
            status_code=503,
        )

    errors: list[str] = []
    for idx, active_provider in enumerate(order):
        if active_provider == "gemini":
            candidate_models = (
                [validated_model]
                if idx == 0 and validated_model
                else [settings.GEMINI_MODEL, "gemini-3.5-flash-lite"]
            )
        else:
            candidate_models = (
                [validated_model]
                if idx == 0 and validated_model
                else [settings.GROQ_MODEL, "openai/gpt-oss-20b", "qwen/qwen3.8-27b"]
            )

        seen: set[str] = set()
        unique_models = [m for m in candidate_models if m and not (m in seen or seen.add(m))]

        for active_model in unique_models:
            try:
                if active_provider == "gemini":
                    reply, used_model = await _call_gemini(
                        system_prompt=system_prompt,
                        messages=messages,
                        model=active_model,
                        temperature=temperature,
                    )
                else:
                    reply, used_model = await _call_groq(
                        system_prompt=system_prompt,
                        messages=messages,
                        model=active_model,
                        temperature=temperature,
                    )
                return {"reply": reply, "provider": active_provider, "model": used_model}
            except AIProviderError as exc:
                errors.append(f"{active_provider} ({active_model}): {exc.message}")

    raise AIProviderError(" | ".join(errors), status_code=502)


def _parse_task_json_array(raw_reply: str) -> list[Any]:
    raw = raw_reply.strip()
    if raw.startswith("```"):
        raw = raw.strip("`")
        if raw.startswith("json"):
            raw = raw[4:].strip()

    try:
        parsed = json.loads(raw)
    except json.JSONDecodeError:
        start = raw.find("[")
        end = raw.rfind("]")
        if start == -1 or end <= start:
            raise AIProviderError("AI provider returned invalid task JSON.", status_code=502)
        try:
            parsed = json.loads(raw[start : end + 1])
        except json.JSONDecodeError as exc:
            raise AIProviderError("AI provider returned invalid task JSON.", status_code=502) from exc

    if not isinstance(parsed, list):
        raise AIProviderError("AI provider returned invalid task JSON.", status_code=502)
    return parsed


async def extract_tasks_from_text(
    text: str,
    provider: ProviderName = "auto",
    model: Optional[str] = None,
) -> dict[str, Any]:
    """Use Gemini or Groq to extract structured actionable tasks from raw text."""
    system_prompt = (
        "You extract actionable tasks from user text. "
        "Return ONLY valid JSON: an array of objects with keys "
        '"title" (string, max 120 chars), "priority" ("low" | "medium" | "high"), '
        'and "description" (string, concise). No markdown fences or extra text.'
    )
    result = await generate_completion(
        system_prompt=system_prompt,
        messages=[{"role": "user", "content": text}],
        provider=provider,
        model=model,
        temperature=0.2,
    )

    parsed = _parse_task_json_array(result["reply"])
    tasks_out = []
    for item in parsed[:15]:
        if not isinstance(item, dict):
            continue
        title = str(item.get("title", "")).strip()[:160]
        if not title:
            continue
        priority = str(item.get("priority", "medium")).lower()
        if priority not in {"low", "medium", "high"}:
            priority = "medium"
        description = str(item.get("description", "")).strip()[:500]
        tasks_out.append(
            {"title": title, "priority": priority, "description": description}
        )

    return {
        "tasks": tasks_out,
    }
