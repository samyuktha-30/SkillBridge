using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using SkillBridge.Application.Common.Interfaces;
using SkillBridge.Application.DTOs;
using SkillBridge.Application.Services;
using SkillBridge.Domain.Entities;
using SkillBridge.Domain.Enums;
using SkillBridge.Domain.Exceptions;
using SkillBridge.Infrastructure.Persistence;
using Xunit;

namespace SkillBridge.UnitTests;

public class AuthServiceTests
{
    [Fact]
    public async Task LoginAsync_RejectsInvalidPasswordWithoutIssuingTokens()
    {
        await using var db = CreateDbContext();
        var profile = await AddProfileAsync(db, UserRole.Manager, ApprovalStatus.Active);
        var jwt = new FakeJwtTokenService();
        var service = CreateService(db, "correct-password", jwt);

        var exception = await Assert.ThrowsAsync<UnauthorizedDomainException>(() =>
            service.LoginAsync(new LoginRequestDto(profile.Email, "wrong-password", "Manager")));

        Assert.Equal("Invalid email or password.", exception.Message);
        Assert.False(jwt.AccessTokenGenerated);
        Assert.False(jwt.RefreshTokenGenerated);
        Assert.Empty(await db.RefreshTokens.ToListAsync());
    }

    [Fact]
    public async Task LoginAsync_RejectsPendingManagerWithValidPasswordWithoutIssuingTokens()
    {
        await using var db = CreateDbContext();
        var profile = await AddProfileAsync(db, UserRole.Manager, ApprovalStatus.PendingApproval);
        var jwt = new FakeJwtTokenService();
        var service = CreateService(db, "correct-password", jwt);

        var exception = await Assert.ThrowsAsync<ForbiddenDomainException>(() =>
            service.LoginAsync(new LoginRequestDto(profile.Email, "correct-password", "Manager")));

        Assert.Equal("Your manager account is pending administrator approval.", exception.Message);
        Assert.False(jwt.AccessTokenGenerated);
        Assert.False(jwt.RefreshTokenGenerated);
        Assert.Empty(await db.RefreshTokens.ToListAsync());
    }

    [Theory]
    [InlineData(UserRole.Manager)]
    [InlineData(UserRole.Admin)]
    public async Task LoginAsync_AllowsActiveManagerAndAdminWithValidPassword(UserRole role)
    {
        await using var db = CreateDbContext();
        var profile = await AddProfileAsync(db, role, ApprovalStatus.Active);
        var jwt = new FakeJwtTokenService();
        var service = CreateService(db, "correct-password", jwt);

        var response = await service.LoginAsync(
            new LoginRequestDto(profile.Email, "correct-password", "Manager"));

        Assert.Equal(role.ToString(), response.User.Role);
        Assert.Equal("access-token", response.AccessToken);
        Assert.Equal("refresh-token", response.RefreshToken);
        Assert.True(jwt.AccessTokenGenerated);
        Assert.True(jwt.RefreshTokenGenerated);
        Assert.Single(await db.RefreshTokens.ToListAsync());
    }

    [Fact]
    public async Task GoogleAuthenticateAsync_CreatesEmployeeWithPendingApprovalWithoutTokens()
    {
        await using var db = CreateDbContext();
        var identity = new FakeIdentityAuthService("unused");
        var jwt = new FakeJwtTokenService();
        var service = CreateService(db, identity, jwt);

        var result = await service.GoogleAuthenticateAsync(
            new GoogleAuthIdentityDto("employee@example.test", "Google Employee", "Employee", "signup", null));

        Assert.True(result.RequiresApproval);
        Assert.Null(result.Auth);
        Assert.Equal("Employee", (await db.UserProfiles.SingleAsync()).Role.ToString());
        Assert.Equal(ApprovalStatus.PendingApproval, (await db.UserProfiles.SingleAsync()).ApprovalStatus);
        Assert.Single(await db.UserSettings.ToListAsync());
        Assert.False(jwt.AccessTokenGenerated);
        Assert.Empty(await db.RefreshTokens.ToListAsync());
        Assert.True(identity.ExternalUserCreated);
    }

    [Fact]
    public async Task GoogleAuthenticateAsync_ManagerSignupWithoutInvitationRequiresApproval()
    {
        await using var db = CreateDbContext();
        var jwt = new FakeJwtTokenService();
        var service = CreateService(db, new FakeIdentityAuthService("unused"), jwt);

        var result = await service.GoogleAuthenticateAsync(
            new GoogleAuthIdentityDto("manager@example.test", "Google Manager", "Manager", "signup", null));

        Assert.True(result.RequiresApproval);
        Assert.Null(result.Auth);
        Assert.Equal(ApprovalStatus.PendingApproval, (await db.UserProfiles.SingleAsync()).ApprovalStatus);
        Assert.False(jwt.AccessTokenGenerated);
        Assert.Empty(await db.RefreshTokens.ToListAsync());
    }

    [Fact]
    public async Task GoogleAuthenticateAsync_ValidManagerInvitationActivatesAccountAndIssuesTokens()
    {
        await using var db = CreateDbContext();
        db.ManagerInvitations.Add(new ManagerInvitation
        {
            Email = "manager@example.test",
            TokenHash = "hash-INVITE",
            ExpiresAtUtc = DateTime.UtcNow.AddDays(1)
        });
        await db.SaveChangesAsync();
        var jwt = new FakeJwtTokenService();
        var service = CreateService(db, new FakeIdentityAuthService("unused"), jwt);

        var result = await service.GoogleAuthenticateAsync(
            new GoogleAuthIdentityDto("manager@example.test", "Google Manager", "Manager", "signup", "invite"));

        Assert.False(result.RequiresApproval);
        Assert.Equal("access-token", result.Auth?.AccessToken);
        Assert.Equal(ApprovalStatus.Active, (await db.UserProfiles.SingleAsync()).ApprovalStatus);
        Assert.NotNull((await db.ManagerInvitations.SingleAsync()).AcceptedAtUtc);
        Assert.Single(await db.RefreshTokens.ToListAsync());
    }

