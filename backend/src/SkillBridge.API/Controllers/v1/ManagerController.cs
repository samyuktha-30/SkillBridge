using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SkillBridge.Application.Common.Interfaces;
using SkillBridge.Application.DTOs;
using SkillBridge.Domain.Exceptions;

namespace SkillBridge.API.Controllers.v1;

[ApiController]
[Route("api/v1/manager")]
[Authorize(Policy = "RequireManagerRole")]
public class ManagerController : ControllerBase
{
    private readonly IManagerWorkspaceService _managerService;
    private readonly IWebHostEnvironment _environment;
    private readonly IAssessmentManagementService _assessmentService;
    private readonly IAssessmentQuestionGenerationService _questionGenerationService;
    private readonly ICurrentUserService _currentUser;

    public ManagerController(
        IManagerWorkspaceService managerService,
        IAssessmentManagementService assessmentService,
        IAssessmentQuestionGenerationService questionGenerationService,
        ICurrentUserService currentUser,
        IWebHostEnvironment environment)
    {
        _managerService = managerService;
        _assessmentService = assessmentService;
        _questionGenerationService = questionGenerationService;
        _currentUser = currentUser;
        _environment = environment;
    }

    private Guid RequireProfileId() =>
        _currentUser.UserProfileId ?? throw new UnauthorizedDomainException("Manager profile claim is missing.");

      [HttpGet("employee-approvals")]
public async Task<ActionResult<EmployeeAccessListDto>> GetEmployeeApprovals(
    CancellationToken ct)
    => Ok(await _managerService.GetEmployeeApprovalsAsync(RequireProfileId(), ct));

[HttpPut("employees/{employeeId:guid}/approval")]
public async Task<ActionResult<MessageResponseDto>> UpdateEmployeeApproval(
    Guid employeeId,
    [FromBody] UpdateEmployeeApprovalDto request,
    CancellationToken ct)
    => Ok(await _managerService.UpdateEmployeeApprovalAsync(
        RequireProfileId(), employeeId, request, ct));

    [HttpGet("dashboard")]
    public async Task<ActionResult<ManagerDashboardDto>> GetDashboard(CancellationToken ct)
        => Ok(await _managerService.GetDashboardAsync(RequireProfileId(), ct));

    [HttpGet("candidates")]
    public async Task<ActionResult<CandidatesOverviewDto>> GetCandidates(
        [FromQuery] string? search, [FromQuery] Guid? jobRoleId, [FromQuery] string? stage, CancellationToken ct)
        => Ok(await _managerService.GetCandidatesAsync(RequireProfileId(), search, jobRoleId, stage, ct));

    [HttpPost("candidates")]
    public async Task<ActionResult<CandidateDto>> CreateCandidate(
        [FromBody] CreateCandidateDto request, CancellationToken ct)
        => Ok(await _managerService.CreateCandidateAsync(RequireProfileId(), request, ct));

    [HttpPut("candidates/{id:guid}")]
    public async Task<ActionResult<CandidateDto>> UpdateCandidateStage(
        Guid id, [FromBody] UpdateCandidateDto request, CancellationToken ct)
        => Ok(await _managerService.UpdateCandidateStageAsync(RequireProfileId(), id, request, ct));

    [HttpGet("learning-plans")]
    public async Task<ActionResult<LearningPlanManagementDto>> GetLearningPlanManagement(
        [FromQuery] string? status, [FromQuery] Guid? departmentId, CancellationToken ct)
        => Ok(await _managerService.GetLearningPlanManagementAsync(RequireProfileId(), status, departmentId, ct));

    [HttpPost("learning-plans/assign")]
    public async Task<ActionResult<MessageResponseDto>> AssignLearningPlan(
        [FromBody] AssignLearningPlanDto request, CancellationToken ct)
        => Ok(await _managerService.AssignLearningPlanAsync(RequireProfileId(), request, ct));

    [HttpPost("learning-plans/templates")]
    public async Task<ActionResult<PlanTemplateOptionDto>> CreateLearningPlanTemplate(
        [FromBody] CreateLearningPlanTemplateDto request, CancellationToken ct)
        => Ok(await _managerService.CreateLearningPlanTemplateAsync(RequireProfileId(), request, ct));

    [HttpPost("training-monitoring/remind")]
    public async Task<ActionResult<MessageResponseDto>> SendTrainingReminder(
        [FromBody] SendReminderRequestDto request, CancellationToken ct)
        => Ok(await _managerService.SendTrainingReminderAsync(RequireProfileId(), request, ct));

    [HttpGet("training-monitoring")]
    public async Task<ActionResult<TrainingMonitoringDto>> GetTrainingMonitoring(
        [FromQuery] string? search, [FromQuery] Guid? departmentId, [FromQuery] string? status, CancellationToken ct)
        => Ok(await _managerService.GetTrainingMonitoringAsync(RequireProfileId(), search, departmentId, status, ct));

