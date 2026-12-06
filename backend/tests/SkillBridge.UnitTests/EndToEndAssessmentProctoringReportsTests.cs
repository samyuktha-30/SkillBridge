using System.Text;
using Microsoft.EntityFrameworkCore;
using SkillBridge.Application.Common.Interfaces;
using SkillBridge.Application.DTOs;
using SkillBridge.Application.Services;
using SkillBridge.Domain.Entities;
using SkillBridge.Domain.Enums;
using SkillBridge.Domain.Exceptions;
using SkillBridge.Infrastructure.Persistence;
using SkillBridge.Infrastructure.Reporting;
using Xunit;

namespace SkillBridge.UnitTests;

public class EndToEndAssessmentProctoringReportsTests
{
    [Fact]
    public async Task FullLifecycle_AssessmentProctoringSubmissionAndManagerReports_WorksEndToEnd()
    {
        await using var db = CreateDbContext();
        var (manager, otherManager, employee, department, role, skill) = await SeedWorkspaceAsync(db);

        var assessmentService = new AssessmentManagementService(db);
        var employeeService = new EmployeeWorkspaceService(db, null!, new StubAiServiceClient());
        var reportExporter = new ReportExporter();
        var jobScheduler = new RecordingJobScheduler();
        var managerService = new ManagerWorkspaceService(db, new StubAiServiceClient(), reportExporter, jobScheduler);

        // 1. Manager creates, populates, assigns, and publishes an assessment
        var created = await assessmentService.CreateAssessmentAsync(
            manager.Id,
            new SaveAssessmentRequestDto
            {
                Title = "Q4 Security & API Assessment",
                Description = "End-to-end verification assessment",
                JobRoleId = role.Id,
                Difficulty = "Easy",
                DurationMinutes = 30
            });

        var q1 = await assessmentService.AddQuestionAsync(
            manager.Id,
            created.AssessmentId,
            new SaveAssessmentQuestionRequestDto
            {
                SkillId = skill.Id,
                Prompt = "Which HTTP status code indicates unauthorized access?",
                Options = new List<string> { "401 Unauthorized", "200 OK", "404 Not Found", "500 Server Error" },
                CorrectOptionIndex = 0,
                Weight = 1
            });

        var q2 = await assessmentService.AddQuestionAsync(
            manager.Id,
            created.AssessmentId,
            new SaveAssessmentQuestionRequestDto
            {
                SkillId = skill.Id,
                Prompt = "Which header carries a Bearer JWT?",
                Options = new List<string> { "X-Custom", "Authorization", "Accept", "Host" },
                CorrectOptionIndex = 1,
                Weight = 1
            });

        await assessmentService.AssignEmployeesAsync(
            manager.Id,
            created.AssessmentId,
            new AssignAssessmentEmployeesRequestDto { EmployeeIds = new List<Guid> { employee.Id } });

        await assessmentService.PublishAsync(manager.Id, created.AssessmentId);

        // 2. Employee starts assessment, saves an answer, and refreshes (resumes) — timer & saved answers must persist
        var started = await employeeService.StartAssessmentAsync(employee.Id, created.AssessmentId);
        Assert.Equal(created.AssessmentId, started.AssessmentId);
        Assert.Equal(2, started.Questions.Count);

        await employeeService.SaveAssessmentAnswerAsync(
            employee.Id,
            created.AssessmentId,
            started.AttemptId,
            new SaveAssessmentAnswerRequestDto(q1.QuestionId, 0));

        var resumed = await employeeService.StartAssessmentAsync(employee.Id, created.AssessmentId);
        Assert.Equal(started.AttemptId, resumed.AttemptId);
        Assert.Equal(started.DeadlineUtc, resumed.DeadlineUtc);
        Assert.NotNull(resumed.SavedAnswers);
        Assert.Equal(0, resumed.SavedAnswers![q1.QuestionId]);

        // 3. Proctoring violation with evidence is recorded during active attempt
        var violation = new ProctoringViolation
        {
            AttemptId = started.AttemptId,
            ViolationType = "TAB_SWITCH",
            Description = "Switched away from assessment tab",
            OccurredAtUtc = DateTime.UtcNow,
            EvidenceFileName = "evidence-e2e-tab-switch.jpg"
        };
        db.ProctoringViolations.Add(violation);
        await db.SaveChangesAsync();

        // 4. Employee submits assessment (1 right, 1 wrong -> 50%)
        var submitted = await employeeService.SubmitAssessmentAsync(
            employee.Id,
            created.AssessmentId,
            new SubmitAssessmentRequestDto(
                started.AttemptId,
                new List<SubmitAnswerDto>
                {
                    new(q1.QuestionId, 0), // correct
                    new(q2.QuestionId, 0)  // incorrect
                }));

        Assert.Equal(50, submitted.ScorePercent);
        Assert.Equal(AssessmentAttemptStatus.Completed, (await db.AssessmentAttempts.SingleAsync()).Status);

        // Repeated submission is rejected
        await Assert.ThrowsAsync<ConflictDomainException>(() =>
            employeeService.SubmitAssessmentAsync(
                employee.Id,
                created.AssessmentId,
                new SubmitAssessmentRequestDto(
                    started.AttemptId,
                    new List<SubmitAnswerDto>
                    {
                        new(q1.QuestionId, 0),
                        new(q2.QuestionId, 1)
                    })));

        // 5. Manager reviews proctoring violations & evidence; another manager cannot see them
        var violationsReport = await assessmentService.GetProctoringViolationsAsync(manager.Id);
        Assert.Equal(1, violationsReport.TotalViolations);
        Assert.Equal(1, violationsReport.TotalAffectedEmployees);
        var recordedViolation = Assert.Single(violationsReport.Violations);
        Assert.Equal("TAB_SWITCH", recordedViolation.ViolationType);
        Assert.True(recordedViolation.HasEvidence);

        var evidenceFileName = await assessmentService.GetProctoringEvidenceFileNameAsync(manager.Id, violation.Id);
        Assert.Equal("evidence-e2e-tab-switch.jpg", evidenceFileName);

        var otherManagerViolations = await assessmentService.GetProctoringViolationsAsync(otherManager.Id);
        Assert.Equal(0, otherManagerViolations.TotalViolations);
        Assert.Null(await assessmentService.GetProctoringEvidenceFileNameAsync(otherManager.Id, violation.Id));

        // 6. Manager generates & downloads Assessment Summary (CSV & PDF) and Skill Gap Summary (CSV)
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var assessmentCsvRecord = await managerService.GenerateReportAsync(
            manager.Id,
            new GenerateReportRequestDto("Assessment summary", department.Id, today.AddDays(-1), today.AddDays(1), "CSV"));

        var (csvBytes, csvContentType, csvFileName) = await managerService.DownloadReportAsync(manager.Id, assessmentCsvRecord.Id);
        Assert.Equal("text/csv; charset=utf-8", csvContentType);
        Assert.EndsWith(".csv", csvFileName);
        var csvText = Encoding.UTF8.GetString(csvBytes);
        Assert.Contains("Test Employee", csvText);
        Assert.Contains("Q4 Security & API Assessment", csvText);
        Assert.Contains("50%", csvText);

        var assessmentPdfRecord = await managerService.GenerateReportAsync(
            manager.Id,
            new GenerateReportRequestDto("Assessment summary", department.Id, today.AddDays(-1), today.AddDays(1), "PDF"));

        var (pdfBytes, pdfContentType, pdfFileName) = await managerService.DownloadReportAsync(manager.Id, assessmentPdfRecord.Id);
        Assert.Equal("application/pdf", pdfContentType);
        Assert.EndsWith(".pdf", pdfFileName);
        Assert.True(pdfBytes.Length > 100);
        Assert.Equal("%PDF", Encoding.ASCII.GetString(pdfBytes, 0, 4));

        var skillGapCsvRecord = await managerService.GenerateReportAsync(
            manager.Id,
            new GenerateReportRequestDto("Skill gap summary", department.Id, today.AddDays(-1), today.AddDays(1), "CSV"));

        var (gapCsvBytes, _, _) = await managerService.DownloadReportAsync(manager.Id, skillGapCsvRecord.Id);
        var gapCsvText = Encoding.UTF8.GetString(gapCsvBytes);
        Assert.Contains("Test Employee", gapCsvText);
        Assert.Contains("API Security", gapCsvText);

        // Another manager cannot download this manager's report
        await Assert.ThrowsAsync<NotFoundException>(() =>
            managerService.DownloadReportAsync(otherManager.Id, assessmentCsvRecord.Id));

        // 7. Manager reports dashboard reflects archived reports
        var reportsOverview = await managerService.GetReportsAsync(manager.Id);
        Assert.Equal(3, reportsOverview.RecentReports.Count);
        Assert.Equal(1, reportsOverview.AssessedEmployeesCount);
    }

