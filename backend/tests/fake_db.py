from __future__ import annotations

from copy import deepcopy
from types import SimpleNamespace
from typing import Any
from bson import ObjectId
from pymongo.errors import DuplicateKeyError


def _matches(doc: dict[str, Any], query: dict[str, Any]) -> bool:
    for key, expected in query.items():
        if doc.get(key) != expected:
            return False
    return True


class FakeCursor:
    def __init__(self, docs: list[dict[str, Any]]) -> None:
        self._docs = docs

    def sort(self, field: str, direction: int) -> "FakeCursor":
        reverse = direction < 0
        self._docs.sort(key=lambda d: (d.get(field) is None, d.get(field)), reverse=reverse)
        return self

    async def to_list(self, length: int = 100) -> list[dict[str, Any]]:
        return [deepcopy(d) for d in self._docs[:length]]


class FakeCollection:
    def __init__(self, unique_fields: tuple[str, ...] = ()) -> None:
        self.docs: list[dict[str, Any]] = []
        self.unique_fields = unique_fields
        self.indexes: list[tuple[Any, dict[str, Any]]] = []
        self.fail_next_insert: Exception | None = None

    async def create_index(self, keys: Any, **kwargs: Any) -> str:
        self.indexes.append((keys, kwargs))
        return "fake_index"

    async def insert_one(self, doc: dict[str, Any]) -> SimpleNamespace:
        if self.fail_next_insert is not None:
            exc = self.fail_next_insert
            self.fail_next_insert = None
            raise exc

        for field in self.unique_fields:
            val = doc.get(field)
            if any(existing.get(field) == val for existing in self.docs):
                raise DuplicateKeyError(f"Duplicate {field}")

        stored = deepcopy(doc)
        if "_id" not in stored:
            stored["_id"] = ObjectId()
        self.docs.append(stored)
        return SimpleNamespace(inserted_id=stored["_id"])

    def find(self, query: dict[str, Any]) -> FakeCursor:
        matched = [deepcopy(d) for d in self.docs if _matches(d, query)]
        return FakeCursor(matched)

    async def find_one(self, query: dict[str, Any]) -> dict[str, Any] | None:
        for doc in self.docs:
            if _matches(doc, query):
                return deepcopy(doc)
        return None

    async def find_one_and_update(
        self,
        query: dict[str, Any],
        update: dict[str, Any],
        upsert: bool = False,
        return_document: bool = True,
    ) -> dict[str, Any] | None:
        for idx, doc in enumerate(self.docs):
            if _matches(doc, query):
                updated = deepcopy(doc)
                for key, val in update.get("$set", {}).items():
                    updated[key] = val
                self.docs[idx] = updated
                return deepcopy(updated if return_document else doc)

        if not upsert:
            return None

        new_doc: dict[str, Any] = {"_id": ObjectId()}
        new_doc.update(query)
        for key, val in update.get("$setOnInsert", {}).items():
            new_doc[key] = val
        for key, val in update.get("$set", {}).items():
            new_doc[key] = val
        self.docs.append(new_doc)
        return deepcopy(new_doc)

    async def update_one(self, query: dict[str, Any], update: dict[str, Any]) -> SimpleNamespace:
        for idx, doc in enumerate(self.docs):
            if _matches(doc, query):
                updated = deepcopy(doc)
                for key, val in update.get("$set", {}).items():
                    updated[key] = val
                self.docs[idx] = updated
                return SimpleNamespace(matched_count=1, modified_count=1)
        return SimpleNamespace(matched_count=0, modified_count=0)

    async def delete_one(self, query: dict[str, Any]) -> SimpleNamespace:
        for idx, doc in enumerate(self.docs):
            if _matches(doc, query):
                del self.docs[idx]
                return SimpleNamespace(deleted_count=1)
        return SimpleNamespace(deleted_count=0)


class FakeDatabase:
    def __init__(self) -> None:
        self.users = FakeCollection(unique_fields=("email",))
        self.preferences = FakeCollection(unique_fields=("owner_id",))
        self.tasks = FakeCollection()
        self.notes = FakeCollection()
        self.events = FakeCollection()
        self.documents = FakeCollection()
        self.summaries = FakeCollection(unique_fields=("id",))
        self.summary_shares = FakeCollection(unique_fields=("share_id",))

    def __getitem__(self, name: str) -> FakeCollection:
        return getattr(self, name)

    async def command(self, cmd: str) -> dict[str, int]:
        return {"ok": 1}
