import asyncio
import hashlib
import json
import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).resolve().parent))

import app.chat as chat
import app.interview as interview
from app.main import app


def sample_analysis():
    return {
        "overall_score": 78,
        "rating": "Good",
        "strengths": ["Structured explanation"],
        "areas_to_improve": ["Add more implementation detail"],
        "technical_scores": [{
            "category": "Backend design",
            "score": 78,
            "evidence": "Explained request validation.",
        }],
        "communication": {
            "clarity": 75,
            "conciseness": 74,
            "confidence": 72,
            "explanation_quality": 78,
            "professional_communication": 80,
        },
        "question_analysis": [{
            "question": "How would you design an API?",
            "answer": "I would define the resource and validation.",
            "score": 78,
            "strengths": ["Clear structure"],
            "improvements": ["Discuss error handling"],
            "suggested_answer": "Start with resource boundaries and validation.",
            "missed_concepts": ["Idempotency"],
        }],
        "summary": "Evidence-based assessment.",
        "hiring_readiness": "Continue practicing.",
        "next_steps": ["Practice API design"],
    }


class InterviewReportAccessTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.payload = {
            "chat_id": "interview-owned-by-user-a",
            "role": "Backend Engineer",
            "duration_seconds": 600,
            "messages": [
                {"sender": "ai", "text": "Are you ready to begin?"},
                {"sender": "user", "text": "Yes"},
            ],
        }

    def test_guest_claim_expiry_index_is_created(self):
        with (
            patch.object(
                interview.interview_results_collection,
                "create_index",
                new_callable=AsyncMock,
            ) as create_index,
            TestClient(app),
        ):
            pass

        create_index.assert_awaited_once_with(
            "guest_claim_expires_at",
            expireAfterSeconds=0,
            name="guest_interview_claim_expiry_ttl",
        )

    def test_guest_analysis_persists_private_report_and_returns_locked_metadata(self):
        private_fields = {
            "overall_score",
            "rating",
            "strengths",
            "areas_to_improve",
            "technical_scores",
            "communication",
            "question_analysis",
            "summary",
            "hiring_readiness",
            "next_steps",
        }
        inserted = {}
        with (
            patch.object(interview, "get_current_user_id", return_value=None),
            patch.object(
                interview,
                "get_ai_json_response",
                return_value=json.dumps(sample_analysis()),
            ) as generate_analysis,
            patch.object(
                interview.interview_results_collection,
                "insert_one",
                new_callable=AsyncMock,
                side_effect=lambda document: inserted.update(document),
            ) as save_report,
        ):
            response = self.client.post("/api/interviews/analyze", json=self.payload)

        self.assertEqual(response.status_code, 200)
        result = response.json()
        self.assertTrue(result["locked"])
        self.assertTrue({"id", "chat_id", "role", "created_at", "duration_seconds"} <= result.keys())
        self.assertFalse(private_fields & result.keys())
        generate_analysis.assert_called_once()
        save_report.assert_awaited_once()
        self.assertIsNone(inserted["owner_id"])
        self.assertTrue(private_fields <= inserted["report"].keys())
        self.assertEqual(len(inserted["guest_claim_hash"]), 64)
        self.assertEqual(
            inserted["guest_claim_hash"],
            hashlib.sha256(result["claim_token"].encode()).hexdigest(),
        )
        self.assertNotIn("overall_score", response.text)
        self.assertNotIn("question_analysis", response.text)
        self.assertIn("httponly", response.headers["set-cookie"].lower())
        self.assertNotIn("Secure", response.headers["set-cookie"])

    def test_guest_preview_requires_the_report_bound_cookie(self):
        test_client = TestClient(app)
        document = {
            "_id": "guest-report-id",
            "owner_id": None,
            "chat_id": self.payload["chat_id"],
            "role": self.payload["role"],
            "duration_seconds": 600,
            "created_at": interview.utc_now(),
            "report": sample_analysis(),
            "guest_claim_hash": hashlib.sha256(b"valid-token").hexdigest(),
            "guest_claim_expires_at": interview.utc_now() + interview.GUEST_CLAIM_TTL,
        }
        cookie_name = interview.guest_claim_cookie_name(document["_id"])
        with patch.object(
            interview.interview_results_collection,
            "find_one",
            new_callable=AsyncMock,
            return_value=document,
        ):
            self.assertEqual(
                test_client.get(f"/api/interviews/{document['_id']}/preview").status_code,
                404,
            )
            test_client.cookies.set(
                cookie_name,
                "valid-token",
                path=f"/api/interviews/{document['_id']}",
            )
            response = test_client.get(f"/api/interviews/{document['_id']}/preview")

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.json()["locked"])
        self.assertFalse({"overall_score", "question_analysis", "summary"} & response.json().keys())

    def test_report_claim_is_atomic_and_does_not_create_a_duplicate(self):
        report_id = "guest-report-id"
        token = "valid-token"
        client = TestClient(app)
        with (
            patch.object(chat, "get_current_user_id", return_value="user-a"),
            patch.object(
                interview.interview_results_collection,
                "update_one",
                new_callable=AsyncMock,
                return_value=SimpleNamespace(matched_count=1),
            ) as claim_report,
            patch.object(
                interview.interview_results_collection,
                "insert_one",
                new_callable=AsyncMock,
            ) as insert_report,
            patch.object(
                interview.interview_results_collection,
                "find_one",
                new_callable=AsyncMock,
                return_value={
                    "_id": report_id,
                    "owner_id": "user-a",
                    "chat_id": self.payload["chat_id"],
                    "role": self.payload["role"],
                    "duration_seconds": 600,
                    "created_at": interview.utc_now(),
                    "report": sample_analysis(),
                },
            ) as find_claimed_report,
        ):
            response = client.post(
                f"/api/interviews/{report_id}/claim",
                headers={"X-Interview-Claim-Token": token},
            )
            full_report = client.get(f"/api/interviews/{report_id}")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"claimed": True, "interview_id": report_id})
        self.assertEqual(full_report.status_code, 200)
        self.assertEqual(full_report.json()["overall_score"], 78)
        self.assertIn("question_analysis", full_report.json())
        claim_call = claim_report.await_args
        assert claim_call is not None
        query = claim_call.args[0]
        self.assertEqual(query["_id"], report_id)
        self.assertIsNone(query["owner_id"])
        self.assertEqual(query["guest_claim_hash"], hashlib.sha256(token.encode()).hexdigest())
        self.assertIn("guest_claim_expires_at", query)
        insert_report.assert_not_awaited()
        find_claimed_call = find_claimed_report.await_args
        assert find_claimed_call is not None
        self.assertEqual(find_claimed_call.args[0]["owner_id"], "user-a")

    def test_claim_denies_other_accounts_and_allows_idempotent_owner_retry(self):
        report_id = "guest-report-id"
        client = TestClient(app)
        with (
            patch.object(chat, "get_current_user_id", return_value="user-b"),
            patch.object(
                interview.interview_results_collection,
                "update_one",
                new_callable=AsyncMock,
                return_value=SimpleNamespace(matched_count=0),
            ),
            patch.object(
                interview.interview_results_collection,
                "find_one",
                new_callable=AsyncMock,
                return_value=None,
            ),
        ):
            denied = client.post(f"/api/interviews/{report_id}/claim")
        self.assertEqual(denied.status_code, 404)

        with (
            patch.object(chat, "get_current_user_id", return_value="user-a"),
            patch.object(
                interview.interview_results_collection,
                "update_one",
                new_callable=AsyncMock,
                return_value=SimpleNamespace(matched_count=0),
            ),
            patch.object(
                interview.interview_results_collection,
                "find_one",
                new_callable=AsyncMock,
                return_value={"_id": report_id, "owner_id": "user-a"},
            ) as find_owned,
        ):
            retry = client.post(f"/api/interviews/{report_id}/claim")
        self.assertEqual(retry.status_code, 200)
        self.assertEqual(retry.json()["interview_id"], report_id)
        find_owned_call = find_owned.await_args
        assert find_owned_call is not None
        self.assertEqual(find_owned_call.args[0]["owner_id"], "user-a")

    def test_authenticated_user_gets_report_only_for_owned_interview(self):
        analysis = {
            "overall_score": 78,
            "rating": "Good",
            "communication": {
                "clarity": 75,
                "conciseness": 74,
                "confidence": 72,
                "explanation_quality": 78,
                "professional_communication": 80,
            },
            "summary": "Evidence-based assessment.",
            "hiring_readiness": "Continue practicing.",
        }
        with (
            patch.object(interview, "get_current_user_id", return_value="user-a"),
            patch.object(
                interview.chats_collection,
                "find_one",
                new_callable=AsyncMock,
                return_value={
                    "_id": self.payload["chat_id"],
                    "owner_id": "user-a",
                    "mode": "interview",
                },
            ) as find_chat,
            patch.object(
                interview,
                "get_ai_json_response",
                return_value=json.dumps(analysis),
            ),
            patch.object(
                interview.interview_results_collection,
                "insert_one",
                new_callable=AsyncMock,
            ) as save_report,
        ):
            response = self.client.post("/api/interviews/analyze", json=self.payload)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["overall_score"], 78)
        find_chat_call = find_chat.await_args
        assert find_chat_call is not None
        self.assertEqual(find_chat_call.args[0]["owner_id"], "user-a")
        save_report.assert_awaited_once()

    def test_other_users_interview_and_guest_history_are_denied(self):
        with (
            patch.object(interview, "get_current_user_id", return_value="user-b"),
            patch.object(
                interview.chats_collection,
                "find_one",
                new_callable=AsyncMock,
                return_value=None,
            ),
            patch.object(interview, "get_ai_json_response") as generate_analysis,
        ):
            response = self.client.post("/api/interviews/analyze", json=self.payload)

        self.assertEqual(response.status_code, 404)
        generate_analysis.assert_not_called()

        with patch.object(chat, "get_current_user_id", return_value=None):
            self.assertEqual(self.client.get("/api/interviews").status_code, 401)
            self.assertEqual(
                self.client.post("/api/interviews/private-result/claim").status_code,
                401,
            )
            self.assertEqual(
                self.client.get("/api/interviews/private-result").status_code,
                401,
            )

        with (
            patch.object(chat, "get_current_user_id", return_value="user-b"),
            patch.object(
                interview.interview_results_collection,
                "find_one",
                new_callable=AsyncMock,
                return_value=None,
            ) as find_report,
        ):
            response = self.client.get("/api/interviews/private-result")

        self.assertEqual(response.status_code, 404)
        find_report_call = find_report.await_args
        assert find_report_call is not None
        self.assertEqual(find_report_call.args[0]["owner_id"], "user-b")

    def test_interview_opening_prompt_excludes_unrelated_small_talk(self):
        context = asyncio.run(
            chat.build_context(
                None,
                "guest-interview",
                "Start a technical interview for an entry-level candidate applying for Backend Engineer.",
                mode="interview",
            )
        )

        self.assertIn("Never ask how they are", context)
        self.assertIn("ask exactly one interview question per turn", context)
        self.assertNotIn("one casual question about how the candidate is doing", context)


if __name__ == "__main__":
    unittest.main()
