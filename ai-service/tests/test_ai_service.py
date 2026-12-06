from unittest.mock import Mock, patch

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import settings
from app.main import app
from app.schemas.contracts import (
    EmployeeSkillVector,
    GeneratedAssessmentQuestion,
    GenerateAssessmentQuestionsRequest,
    GenerateAssessmentQuestionsResponse,
    GeneratePlanResponse,
    ResourceCatalogItem,
    ResourceRecommendationRequest,
    SkillGapInput,
)
from app.services.gemini_client import (
    GeminiInvalidResponseError,
    GeminiRateLimitError,
    _get_client,
    _generate_content,
    generate_assessment_questions,
    recommend_resources,
)


client = TestClient(app)


def test_internal_endpoints_reject_requests_when_no_key_is_configured(monkeypatch):
    monkeypatch.setattr(settings, "internal_service_key", "")

    response = client.post(
        "/ai/v1/analysis/skill-clusters",
        json={"skillNames": ["Python"], "employees": []},
    )

    assert response.status_code == 401


def test_internal_endpoints_accept_the_configured_key(monkeypatch):
    monkeypatch.setattr(settings, "internal_service_key", "test-service-key")

    response = client.post(
        "/ai/v1/analysis/skill-clusters",
        headers={"X-Internal-Service-Key": "test-service-key"},
        json={"skillNames": ["Python"], "employees": []},
    )

    assert response.status_code == 200
    assert response.json()["sampleCount"] == 0


def test_health_endpoint_does_not_require_internal_authentication():
    response = client.get("/ai/v1/health")

    assert response.status_code == 200
    assert response.json()["status"] == "Healthy"


def test_gemini_backed_chat_reports_unavailable_without_api_key(monkeypatch):
    monkeypatch.setattr(settings, "internal_service_key", "test-service-key")
    monkeypatch.setattr(settings, "gemini_api_key", "")

    response = client.post(
        "/ai/v1/assistant/chat",
        headers={"X-Internal-Service-Key": "test-service-key"},
        json={
            "mode": "Ask a Question",
            "userMessage": "How can I improve?",
            "employeeName": "Test Employee",
            "targetRoleTitle": "Engineer",
            "skillGaps": [],
            "history": [],
        },
    )

    assert response.status_code == 503
    assert "GEMINI_API_KEY is not configured" in response.json()["detail"]


def test_gemini_client_uses_configured_timeout_and_retry_limits(monkeypatch):
    monkeypatch.setattr(settings, "gemini_api_key", "test-api-key")

    with patch("app.services.gemini_client.genai.Client") as client_factory:
        _get_client()

    options = client_factory.call_args.kwargs["http_options"]
    assert options.timeout == settings.gemini_timeout_ms
    assert options.retry_options.attempts == settings.gemini_retry_attempts


def test_gemini_provider_timeout_is_reported_as_a_retryable_service_error():
    provider = Mock()
    provider.models.generate_content.side_effect = httpx.ReadTimeout("timeout")

    with pytest.raises(RuntimeError, match="timed out"):
        _generate_content(provider, "prompt", None)


@pytest.mark.parametrize("difficulty", ["Easy", "Medium", "Hard"])
def test_assessment_generation_uses_selected_skill_difficulty_and_count(monkeypatch, difficulty):
    monkeypatch.setattr(settings, "gemini_api_key", "test-api-key")
    request = GenerateAssessmentQuestionsRequest(
        skillName="Python",
        difficulty=difficulty,
        numberOfQuestions=5,
    )
    generated = GenerateAssessmentQuestionsResponse(
        questions=[
            GeneratedAssessmentQuestion(
                prompt=f"Python question {index}",
                options=["First", "Second", "Third", "Fourth"],
                correctOptionIndex=2,
            )
            for index in range(5)
        ]
    )

    with patch("app.services.gemini_client._get_client"), patch(
        "app.services.gemini_client._generate_content"
    ) as generate_content:
        generate_content.return_value = type("Response", (), {"text": generated.model_dump_json()})()
        result = generate_assessment_questions(request)

    assert len(result.questions) == 5
    assert generate_content.call_args.args[1].find("Python") >= 0
    assert difficulty in generate_content.call_args.args[1]


def test_assessment_generation_rejects_incomplete_gemini_response(monkeypatch):
    monkeypatch.setattr(settings, "gemini_api_key", "test-api-key")
    request = GenerateAssessmentQuestionsRequest(
        skillName="Python",
        difficulty="Easy",
        numberOfQuestions=5,
    )
    incomplete = GenerateAssessmentQuestionsResponse(
        questions=[
            GeneratedAssessmentQuestion(
                prompt="Only one",
                options=["First", "Second", "Third", "Fourth"],
                correctOptionIndex=0,
            )
        ]
    )

    with patch("app.services.gemini_client._get_client"), patch(
        "app.services.gemini_client._generate_content",
        return_value=type("Response", (), {"text": incomplete.model_dump_json()})(),
    ):
        with pytest.raises(RuntimeError, match="incomplete question batch"):
            generate_assessment_questions(request)


def test_generated_assessment_question_rejects_duplicate_or_invalid_options():
    with pytest.raises(ValidationError):
        GeneratedAssessmentQuestion(
            prompt="Choose one",
            options=["Same", "Same", "Third", "Fourth"],
            correctOptionIndex=0,
        )
    with pytest.raises(ValidationError):
        GeneratedAssessmentQuestion(
            prompt="Choose one",
            options=["First", "Second", "Third", "Fourth"],
            correctOptionIndex=4,
        )


