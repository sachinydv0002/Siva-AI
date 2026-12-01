import hashlib
import json
import logging
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, ValidationError
from starlette.concurrency import run_in_threadpool

from app.ai_service import get_ai_json_response
from app.clerk_auth import get_current_user_id
from app.chat import require_authenticated_user
from database import chats_collection, interview_results_collection


router = APIRouter()
GUEST_CLAIM_COOKIE_PREFIX = "siva_interview_claim_"
GUEST_CLAIM_TTL = timedelta(minutes=20)
logger = logging.getLogger(__name__)


def utc_now():
    return datetime.now(timezone.utc)


class InterviewMessage(BaseModel):
    sender: Literal["user", "ai"]
    text: str = Field(max_length=100000)


class InterviewAnalysisRequest(BaseModel):
    chat_id: str = Field(min_length=1, max_length=128)
    role: str = Field(min_length=1, max_length=160)
    duration_seconds: int = Field(ge=0, le=60 * 60 * 12)
    messages: list[InterviewMessage] = Field(min_length=2, max_length=200)


class QuestionAnalysis(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    answer: str = Field(default="", max_length=10000)
    score: int = Field(ge=0, le=100)
    strengths: list[str] = Field(default_factory=list, max_length=8)
    improvements: list[str] = Field(default_factory=list, max_length=8)
    suggested_answer: str = Field(default="", max_length=10000)
    missed_concepts: list[str] = Field(default_factory=list, max_length=12)


class SkillScore(BaseModel):
    category: str = Field(min_length=1, max_length=80)
    score: int = Field(ge=0, le=100)
    evidence: str = Field(max_length=1000)


class CommunicationScores(BaseModel):
    clarity: int = Field(ge=0, le=100)
    conciseness: int = Field(ge=0, le=100)
    confidence: int = Field(ge=0, le=100)
    explanation_quality: int = Field(ge=0, le=100)
    professional_communication: int = Field(ge=0, le=100)


class InterviewAnalysis(BaseModel):
    overall_score: int = Field(ge=0, le=100)
    rating: Literal["Needs practice", "Developing", "Good", "Strong", "Excellent"]
    strengths: list[str] = Field(default_factory=list, max_length=8)
    areas_to_improve: list[str] = Field(default_factory=list, max_length=8)
    technical_scores: list[SkillScore] = Field(default_factory=list, max_length=12)
    communication: CommunicationScores
    question_analysis: list[QuestionAnalysis] = Field(default_factory=list, max_length=100)
    summary: str = Field(min_length=1, max_length=3000)
    hiring_readiness: str = Field(min_length=1, max_length=1000)
    next_steps: list[str] = Field(default_factory=list, max_length=8)


def serialize_report(document):
    report = document["report"]
    report["id"] = document["_id"]
    report["chat_id"] = document["chat_id"]
    report["role"] = document["role"]
    report["created_at"] = document["created_at"].isoformat()
    report["duration_seconds"] = document["duration_seconds"]
    return report


def guest_claim_cookie_name(interview_id: str) -> str:
    digest = hashlib.sha256(interview_id.encode("utf-8")).hexdigest()[:20]
    return f"{GUEST_CLAIM_COOKIE_PREFIX}{digest}"


def guest_claim_cookie_path(interview_id: str) -> str:
    return f"/api/interviews/{interview_id}"


def guest_report_metadata(document):
    return {
        "locked": True,
        "id": document["_id"],
        "chat_id": document["chat_id"],
        "role": document["role"],
        "created_at": document["created_at"].isoformat(),
        "duration_seconds": document["duration_seconds"],
        "status": "locked",
    }


def get_guest_claim_token(request: Request, interview_id: str) -> str | None:
    return (
        request.headers.get("X-Interview-Claim-Token")
        or request.cookies.get(guest_claim_cookie_name(interview_id))
    )


def _set_guest_claim_cookie(response: Response, request: Request, interview_id: str, token: str):
    secure = request.url.scheme == "https" or request.url.hostname in {
        "localhost",
        "127.0.0.1",
        "::1",
    }
    response.set_cookie(
        key=guest_claim_cookie_name(interview_id),
        value=token,
        max_age=int(GUEST_CLAIM_TTL.total_seconds()),
        httponly=True,
        secure=secure,
        samesite="none" if secure else "lax",
        path=guest_claim_cookie_path(interview_id),
    )


def _clear_guest_claim_cookie(response: Response, request: Request, interview_id: str):
    secure = request.url.scheme == "https" or request.url.hostname in {
        "localhost",
        "127.0.0.1",
        "::1",
    }
    response.delete_cookie(
        key=guest_claim_cookie_name(interview_id),
        httponly=True,
        secure=secure,
        samesite="none" if secure else "lax",
        path=guest_claim_cookie_path(interview_id),
    )


@router.post("/interviews/analyze")
async def analyze_interview(
    request: InterviewAnalysisRequest,
    http_request: Request,
    response: Response,
):
    owner_id = get_current_user_id(http_request)
    if owner_id:
        chat = await chats_collection.find_one({
            "_id": request.chat_id,
            "owner_id": owner_id,
            "mode": "interview",
        })
        if not chat:
            raise HTTPException(status_code=404, detail="Interview chat not found")

    transcript = [
        {"speaker": "Candidate" if item.sender == "user" else "Interviewer", "text": item.text}
        for item in request.messages
        if item.text.strip()
    ]
    prompt = f"""
Evaluate this completed mock interview using only evidence in its transcript. Exclude the
opening greeting, wellbeing, and readiness exchanges from question counts and scoring.
Include every actual interview question, including unanswered questions (leave answer
empty and score 0 for skipped questions). Do not invent candidate claims, scores, skills,
or missed concepts. Give specific, evidence-based feedback, and only include relevant
technical categories. Scores must be integers from 0 to 100. Return only valid JSON
matching this schema:
{json.dumps(InterviewAnalysis.model_json_schema(), ensure_ascii=False)}

Role: {request.role}
Interview duration in seconds: {request.duration_seconds}
Transcript:
{json.dumps(transcript, ensure_ascii=False)}
"""
    response_text = (await run_in_threadpool(get_ai_json_response, prompt)).strip()
    try:
        analysis = InterviewAnalysis.model_validate_json(response_text)
    except ValidationError as exc:
        raise HTTPException(
            status_code=502,
            detail="Interview analysis could not be validated. Please try again.",
        ) from exc

    report_id = str(uuid.uuid4())
    created_at = utc_now()
    report = analysis.model_dump()
    guest_claim_token = secrets.token_urlsafe(32) if not owner_id else None
    guest_claim_expires_at = created_at + GUEST_CLAIM_TTL if guest_claim_token else None
    document = {
        "_id": report_id,
        "owner_id": owner_id,
        "chat_id": request.chat_id,
        "role": request.role.strip(),
        "duration_seconds": request.duration_seconds,
        "created_at": created_at,
        "report": report,
        "claim_status": "unclaimed" if guest_claim_token else None,
    }
    if guest_claim_token:
        document["guest_claim_hash"] = hashlib.sha256(
            guest_claim_token.encode("utf-8"),
        ).hexdigest()
        document["guest_claim_expires_at"] = guest_claim_expires_at

    await interview_results_collection.insert_one(document)

    if guest_claim_token:
        _set_guest_claim_cookie(response, http_request, report_id, guest_claim_token)
        return {
            **guest_report_metadata(document),
            "claim_token": guest_claim_token,
        }

    return {
        **report,
        "id": report_id,
        "chat_id": request.chat_id,
        "role": request.role.strip(),
        "created_at": created_at.isoformat(),
        "duration_seconds": request.duration_seconds,
    }


@router.get("/interviews")
async def list_interviews(
    owner_id: str = Depends(require_authenticated_user),
):
    cursor = interview_results_collection.find({"owner_id": owner_id}).sort("created_at", -1).limit(100)
    return {"interviews": [serialize_report(item) async for item in cursor]}


@router.get("/interviews/{interview_id}/preview")
async def get_guest_interview_preview(
    interview_id: str,
    request: Request,
):
    token = get_guest_claim_token(request, interview_id)
    if not token:
        raise HTTPException(status_code=404, detail="Interview result not found")

    document = await interview_results_collection.find_one({
        "_id": interview_id,
        "owner_id": None,
        "guest_claim_hash": hashlib.sha256(token.encode("utf-8")).hexdigest(),
        "guest_claim_expires_at": {"$gt": utc_now()},
    })
    if not document:
        raise HTTPException(status_code=404, detail="Interview result not found")
    return guest_report_metadata(document)


@router.post("/interviews/{interview_id}/claim")
async def claim_guest_interview(
    interview_id: str,
    request: Request,
    response: Response,
    owner_id: str = Depends(require_authenticated_user),
):
    user_ref = hashlib.sha256(owner_id.encode("utf-8")).hexdigest()[:12]
    existing_owned = await interview_results_collection.find_one({
        "_id": interview_id,
        "owner_id": owner_id,
    })
    if existing_owned:
        _clear_guest_claim_cookie(response, request, interview_id)
        logger.info(
            "Interview claim is already complete report_id=%s user_ref=%s",
            interview_id,
            user_ref,
        )
        return {"claimed": True, "interview_id": interview_id}

    token = get_guest_claim_token(request, interview_id)
    if not token:
        logger.info(
            "Interview claim rejected report_id=%s user_ref=%s reason=credential_missing",
            interview_id,
            user_ref,
        )
        raise HTTPException(
            status_code=401,
            detail={
                "code": "claim_credential_missing",
                "message": "The secure claim credential is missing. Return to the guest result page and sign in again.",
            },
        )

    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    claimed_at = utc_now()
    result = await interview_results_collection.update_one(
        {
            "_id": interview_id,
            "owner_id": None,
            "guest_claim_hash": token_hash,
            "guest_claim_expires_at": {"$gt": claimed_at},
            "$or": [
                {"claim_status": "unclaimed"},
                {"claim_status": {"$exists": False}},
            ],
        },
        {
            "$set": {
                "owner_id": owner_id,
                "claimed_at": claimed_at,
                "claim_status": "claimed",
            },
            "$unset": {
                "guest_claim_hash": "",
                "guest_claim_expires_at": "",
            },
        },
    )
    if result.matched_count:
        _clear_guest_claim_cookie(response, request, interview_id)
        logger.info(
            "Interview claim succeeded report_id=%s user_ref=%s",
            interview_id,
            user_ref,
        )
        return {"claimed": True, "interview_id": interview_id}

    document = await interview_results_collection.find_one({"_id": interview_id})
    if not document:
        reason = "report_not_found"
        status_code = 404
        message = "This interview report was not found."
    elif document.get("owner_id") == owner_id:
        _clear_guest_claim_cookie(response, request, interview_id)
        return {"claimed": True, "interview_id": interview_id}
    elif document.get("owner_id") is not None:
        reason = "report_already_claimed"
        status_code = 409
        message = "This interview report has already been claimed by another account."
    elif document.get("guest_claim_hash") != token_hash:
        reason = "claim_credential_invalid"
        status_code = 404
        message = "The secure claim credential is invalid for this interview report."
    else:
        expires_at = document.get("guest_claim_expires_at")
        if expires_at and expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        if not expires_at or expires_at <= claimed_at:
            reason = "claim_credential_expired"
            status_code = 410
            message = "The secure claim credential has expired."
        else:
            reason = "claim_conflict"
            status_code = 409
            message = "The interview report could not be claimed. Please retry."

    logger.info(
        "Interview claim rejected report_id=%s user_ref=%s credential_present=true reason=%s",
        interview_id,
        user_ref,
        reason,
    )
    raise HTTPException(
        status_code=status_code,
        detail={"code": reason, "message": message},
    )


@router.get("/interviews/{interview_id}")
async def get_interview(
    interview_id: str,
    owner_id: str = Depends(require_authenticated_user),
):
    document = await interview_results_collection.find_one({
        "_id": interview_id,
        "owner_id": owner_id,
    })
    if not document:
        raise HTTPException(status_code=404, detail="Interview result not found")
    return serialize_report(document)
