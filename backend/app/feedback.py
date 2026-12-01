import re
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field, field_validator

from database import feedback_collection


router = APIRouter()


class FeedbackSubmission(BaseModel):
    name: str | None = Field(default=None, max_length=100)
    email: str | None = Field(default=None, max_length=254)
    feedback_type: Literal["general", "bug", "feature", "interview", "other"] = Field(alias="type")
    rating: int = Field(strict=True, ge=1, le=5)
    message: str = Field(min_length=1, max_length=5000)

    @field_validator("name", "email", mode="before")
    @classmethod
    def normalize_optional_text(cls, value):
        if value is None:
            return None
        if not isinstance(value, str):
            return value
        return value.strip() or None

    @field_validator("email")
    @classmethod
    def validate_email(cls, value):
        if value is not None and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
            raise ValueError("Enter a valid email address.")
        return value

    @field_validator("message")
    @classmethod
    def validate_message(cls, value):
        value = value.strip()
        if not value:
            raise ValueError("Message cannot be empty.")
        return value


@router.post("/feedback", status_code=201)
async def submit_feedback(submission: FeedbackSubmission):
    await feedback_collection.insert_one({
        "name": submission.name,
        "email": submission.email,
        "type": submission.feedback_type,
        "rating": submission.rating,
        "message": submission.message,
        "created_at": datetime.now(timezone.utc),
    })
    return {"message": "Feedback submitted successfully."}
