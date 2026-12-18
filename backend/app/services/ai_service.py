from __future__ import annotations

import asyncio
import io
import json
from pathlib import Path
import re
from typing import Any, Literal, Optional
import zlib
import httpx

from app.core.config import settings
from app.db.mongo import get_db

ProviderName = Literal["auto", "gemini", "groq"]

GEMINI_FREE_MODELS = [
    {"id": "gemini-3.8-flash", "label": "Gemini 3.8 Flash (Free)", "provider": "gemini"},
    {"id": "gemini-3.5-flash-lite", "label": "Gemini 3.5 Flash Lite (Free)", "provider": "gemini"},
]

GROQ_FREE_MODELS = [
    {"id": "openai/gpt-oss-120b", "label": "Groq GPT OSS 120B (Free)", "provider": "groq"},
    {"id": "openai/gpt-oss-20b", "label": "Groq GPT OSS 20B (Free)", "provider": "groq"},
    {"id": "qwen/qwen3.8-27b", "label": "Groq Qwen 3.8 27B (Free)", "provider": "groq"},
]

MAX_DOCUMENT_TEXT_CHARS = 30000
CHUNK_SIZE = 900
CHUNK_OVERLAP = 150
_ai_client: httpx.AsyncClient | None = None


def _get_ai_client() -> httpx.AsyncClient:
    global _ai_client
    if _ai_client is None or _ai_client.is_closed:
        _ai_client = httpx.AsyncClient(
            timeout=httpx.Timeout(connect=10.0, read=45.0, write=15.0, pool=10.0)
        )
    return _ai_client


async def close_ai_client() -> None:
    global _ai_client
    if _ai_client is not None and not _ai_client.is_closed:
        await _ai_client.aclose()
    _ai_client = None


