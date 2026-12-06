using System.Security.Claims;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Logging.Abstractions;
using SkillBridge.API.Controllers.v1;
using SkillBridge.API.RateLimiting;
using SkillBridge.Application.Common.Interfaces;
using SkillBridge.Domain.Entities;
using SkillBridge.Domain.Enums;
using SkillBridge.Infrastructure.Persistence;
using Xunit;

namespace SkillBridge.UnitTests;

public class EmployeeControllerProctoringTests
{
    [Fact]
    public async Task ViolationCannotBeRecordedForAnotherEmployeesAttempt()
    {
        var (db, employeeId, attemptId, _) = await CreateDatabaseAsync();
        await using (db)
        {
            var root = CreateTempDirectory();
            try
            {
                var controller = CreateController(db, Guid.NewGuid(), root);

                var result = await controller.RecordProctoringViolation(
                    attemptId,
                    new RecordProctoringViolationForm { ViolationType = "tab-switch" },
                    CancellationToken.None);

                Assert.IsType<NotFoundObjectResult>(result);
                Assert.Empty(await db.ProctoringViolations.ToListAsync());
                Assert.Equal(employeeId, (await db.AssessmentAttempts.SingleAsync()).UserProfileId);
            }
            finally
            {
                DeleteTempDirectory(root);
            }
        }
    }

    [Fact]
    public async Task ViolationCannotBeRecordedAfterAttemptCompletion()
    {
        var (db, employeeId, attemptId, _) = await CreateDatabaseAsync(AssessmentAttemptStatus.Completed);
        await using (db)
        {
            var root = CreateTempDirectory();
            try
            {
                var controller = CreateController(db, employeeId, root);

                var result = await controller.RecordProctoringViolation(
                    attemptId,
                    new RecordProctoringViolationForm { ViolationType = "tab-switch" },
                    CancellationToken.None);

                Assert.IsType<ConflictObjectResult>(result);
                Assert.Equal(0, await db.ProctoringViolations.CountAsync());
            }
            finally
            {
                DeleteTempDirectory(root);
            }
        }
    }

    [Fact]
    public async Task EvidenceCannotBeUploadedAfterAttemptDeadline()
    {
        var (db, employeeId, attemptId, _) = await CreateDatabaseAsync(
            startedAtUtc: DateTime.UtcNow.AddMinutes(-31));
        await using (db)
        {
            var root = CreateTempDirectory();
            try
            {
                var controller = CreateController(db, employeeId, root);

                var result = await controller.RecordProctoringViolation(
                    attemptId,
                    CreateFormWithEvidence(),
                    CancellationToken.None);

                Assert.IsType<ConflictObjectResult>(result);
                Assert.Empty(Directory.GetFiles(root, "*", SearchOption.AllDirectories));
                Assert.Empty(await db.ProctoringViolations.ToListAsync());
            }
            finally
            {
                DeleteTempDirectory(root);
            }
        }
    }

    [Fact]
    public async Task EvidenceUploadIsRejectedWhenPerAttemptLimitIsReached()
    {
        var (db, employeeId, attemptId, _) = await CreateDatabaseAsync();
        await using (db)
        {
            db.ProctoringViolations.AddRange(
                Enumerable.Range(0, 5).Select(_ => new ProctoringViolation
                {
                    AttemptId = attemptId,
                    ViolationType = "no-face",
                    EvidenceFileName = $"{Guid.NewGuid():N}.jpg",
                    OccurredAtUtc = DateTime.UtcNow
                }));
            await db.SaveChangesAsync();

            var root = CreateTempDirectory();
            try
            {
                var controller = CreateController(db, employeeId, root);

                var result = await controller.RecordProctoringViolation(
                    attemptId,
                    CreateFormWithEvidence(),
                    CancellationToken.None);

                Assert.Equal(StatusCodes.Status429TooManyRequests, Assert.IsType<ObjectResult>(result).StatusCode);
                Assert.Empty(Directory.GetFiles(root, "*", SearchOption.AllDirectories));
                Assert.Equal(5, await db.ProctoringViolations.CountAsync());
            }
            finally
            {
                DeleteTempDirectory(root);
            }
        }
    }

