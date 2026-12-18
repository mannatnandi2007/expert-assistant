import certifi
from pymongo import AsyncMongoClient
from pymongo.asynchronous.database import AsyncDatabase
from app.core.config import settings


class MongoManager:
    client: AsyncMongoClient | None = None
    db: AsyncDatabase | None = None


mongo = MongoManager()


async def connect_to_mongo() -> None:
    uri = settings.MONGODB_URI
    uri_lower = uri.lower()
    use_tls = (
        uri_lower.startswith("mongodb+srv://")
        or "tls=true" in uri_lower
        or "ssl=true" in uri_lower
    )

    client_kwargs = {"tlsCAFile": certifi.where()} if use_tls else {}
    mongo.client = AsyncMongoClient(uri, **client_kwargs)
    mongo.db = mongo.client[settings.MONGODB_DB_NAME]
    await mongo.client.admin.command("ping")
    await mongo.db["users"].create_index("email", unique=True)
    await mongo.db["preferences"].create_index("owner_id", unique=True)
    await mongo.db["tasks"].create_index([("owner_id", 1), ("created_at", -1)])
    await mongo.db["notes"].create_index([("owner_id", 1), ("created_at", -1)])
    await mongo.db["events"].create_index([("owner_id", 1), ("starts_at", 1)])
    await mongo.db["documents"].create_index([("owner_id", 1), ("created_at", -1)])
    await mongo.db["summaries"].create_index("id", unique=True)
    await mongo.db["summaries"].create_index([("owner_id", 1), ("created_at", -1)])
    await mongo.db["summary_shares"].create_index("share_id", unique=True)


async def close_mongo_connection() -> None:
    if mongo.client is not None:
        await mongo.client.close()
        mongo.client = None
        mongo.db = None


def get_db() -> AsyncDatabase:
    if mongo.db is None:
        raise RuntimeError("Database connection is not initialized.")
    return mongo.db