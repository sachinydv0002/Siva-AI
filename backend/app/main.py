import hashlib
from datetime import datetime, timezone

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from pymongo.errors import DuplicateKeyError

from database import (
    client,
    visitor_counters_collection,
    visitor_sessions_collection,
)

from app.chat import router as chat_router

app = FastAPI()
INITIAL_VISITOR_COUNT = 5670


class VisitorSessionRequest(BaseModel):
    session_id: str = Field(
        min_length=16,
        max_length=128,
        pattern=r"^[A-Za-z0-9._-]+$",
    )

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "https://siva-ai-one.vercel.app",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(chat_router, prefix="/api")


@app.post("/api/visitors/visit")
async def count_visitor_session(request: VisitorSessionRequest):
    await visitor_counters_collection.update_one(
        {"_id": "landing"},
        {"$setOnInsert": {"initial_count": INITIAL_VISITOR_COUNT}},
        upsert=True,
    )

    session_hash = hashlib.sha256(request.session_id.encode("utf-8")).hexdigest()
    try:
        await visitor_sessions_collection.insert_one({
            "_id": session_hash,
            "created_at": datetime.now(timezone.utc),
        })
    except DuplicateKeyError:
        pass

    counter = await visitor_counters_collection.find_one({"_id": "landing"})
    visitor_count = counter["initial_count"] + await visitor_sessions_collection.count_documents(
        {},
    )
    return {"count": visitor_count}


@app.get("/")
def home():
    return {
        "message": "Siva AI Backend is running"
    }


@app.get("/test-db")
async def test_db():
    await client.admin.command("ping")
    return {"message": "MongoDB connected successfully"}