    [HttpGet("skill-gap-analytics")]
    public async Task<ActionResult<SkillGapAnalyticsDto>> GetSkillGapAnalytics(
        [FromQuery] Guid? departmentId, [FromQuery] Guid? jobRoleId, [FromQuery] Guid? assessmentId, CancellationToken ct)
        => Ok(await _managerService.GetSkillGapAnalyticsAsync(RequireProfileId(), departmentId, jobRoleId, assessmentId, ct));

    [HttpGet("skill-gap-analytics/export")]
    public async Task<IActionResult> ExportSkillGapAnalysis(
        [FromQuery] Guid? departmentId, [FromQuery] Guid? jobRoleId, CancellationToken ct)
    {
        var csv = await _managerService.ExportSkillGapAnalysisAsync(RequireProfileId(), departmentId, jobRoleId, ct);
        return File(csv, "text/csv; charset=utf-8", "skillbridge-skill-gaps.csv");
    }

    [HttpGet("profile")]
    public async Task<ActionResult<ManagerProfileDto>> GetProfile(CancellationToken ct)
        => Ok(await _managerService.GetProfileAsync(RequireProfileId(), ct));

    [HttpGet("reports")]
    public async Task<ActionResult<ManagerReportsDto>> GetReports(CancellationToken ct)
        => Ok(await _managerService.GetReportsAsync(RequireProfileId(), ct));

    [HttpPost("reports")]
    public async Task<ActionResult<ReportRecordDto>> GenerateReport(
        [FromBody] GenerateReportRequestDto request, CancellationToken ct)
        => Ok(await _managerService.GenerateReportAsync(RequireProfileId(), request, ct));

    [HttpGet("reports/{reportId:guid}/download")]
    public async Task<IActionResult> DownloadReport(Guid reportId, CancellationToken ct)
    {
        var (content, contentType, fileName) = await _managerService.DownloadReportAsync(
            RequireProfileId(), reportId, ct);
        return File(content, contentType, fileName);
    }

    [HttpPut("reports/schedule")]
    public async Task<ActionResult<ReportScheduleDto>> SaveReportSchedule(
        [FromBody] SaveReportScheduleDto request, CancellationToken ct)
        => Ok(await _managerService.SaveReportScheduleAsync(RequireProfileId(), request, ct));

    /// <summary>Lists assessments owned by the authenticated Manager.</summary>
    [HttpGet("assessments")]
    [ProducesResponseType(typeof(List<AssessmentManagementSummaryDto>), StatusCodes.Status200OK)]
    public async Task<ActionResult<List<AssessmentManagementSummaryDto>>> GetAssessments(CancellationToken ct)
        => Ok(await _assessmentService.GetAssessmentsAsync(RequireProfileId(), ct));

