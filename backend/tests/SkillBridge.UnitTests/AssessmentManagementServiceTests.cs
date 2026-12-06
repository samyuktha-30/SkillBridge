using Microsoft.EntityFrameworkCore;
using SkillBridge.Application.Common.Interfaces;
using SkillBridge.Application.DTOs;
using SkillBridge.Application.Services;
using SkillBridge.Domain.Entities;
using SkillBridge.Domain.Enums;
using SkillBridge.Domain.Exceptions;
using SkillBridge.Infrastructure.Persistence;
using Xunit;

namespace SkillBridge.UnitTests;

public class AssessmentManagementServiceTests
{
    [Fact]
    public async Task ManagerCanCreateAssignPublishAndEmployeeCanCompleteAssessment()
    {
        await using var db = CreateDbContext();
        var (manager, employee, jobRole, skill) = await SeedAssessmentContextAsync(db);
        var managerService = new AssessmentManagementService(db);

        var draft = await managerService.CreateAssessmentAsync(manager.Id, CreateRequest(jobRole.Id));
        var generatedBatch = new AiGenerateAssessmentQuestionsResponseDto(
            Enumerable.Range(1, 5)
                .Select(index => GeneratedQuestion($"Generated test question {index}."))
                .ToList());
        var generationService = new AssessmentQuestionGenerationService(db, new FakeAiServiceClient(generatedBatch));
        var preview = await generationService.GenerateQuestionsAsync(
            manager.Id,
            draft.AssessmentId,
            new GenerateAssessmentQuestionsRequestDto
            {
                SkillId = skill.Id,
                Difficulty = "Easy",
                NumberOfQuestions = 5
            });

        Assert.Equal(5, preview.Questions.Count);
        Assert.Empty(await db.AssessmentQuestions.ToListAsync());
        var approvedQuestion = preview.Questions[0];
        var question = await managerService.AddQuestionAsync(
            manager.Id,
            draft.AssessmentId,
            new SaveAssessmentQuestionRequestDto
            {
                SkillId = approvedQuestion.SkillId,
                Prompt = approvedQuestion.Prompt,
                Options = approvedQuestion.Options,
                CorrectOptionIndex = approvedQuestion.CorrectOptionIndex,
                Weight = 5
            });

        await managerService.AssignEmployeesAsync(
            manager.Id,
            draft.AssessmentId,
            new AssignAssessmentEmployeesRequestDto { EmployeeIds = new List<Guid> { employee.Id } });
        var published = await managerService.PublishAsync(manager.Id, draft.AssessmentId);

        Assert.Equal("Published", published.Status);
        Assert.Single(published.Questions);
        Assert.Single(published.AssignedEmployees);
        Assert.Equal(question.QuestionId, published.Questions[0].QuestionId);

        var employeeService = new EmployeeWorkspaceService(db, null!, null!);
        var visibleAssessments = await employeeService.GetAssessmentsAsync(employee.Id, null, null, null);
        Assert.Contains(visibleAssessments.Assessments, item => item.AssessmentId == draft.AssessmentId);

        var session = await employeeService.StartAssessmentAsync(employee.Id, draft.AssessmentId);
        Assert.Single(session.Questions);
        Assert.Equal(new[] { "First", "Second", "Third", "Fourth" }, session.Questions[0].Options);

        var result = await employeeService.SubmitAssessmentAsync(
            employee.Id,
            draft.AssessmentId,
            new SubmitAssessmentRequestDto(
                session.AttemptId,
                new List<SubmitAnswerDto> { new(question.QuestionId, 1) }));

        Assert.Equal(100, result.ScorePercent);
        Assert.True(result.Passed);
        Assert.Equal(AssessmentAttemptStatus.Completed, (await db.AssessmentAttempts.SingleAsync()).Status);
        Assert.True((await db.AssessmentAnswers.SingleAsync()).IsCorrect);
        Assert.Equal(5, (await db.EmployeeSkills.SingleAsync()).CurrentLevel);
    }

