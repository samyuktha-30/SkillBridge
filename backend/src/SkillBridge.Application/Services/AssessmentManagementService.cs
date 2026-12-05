using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SkillBridge.Application.Common.Interfaces;
using SkillBridge.Application.DTOs;
using SkillBridge.Domain.Entities;
using SkillBridge.Domain.Enums;
using SkillBridge.Domain.Exceptions;

namespace SkillBridge.Application.Services;

public sealed class AssessmentManagementService : IAssessmentManagementService
{
    private readonly IApplicationDbContext _db;

    public AssessmentManagementService(IApplicationDbContext db)
    {
        _db = db;
    }

    public async Task<List<AssessmentManagementSummaryDto>> GetAssessmentsAsync(
        Guid managerProfileId,
        CancellationToken ct = default)
    {
        await EnsureManagerAsync(managerProfileId, ct);

        var assessments = await _db.Assessments
            .AsNoTracking()
            .Where(a => a.ManagerProfileId == managerProfileId)
            .Include(a => a.JobRole)
            .Include(a => a.Questions)
            .Include(a => a.Assignments)
            .OrderByDescending(a => a.CreatedAtUtc)
            .ToListAsync(ct);

        return assessments.Select(MapSummary).ToList();
    }

    public async Task<string?> GetProctoringEvidenceFileNameAsync(
    Guid managerProfileId,
    Guid violationId,
    CancellationToken ct = default)
{
    await EnsureManagerAsync(managerProfileId, ct);

    return await _db.ProctoringViolations
        .AsNoTracking()
        .Where(v =>
            v.Id == violationId &&
            v.Attempt.Assessment.ManagerProfileId == managerProfileId)
        .Select(v => v.EvidenceFileName)
        .FirstOrDefaultAsync(ct);
}

    public async Task<AssessmentManagementDetailsDto> GetAssessmentAsync(
        Guid managerProfileId,
        Guid assessmentId,
        CancellationToken ct = default)
    {
        await EnsureManagerAsync(managerProfileId, ct);
        var assessment = await GetOwnedAssessmentAsync(managerProfileId, assessmentId, ct);
        return MapDetails(assessment);
    }

    public async Task<AssessmentManagementDetailsDto> CreateAssessmentAsync(
        Guid managerProfileId,
        SaveAssessmentRequestDto request,
        CancellationToken ct = default)
    {
        await EnsureManagerAsync(managerProfileId, ct);
        var difficulty = await ValidateAssessmentRequestAsync(request, ct);

        var assessment = new Assessment
        {
            Title = request.Title.Trim(),
            Subtitle = request.Description.Trim(),
            Category = "Technical",
            JobRoleId = request.JobRoleId,
            DurationMinutes = request.DurationMinutes,
            Difficulty = difficulty,
            Status = AssessmentLifecycleStatus.Draft,
            ManagerProfileId = managerProfileId
        };

        _db.Assessments.Add(assessment);
        await _db.SaveChangesAsync(ct);
        return await GetAssessmentAsync(managerProfileId, assessment.Id, ct);
    }

    public async Task<AssessmentManagementDetailsDto> UpdateDraftAsync(
        Guid managerProfileId,
        Guid assessmentId,
        SaveAssessmentRequestDto request,
        CancellationToken ct = default)
    {
        await EnsureManagerAsync(managerProfileId, ct);
        var assessment = await GetOwnedAssessmentAsync(managerProfileId, assessmentId, ct, tracking: true);
        EnsureDraft(assessment);
        var difficulty = await ValidateAssessmentRequestAsync(request, ct);

        assessment.Title = request.Title.Trim();
        assessment.Subtitle = request.Description.Trim();
        assessment.JobRoleId = request.JobRoleId;
        assessment.DurationMinutes = request.DurationMinutes;
        assessment.Difficulty = difficulty;
        assessment.UpdatedAtUtc = DateTime.UtcNow;

        await _db.SaveChangesAsync(ct);
        return await GetAssessmentAsync(managerProfileId, assessmentId, ct);
    }