def test_assessment_generation_endpoint_requires_internal_auth_and_returns_generated_batch(monkeypatch):
    monkeypatch.setattr(settings, "internal_service_key", "test-service-key")
    generated = GenerateAssessmentQuestionsResponse(
        questions=[
            GeneratedAssessmentQuestion(
                prompt=f"Python question {index}",
                options=["First", "Second", "Third", "Fourth"],
                correctOptionIndex=1,
            )
            for index in range(5)
        ]
    )
    monkeypatch.setattr("app.main.generate_assessment_questions", lambda _: generated)
    payload = {"skillName": "Python", "difficulty": "Medium", "numberOfQuestions": 5}

    unauthorized = client.post("/ai/v1/assessments/questions/generate", json=payload)
    authorized = client.post(
        "/ai/v1/assessments/questions/generate",
        headers={"X-Internal-Service-Key": "test-service-key"},
        json=payload,
    )

    assert unauthorized.status_code == 401
    assert authorized.status_code == 200
    assert len(authorized.json()["questions"]) == 5


def test_assessment_generation_endpoint_surfaces_gemini_rate_limits(monkeypatch):
    monkeypatch.setattr(settings, "internal_service_key", "test-service-key")

    def raise_rate_limit(_):
        raise GeminiRateLimitError("Gemini rate limit reached. Try again shortly.")

    monkeypatch.setattr("app.main.generate_assessment_questions", raise_rate_limit)
    response = client.post(
        "/ai/v1/assessments/questions/generate",
        headers={"X-Internal-Service-Key": "test-service-key"},
        json={"skillName": "Python", "difficulty": "Medium", "numberOfQuestions": 5},
    )

    assert response.status_code == 429
    assert "rate limit" in response.json()["detail"].lower()


def test_assessment_generation_endpoint_surfaces_invalid_gemini_responses(monkeypatch):
    monkeypatch.setattr(settings, "internal_service_key", "test-service-key")

    def raise_invalid_response(_):
        raise GeminiInvalidResponseError("Gemini returned an incomplete question batch. Please generate again.")

    monkeypatch.setattr("app.main.generate_assessment_questions", raise_invalid_response)
    response = client.post(
        "/ai/v1/assessments/questions/generate",
        headers={"X-Internal-Service-Key": "test-service-key"},
        json={"skillName": "Python", "difficulty": "Medium", "numberOfQuestions": 5},
    )

    assert response.status_code == 502
    assert "incomplete" in response.json()["detail"].lower()


@pytest.mark.parametrize(
    ("error_type", "expected_status"),
    [(GeminiRateLimitError, 429), (GeminiInvalidResponseError, 502), (RuntimeError, 503)],
)
def test_learning_plan_endpoint_reports_gemini_failures(monkeypatch, error_type, expected_status):
    monkeypatch.setattr(settings, "internal_service_key", "test-service-key")

    def raise_error(_):
        raise error_type("Test AI service failure.")

    monkeypatch.setattr("app.main.generate_learning_plan", raise_error)
    response = client.post(
        "/ai/v1/learning-plans/generate",
        headers={"X-Internal-Service-Key": "test-service-key"},
        json={
            "employeeName": "Test Employee",
            "targetRoleTitle": "Engineer",
            "skillGaps": [],
            "availableSkills": ["Python"],
        },
    )

    assert response.status_code == expected_status
    assert response.json()["detail"] == "Test AI service failure."


@pytest.mark.parametrize(
    ("error_type", "expected_status"),
    [(GeminiRateLimitError, 429), (GeminiInvalidResponseError, 502)],
)
def test_resource_recommendation_endpoint_reports_gemini_failures(monkeypatch, error_type, expected_status):
    monkeypatch.setattr(settings, "internal_service_key", "test-service-key")

    def raise_error(_):
        raise error_type("Test AI service failure.")

    monkeypatch.setattr("app.main.recommend_resources", raise_error)
    response = client.post(
        "/ai/v1/recommendations/resources",
        headers={"X-Internal-Service-Key": "test-service-key"},
        json={"targetRoleTitle": "Engineer", "skillGaps": [], "catalog": []},
    )

    assert response.status_code == expected_status
    assert response.json()["detail"] == "Test AI service failure."


def test_resource_recommendations_use_gap_aligned_fallback_without_gemini(monkeypatch):
    monkeypatch.setattr(settings, "gemini_api_key", "")
    request = ResourceRecommendationRequest(
        targetRoleTitle="Software Engineer",
        skillGaps=[
            SkillGapInput(
                skillName="Python",
                currentLevel=2,
                requiredLevel=4,
                gapLevel=2,
            )
        ],
        catalog=[
            ResourceCatalogItem(
                id="python-course",
                title="Python Fundamentals",
                skillName="Python",
                resourceType="Course",
                difficulty="Beginner",
            ),
            ResourceCatalogItem(
                id="sql-course",
                title="SQL Essentials",
                skillName="SQL",
                resourceType="Course",
                difficulty="Beginner",
            ),
        ],
    )

    response = recommend_resources(request)

    assert [item.id for item in response.recommendations] == ["python-course"]


def test_generated_plan_schema_requires_four_to_five_modules():
    with pytest.raises(ValidationError):
        GeneratePlanResponse.model_validate(
            {
                "planTitle": "A learning plan",
                "estimatedWeeks": 2,
                "goalLabel": "Role readiness",
                "modules": [],
            }
        )


def test_skill_gap_vectors_reject_out_of_range_scores():
    with pytest.raises(ValidationError):
        EmployeeSkillVector(
            employeeId="employee-1",
            employeeName="Test Employee",
            gapScores={"Python": 5.1},
        )