    [Fact]
    public async Task ManagerReports_FilterByDateRangeDepartmentAndRejectUnsupportedType()
    {
        await using var db = CreateDbContext();
        var (manager, _, employee, department, role, skill) = await SeedWorkspaceAsync(db);
        var otherDept = new Department { Name = "Finance" };
        db.Departments.Add(otherDept);

        var planTemplate = new LearningPlan
        {
            Title = "Security Plan",
            TargetRoleId = role.Id
        };
        var module = new LearningModule
        {
            LearningPlanId = planTemplate.Id,
            SkillId = skill.Id,
            Title = "OAuth2 Deep Dive",
            EstimatedHours = 2.0m
        };
        var employeePlan = new EmployeeLearningPlan
        {
            UserProfileId = employee.Id,
            LearningPlanId = planTemplate.Id
        };
        var completedDate = new DateTime(2026, 12, 5, 12, 0, 0, DateTimeKind.Utc);
        db.LearningPlans.Add(planTemplate);
        db.LearningModules.Add(module);
        db.EmployeeLearningPlans.Add(employeePlan);
        db.EmployeeModuleProgresses.Add(new EmployeeModuleProgress
        {
            EmployeeLearningPlanId = employeePlan.Id,
            LearningModuleId = module.Id,
            Status = ModuleProgressStatus.Completed,
            CompletedAtUtc = completedDate
        });
        await db.SaveChangesAsync();

        var managerService = new ManagerWorkspaceService(
            db,
            new StubAiServiceClient(),
            new ReportExporter(),
            new RecordingJobScheduler());

        // In-range and matching department includes the completed module
        var inRange = await managerService.GenerateReportAsync(
            manager.Id,
            new GenerateReportRequestDto("Training progress", department.Id, new DateOnly(2026, 12, 1), new DateOnly(2026, 12, 6), "CSV"));
        var (inRangeBytes, _, _) = await managerService.DownloadReportAsync(manager.Id, inRange.Id);
        Assert.Contains("OAuth2 Deep Dive", Encoding.UTF8.GetString(inRangeBytes));

        // Other department excludes the module
        var wrongDept = await managerService.GenerateReportAsync(
            manager.Id,
            new GenerateReportRequestDto("Training progress", otherDept.Id, new DateOnly(2026, 12, 1), new DateOnly(2026, 12, 6), "CSV"));
        var (wrongDeptBytes, _, _) = await managerService.DownloadReportAsync(manager.Id, wrongDept.Id);
        Assert.DoesNotContain("OAuth2 Deep Dive", Encoding.UTF8.GetString(wrongDeptBytes));

        // Out-of-range date excludes the module
        var outOfRange = await managerService.GenerateReportAsync(
            manager.Id,
            new GenerateReportRequestDto("Training progress", department.Id, new DateOnly(2026, 11, 1), new DateOnly(2026, 11, 30), "CSV"));
        var (outOfRangeBytes, _, _) = await managerService.DownloadReportAsync(manager.Id, outOfRange.Id);
        Assert.DoesNotContain("OAuth2 Deep Dive", Encoding.UTF8.GetString(outOfRangeBytes));

        // Unsupported report type throws ValidationDomainException
        await Assert.ThrowsAsync<ValidationDomainException>(() =>
            managerService.GenerateReportAsync(
                manager.Id,
                new GenerateReportRequestDto("Unsupported report", null, new DateOnly(2026, 12, 1), new DateOnly(2026, 12, 6), "CSV")));
    }