    public async Task DeleteDraftAsync(
        Guid managerProfileId,
        Guid assessmentId,
        CancellationToken ct = default)
    {
        await EnsureManagerAsync(managerProfileId, ct);
        var assessment = await GetOwnedAssessmentAsync(managerProfileId, assessmentId, ct, tracking: true);
        EnsureDraft(assessment);

        if (await _db.AssessmentAttempts.AnyAsync(a => a.AssessmentId == assessmentId, ct))
        {
            throw new ConflictDomainException("An assessment with attempts cannot be deleted.");
        }

        _db.Assessments.Remove(assessment);
        await _db.SaveChangesAsync(ct);
    }

    public async Task<AssessmentManagementQuestionDto> AddQuestionAsync(
        Guid managerProfileId,
        Guid assessmentId,
        SaveAssessmentQuestionRequestDto request,
        CancellationToken ct = default)
    {
        await EnsureManagerAsync(managerProfileId, ct);
        var assessment = await GetOwnedAssessmentAsync(managerProfileId, assessmentId, ct, tracking: true);
        EnsureDraft(assessment);
        await ValidateQuestionRequestAsync(request, ct);

        var question = new AssessmentQuestion
        {
            AssessmentId = assessmentId,
            SkillId = request.SkillId,
            Prompt = request.Prompt.Trim(),
            OptionsJson = JsonSerializer.Serialize(request.Options.Select(option => option.Trim()).ToList()),
            CorrectOptionIndex = request.CorrectOptionIndex,
            Weight = request.Weight
        };

        _db.AssessmentQuestions.Add(question);
        await _db.SaveChangesAsync(ct);
        var skill = await _db.Skills.AsNoTracking().FirstAsync(s => s.Id == question.SkillId, ct);
        return MapQuestion(question, skill.Name);
    }

    public async Task<AssessmentManagementQuestionDto> UpdateQuestionAsync(
        Guid managerProfileId,
        Guid assessmentId,
        Guid questionId,
        SaveAssessmentQuestionRequestDto request,
        CancellationToken ct = default)
    {
        await EnsureManagerAsync(managerProfileId, ct);
        var assessment = await GetOwnedAssessmentAsync(managerProfileId, assessmentId, ct, tracking: true);
        EnsureDraft(assessment);
        await ValidateQuestionRequestAsync(request, ct);

        var question = await _db.AssessmentQuestions.FirstOrDefaultAsync(
            q => q.Id == questionId && q.AssessmentId == assessmentId,
            ct) ?? throw new NotFoundException(nameof(AssessmentQuestion), questionId);

        question.SkillId = request.SkillId;
        question.Prompt = request.Prompt.Trim();
        question.OptionsJson = JsonSerializer.Serialize(request.Options.Select(option => option.Trim()).ToList());
        question.CorrectOptionIndex = request.CorrectOptionIndex;
        question.Weight = request.Weight;
        question.UpdatedAtUtc = DateTime.UtcNow;

        await _db.SaveChangesAsync(ct);
        var skill = await _db.Skills.AsNoTracking().FirstAsync(s => s.Id == question.SkillId, ct);
        return MapQuestion(question, skill.Name);
    }

    public async Task DeleteQuestionAsync(
        Guid managerProfileId,
        Guid assessmentId,
        Guid questionId,
        CancellationToken ct = default)
    {
        await EnsureManagerAsync(managerProfileId, ct);
        var assessment = await GetOwnedAssessmentAsync(managerProfileId, assessmentId, ct, tracking: true);
        EnsureDraft(assessment);
        var question = await _db.AssessmentQuestions.FirstOrDefaultAsync(
            q => q.Id == questionId && q.AssessmentId == assessmentId,
            ct) ?? throw new NotFoundException(nameof(AssessmentQuestion), questionId);

        _db.AssessmentQuestions.Remove(question);
        await _db.SaveChangesAsync(ct);
    }