    /// <summary>Gets active employees and skills for assessment assignment and authoring.</summary>
    [HttpGet("assessments/options")]
    [ProducesResponseType(typeof(AssessmentManagementOptionsDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<AssessmentManagementOptionsDto>> GetAssessmentOptions(CancellationToken ct)
        => Ok(new AssessmentManagementOptionsDto(
            await _assessmentService.GetAssignableEmployeesAsync(RequireProfileId(), ct),
            await _assessmentService.GetSkillsAsync(RequireProfileId(), ct)));

    /// <summary>Creates a draft assessment owned by the authenticated Manager.</summary>
    [HttpPost("assessments")]
    [ProducesResponseType(typeof(AssessmentManagementDetailsDto), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<AssessmentManagementDetailsDto>> CreateAssessment(
        [FromBody] SaveAssessmentRequestDto request,
        CancellationToken ct)
    {
        var assessment = await _assessmentService.CreateAssessmentAsync(RequireProfileId(), request, ct);
        return CreatedAtAction(
            nameof(GetAssessment),
            new { assessmentId = assessment.AssessmentId },
            assessment);
    }

    /// <summary>Gets a Manager-owned assessment and its questions and assignments.</summary>
    [HttpGet("assessments/{assessmentId:guid}")]
    [ProducesResponseType(typeof(AssessmentManagementDetailsDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<AssessmentManagementDetailsDto>> GetAssessment(
        Guid assessmentId,
        CancellationToken ct)
        => Ok(await _assessmentService.GetAssessmentAsync(RequireProfileId(), assessmentId, ct));

    /// <summary>Updates a Manager-owned draft assessment.</summary>
    [HttpPut("assessments/{assessmentId:guid}")]
    [ProducesResponseType(typeof(AssessmentManagementDetailsDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<AssessmentManagementDetailsDto>> UpdateAssessment(
        Guid assessmentId,
        [FromBody] SaveAssessmentRequestDto request,
        CancellationToken ct)
        => Ok(await _assessmentService.UpdateDraftAsync(RequireProfileId(), assessmentId, request, ct));

    /// <summary>Deletes a draft assessment that has no employee attempts.</summary>
    [HttpDelete("assessments/{assessmentId:guid}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> DeleteAssessment(Guid assessmentId, CancellationToken ct)
    {
        await _assessmentService.DeleteDraftAsync(RequireProfileId(), assessmentId, ct);
        return NoContent();
    }

    /// <summary>Adds an MCQ to a Manager-owned draft assessment.</summary>
    [HttpPost("assessments/{assessmentId:guid}/questions")]
    [ProducesResponseType(typeof(AssessmentManagementQuestionDto), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<AssessmentManagementQuestionDto>> AddAssessmentQuestion(
        Guid assessmentId,
        [FromBody] SaveAssessmentQuestionRequestDto request,
        CancellationToken ct)
    {
        var question = await _assessmentService.AddQuestionAsync(RequireProfileId(), assessmentId, request, ct);
        return CreatedAtAction(nameof(GetAssessment), new { assessmentId }, question);
    }

    /// <summary>Generates MCQ suggestions for review without saving or publishing them.</summary>
    [HttpPost("assessments/{assessmentId:guid}/questions/generate")]
    [ProducesResponseType(typeof(GenerateAssessmentQuestionsResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status429TooManyRequests)]
    [ProducesResponseType(StatusCodes.Status503ServiceUnavailable)]
    public async Task<ActionResult<GenerateAssessmentQuestionsResponseDto>> GenerateAssessmentQuestions(
        Guid assessmentId,
        [FromBody] GenerateAssessmentQuestionsRequestDto request,
        CancellationToken ct)
        => Ok(await _questionGenerationService.GenerateQuestionsAsync(
            RequireProfileId(), assessmentId, request, ct));

    /// <summary>Edits an MCQ on a Manager-owned draft assessment.</summary>
    [HttpPut("assessments/{assessmentId:guid}/questions/{questionId:guid}")]
    [ProducesResponseType(typeof(AssessmentManagementQuestionDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<AssessmentManagementQuestionDto>> UpdateAssessmentQuestion(
        Guid assessmentId,
        Guid questionId,
        [FromBody] SaveAssessmentQuestionRequestDto request,
        CancellationToken ct)
        => Ok(await _assessmentService.UpdateQuestionAsync(
            RequireProfileId(), assessmentId, questionId, request, ct));

    /// <summary>Removes an MCQ from a Manager-owned draft assessment.</summary>
    [HttpDelete("assessments/{assessmentId:guid}/questions/{questionId:guid}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> DeleteAssessmentQuestion(
        Guid assessmentId,
        Guid questionId,
        CancellationToken ct)
    {
        await _assessmentService.DeleteQuestionAsync(RequireProfileId(), assessmentId, questionId, ct);
        return NoContent();
    }

    /// <summary>Assigns a draft assessment to active employees.</summary>
    [HttpPost("assessments/{assessmentId:guid}/assignments")]
    [ProducesResponseType(typeof(AssessmentManagementDetailsDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<AssessmentManagementDetailsDto>> AssignAssessment(
        Guid assessmentId,
        [FromBody] AssignAssessmentEmployeesRequestDto request,
        CancellationToken ct)
        => Ok(await _assessmentService.AssignEmployeesAsync(RequireProfileId(), assessmentId, request, ct));

    /// <summary>Publishes a draft after it has questions and employee assignments.</summary>
    [HttpPost("assessments/{assessmentId:guid}/publish")]
    [ProducesResponseType(typeof(AssessmentManagementDetailsDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<AssessmentManagementDetailsDto>> PublishAssessment(
        Guid assessmentId,
        CancellationToken ct)
        => Ok(await _assessmentService.PublishAsync(RequireProfileId(), assessmentId, ct));

    /// <summary>Closes a published Manager-owned assessment.</summary>
    [HttpPost("assessments/{assessmentId:guid}/close")]
    [ProducesResponseType(typeof(AssessmentManagementDetailsDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<AssessmentManagementDetailsDto>> CloseAssessment(
        Guid assessmentId,
        CancellationToken ct)
        => Ok(await _assessmentService.CloseAsync(RequireProfileId(), assessmentId, ct));

    [HttpGet("proctoring-violations")]
    [ProducesResponseType(typeof(ProctoringViolationsReportDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<ProctoringViolationsReportDto>> GetProctoringViolations(
        CancellationToken ct)
        => Ok(await _assessmentService.GetProctoringViolationsAsync(
            RequireProfileId(), ct));

    [HttpGet("proctoring-violations/{violationId:guid}/evidence")]
    public async Task<IActionResult> GetProctoringViolationEvidence(
        Guid violationId,
        CancellationToken ct)
    {
        var fileName = await _assessmentService.GetProctoringEvidenceFileNameAsync(
            RequireProfileId(),
            violationId,
            ct);

        if (string.IsNullOrWhiteSpace(fileName))
        {
            return NotFound();
        }

        var safeFileName = Path.GetFileName(fileName);
        if (!string.Equals(fileName, safeFileName, StringComparison.Ordinal) ||
            !string.Equals(Path.GetExtension(fileName), ".jpg", StringComparison.OrdinalIgnoreCase))
        {
            return NotFound();
        }

        var filePath = Path.Combine(
            _environment.ContentRootPath,
            "uploads",
            "proctoring-evidence",
            safeFileName);

        if (!System.IO.File.Exists(filePath))
        {
            return NotFound();
        }

        return PhysicalFile(filePath, "image/jpeg");
    }
}
