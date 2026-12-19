from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.db.mongo import close_mongo_connection, connect_to_mongo, get_db
from app.routers import auth, chat, documents, events, notes, preferences, summaries, tasks
from app.services.ai_service import close_ai_client


@asynccontextmanager
async def lifespan(app: FastAPI):
    await connect_to_mongo()
    yield
    await close_ai_client()
    await close_mongo_connection()


app = FastAPI(title=settings.APP_NAME, lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.FRONTEND_ORIGIN],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.api_route("/api/health", methods=["GET", "HEAD"])
async def health_check():
    db = get_db()
    await db.command("ping")
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "database": "connected",
    }


app.include_router(auth.router)
app.include_router(documents.router)
app.include_router(tasks.router)
app.include_router(notes.router)
app.include_router(events.router)
app.include_router(preferences.router)
app.include_router(summaries.summaries_router)
app.include_router(summaries.shares_router)
app.include_router(chat.router)