
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using SkillBridge.API.RateLimiting;
using SkillBridge.Application.Common.Interfaces;
using SkillBridge.Application.DTOs;
using SkillBridge.Domain.Entities;
using SkillBridge.Domain.Enums;
using SkillBridge.Domain.Exceptions;
using System;
using System.IO;

namespace SkillBridge.API.Controllers.v1;

[ApiController]
[Route("api/v1/employee")]
[Authorize(Policy = "RequireEmployeeRole")]
public class EmployeeController : ControllerBase
{
    private const int MaxEvidenceFilesPerAttempt = 5;

    private readonly IWebHostEnvironment _environment;
    private readonly IEmployeeWorkspaceService _employeeService;
    private readonly ICurrentUserService _currentUser;
    private readonly IApplicationDbContext _dbContext;
    private readonly ILogger<EmployeeController> _logger;

    public EmployeeController(
        IEmployeeWorkspaceService employeeService,
        ICurrentUserService currentUser,
        IApplicationDbContext dbContext,
        IWebHostEnvironment environment,
        ILogger<EmployeeController> logger)
    {
        _employeeService = employeeService;
        _currentUser = currentUser;
        _dbContext = dbContext;
        _environment = environment;
        _logger = logger;
    }

    private Guid RequireProfileId() =>
        _currentUser.UserProfileId
        ?? throw new UnauthorizedDomainException("User profile claim is missing.");

    [HttpGet("dashboard")]
    public async Task<ActionResult<EmployeeDashboardDto>> GetDashboard(CancellationToken ct)
        => Ok(await _employeeService.GetDashboardAsync(RequireProfileId(), ct));

    [HttpGet("skills")]
    public async Task<ActionResult<EmployeeSkillsOverviewDto>> GetSkills(
        [FromQuery] string? category,
        CancellationToken ct)
        => Ok(await _employeeService.GetSkillsAsync(RequireProfileId(), category, ct));

    [HttpPut("target-role")]
    public async Task<ActionResult<UpdateTargetRoleResponseDto>> UpdateTargetRole(
        [FromBody] UpdateTargetRoleDto request,
        CancellationToken ct)
        => Ok(await _employeeService.UpdateTargetRoleAsync(RequireProfileId(), request, ct));

    [HttpGet("assessments")]
    public async Task<ActionResult<AssessmentsOverviewDto>> GetAssessments(
        [FromQuery] string? status,
        [FromQuery] string? search,
        [FromQuery] string? category,
        CancellationToken ct)
        => Ok(await _employeeService.GetAssessmentsAsync(
            RequireProfileId(), status, search, category, ct));

    [HttpPost("assessments/{assessmentId:guid}/start")]
    public async Task<ActionResult<AssessmentSessionDto>> StartAssessment(
        Guid assessmentId,
        CancellationToken ct)
        => Ok(await _employeeService.StartAssessmentAsync(RequireProfileId(), assessmentId, ct));

    [HttpPut("assessments/{assessmentId:guid}/attempts/{attemptId:guid}/answers")]
    public async Task<IActionResult> SaveAssessmentAnswer(
        Guid assessmentId,
        Guid attemptId,
        [FromBody] SaveAssessmentAnswerRequestDto request,
        CancellationToken ct)
    {
        await _employeeService.SaveAssessmentAnswerAsync(
            RequireProfileId(), assessmentId, attemptId, request, ct);
        return NoContent();
    }

    [HttpPost("assessments/{assessmentId:guid}/submit")]
    public async Task<ActionResult<AssessmentResultDto>> SubmitAssessment(
        Guid assessmentId,
        [FromBody] SubmitAssessmentRequestDto request,
        CancellationToken ct)
        => Ok(await _employeeService.SubmitAssessmentAsync(
            RequireProfileId(), assessmentId, request, ct));

    [HttpGet("assessments/attempts/{attemptId:guid}")]
    public async Task<ActionResult<AssessmentResultDto>> GetAssessmentResult(
        Guid attemptId,
        CancellationToken ct)
        => Ok(await _employeeService.GetAssessmentResultAsync(RequireProfileId(), attemptId, ct));

    [HttpGet("learning-plan")]
    public async Task<ActionResult<LearningPlanOverviewDto>> GetLearningPlan(CancellationToken ct)
        => Ok(await _employeeService.GetLearningPlanAsync(RequireProfileId(), ct));

    [HttpPost("learning-plan/generate")]
    public async Task<ActionResult<LearningPlanOverviewDto>> GenerateLearningPlan(CancellationToken ct)
        => Ok(await _employeeService.GenerateLearningPlanAsync(RequireProfileId(), ct));

    [HttpPatch("learning-plan/modules/{moduleId:guid}")]
    public async Task<ActionResult<LearningPlanOverviewDto>> UpdateModuleStatus(
        Guid moduleId,
        [FromBody] UpdateModuleStatusDto request,
        CancellationToken ct)
        => Ok(await _employeeService.UpdateModuleStatusAsync(
            RequireProfileId(), moduleId, request, ct));

    [HttpGet("resources")]
    public async Task<ActionResult<ResourcesOverviewDto>> GetResources(
        [FromQuery] string? search,
        [FromQuery] string? category,
        [FromQuery] string? resourceType,
        CancellationToken ct)
        => Ok(await _employeeService.GetResourcesAsync(
            RequireProfileId(), search, category, resourceType, ct));