    [Fact]
    public async Task UnassignedEmployeeCannotListOrStartManagerAssessment()
    {
        await using var db = CreateDbContext();
        var (manager, employee, jobRole, skill) = await SeedAssessmentContextAsync(db);
        var otherEmployee = await AddProfileAsync(db, UserRole.Employee, ApprovalStatus.Active);
        var legacyAssessment = new Assessment
        {
            Title = "Legacy published assessment",
            Subtitle = "Compatibility assessment",
            JobRoleId = jobRole.Id,
            JobRole = jobRole,
            Status = AssessmentLifecycleStatus.Published
        };
        db.Assessments.Add(legacyAssessment);
        await db.SaveChangesAsync();

        var managerService = new AssessmentManagementService(db);
        var draft = await managerService.CreateAssessmentAsync(manager.Id, CreateRequest(jobRole.Id));
        var question = await managerService.AddQuestionAsync(manager.Id, draft.AssessmentId, new SaveAssessmentQuestionRequestDto
        {
            SkillId = skill.Id,
            Prompt = "Question",
            Options = new List<string> { "A", "B" },
            CorrectOptionIndex = 0,
            Weight = 1
        });
        await managerService.AssignEmployeesAsync(
            manager.Id,
            draft.AssessmentId,
            new AssignAssessmentEmployeesRequestDto { EmployeeIds = new List<Guid> { employee.Id } });
        await managerService.PublishAsync(manager.Id, draft.AssessmentId);

        var employeeService = new EmployeeWorkspaceService(db, null!, null!);
        var otherEmployeeAssessments = await employeeService.GetAssessmentsAsync(otherEmployee.Id, null, null, null);
        Assert.Contains(otherEmployeeAssessments.Assessments, item => item.AssessmentId == legacyAssessment.Id);
        Assert.DoesNotContain(otherEmployeeAssessments.Assessments, item => item.AssessmentId == draft.AssessmentId);
        await Assert.ThrowsAsync<NotFoundException>(() => employeeService.StartAssessmentAsync(otherEmployee.Id, draft.AssessmentId));
    }

    [Fact]
    public async Task ExpiredSubmissionUsesOnlyAnswersSavedBeforeDeadline()
    {
        await using var db = CreateDbContext();
        var (employeeService, employeeId, assessmentId, questionId, session) =
            await CreateEmployeeAssessmentAsync(db, correctOptionIndex: 1);
        await employeeService.SaveAssessmentAnswerAsync(
            employeeId,
            assessmentId,
            session.AttemptId,
            new SaveAssessmentAnswerRequestDto(questionId, 1));

        var attempt = await db.AssessmentAttempts.SingleAsync();
        attempt.StartedAtUtc = DateTime.UtcNow.AddMinutes(-31);
        await db.SaveChangesAsync();

        var result = await employeeService.SubmitAssessmentAsync(
            employeeId,
            assessmentId,
            new SubmitAssessmentRequestDto(
                session.AttemptId,
                new List<SubmitAnswerDto> { new(questionId, 0) }));

        Assert.Equal(100, result.ScorePercent);
        var savedAnswer = await db.AssessmentAnswers.SingleAsync();
        Assert.Equal(1, savedAnswer.SelectedOptionIndex);
        Assert.True(savedAnswer.IsCorrect);
        await Assert.ThrowsAsync<ConflictDomainException>(() =>
            employeeService.SubmitAssessmentAsync(
                employeeId,
                assessmentId,
                new SubmitAssessmentRequestDto(session.AttemptId, new List<SubmitAnswerDto>())));
    }