    [Fact]
    public async Task ActiveAttemptStillRecordsViolationWithoutEvidence()
    {
        var (db, employeeId, attemptId, _) = await CreateDatabaseAsync();
        await using (db)
        {
            var root = CreateTempDirectory();
            try
            {
                var controller = CreateController(db, employeeId, root);

                var result = await controller.RecordProctoringViolation(
                    attemptId,
                    new RecordProctoringViolationForm { ViolationType = "tab-switch" },
                    CancellationToken.None);

                Assert.IsType<OkObjectResult>(result);
                var violation = await db.ProctoringViolations.SingleAsync();
                Assert.Equal("tab-switch", violation.ViolationType);
                Assert.Null(violation.EvidenceFileName);
            }
            finally
            {
                DeleteTempDirectory(root);
            }
        }
    }

    [Fact]
    public async Task FailedViolationSaveRemovesUploadedEvidenceFile()
    {
        var interceptor = new FailingSaveChangesInterceptor();
        var (db, employeeId, attemptId, _) = await CreateDatabaseAsync(interceptor: interceptor);
        await using (db)
        {
            interceptor.ShouldFail = true;
            var root = CreateTempDirectory();
            try
            {
                var controller = CreateController(db, employeeId, root);

                await Assert.ThrowsAsync<InvalidOperationException>(async () =>
                    await controller.RecordProctoringViolation(
                        attemptId,
                        CreateFormWithEvidence(),
                        CancellationToken.None));

                Assert.Empty(Directory.GetFiles(root, "*", SearchOption.AllDirectories));
            }
            finally
            {
                DeleteTempDirectory(root);
            }
        }
    }

    [Fact]
    public void ProctoringRateLimitAllowsTwentyRequestsPerUserPerMinute()
    {
        var context = new DefaultHttpContext();
        context.User = new ClaimsPrincipal(new ClaimsIdentity(
            new[] { new Claim("profile_id", Guid.NewGuid().ToString()) },
            "test"));
        var partition = ProctoringRateLimitPolicy.GetPartition(context);
        using var limiter = partition.Factory(partition.PartitionKey);

        for (var request = 0; request < ProctoringRateLimitPolicy.PermitLimit; request++)
        {
            Assert.True(limiter.AttemptAcquire().IsAcquired);
        }

        Assert.False(limiter.AttemptAcquire().IsAcquired);
    }

    [Fact]
    public void ProctoringRateLimitAllowsOnlyOneConcurrentRequestPerEmployee()
    {
        var context = new DefaultHttpContext();
        context.User = new ClaimsPrincipal(new ClaimsIdentity(
            new[] { new Claim("profile_id", Guid.NewGuid().ToString()) },
            "test"));
        context.Request.RouteValues["attemptId"] = Guid.NewGuid().ToString();
        context.Request.Path = "/api/v1/employee/assessments/attempts/test/proctoring-violations";
        var partition = ProctoringRateLimitPolicy.GetGlobalPartition(context);
        using var limiter = partition.Factory(partition.PartitionKey);

        var firstLease = limiter.AttemptAcquire();
        Assert.True(firstLease.IsAcquired);
        Assert.False(limiter.AttemptAcquire().IsAcquired);

        firstLease.Dispose();
        Assert.True(limiter.AttemptAcquire().IsAcquired);
    }

    private static async Task<(ApplicationDbContext Db, Guid EmployeeId, Guid AttemptId, FailingSaveChangesInterceptor? Interceptor)>
        CreateDatabaseAsync(
            AssessmentAttemptStatus status = AssessmentAttemptStatus.InProgress,
            DateTime? startedAtUtc = null,
            FailingSaveChangesInterceptor? interceptor = null)
    {
        var optionsBuilder = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString());
        if (interceptor != null)
        {
            optionsBuilder.AddInterceptors(interceptor);
        }