    public async Task<List<AssessmentEmployeeOptionDto>> GetAssignableEmployeesAsync(
        Guid managerProfileId,
        CancellationToken ct = default)
    {
        await EnsureManagerAsync(managerProfileId, ct);

        return await _db.UserProfiles
            .AsNoTracking()
            .Where(u => u.Role == UserRole.Employee && u.ApprovalStatus == ApprovalStatus.Active)
            .OrderBy(u => u.FullName)
            .Select(u => new AssessmentEmployeeOptionDto(
                u.Id,
                u.FullName,
                u.Email,
                u.Department == null ? "General" : u.Department.Name))
            .ToListAsync(ct);
    }

    public async Task<List<AssessmentSkillOptionDto>> GetSkillsAsync(
        Guid managerProfileId,
        CancellationToken ct = default)
    {
        await EnsureManagerAsync(managerProfileId, ct);

        return await _db.Skills
            .AsNoTracking()
            .OrderBy(s => s.Name)
            .Select(s => new AssessmentSkillOptionDto(s.Id, s.Name))
            .ToListAsync(ct);
    }

    public async Task<AssessmentManagementDetailsDto> AssignEmployeesAsync(
        Guid managerProfileId,
        Guid assessmentId,
        AssignAssessmentEmployeesRequestDto request,
        CancellationToken ct = default)
    {
        await EnsureManagerAsync(managerProfileId, ct);
        var assessment = await GetOwnedAssessmentAsync(managerProfileId, assessmentId, ct, tracking: true);
        EnsureDraft(assessment);

        var requestedEmployeeIds = request?.EmployeeIds;
        if (requestedEmployeeIds == null)
        {
            throw new ValidationDomainException("employeeIds", "Select one or more distinct active employees.");
        }

        var employeeIds = requestedEmployeeIds.Distinct().ToList();
        if (employeeIds.Count == 0 || employeeIds.Count != requestedEmployeeIds.Count || employeeIds.Any(id => id == Guid.Empty))
        {
            throw new ValidationDomainException("employeeIds", "Select one or more distinct active employees.");
        }

        var eligibleEmployees = await _db.UserProfiles
            .Where(u => employeeIds.Contains(u.Id) &&
                        u.Role == UserRole.Employee &&
                        u.ApprovalStatus == ApprovalStatus.Active)
            .Select(u => u.Id)
            .ToListAsync(ct);

        if (eligibleEmployees.Count != employeeIds.Count)
        {
            throw new ValidationDomainException("employeeIds", "One or more selected employees are not active or do not exist.");
        }

        var alreadyAssigned = await _db.AssessmentAssignments
            .Where(a => a.AssessmentId == assessmentId && employeeIds.Contains(a.EmployeeProfileId))
            .Select(a => a.EmployeeProfileId)
            .ToListAsync(ct);
        var alreadyAssignedSet = alreadyAssigned.ToHashSet();

        foreach (var employeeId in employeeIds.Where(id => !alreadyAssignedSet.Contains(id)))
        {
            _db.AssessmentAssignments.Add(new AssessmentAssignment
            {
                AssessmentId = assessmentId,
                EmployeeProfileId = employeeId
            });
        }

        await _db.SaveChangesAsync(ct);
        return await GetAssessmentAsync(managerProfileId, assessmentId, ct);
    }

    public async Task<AssessmentManagementDetailsDto> PublishAsync(
        Guid managerProfileId,
        Guid assessmentId,
        CancellationToken ct = default)
    {
        await EnsureManagerAsync(managerProfileId, ct);
        var assessment = await GetOwnedAssessmentAsync(managerProfileId, assessmentId, ct, tracking: true);
        EnsureDraft(assessment);

        if (!await _db.AssessmentQuestions.AnyAsync(q => q.AssessmentId == assessmentId, ct))
        {
            throw new ValidationDomainException("questions", "Add at least one question before publishing.");
        }
        if (!await _db.AssessmentAssignments.AnyAsync(a => a.AssessmentId == assessmentId, ct))
        {
            throw new ValidationDomainException("assignments", "Assign the assessment to at least one active employee before publishing.");
        }

        assessment.Status = AssessmentLifecycleStatus.Published;
        assessment.UpdatedAtUtc = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);
        return await GetAssessmentAsync(managerProfileId, assessmentId, ct);
    }

    public async Task<AssessmentManagementDetailsDto> CloseAsync(
        Guid managerProfileId,
        Guid assessmentId,
        CancellationToken ct = default)
    {
        await EnsureManagerAsync(managerProfileId, ct);
        var assessment = await GetOwnedAssessmentAsync(managerProfileId, assessmentId, ct, tracking: true);
        if (assessment.Status != AssessmentLifecycleStatus.Published)
        {
            throw new ConflictDomainException("Only a published assessment can be closed.");
        }

        assessment.Status = AssessmentLifecycleStatus.Closed;
        assessment.UpdatedAtUtc = DateTime.UtcNow;
        await _db.SaveChangesAsync(ct);
        return await GetAssessmentAsync(managerProfileId, assessmentId, ct);
    }