    [Fact]
    public async Task ExpiredSubmissionDoesNotScoreAnUnansweredQuestionAsOptionZero()
    {
        await using var db = CreateDbContext();
        var (employeeService, employeeId, assessmentId, questionId, session) =
            await CreateEmployeeAssessmentAsync(db, correctOptionIndex: 0);

        var attempt = await db.AssessmentAttempts.SingleAsync();
        attempt.StartedAtUtc = DateTime.UtcNow.AddMinutes(-31);
        await db.SaveChangesAsync();

        var result = await employeeService.SubmitAssessmentAsync(
            employeeId,
            assessmentId,
            new SubmitAssessmentRequestDto(
                session.AttemptId,
                new List<SubmitAnswerDto> { new(questionId, 0) }));

        Assert.Equal(0, result.ScorePercent);
        Assert.Empty(await db.AssessmentAnswers.ToListAsync());
        Assert.Equal(0, Assert.Single(result.SkillBreakdown).CorrectCount);
    }

    [Fact]
    public async Task ManagerCannotReadAnotherManagersAssessment()
    {
        await using var db = CreateDbContext();
        var (manager, _, jobRole, _) = await SeedAssessmentContextAsync(db);
        var anotherManager = await AddProfileAsync(db, UserRole.Manager, ApprovalStatus.Active);
        var service = new AssessmentManagementService(db);
        var assessment = await service.CreateAssessmentAsync(manager.Id, CreateRequest(jobRole.Id));

        await Assert.ThrowsAsync<NotFoundException>(() =>
            service.GetAssessmentAsync(anotherManager.Id, assessment.AssessmentId));
    }

    [Fact]
    public async Task NonManagerCannotCreateAssessment()
    {
        await using var db = CreateDbContext();
        var (_, employee, jobRole, _) = await SeedAssessmentContextAsync(db);
        var service = new AssessmentManagementService(db);

        await Assert.ThrowsAsync<ForbiddenDomainException>(() =>
            service.CreateAssessmentAsync(employee.Id, CreateRequest(jobRole.Id)));
        Assert.Empty(await db.Assessments.ToListAsync());
    }

    [Fact]
    public async Task PublishingRequiresAtLeastOneAssignedEmployee()
    {
        await using var db = CreateDbContext();
        var (manager, _, jobRole, skill) = await SeedAssessmentContextAsync(db);
        var service = new AssessmentManagementService(db);
        var assessment = await service.CreateAssessmentAsync(manager.Id, CreateRequest(jobRole.Id));
        await service.AddQuestionAsync(manager.Id, assessment.AssessmentId, new SaveAssessmentQuestionRequestDto
        {
            SkillId = skill.Id,
            Prompt = "Question",
            Options = new List<string> { "A", "B" },
            CorrectOptionIndex = 0,
            Weight = 1
        });

        var exception = await Assert.ThrowsAsync<ValidationDomainException>(() =>
            service.PublishAsync(manager.Id, assessment.AssessmentId));

        Assert.Contains("assign", exception.Errors["assignments"][0], StringComparison.OrdinalIgnoreCase);
        Assert.Equal(AssessmentLifecycleStatus.Draft, (await db.Assessments.SingleAsync()).Status);
    }

    [Fact]
    public async Task QuestionValidationRejectsDuplicateOptions()
    {
        await using var db = CreateDbContext();
        var (manager, _, jobRole, skill) = await SeedAssessmentContextAsync(db);
        var service = new AssessmentManagementService(db);
        var assessment = await service.CreateAssessmentAsync(manager.Id, CreateRequest(jobRole.Id));

        var exception = await Assert.ThrowsAsync<ValidationDomainException>(() =>
            service.AddQuestionAsync(manager.Id, assessment.AssessmentId, new SaveAssessmentQuestionRequestDto
            {
                SkillId = skill.Id,
                Prompt = "Question",
                Options = new List<string> { "Same", "same" },
                CorrectOptionIndex = 0,
                Weight = 1
            }));

        Assert.Contains("options", exception.Errors.Keys);
        Assert.Empty(await db.AssessmentQuestions.ToListAsync());
    }

