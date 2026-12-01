
import os
import time
from pathlib import Path
from collections.abc import Iterator

from dotenv import load_dotenv
from google import genai
from google.genai import types
from google.genai.errors import APIError

from app.attachment_service import ProcessedAttachment


BACKEND_DIR = Path(__file__).resolve().parents[1]
load_dotenv(BACKEND_DIR / ".env")

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")

if not GEMINI_API_KEY:
    raise RuntimeError(
        "GEMINI_API_KEY missing. Add it to backend/.env"
    )

client = genai.Client(api_key=GEMINI_API_KEY)

MODEL_NAME = "gemini-3.5-flash-lite"
MAX_RETRIES = 3


def _build_contents(
    message: str,
    attachments: list[ProcessedAttachment] | None,
):
    inline_parts = [
        types.Part.from_bytes(data=attachment.data, mime_type=attachment.mime_type)
        for attachment in attachments or []
        if attachment.needs_inline_data
    ]
    return [*inline_parts, message] if inline_parts else message


def get_ai_response(
    message: str,
    attachments: list[ProcessedAttachment] | None = None,
) -> str:
    for attempt in range(MAX_RETRIES):
        try:
            start_time = time.time()

            response = client.models.generate_content(
                model=MODEL_NAME,
                contents=_build_contents(message, attachments),
            )

            elapsed = time.time() - start_time
            print(
                "[Performance] Gemini API response time: "
                f"{elapsed:.4f}s"
            )

            return response.text or ""

        except APIError as exc:
            if exc.code == 429 and attempt < MAX_RETRIES - 1:
                time.sleep((2 ** attempt) * 0.5)
                continue
            raise

    return ""


def get_ai_json_response(message: str) -> str:
    for attempt in range(MAX_RETRIES):
        try:
            response = client.models.generate_content(
                model=MODEL_NAME,
                contents=message,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                ),
            )
            return response.text or ""
        except APIError as exc:
            if exc.code == 429 and attempt < MAX_RETRIES - 1:
                time.sleep((2 ** attempt) * 0.5)
                continue
            raise

    return ""


def stream_ai_response(
    message: str,
    attachments: list[ProcessedAttachment] | None = None,
) -> Iterator[str]:
    for attempt in range(MAX_RETRIES):
        try:
            response_stream = client.models.generate_content_stream(
                model=MODEL_NAME,
                contents=_build_contents(message, attachments),
            )

            for chunk in response_stream:
                if chunk.text:
                    yield chunk.text

            return

        except APIError as exc:
            if exc.code == 429 and attempt < MAX_RETRIES - 1:
                time.sleep((2 ** attempt) * 0.5)
                continue
            raise