    [Fact]
    public async Task GoogleAuthenticateAsync_AllowsActiveAccountAndIssuesTokens()
    {
        await using var db = CreateDbContext();
        var profile = await AddProfileAsync(db, UserRole.Employee, ApprovalStatus.Active);
        var jwt = new FakeJwtTokenService();
        var service = CreateService(db, new FakeIdentityAuthService("unused"), jwt);

        var result = await service.GoogleAuthenticateAsync(
            new GoogleAuthIdentityDto(profile.Email, profile.FullName, "Employee", "login", null));

        Assert.False(result.RequiresApproval);
        Assert.Equal("access-token", result.Auth?.AccessToken);
        Assert.Equal("refresh-token", result.Auth?.RefreshToken);
        Assert.Single(await db.RefreshTokens.ToListAsync());
    }

    [Fact]
    public async Task GoogleAuthenticateAsync_RejectsEmployeeAccountFromManagerPortal()
    {
        await using var db = CreateDbContext();
        var profile = await AddProfileAsync(db, UserRole.Employee, ApprovalStatus.Active);
        var jwt = new FakeJwtTokenService();
        var service = CreateService(db, new FakeIdentityAuthService("unused"), jwt);

        var exception = await Assert.ThrowsAsync<ForbiddenDomainException>(() =>
            service.GoogleAuthenticateAsync(
                new GoogleAuthIdentityDto(profile.Email, "Test User", "Manager", "login", null)));

        Assert.Contains("Employee portal", exception.Message);
        Assert.False(jwt.AccessTokenGenerated);
    }

    private static ApplicationDbContext CreateDbContext()
    {
        var options = new DbContextOptionsBuilder<ApplicationDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        return new ApplicationDbContext(options);
    }

    private static async Task<UserProfile> AddProfileAsync(
        ApplicationDbContext db,
        UserRole role,
        ApprovalStatus approvalStatus)
    {
        var profile = new UserProfile
        {
            IdentityUserId = Guid.NewGuid(),
            FullName = "Test User",
            Email = $"{Guid.NewGuid():N}@example.test",
            EmployeeCode = "TST-0001",
            Role = role,
            ApprovalStatus = approvalStatus
        };
        await db.UserProfiles.AddAsync(profile);
        await db.SaveChangesAsync();
        return profile;
    }

    private static AuthService CreateService(
        IApplicationDbContext db,
        string validPassword,
        FakeJwtTokenService jwt)
        => CreateService(db, new FakeIdentityAuthService(validPassword), jwt);

    private static AuthService CreateService(
        IApplicationDbContext db,
        FakeIdentityAuthService identity,
        FakeJwtTokenService jwt)
    {
        return new AuthService(
            db,
            identity,
            jwt,
            new ConfigurationBuilder().Build());
    }

    private sealed class FakeIdentityAuthService : IIdentityAuthService
    {
        private readonly string _validPassword;

        public FakeIdentityAuthService(string validPassword)
        {
            _validPassword = validPassword;
        }

        public bool ExternalUserCreated { get; private set; }

        public Task<(bool Succeeded, Guid IdentityUserId, string[] Errors)> CreateIdentityUserAsync(
            string email, string password, string roleName, CancellationToken ct = default)
            => throw new NotSupportedException();

        public Task<(bool Succeeded, Guid IdentityUserId, string[] Errors)> CreateExternalIdentityUserAsync(
            string email, string roleName, CancellationToken ct = default)
        {
            ExternalUserCreated = true;
            return Task.FromResult((true, Guid.NewGuid(), Array.Empty<string>()));
        }

        public Task<bool> CheckPasswordAsync(Guid identityUserId, string password, CancellationToken ct = default)
            => Task.FromResult(password == _validPassword);

        public Task<string?> GeneratePasswordResetTokenAsync(string email, CancellationToken ct = default)
            => throw new NotSupportedException();

        public Task<(bool Succeeded, string[] Errors)> ResetPasswordAsync(
            string email, string token, string newPassword, CancellationToken ct = default)
            => throw new NotSupportedException();

        public Task<(bool Succeeded, string[] Errors)> ChangePasswordAsync(
            Guid identityUserId, string currentPassword, string newPassword, CancellationToken ct = default)
            => throw new NotSupportedException();

        public Task DeleteIdentityUserAsync(Guid identityUserId, CancellationToken ct = default)
            => throw new NotSupportedException();
    }

    private sealed class FakeJwtTokenService : IJwtTokenService
    {
        public bool AccessTokenGenerated { get; private set; }
        public bool RefreshTokenGenerated { get; private set; }

        public (string AccessToken, DateTime ExpiresAtUtc) GenerateAccessToken(UserProfile profile)
        {
            AccessTokenGenerated = true;
            return ("access-token", DateTime.UtcNow.AddMinutes(15));
        }

        public string GenerateOpaqueRefreshToken()
        {
            RefreshTokenGenerated = true;
            return "refresh-token";
        }

        public string HashToken(string rawToken) => $"hash-{rawToken}";
    }
}