    [Fact]
    public async Task SaveReportSchedule_UpsertsWhenActiveAndRemovesWhenInactive()
    {
        await using var db = CreateDbContext();
        var (manager, _, _, _, _, _) = await SeedWorkspaceAsync(db);
        var scheduler = new RecordingJobScheduler();
        var managerService = new ManagerWorkspaceService(db, new StubAiServiceClient(), new ReportExporter(), scheduler);

        var active = await managerService.SaveReportScheduleAsync(
            manager.Id,
            new SaveReportScheduleDto("Assessment summary", "0 9 1 * *", "manager@example.test", true));

        Assert.True(active.IsActive);
        Assert.Single(scheduler.UpsertedJobs);
        Assert.Empty(scheduler.RemovedJobs);

        var inactive = await managerService.SaveReportScheduleAsync(
            manager.Id,
            new SaveReportScheduleDto("Assessment summary", "0 9 1 * *", "manager@example.test", false));

        Assert.False(inactive.IsActive);
        Assert.Single(scheduler.RemovedJobs);
        Assert.Equal(active.Id, scheduler.RemovedJobs[0]);
    }

    private static ApplicationDbContext CreateDbContext()
    {
        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        return new ApplicationDbContext(options);
    }

    private static async Task<(UserProfile Manager, UserProfile OtherManager, UserProfile Employee, Department Department, JobRole Role, Skill Skill)> SeedWorkspaceAsync(
        ApplicationDbContext db)
    {
        var department = new Department { Name = "Engineering" };
        var role = new JobRole
        {
            Title = "Backend Engineer",
            Department = department,
            DepartmentId = department.Id
        };
        var skill = new Skill { Code = "SEC", Name = "API Security" };
        var requirement = new RoleSkillRequirement
        {
            JobRole = role,
            JobRoleId = role.Id,
            Skill = skill,
            SkillId = skill.Id,
            RequiredLevel = 4
        };
        var manager = new UserProfile
        {
            IdentityUserId = Guid.NewGuid(),
            FullName = "Test Manager",
            Email = "manager@example.test",
            EmployeeCode = "MGR001",
            Role = UserRole.Manager,
            ApprovalStatus = ApprovalStatus.Active,
            Department = department,
            DepartmentId = department.Id
        };
        var otherManager = new UserProfile
        {
            IdentityUserId = Guid.NewGuid(),
            FullName = "Other Manager",
            Email = "other-manager@example.test",
            EmployeeCode = "MGR002",
            Role = UserRole.Manager,
            ApprovalStatus = ApprovalStatus.Active,
            Department = department,
            DepartmentId = department.Id
        };
        var employee = new UserProfile
        {
            IdentityUserId = Guid.NewGuid(),
            FullName = "Test Employee",
            Email = "employee@example.test",
            EmployeeCode = "EMP001",
            Role = UserRole.Employee,
            ApprovalStatus = ApprovalStatus.Active,
            Department = department,
            DepartmentId = department.Id,
            TargetRole = role,
            TargetRoleId = role.Id
        };

        db.Departments.Add(department);
        db.JobRoles.Add(role);
        db.Skills.Add(skill);
        db.RoleSkillRequirements.Add(requirement);
        db.UserProfiles.AddRange(manager, otherManager, employee);
        await db.SaveChangesAsync();

        return (manager, otherManager, employee, department, role, skill);
    }

