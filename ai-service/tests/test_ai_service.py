from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import settings
from app.main import app
from app.schemas.contracts import (
    EmployeeSkillVector,
    GeneratePlanResponse,
    ResourceCatalogItem,
    ResourceRecommendationRequest,
    SkillGapInput,
)
from app.services.gemini_client import _get_client, recommend_resources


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
