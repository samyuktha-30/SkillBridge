using Microsoft.EntityFrameworkCore;
using SkillBridge.Application.Common.Interfaces;
using SkillBridge.Application.DTOs;
using SkillBridge.Application.Services;
using SkillBridge.Domain.Entities;
using SkillBridge.Domain.Enums;
using SkillBridge.Infrastructure.Persistence;
using Xunit;

namespace SkillBridge.UnitTests;

public class ManagerWorkspaceServiceTests
{
    [Fact]
    public async Task SkillGapAnalyticsIncludesRoleRequirementsWithoutStoredAssessmentRows()
    {
        await using var db = CreateDbContext();
        var department = new Department { Name = "Engineering" };
        var role = new JobRole
        {
            Title = "Software Developer",
            Department = department,
            DepartmentId = department.Id
        };
        var assessedSkill = new Skill { Code = "CSD", Name = "C# & .NET API" };
        var unassessedSkill = new Skill { Code = "CLOUD", Name = "Cloud Fundamentals" };
        var employee = new UserProfile
        {
            IdentityUserId = Guid.NewGuid(),
            FullName = "Test Employee",
            Email = "employee@example.test",
            EmployeeCode = "EMP00001",
            Role = UserRole.Employee,
            ApprovalStatus = ApprovalStatus.Active,
            TargetRole = role,
            TargetRoleId = role.Id
        };

        db.RoleSkillRequirements.AddRange(
            new RoleSkillRequirement { JobRole = role, JobRoleId = role.Id, Skill = assessedSkill, SkillId = assessedSkill.Id, RequiredLevel = 4 },
            new RoleSkillRequirement { JobRole = role, JobRoleId = role.Id, Skill = unassessedSkill, SkillId = unassessedSkill.Id, RequiredLevel = 4 });
        db.EmployeeSkills.Add(new EmployeeSkill
        {
            UserProfile = employee,
            UserProfileId = employee.Id,
            Skill = assessedSkill,
            SkillId = assessedSkill.Id,
            CurrentLevel = 2,
            TargetLevel = 4,
            GapScore = 2
        });
        await db.SaveChangesAsync();

        var aiClient = new CapturingAiServiceClient();
        var service = new ManagerWorkspaceService(db, aiClient, new FakeReportExporter(), new FakeJobScheduler());

        var result = await service.GetSkillGapAnalyticsAsync(Guid.NewGuid(), null, null, null);

        Assert.Equal(1, result.AssessedEmployeesCount);
        Assert.Equal(1, result.EmployeesWithGapsCount);
        Assert.Equal(0, result.MeetingRequirementsCount);
        var missingSkill = result.EmployeeSkillGaps.Single(row => row.SkillName == "Cloud Fundamentals");
        Assert.Equal(1, missingSkill.CurrentLevel);
        Assert.Equal(4, missingSkill.RequiredLevel);
        Assert.Equal("-3 level", missingSkill.GapLabel);
        Assert.Contains(result.PrioritySkills, gap =>
            gap.SkillName == "Cloud Fundamentals" && gap.EmployeesBelowCount == 1);
        Assert.Equal(3, aiClient.LastRequest!.Employees.Single().GapScores["Cloud Fundamentals"]);
    }

    private static ApplicationDbContext CreateDbContext()
    {
        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        return new ApplicationDbContext(options);
    }

    private sealed class CapturingAiServiceClient : IAiServiceClient
    {
        public AiClusterAnalysisRequestDto? LastRequest { get; private set; }

        public Task<AiClusterAnalysisResponseDto> AnalyzeSkillClustersAsync(
            AiClusterAnalysisRequestDto request,
            CancellationToken ct = default)
        {
            LastRequest = request;
            return Task.FromResult(new AiClusterAnalysisResponseDto(
                "Test rule-based analysis",
                request.Employees.Count,
                new List<AiClusterResultDto>()));
        }

        public Task<AiGeneratePlanResponseDto> GenerateLearningPlanAsync(AiGeneratePlanRequestDto request, CancellationToken ct = default) =>
            throw new NotSupportedException();

        public Task<AiGenerateAssessmentQuestionsResponseDto> GenerateAssessmentQuestionsAsync(
            AiGenerateAssessmentQuestionsRequestDto request,
            CancellationToken ct = default) =>
            throw new NotSupportedException();

        public Task<AiChatReplyDto> ChatAsync(AiChatRequestDto request, CancellationToken ct = default) =>
            throw new NotSupportedException();

        public Task<AiResourceRecommendationResponseDto> RecommendResourcesAsync(
            AiResourceRecommendationRequestDto request,
            CancellationToken ct = default) =>
            throw new NotSupportedException();
    }

    private sealed class FakeReportExporter : IReportExporter
    {
        public byte[] ExportSkillGapCsv(IEnumerable<EmployeeSkillGapRowDto> rows) => throw new NotSupportedException();

        public byte[] ExportSummaryCsv(
            string reportTitle,
            IEnumerable<(string Col1, string Col2, string Col3, string Col4)> rows,
            string[] headers) => throw new NotSupportedException();

        public byte[] ExportSummaryPdf(
            string reportTitle,
            string departmentName,
            string generatedBy,
            IEnumerable<(string Col1, string Col2, string Col3, string Col4)> rows,
            string[] headers) => throw new NotSupportedException();
    }

    private sealed class FakeJobScheduler : IBackgroundJobScheduler
    {
        public void EnqueueTrainingReminderNotification(Guid employeeProfileId, string message) => throw new NotSupportedException();
        public void UpsertScheduledReportJob(Guid scheduleId, string cronExpression) => throw new NotSupportedException();
        public void RemoveScheduledReportJob(Guid scheduleId) => throw new NotSupportedException();
    }
}
