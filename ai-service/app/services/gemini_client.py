from typing import List, TypeVar
from google import genai
from google.genai.errors import APIError
from google.genai import types
import httpx
from pydantic import BaseModel, ValidationError

from app.core.config import settings
from app.schemas.contracts import (
    ChatReply,
    ChatRequest,
    GenerateAssessmentQuestionsRequest,
    GenerateAssessmentQuestionsResponse,
    GeneratePlanRequest,
    GeneratePlanResponse,
    RankedResource,
    ResourceRecommendationRequest,
    ResourceRecommendationResponse,
)


ResponseModel = TypeVar("ResponseModel", bound=BaseModel)


class GeminiRateLimitError(RuntimeError):
    pass


class GeminiInvalidResponseError(RuntimeError):
    pass


def _parse_response(response: object, response_model: type[ResponseModel]) -> ResponseModel:
    response_text = getattr(response, "text", None)
    if not response_text:
        raise GeminiInvalidResponseError("Gemini returned an empty structured response.")

    try:
        return response_model.model_validate_json(response_text)
    except ValidationError as exc:
        raise GeminiInvalidResponseError(
            "Gemini returned a response that did not match the required schema."
        ) from exc


def _get_client() -> genai.Client:
    if not settings.gemini_api_key or settings.gemini_api_key == "YOUR_GEMINI_API_KEY":
        raise RuntimeError("GEMINI_API_KEY is not configured in ai-service/.env.")
    return genai.Client(
        api_key=settings.gemini_api_key,
        http_options=types.HttpOptions(
            timeout=settings.gemini_timeout_ms,
            retry_options=types.HttpRetryOptions(attempts=settings.gemini_retry_attempts),
        ),
    )


def _generate_content(
    client: genai.Client,
    prompt: str,
    config: types.GenerateContentConfig,
) -> types.GenerateContentResponse:
    try:
        return client.models.generate_content(
            model=settings.gemini_model,
            contents=prompt,
            config=config,
        )
    except APIError as exc:
        if getattr(exc, "code", None) == 429:
            raise GeminiRateLimitError("Gemini rate limit reached. Try again shortly.") from exc
        raise RuntimeError(
            "Gemini request failed. Check the configured model, API key, quota, and connectivity."
        ) from exc
    except httpx.TimeoutException as exc:
        raise RuntimeError("Gemini request timed out. Please try again.") from exc
    except httpx.RequestError as exc:
        raise RuntimeError("Gemini request failed because the AI service could not reach its provider.") from exc


def generate_learning_plan(request: GeneratePlanRequest) -> GeneratePlanResponse:
    client = _get_client()

    gaps_text = "\n".join(
        f"- {g.skillName}: current {g.currentLevel}/5, target {g.requiredLevel}/5 (gap {g.gapLevel})"
        for g in request.skillGaps
    ) or "- Baseline assessment pending; build foundational modules for the target role."

    prompt = f"""
You are a senior engineering learning architect for SkillBridge AI.
Design a focused, realistic, personalized learning plan for employee "{request.employeeName}" targeting the role "{request.targetRoleTitle}".

Current Skill Gaps:
{gaps_text}

Allowed Skill Names (every module's skillName MUST match one of these exact strings):
{", ".join(request.availableSkills)}

Requirements:
1. Return 4 to 5 sequential modules ordered from highest skill gap to lowest.
2. Each module must have a clear actionable title, concise practical description, exact skillName from the allowed list, and realistic estimatedHours (between 1.5 and 8.0).
3. Do not invent fake percentages or claim guaranteed job outcomes.
""".strip()

    response = _generate_content(
        client,
        prompt,
        types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=GeneratePlanResponse,
            temperature=0.3,
        ),
    )

    result = _parse_response(response, GeneratePlanResponse)
    allowed_skills = set(request.availableSkills)
    if any(module.skillName not in allowed_skills for module in result.modules):
        raise GeminiInvalidResponseError("Gemini returned a learning plan with an unsupported skill.")
    return result