class AIProviderError(Exception):
    """Raised when an AI provider call fails or no provider is configured."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def _extract_pdf_text_fallback(raw_bytes: bytes) -> str:
    """Lightweight stdlib PDF text fallback when pypdf is not installed."""
    text_parts: list[str] = []
    stream_pattern = re.compile(rb"stream[\r\n]+(.*?)[\r\n]+endstream", re.DOTALL)
    for match in stream_pattern.finditer(raw_bytes):
        stream_data = match.group(1)
        candidates = [stream_data]
        try:
            candidates.insert(0, zlib.decompress(stream_data))
        except zlib.error:
            pass

        for data in candidates:
            decoded = data.decode("latin-1", errors="ignore")
            for literal in re.findall(r"\(([^()]*)\)\s*Tj", decoded):
                cleaned = re.sub(r"\\[()\\]", lambda m: m.group(0)[1:], literal).strip()
                if cleaned:
                    text_parts.append(cleaned)
            for arr in re.findall(r"\[(.*?)\]\s*TJ", decoded, re.DOTALL):
                pieces = re.findall(r"\(([^()]*)\)", arr)
                joined = "".join(pieces).strip()
                if joined:
                    text_parts.append(joined)
            if text_parts:
                break

    return re.sub(r"\s+", " ", " ".join(text_parts)).strip()


def extract_text_from_bytes(raw_bytes: bytes, ext: str) -> str:
    """Extract clean text from .txt, .md, or .pdf uploads."""
    ext = ext.lower()
    if ext in {".txt", ".md"}:
        return raw_bytes.decode("utf-8", errors="ignore").strip()[:MAX_DOCUMENT_TEXT_CHARS]

    if ext == ".pdf":
        try:
            from pypdf import PdfReader

            reader = PdfReader(io.BytesIO(raw_bytes))
            pages = [(page.extract_text() or "").strip() for page in reader.pages]
            extracted = "\n\n".join(p for p in pages if p).strip()
            if extracted:
                return extracted[:MAX_DOCUMENT_TEXT_CHARS]
        except Exception:
            pass
        return _extract_pdf_text_fallback(raw_bytes)[:MAX_DOCUMENT_TEXT_CHARS]

    return ""


def chunk_text(text: str, chunk_size: int = CHUNK_SIZE, overlap: int = CHUNK_OVERLAP) -> list[str]:
    """Split extracted document text into overlapping chunks for retrieval."""
    cleaned = re.sub(r"\n{3,}", "\n\n", (text or "").strip())
    if not cleaned:
        return []
    if len(cleaned) <= chunk_size:
        return [cleaned]

    chunks: list[str] = []
    start = 0
    step = max(1, chunk_size - overlap)
    while start < len(cleaned) and len(chunks) < 40:
        end = start + chunk_size
        chunks.append(cleaned[start:end].strip())
        if end >= len(cleaned):
            break
        start += step
    return chunks


def _get_document_chunks(doc: dict) -> list[str]:
    """Return stored chunks, or extract from disk for legacy uploads."""
    stored_chunks = doc.get("chunks")
    if isinstance(stored_chunks, list) and stored_chunks:
        return [str(c) for c in stored_chunks if str(c).strip()]

    stored_text = doc.get("extracted_text")
    if isinstance(stored_text, str) and stored_text.strip():
        return chunk_text(stored_text)

    storage_key = doc.get("storage_key")
    if storage_key:
        path = Path(storage_key)
        if path.exists() and path.is_file():
            try:
                raw_bytes = path.read_bytes()
                extracted = extract_text_from_bytes(raw_bytes, path.suffix.lower())
                if extracted:
                    return chunk_text(extracted)
            except OSError:
                pass
    return []


def _score_relevance(text: str, query_terms: set[str]) -> int:
    if not query_terms or not text:
        return 0
    tokens = set(re.findall(r"[a-z0-9]{2,}", text.lower()))
    return len(query_terms & tokens)


def build_workspace_context(
    tasks: list[dict],
    notes: list[dict],
    events: list[dict],
    documents: list[dict],
    query: str = "",
) -> str:
    """Format workspace records and retrieve top relevant RAG document chunks."""
    query_terms = set(re.findall(r"[a-z0-9]{2,}", (query or "").lower()))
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
        scored_notes = sorted(
            notes,
            key=lambda n: _score_relevance(
                f"{n.get('title', '')} {n.get('content', '')}", query_terms
            ),
            reverse=True,
        )
        note_lines = []
        for n in scored_notes[:15]:
            content = (n.get("content") or "").strip()[:600]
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
        ranked_chunks: list[tuple[int, str, str]] = []
        doc_summaries: list[str] = []
        for doc in documents[:15]:
            filename = doc.get("filename", "document")
            chunks = _get_document_chunks(doc)
            if chunks:
                doc_summaries.append(f"- {filename} ({len(chunks)} indexed chunks)")
                for idx, chunk in enumerate(chunks):
                    score = _score_relevance(chunk, query_terms)
                    ranked_chunks.append((score, f"{filename} [part {idx + 1}]", chunk))
            else:
                doc_summaries.append(
                    f"- {filename} ({doc.get('content_type', 'file')}, no extractable text)"
                )

        if ranked_chunks:
            ranked_chunks.sort(key=lambda item: item[0], reverse=True)
            top_chunks = ranked_chunks[:6]
            excerpt_lines = [f"[{label}]\n{chunk}" for _, label, chunk in top_chunks]
            sections.append(
                "DOCUMENTS:\n"
                + "\n".join(doc_summaries)
                + "\n\nRELEVANT DOCUMENT EXCERPTS:\n"
                + "\n\n".join(excerpt_lines)
            )
        else:
            sections.append("DOCUMENTS:\n" + "\n".join(doc_summaries))
    else:
        sections.append("DOCUMENTS: None")

    return "\n\n".join(sections)


async def load_user_workspace(
    user_id: str,
) -> tuple[list[dict], list[dict], list[dict], list[dict]]:
    db = get_db()
    tasks = await db.tasks.find({"owner_id": user_id}).sort("created_at", -1).to_list(length=50)
    notes = await db.notes.find({"owner_id": user_id}).sort("created_at", -1).to_list(length=30)
    events = await db.events.find({"owner_id": user_id}).sort("starts_at", 1).to_list(length=30)
    documents = await db.documents.find({"owner_id": user_id}).sort("created_at", -1).to_list(length=20)
    return tasks, notes, events, documents


async def build_workspace_context_async(
    tasks: list[dict],
    notes: list[dict],
    events: list[dict],
    documents: list[dict],
    query: str = "",
) -> str:
    return await asyncio.to_thread(
        build_workspace_context, tasks, notes, events, documents, query
    )


async def _call_gemini(
    system_prompt: str,
    messages: list[dict[str, str]],
    model: Optional[str] = None,
    temperature: float = 0.4,
) -> tuple[str, str]:
    api_key = settings.GEMINI_API_KEY.strip()
    if not api_key:
        raise AIProviderError("GEMINI_API_KEY is not configured.", status_code=503)

    target_model = (model or settings.GEMINI_MODEL).strip() or "gemini-3.8-flash"
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{target_model}:generateContent"

    contents = []
    for msg in messages:
        role = "model" if msg["role"] == "assistant" else "user"
        contents.append({"role": role, "parts": [{"text": msg["content"]}]})

    payload = {
        "system_instruction": {"parts": [{"text": system_prompt}]},
        "contents": contents,
        "generationConfig": {
            "temperature": temperature,
            "maxOutputTokens": 1536,
        },
    }

    try:
        client = _get_ai_client()
        resp = await client.post(url, params={"key": api_key}, json=payload)
    except httpx.TimeoutException as exc:
        raise AIProviderError(f"Gemini request timed out: {exc}", status_code=504) from exc
    except httpx.HTTPError as exc:
        raise AIProviderError(f"Gemini network error: {exc}", status_code=502) from exc

    if resp.status_code >= 400:
        detail = resp.text[:300]
        raise AIProviderError(f"Gemini API error ({resp.status_code}): {detail}", status_code=502)

    data = resp.json()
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

    target_model = (model or settings.GROQ_MODEL).strip() or "openai/gpt-oss-120b"
    url = "https://api.groq.com/openai/v1/chat/completions"

    chat_messages = [{"role": "system", "content": system_prompt}, *messages]
    payload = {
        "model": target_model,
        "messages": chat_messages,
        "temperature": temperature,
        "max_tokens": 1536,
    }

    try:
        client = _get_ai_client()
        resp = await client.post(
            url,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
            },
            json=payload,
        )
    except httpx.TimeoutException as exc:
        raise AIProviderError(f"Groq request timed out: {exc}", status_code=504) from exc
    except httpx.HTTPError as exc:
        raise AIProviderError(f"Groq network error: {exc}", status_code=502) from exc

    if resp.status_code >= 400:
        detail = resp.text[:300]
        raise AIProviderError(f"Groq API error ({resp.status_code}): {detail}", status_code=502)

    data = resp.json()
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
                [model]
                if idx == 0 and model
                else [settings.GEMINI_MODEL, "gemini-3.5-flash-lite"]
            )
        else:
            candidate_models = (
                [model]
                if idx == 0 and model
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

    raw = result["reply"].strip()
    if raw.startswith("```"):
        raw = raw.strip("`")
        if raw.startswith("json"):
            raw = raw[4:].strip()

    try:
        parsed = json.loads(raw)
        if not isinstance(parsed, list):
            parsed = []
    except json.JSONDecodeError:
        parsed = []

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
