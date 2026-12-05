from math import isfinite
from typing import Dict, List, Literal, Optional
from pydantic import BaseModel, Field, field_validator


class EmployeeSkillVector(BaseModel):
    employeeId: str = Field(min_length=1, max_length=100)
    employeeName: str = Field(min_length=1, max_length=200)
    gapScores: Dict[str, float]

    @field_validator("gapScores")
    @classmethod
    def validate_gap_scores(cls, scores: Dict[str, float]) -> Dict[str, float]:
        if any(
            not skill_name.strip() or not isfinite(score) or score < 0 or score > 5
            for skill_name, score in scores.items()
        ):
            raise ValueError("Skill gap scores must use named skills and values from 0 to 5.")
        return scores


class ClusterAnalysisRequest(BaseModel):
    skillNames: List[str] = Field(min_length=1, max_length=100)
    employees: List[EmployeeSkillVector] = Field(max_length=5000)

    @field_validator("skillNames")
    @classmethod
    def validate_skill_names(cls, skill_names: List[str]) -> List[str]:
        if any(not skill_name.strip() for skill_name in skill_names):
            raise ValueError("Skill names cannot be blank.")
        return skill_names

    @field_validator("skillNames")
    @classmethod
    def validate_unique_skill_names(cls, skill_names: List[str]) -> List[str]:
        normalized = [name.strip().casefold() for name in skill_names]

        if len(normalized) != len(set(normalized)):
            raise ValueError("Skill names must be unique.")

        return skill_names


class ClusterResult(BaseModel):
    clusterLabel: str
    employeeCount: int
    focusSkills: List[str]


class ClusterAnalysisResponse(BaseModel):
    methodology: str
    sampleCount: int
    clusters: List[ClusterResult]


class SkillGapInput(BaseModel):
    skillName: str = Field(min_length=1, max_length=100)
    currentLevel: int = Field(ge=0, le=5)
    requiredLevel: int = Field(ge=1, le=5)
    gapLevel: int = Field(ge=0, le=5)


class GeneratePlanRequest(BaseModel):
    employeeName: str = Field(min_length=1, max_length=200)
    targetRoleTitle: str = Field(min_length=1, max_length=200)
    skillGaps: List[SkillGapInput] = Field(max_length=100)
    availableSkills: List[str] = Field(min_length=1, max_length=100)

    @field_validator("availableSkills")
    @classmethod
    def validate_available_skills(cls, skills: List[str]) -> List[str]:
        if any(not skill.strip() for skill in skills):
            raise ValueError("Available skill names cannot be blank.")
        return skills


class GeneratedModule(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    description: str = Field(min_length=1, max_length=1000)
    skillName: str = Field(min_length=1, max_length=100)
    estimatedHours: float = Field(ge=1.5, le=8.0)


class GeneratePlanResponse(BaseModel):
    planTitle: str = Field(min_length=1, max_length=160)
    estimatedWeeks: int = Field(ge=1, le=24)
    goalLabel: str = Field(min_length=1, max_length=160)
    modules: List[GeneratedModule] = Field(min_length=4, max_length=5)


class GenerateAssessmentQuestionsRequest(BaseModel):
    skillName: str = Field(min_length=1, max_length=100)
    difficulty: Literal["Easy", "Medium", "Hard"]
    numberOfQuestions: Literal[5, 10, 15]


class GeneratedAssessmentQuestion(BaseModel):
    prompt: str = Field(min_length=1, max_length=1000)
    options: List[str] = Field(min_length=4, max_length=4)
    correctOptionIndex: int = Field(ge=0, le=3)

    @field_validator("prompt")
    @classmethod
    def validate_prompt(cls, prompt: str) -> str:
        if not prompt.strip():
            raise ValueError("Question text cannot be blank.")
        return prompt.strip()

    @field_validator("options")
    @classmethod
    def validate_options(cls, options: List[str]) -> List[str]:
        if any(not option.strip() or len(option.strip()) > 300 for option in options):
            raise ValueError("Exactly four non-empty options of at most 300 characters are required.")
        normalized = [option.strip().casefold() for option in options]
        if len(normalized) != len(set(normalized)):
            raise ValueError("Answer options must be distinct.")
        return [option.strip() for option in options]


class GenerateAssessmentQuestionsResponse(BaseModel):
    questions: List[GeneratedAssessmentQuestion] = Field(min_length=1, max_length=15)


class ChatTurn(BaseModel):
    sender: Literal["User", "Assistant"]
    content: str = Field(min_length=1, max_length=2000)


class ChatRequest(BaseModel):
    mode: Literal[
        "Ask a Question",
        "Coding Help",
        "Explain Concept",
        "My Mistakes",
        "Practice Exercise",
    ]
    userMessage: str = Field(min_length=1, max_length=2000)
    employeeName: str = Field(min_length=1, max_length=200)
    targetRoleTitle: str = Field(min_length=1, max_length=200)
    skillGaps: List[SkillGapInput] = Field(max_length=100)
    history: List[ChatTurn] = Field(default_factory=list, max_length=20)


class ChatReply(BaseModel):
    reply: str = Field(min_length=1, max_length=10000)
    codeSnippet: Optional[str] = Field(default=None, max_length=10000)


class ResourceCatalogItem(BaseModel):
    id: str = Field(min_length=1, max_length=100)
    title: str = Field(min_length=1, max_length=200)
    skillName: str = Field(min_length=1, max_length=100)
    resourceType: str = Field(min_length=1, max_length=50)
    difficulty: str = Field(min_length=1, max_length=50)


class ResourceRecommendationRequest(BaseModel):
    targetRoleTitle: str = Field(min_length=1, max_length=200)
    skillGaps: List[SkillGapInput] = Field(max_length=100)
    catalog: List[ResourceCatalogItem] = Field(max_length=500)


class RankedResource(BaseModel):
    id: str = Field(min_length=1, max_length=100)
    reason: str = Field(min_length=1, max_length=500)


class ResourceRecommendationResponse(BaseModel):
    recommendations: List[RankedResource] = Field(max_length=5)