def generate_assessment_questions(
    request: GenerateAssessmentQuestionsRequest,
) -> GenerateAssessmentQuestionsResponse:
    client = _get_client()
    difficulty_guidance = {
        "Easy": "test foundational recognition and straightforward application",
        "Medium": "test practical application and understanding across common scenarios",
        "Hard": "test nuanced analysis, edge cases, and advanced application",
    }[request.difficulty]
    prompt = f"""
You are generating assessment questions for SkillBridge AI.
Generate exactly {request.numberOfQuestions} original multiple-choice questions about the skill "{request.skillName}".
Difficulty: {request.difficulty}. {difficulty_guidance}.

Requirements:
1. Every question must directly test the selected skill and match the requested difficulty.
2. Each question must have exactly four distinct, plausible answer options.
3. Set correctOptionIndex to the zero-based index of exactly one unambiguous correct answer.
4. Questions in this batch must be distinct. Do not include explanations or markdown.
5. Return JSON matching the GenerateAssessmentQuestionsResponse schema only.
""".strip()
    response = _generate_content(
        client,
        prompt,
        types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=GenerateAssessmentQuestionsResponse,
            temperature=0.4,
        ),
    )
    result = _parse_response(response, GenerateAssessmentQuestionsResponse)
    if len(result.questions) != request.numberOfQuestions:
        raise GeminiInvalidResponseError(
            "Gemini returned an incomplete question batch. Please generate again."
        )
    return result


def assistant_chat(request: ChatRequest) -> ChatReply:
    client = _get_client()

    mode_guidance = {
        "Ask a Question": "Answer concisely and clearly with practical engineering examples.",
        "Coding Help": "Provide production-ready code guidance and optionally populate codeSnippet with clean runnable code.",
        "Explain Concept": "Break the concept down step-by-step from intuition to real-world usage.",
        "My Mistakes": "Analyze common pitfalls and assessment mistakes related to the employee's highest gaps and explain how to fix them.",
        "Practice Exercise": "Give a concrete hands-on mini-exercise with acceptance criteria and optional starter snippet in codeSnippet.",
    }.get(request.mode, "Provide clear, accurate technical coaching.")

    gaps_summary = ", ".join(
        f"{g.skillName} (current {g.currentLevel}/{g.requiredLevel})"
        for g in request.skillGaps
        if g.gapLevel > 0
    ) or "No major gaps detected"

    history_text = "\n".join(f"{t.sender}: {t.content}" for t in request.history[-6:])

    prompt = f"""
You are the SkillBridge AI Learning Assistant.
Mode: {request.mode}
Mode Instruction: {mode_guidance}
Employee: {request.employeeName}
Target Role: {request.targetRoleTitle}
Active Skill Gaps: {gaps_summary}

Recent Conversation:
{history_text}

User Message:
{request.userMessage}

Respond in JSON matching the ChatReply schema. Put clean code ONLY in `codeSnippet` when relevant, or null otherwise.
""".strip()

    response = _generate_content(
        client,
        prompt,
        types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=ChatReply,
            temperature=0.4,
        ),
    )

    return _parse_response(response, ChatReply)


def recommend_resources(request: ResourceRecommendationRequest) -> ResourceRecommendationResponse:
    gap_map = {g.skillName.lower(): g.gapLevel for g in request.skillGaps if g.gapLevel > 0}

    # If GEMINI_API_KEY is configured, rank with Gemini; otherwise rank deterministically by gap alignment
    if not settings.gemini_api_key or settings.gemini_api_key == "YOUR_GEMINI_API_KEY":
        ranked: List[RankedResource] = []
        for item in request.catalog:
            gap_val = gap_map.get(item.skillName.lower(), 0)
            if gap_val > 0:
                ranked.append(
                    RankedResource(
                        id=item.id,
                        reason=f"Targets your {gap_val}-level gap in {item.skillName} for {request.targetRoleTitle}.",
                    )
                )
        return ResourceRecommendationResponse(recommendations=ranked[:5])
    client = _get_client()
    catalog_summary = "\n".join(
        f"- id={c.id} | title={c.title} | skill={c.skillName} | type={c.resourceType} | difficulty={c.difficulty}"
        for c in request.catalog[:25]
    )
    gaps_summary = "\n".join(
        f"- {g.skillName}: gap {g.gapLevel} (current {g.currentLevel}/5 vs target {g.requiredLevel}/5)"
        for g in request.skillGaps
        if g.gapLevel > 0
    )

    prompt = f"""
Rank up to 5 resources from the catalog that best help close the employee's skill gaps for "{request.targetRoleTitle}".
Only return IDs that appear verbatim in the catalog below, with a 1-sentence reason referencing the matching skill gap.

Skill Gaps:
{gaps_summary}

Catalog:
{catalog_summary}
""".strip()

    response = _generate_content(
        client,
        prompt,
        types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=ResourceRecommendationResponse,
            temperature=0.2,
        ),
    )

    result = _parse_response(response, ResourceRecommendationResponse)
    allowed_ids = {item.id for item in request.catalog}
    if any(item.id not in allowed_ids for item in result.recommendations):
        raise GeminiInvalidResponseError("Gemini returned a recommendation outside the supplied catalog.")
    return result
