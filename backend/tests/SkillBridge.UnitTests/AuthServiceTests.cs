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
    {
        return new AuthService(
            db,
            new FakeIdentityAuthService(validPassword),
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

        public Task<(bool Succeeded, Guid IdentityUserId, string[] Errors)> CreateIdentityUserAsync(
            string email, string password, string roleName, CancellationToken ct = default)
            => throw new NotSupportedException();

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
