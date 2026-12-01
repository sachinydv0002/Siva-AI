
import os
import logging
from pathlib import Path

import httpx
from dotenv import load_dotenv
from fastapi import HTTPException, Request
from clerk_backend_api import Clerk
from clerk_backend_api.security.types import AuthenticateRequestOptions

BACKEND_DIR = Path(__file__).resolve().parents[1]
load_dotenv(BACKEND_DIR / ".env")

logger = logging.getLogger(__name__)
CLERK_SECRET_KEY = os.getenv("CLERK_SECRET_KEY")
DEFAULT_CLERK_AUTHORIZED_PARTIES = (
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "https://siva-ai-one.vercel.app",
)
configured_parties = os.getenv("CLERK_AUTHORIZED_PARTIES")
if configured_parties:
    CLERK_AUTHORIZED_PARTIES = tuple(
        party.strip()
        for party in configured_parties.split(",")
        if party.strip()
    )
else:
    configured_party = os.getenv("CLERK_AUTHORIZED_PARTY")
    CLERK_AUTHORIZED_PARTIES = tuple(dict.fromkeys((
        *((configured_party.strip(),) if configured_party and configured_party.strip() else ()),
        *DEFAULT_CLERK_AUTHORIZED_PARTIES,
    )))


def get_clerk_client():
    if not CLERK_SECRET_KEY:
        raise RuntimeError(
            "CLERK_SECRET_KEY is missing from backend/.env"
        )

    return Clerk(bearer_auth=CLERK_SECRET_KEY)


def get_current_user_id(request: Request) -> str | None:
    authorization = request.headers.get("authorization")

    # Requests without a token are guest requests.
    if not authorization:
        return None

    if not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=401,
            detail="Invalid authorization header",
        )

    try:
        clerk_request = httpx.Request(
            method=request.method,
            url=str(request.url),
            headers=dict(request.headers),
        )

        clerk = get_clerk_client()

        auth_state = clerk.authenticate_request(
            clerk_request,
            AuthenticateRequestOptions(
                authorized_parties=list(CLERK_AUTHORIZED_PARTIES),
            ),
        )

        if not auth_state.is_signed_in:
            logger.warning(
                "Clerk session rejected for request origin=%s",
                request.headers.get("origin", "unknown"),
            )
            raise HTTPException(
                status_code=401,
                detail="Invalid or expired Clerk session",
            )

        payload = auth_state.payload or {}
        user_id = payload.get("sub")

        if not user_id:
            raise HTTPException(
                status_code=401,
                detail="Clerk user ID not found",
            )

        return user_id

    except HTTPException:
        raise
    except Exception as exc:
        logger.warning(
            "Clerk verification failed for request origin=%s error_type=%s",
            request.headers.get("origin", "unknown"),
            type(exc).__name__,
        )
        raise HTTPException(
            status_code=401,
            detail=f"Unable to verify Clerk session ({type(exc).__name__})",
        ) from exc