public async Task<ProctoringViolationsReportDto> GetProctoringViolationsAsync(
    Guid managerProfileId,
    CancellationToken ct = default)
{
    await EnsureManagerAsync(managerProfileId, ct);

    var violations = await _db.ProctoringViolations
        .AsNoTracking()
        .Where(v => v.Attempt.Assessment.ManagerProfileId == managerProfileId)
        .OrderByDescending(v => v.OccurredAtUtc)
        .Select(v => new ProctoringViolationDto(
            v.Id,
            v.AttemptId,
            v.Attempt.AssessmentId,
            v.Attempt.Assessment.Title,
            v.Attempt.UserProfileId,
            v.Attempt.UserProfile.FullName,
            v.Attempt.UserProfile.Email,
            v.ViolationType,
v.Description,
v.OccurredAtUtc,
v.EvidenceFileName != null
        ))
        .ToListAsync(ct);

    return new ProctoringViolationsReportDto(
        violations.Count,
        violations.Select(v => v.EmployeeId).Distinct().Count(),
        violations
    );
}


    private async Task EnsureManagerAsync(Guid managerProfileId, CancellationToken ct)
    {
        var manager = await _db.UserProfiles.AsNoTracking()
            .FirstOrDefaultAsync(u => u.Id == managerProfileId, ct)
            ?? throw new NotFoundException(nameof(UserProfile), managerProfileId);

        if (manager.ApprovalStatus != ApprovalStatus.Active ||
            manager.Role is not (UserRole.Manager or UserRole.Admin))
        {
            throw new ForbiddenDomainException("An active Manager or Admin account is required.");
        }
    }

    private async Task<Assessment> GetOwnedAssessmentAsync(
        Guid managerProfileId,
        Guid assessmentId,
        CancellationToken ct,
        bool tracking = false)
    {
        IQueryable<Assessment> query = _db.Assessments;
        if (!tracking)
        {
            query = query.AsNoTracking();
        }

        return await query
            .Where(a => a.Id == assessmentId && a.ManagerProfileId == managerProfileId)
            .Include(a => a.JobRole)
            .Include(a => a.Questions)
                .ThenInclude(q => q.Skill)
            .Include(a => a.Assignments)
                .ThenInclude(a => a.EmployeeProfile)
                    .ThenInclude(e => e.Department)
            .FirstOrDefaultAsync(ct)
            ?? throw new NotFoundException(nameof(Assessment), assessmentId);
    }

    private async Task<AssessmentDifficulty> ValidateAssessmentRequestAsync(
        SaveAssessmentRequestDto request,
        CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(request.Title) || request.Title.Trim().Length > 180)
        {
            throw new ValidationDomainException("title", "Title is required and must be at most 180 characters.");
        }
        if (request.Description == null || request.Description.Trim().Length > 2000)
        {
            throw new ValidationDomainException("description", "Description must be at most 2000 characters.");
        }
        if (request.DurationMinutes is < 1 or > 240)
        {
            throw new ValidationDomainException("durationMinutes", "Duration must be between 1 and 240 minutes.");
        }
        if (request.JobRoleId == Guid.Empty ||
            !await _db.JobRoles.AnyAsync(r => r.Id == request.JobRoleId, ct))
        {
            throw new ValidationDomainException("jobRoleId", "Select a valid target role.");
        }

        var difficulty = Enum.GetValues<AssessmentDifficulty>()
            .FirstOrDefault(value => string.Equals(value.ToString(), request.Difficulty, StringComparison.OrdinalIgnoreCase));
        if (!Enum.GetNames<AssessmentDifficulty>().Contains(request.Difficulty, StringComparer.OrdinalIgnoreCase))
        {
            throw new ValidationDomainException("difficulty", "Difficulty must be Easy, Medium, or Hard.");
        }

        return difficulty;
    }

    private async Task ValidateQuestionRequestAsync(
        SaveAssessmentQuestionRequestDto request,
        CancellationToken ct)
    {
        if (request.SkillId == Guid.Empty || !await _db.Skills.AnyAsync(s => s.Id == request.SkillId, ct))
        {
            throw new ValidationDomainException("skillId", "Select a valid skill.");
        }
        if (string.IsNullOrWhiteSpace(request.Prompt) || request.Prompt.Trim().Length > 1000)
        {
            throw new ValidationDomainException("prompt", "Question text is required and must be at most 1000 characters.");
        }
        if (request.Options == null || request.Options.Count is < 2 or > 5 ||
            request.Options.Any(option => string.IsNullOrWhiteSpace(option) || option.Trim().Length > 300))
        {
            throw new ValidationDomainException("options", "Provide between two and five non-empty options, each at most 300 characters.");
        }
        if (request.Options.Select(option => option.Trim()).Distinct(StringComparer.OrdinalIgnoreCase).Count() != request.Options.Count)
        {
            throw new ValidationDomainException("options", "Answer options must be distinct.");
        }
        if (request.CorrectOptionIndex < 0 || request.CorrectOptionIndex >= request.Options.Count)
        {
            throw new ValidationDomainException("correctOptionIndex", "Select one of the provided options as the correct answer.");
        }
        if (request.Weight is < 1 or > 100)
        {
            throw new ValidationDomainException("weight", "Question marks must be between 1 and 100.");
        }
    }

    private static void EnsureDraft(Assessment assessment)
    {
        if (assessment.Status != AssessmentLifecycleStatus.Draft)
        {
            throw new ConflictDomainException("Only draft assessments can be changed or deleted.");
        }
    }

    private static AssessmentManagementSummaryDto MapSummary(Assessment assessment)
        => new(
            assessment.Id,
            assessment.Title,
            assessment.Subtitle,
            assessment.JobRole.Title,
            assessment.Difficulty.ToString(),
            assessment.Status.ToString(),
            assessment.DurationMinutes,
            assessment.Questions.Count,
            assessment.Assignments.Count);

    private static AssessmentManagementDetailsDto MapDetails(Assessment assessment)
        => new(
            assessment.Id,
            assessment.Title,
            assessment.Subtitle,
            assessment.JobRoleId,
            assessment.JobRole.Title,
            assessment.Difficulty.ToString(),
            assessment.Status.ToString(),
            assessment.DurationMinutes,
            assessment.PassThresholdPercent,
            assessment.Questions
                .OrderBy(q => q.CreatedAtUtc)
                .ThenBy(q => q.Id)
                .Select(q => MapQuestion(
                    q,
                    q.Skill.Name))
                .ToList(),
            assessment.Assignments
                .OrderBy(a => a.EmployeeProfile.FullName)
                .Select(a => new AssessmentEmployeeOptionDto(
                    a.EmployeeProfileId,
                    a.EmployeeProfile.FullName,
                    a.EmployeeProfile.Email,
                    a.EmployeeProfile.Department?.Name ?? "General"))
                .ToList());

    private static AssessmentManagementQuestionDto MapQuestion(AssessmentQuestion question, string skillName)
        => new(
            question.Id,
            question.SkillId,
            skillName,
            question.Prompt,
            JsonSerializer.Deserialize<List<string>>(question.OptionsJson)
                ?? throw new InvalidOperationException("Assessment question options are not valid JSON."),
            question.CorrectOptionIndex,
            question.Weight);
}