    [Fact]
    public async Task AiQuestionGenerationFiltersDuplicatesAndDoesNotSaveSuggestions()
    {
        await using var db = CreateDbContext();
        var (manager, _, jobRole, skill) = await SeedAssessmentContextAsync(db);
        var assessmentService = new AssessmentManagementService(db);
        var assessment = await assessmentService.CreateAssessmentAsync(manager.Id, CreateRequest(jobRole.Id));
        await assessmentService.AddQuestionAsync(manager.Id, assessment.AssessmentId, new SaveAssessmentQuestionRequestDto
        {
            SkillId = skill.Id,
            Prompt = "Select the correct answer.",
            Options = new List<string> { "One", "Two", "Three", "Four" },
            CorrectOptionIndex = 0,
            Weight = 1
        });

        var generated = new AiGenerateAssessmentQuestionsResponseDto(new List<AiGeneratedAssessmentQuestionDto>
        {
            GeneratedQuestion("Select the correct answer"),
            GeneratedQuestion("A new question"),
            GeneratedQuestion("A new question!"),
            GeneratedQuestion("Another question"),
            GeneratedQuestion("One more question")
        });
        var generationService = new AssessmentQuestionGenerationService(db, new FakeAiServiceClient(generated));

        var result = await generationService.GenerateQuestionsAsync(
            manager.Id,
            assessment.AssessmentId,
            new GenerateAssessmentQuestionsRequestDto
            {
                SkillId = skill.Id,
                Difficulty = "Easy",
                NumberOfQuestions = 5
            });

        Assert.Equal(5, result.RequestedCount);
        Assert.Equal(3, result.Questions.Count);
        Assert.NotEmpty(result.Warnings);
        Assert.Equal(1, await db.AssessmentQuestions.CountAsync());
    }

    [Fact]
    public async Task AiQuestionGenerationSkipsMalformedGeneratedQuestion()
    {
        await using var db = CreateDbContext();
        var (manager, _, jobRole, skill) = await SeedAssessmentContextAsync(db);
        var assessment = await new AssessmentManagementService(db)
            .CreateAssessmentAsync(manager.Id, CreateRequest(jobRole.Id));
        var questions = Enumerable.Range(0, 5)
            .Select(index => GeneratedQuestion($"Question {index}"))
            .ToList();
        questions[2] = questions[2] with { CorrectOptionIndex = 4 };
        var service = new AssessmentQuestionGenerationService(
            db,
            new FakeAiServiceClient(new AiGenerateAssessmentQuestionsResponseDto(questions)));

        var result = await service.GenerateQuestionsAsync(
            manager.Id,
            assessment.AssessmentId,
            new GenerateAssessmentQuestionsRequestDto
            {
                SkillId = skill.Id,
                Difficulty = "Hard",
                NumberOfQuestions = 5
            });

        Assert.Equal(4, result.Questions.Count);
        Assert.Contains(result.Warnings, warning => warning.Contains("malformed", StringComparison.OrdinalIgnoreCase));
    }

    private static AiGeneratedAssessmentQuestionDto GeneratedQuestion(string prompt) =>
        new(prompt, new List<string> { "First", "Second", "Third", "Fourth" }, 1);

    private sealed class FakeAiServiceClient(AiGenerateAssessmentQuestionsResponseDto questions) : IAiServiceClient
    {
        public Task<AiGenerateAssessmentQuestionsResponseDto> GenerateAssessmentQuestionsAsync(
            AiGenerateAssessmentQuestionsRequestDto request,
            CancellationToken ct = default) => Task.FromResult(questions);

        public Task<AiClusterAnalysisResponseDto> AnalyzeSkillClustersAsync(
            AiClusterAnalysisRequestDto request, CancellationToken ct = default) =>
            throw new NotSupportedException();