    private sealed class StubAiServiceClient : IAiServiceClient
    {
        public Task<AiClusterAnalysisResponseDto> AnalyzeSkillClustersAsync(AiClusterAnalysisRequestDto request, CancellationToken ct = default) =>
            Task.FromResult(new AiClusterAnalysisResponseDto("Stub", request.Employees.Count, new List<AiClusterResultDto>()));

        public Task<AiGeneratePlanResponseDto> GenerateLearningPlanAsync(AiGeneratePlanRequestDto request, CancellationToken ct = default) =>
            throw new NotSupportedException();

        public Task<AiGenerateAssessmentQuestionsResponseDto> GenerateAssessmentQuestionsAsync(AiGenerateAssessmentQuestionsRequestDto request, CancellationToken ct = default) =>
            throw new NotSupportedException();

        public Task<AiChatReplyDto> ChatAsync(AiChatRequestDto request, CancellationToken ct = default) =>
            throw new NotSupportedException();

        public Task<AiResourceRecommendationResponseDto> RecommendResourcesAsync(AiResourceRecommendationRequestDto request, CancellationToken ct = default) =>
            throw new NotSupportedException();
    }

    private sealed class RecordingJobScheduler : IBackgroundJobScheduler
    {
        public List<(Guid ScheduleId, string CronExpression)> UpsertedJobs { get; } = new();
        public List<Guid> RemovedJobs { get; } = new();

        public void EnqueueTrainingReminderNotification(Guid employeeProfileId, string message) { }

        public void UpsertScheduledReportJob(Guid scheduleId, string cronExpression) =>
            UpsertedJobs.Add((scheduleId, cronExpression));

        public void RemoveScheduledReportJob(Guid scheduleId) =>
            RemovedJobs.Add(scheduleId);
    }
}