    [HttpGet("progress")]
    public async Task<ActionResult<EmployeeProgressDto>> GetProgress(
        [FromQuery] string range = "1M",
        CancellationToken ct = default)
        => Ok(await _employeeService.GetProgressAsync(RequireProfileId(), range, ct));

    [HttpGet("ai-assistant/session")]
    public async Task<ActionResult<AiChatSessionDto>> GetChatSession(
        [FromQuery] string mode = "Ask a Question",
        CancellationToken ct = default)
        => Ok(await _employeeService.GetChatSessionAsync(RequireProfileId(), mode, ct));

    [HttpPost("ai-assistant/message")]
    public async Task<ActionResult<SendChatMessageResponseDto>> SendChatMessage(
        [FromBody] SendChatMessageRequestDto request,
        CancellationToken ct)
        => Ok(await _employeeService.SendChatMessageAsync(RequireProfileId(), request, ct));

    // Record a proctoring violation and optionally save webcam evidence.
    [HttpPost("assessments/attempts/{attemptId:guid}/proctoring-violations")]
    [RequestSizeLimit(5_000_000)]
    [EnableRateLimiting(ProctoringRateLimitPolicy.Name)]
    public async Task<IActionResult> RecordProctoringViolation(
        Guid attemptId,
        [FromForm] RecordProctoringViolationForm request,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(request.ViolationType))
            return BadRequest("Violation type is required.");

        if (request.ViolationType.Length > 50)
            return BadRequest("Violation type cannot exceed 50 characters.");

        if (request.Description?.Length > 500)
            return BadRequest("Description cannot exceed 500 characters.");

        if (request.Evidence != null &&
            (request.Evidence.Length == 0 ||
             request.Evidence.Length > 4_000_000 ||
             !string.Equals(
                 request.Evidence.ContentType,
                 "image/jpeg",
                 StringComparison.OrdinalIgnoreCase)))
        {
            return BadRequest("Evidence must be a JPEG image smaller than 4 MB.");
        }

        var employeeId = RequireProfileId();

        var attempt = await _dbContext.AssessmentAttempts
            .Include(a => a.Assessment)
            .FirstOrDefaultAsync(
                a => a.Id == attemptId && a.UserProfileId == employeeId,
                ct);

        if (attempt == null)
            return NotFound("Assessment attempt not found.");

        if (attempt.Status != AssessmentAttemptStatus.InProgress)
            return Conflict("Proctoring violations can only be recorded for an active assessment.");

        var startedAt = attempt.StartedAtUtc;
        if (!startedAt.HasValue ||
            DateTime.UtcNow >= startedAt.Value.AddMinutes(attempt.Assessment.DurationMinutes))
        {
            return Conflict("The assessment deadline has passed.");
        }

        if (request.Evidence != null)
        {
            var evidenceCount = await _dbContext.ProctoringViolations.CountAsync(
                v => v.AttemptId == attemptId && v.EvidenceFileName != null,
                ct);

            if (evidenceCount >= MaxEvidenceFilesPerAttempt)
            {
                return StatusCode(
                    StatusCodes.Status429TooManyRequests,
                    "The evidence upload limit for this assessment attempt has been reached.");
            }
        }

        string? evidenceFileName = null;
        string? evidenceFilePath = null;

        try
        {
            if (request.Evidence != null)
            {
                var folder = Path.Combine(
                    _environment.ContentRootPath,
                    "uploads",
                    "proctoring-evidence");

                Directory.CreateDirectory(folder);

                evidenceFileName = $"{Guid.NewGuid():N}.jpg";
                evidenceFilePath = Path.Combine(folder, evidenceFileName);

                await using var stream = new FileStream(
                    evidenceFilePath,
                    FileMode.CreateNew,
                    FileAccess.Write,
                    FileShare.None);

                await request.Evidence.CopyToAsync(stream, ct);
            }

            var violation = new ProctoringViolation
            {
                AttemptId = attemptId,
                ViolationType = request.ViolationType.Trim(),
                Description = request.Description?.Trim() ?? string.Empty,
                EvidenceFileName = evidenceFileName,
                OccurredAtUtc = DateTime.UtcNow
            };

            _dbContext.ProctoringViolations.Add(violation);
            await _dbContext.SaveChangesAsync(ct);

            return Ok(new
            {
                message = "Proctoring violation recorded successfully.",
                violationId = violation.Id
            });
        }
        catch
        {
            if (evidenceFilePath != null)
            {
                try
                {
                    System.IO.File.Delete(evidenceFilePath);
                }
                catch (Exception cleanupError) when (
                    cleanupError is IOException or UnauthorizedAccessException)
                {
                    _logger.LogError(
                        cleanupError,
                        "Could not remove proctoring evidence after a failed violation request.");
                }
            }

            throw;
        }
    }
}

// This upload model belongs in the API layer because IFormFile is an ASP.NET Core type.
public sealed class RecordProctoringViolationForm
{
    public string ViolationType { get; set; } = string.Empty;

    public string? Description { get; set; }

    public IFormFile? Evidence { get; set; }
}