        public Task<AiGeneratePlanResponseDto> GenerateLearningPlanAsync(
            AiGeneratePlanRequestDto request, CancellationToken ct = default) =>
            throw new NotSupportedException();

        public Task<AiChatReplyDto> ChatAsync(AiChatRequestDto request, CancellationToken ct = default) =>
            throw new NotSupportedException();

        public Task<AiResourceRecommendationResponseDto> RecommendResourcesAsync(
            AiResourceRecommendationRequestDto request, CancellationToken ct = default) =>
            throw new NotSupportedException();
    }

    private static ApplicationDbContext CreateDbContext()
    {
        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        return new ApplicationDbContext(options);
    }

    private static async Task<(UserProfile Manager, UserProfile Employee, JobRole Role, Skill Skill)> SeedAssessmentContextAsync(
        ApplicationDbContext db)
    {
        var department = new Department { Name = "Engineering", Description = "Test department" };
        db.Departments.Add(department);
        var role = new JobRole
        {
            Title = "Software Developer",
            Description = "Test role",
            DepartmentId = department.Id,
            Department = department
        };
        var skill = new Skill { Code = "TEST", Name = "Test skill" };
        db.JobRoles.Add(role);
        db.Skills.Add(skill);

        var manager = await AddProfileAsync(db, UserRole.Manager, ApprovalStatus.Active);
        var employee = await AddProfileAsync(db, UserRole.Employee, ApprovalStatus.Active);
        employee.TargetRoleId = role.Id;
        employee.TargetRole = role;
        await db.SaveChangesAsync();
        return (manager, employee, role, skill);
    }

    private static async Task<UserProfile> AddProfileAsync(
        ApplicationDbContext db,
        UserRole role,
        ApprovalStatus approvalStatus)
    {
        var profile = new UserProfile
        {
            IdentityUserId = Guid.NewGuid(),
            FullName = $"{role} Test User",
            Email = $"{Guid.NewGuid():N}@example.test",
            EmployeeCode = Guid.NewGuid().ToString("N")[..8],
            Role = role,
            ApprovalStatus = approvalStatus
        };
        await db.UserProfiles.AddAsync(profile);
        await db.SaveChangesAsync();
        return profile;
    }

    private static async Task<(EmployeeWorkspaceService Service, Guid EmployeeId, Guid AssessmentId, Guid QuestionId, AssessmentSessionDto Session)>
        CreateEmployeeAssessmentAsync(ApplicationDbContext db, int correctOptionIndex)
    {
        var (manager, employee, jobRole, skill) = await SeedAssessmentContextAsync(db);
        var managerService = new AssessmentManagementService(db);
        var assessment = await managerService.CreateAssessmentAsync(manager.Id, CreateRequest(jobRole.Id));
        var question = await managerService.AddQuestionAsync(
            manager.Id,
            assessment.AssessmentId,
            new SaveAssessmentQuestionRequestDto
            {
                SkillId = skill.Id,
                Prompt = "Choose the correct option.",
                Options = new List<string> { "First", "Second" },
                CorrectOptionIndex = correctOptionIndex,
                Weight = 1
            });
        await managerService.AssignEmployeesAsync(
            manager.Id,
            assessment.AssessmentId,
            new AssignAssessmentEmployeesRequestDto { EmployeeIds = new List<Guid> { employee.Id } });
        await managerService.PublishAsync(manager.Id, assessment.AssessmentId);

        var employeeService = new EmployeeWorkspaceService(db, null!, null!);
        var session = await employeeService.StartAssessmentAsync(employee.Id, assessment.AssessmentId);
        return (employeeService, employee.Id, assessment.AssessmentId, question.QuestionId, session);
    }

    private static SaveAssessmentRequestDto CreateRequest(Guid jobRoleId) => new()
    {
        Title = "Integration assessment",
        Description = "Assessment created through the Manager workflow.",
        JobRoleId = jobRoleId,
        Difficulty = "Easy",
        DurationMinutes = 30
    };
}