        var db = new ApplicationDbContext(optionsBuilder.Options);
        var department = new Department { Name = "Test department" };
        var jobRole = new JobRole
        {
            Title = "Test role",
            Department = department,
            DepartmentId = department.Id
        };
        var employee = new UserProfile
        {
            IdentityUserId = Guid.NewGuid(),
            FullName = "Test Employee",
            Email = $"{Guid.NewGuid():N}@example.test",
            EmployeeCode = Guid.NewGuid().ToString("N")[..8],
            Role = UserRole.Employee,
            ApprovalStatus = ApprovalStatus.Active
        };
        var assessment = new Assessment
        {
            Title = "Test assessment",
            JobRole = jobRole,
            JobRoleId = jobRole.Id,
            DurationMinutes = 30,
            Status = AssessmentLifecycleStatus.Published
        };
        var attempt = new AssessmentAttempt
        {
            Assessment = assessment,
            AssessmentId = assessment.Id,
            UserProfile = employee,
            UserProfileId = employee.Id,
            Status = status,
            StartedAtUtc = startedAtUtc ?? DateTime.UtcNow.AddMinutes(-1)
        };

        db.AddRange(department, jobRole, employee, assessment, attempt);
        await db.SaveChangesAsync();
        return (db, employee.Id, attempt.Id, interceptor);
    }

    private static EmployeeController CreateController(
        IApplicationDbContext db,
        Guid profileId,
        string contentRoot) =>
        new(
            null!,
            new TestCurrentUserService(profileId),
            db,
            new TestWebHostEnvironment(contentRoot),
            NullLogger<EmployeeController>.Instance);

    private static RecordProctoringViolationForm CreateFormWithEvidence()
    {
        var bytes = new byte[] { 0xFF, 0xD8, 0xFF, 0xD9 };
        var file = new FormFile(new MemoryStream(bytes), 0, bytes.Length, "Evidence", "capture.jpg")
        {
            Headers = new HeaderDictionary(),
            ContentType = "image/jpeg"
        };
        return new RecordProctoringViolationForm
        {
            ViolationType = "no-face",
            Evidence = file
        };
    }

    private static string CreateTempDirectory()
    {
        var path = Path.Combine(Path.GetTempPath(), $"SkillBridge-Proctoring-{Guid.NewGuid():N}");
        Directory.CreateDirectory(path);
        return path;
    }

    private static void DeleteTempDirectory(string path)
    {
        if (Directory.Exists(path))
        {
            Directory.Delete(path, recursive: true);
        }
    }

    private sealed class TestCurrentUserService(Guid profileId) : ICurrentUserService
    {
        public Guid? IdentityUserId => null;
        public Guid? UserProfileId => profileId;
        public string? Email => null;
        public UserRole? Role => UserRole.Employee;
    }

    private sealed class TestWebHostEnvironment(string contentRoot) : IWebHostEnvironment
    {
        public string ApplicationName { get; set; } = "SkillBridge.UnitTests";
        public IFileProvider WebRootFileProvider { get; set; } = new NullFileProvider();
        public string WebRootPath { get; set; } = contentRoot;
        public string EnvironmentName { get; set; } = "Development";
        public string ContentRootPath { get; set; } = contentRoot;
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }

    private sealed class FailingSaveChangesInterceptor : SaveChangesInterceptor
    {
        public bool ShouldFail { get; set; }

        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData,
            InterceptionResult<int> result,
            CancellationToken cancellationToken = default)
        {
            if (ShouldFail)
            {
                throw new InvalidOperationException("Simulated database save failure.");
            }

            return ValueTask.FromResult(result);
        }
    }
}
