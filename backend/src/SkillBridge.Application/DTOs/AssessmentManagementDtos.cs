namespace SkillBridge.Application.DTOs;

/// <summary>Assessment details submitted when creating or editing a draft.</summary>
public sealed record SaveAssessmentRequestDto
{
    public required string Title { get; init; }
    public required string Description { get; init; }
    public required Guid JobRoleId { get; init; }
    public required string Difficulty { get; init; }
    public int DurationMinutes { get; init; }
}

/// <summary>Question data submitted by a Manager for a draft assessment.</summary>
public sealed record SaveAssessmentQuestionRequestDto
{
    public required Guid SkillId { get; init; }
    public required string Prompt { get; init; }
    public required List<string> Options { get; init; }
    public int CorrectOptionIndex { get; init; }
    public int Weight { get; init; }
}

/// <summary>Criteria for generating MCQ suggestions for a Manager-owned draft assessment.</summary>
public sealed record GenerateAssessmentQuestionsRequestDto
{
    public required Guid SkillId { get; init; }
    public required string Difficulty { get; init; }
    public int NumberOfQuestions { get; init; }
}

/// <summary>An AI-generated question suggestion that has not yet been saved.</summary>
public sealed record AssessmentQuestionSuggestionDto(
    Guid SkillId,
    string SkillName,
    string Prompt,
    List<string> Options,
    int CorrectOptionIndex,
    int Weight);

/// <summary>Question suggestions and validation notices returned for Manager review.</summary>
public sealed record GenerateAssessmentQuestionsResponseDto(
    int RequestedCount,
    List<AssessmentQuestionSuggestionDto> Questions,
    List<string> Warnings,
    string ReviewNotice);

/// <summary>Employee profile IDs to assign to a draft assessment.</summary>
public sealed record AssignAssessmentEmployeesRequestDto
{
    public required List<Guid> EmployeeIds { get; init; }
}

/// <summary>Assessment summary shown in the Manager assessment list.</summary>
public sealed record AssessmentManagementSummaryDto(
    Guid AssessmentId,
    string Title,
    string Description,
    string TargetRoleTitle,
    string Difficulty,
    string Status,
    int DurationMinutes,
    int QuestionCount,
    int AssignedEmployeesCount);

/// <summary>MCQ data shown in the Manager assessment editor.</summary>
public sealed record AssessmentManagementQuestionDto(
    Guid QuestionId,
    Guid SkillId,
    string SkillName,
    string Prompt,
    List<string> Options,
    int CorrectOptionIndex,
    int Weight);

/// <summary>An eligible employee who can receive an assessment assignment.</summary>
public sealed record AssessmentEmployeeOptionDto(
    Guid EmployeeId,
    string FullName,
    string Email,
    string DepartmentName);

/// <summary>A skill available for mapping assessment questions.</summary>
public sealed record AssessmentSkillOptionDto(Guid SkillId, string Name);

/// <summary>Employee and skill choices available to the Manager assessment editor.</summary>
public sealed record AssessmentManagementOptionsDto(
    List<AssessmentEmployeeOptionDto> Employees,
    List<AssessmentSkillOptionDto> Skills);

/// <summary>Full assessment details used by the Manager editor.</summary>
public sealed record AssessmentManagementDetailsDto(
    Guid AssessmentId,
    string Title,
    string Description,
    Guid JobRoleId,
    string TargetRoleTitle,
    string Difficulty,
    string Status,
    int DurationMinutes,
    int PassThresholdPercent,
    List<AssessmentManagementQuestionDto> Questions,
    List<AssessmentEmployeeOptionDto> AssignedEmployees);

public sealed record ProctoringViolationDto(
    Guid ViolationId,
    Guid AttemptId,
    Guid AssessmentId,
    string AssessmentTitle,
    Guid EmployeeId,
    string EmployeeName,
    string EmployeeEmail,
    string ViolationType,
    string Description,
    DateTime OccurredAtUtc,
    bool HasEvidence
);

public sealed record ProctoringViolationsReportDto(
    int TotalViolations,
    int TotalAffectedEmployees,
    List<ProctoringViolationDto> Violations
);