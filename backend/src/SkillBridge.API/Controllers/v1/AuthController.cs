using System.Text.Json;
using Google.Apis.Auth;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SkillBridge.API.Authentication;
using SkillBridge.Application.Common.Interfaces;
using SkillBridge.Application.DTOs;

namespace SkillBridge.API.Controllers.v1;

[ApiController]
[Route("api/v1/auth")]
public class AuthController : ControllerBase
{
    private readonly IAuthService _authService;
    private readonly ICurrentUserService _currentUser;
    private readonly IConfiguration _configuration;
    private readonly GoogleNonceStore _googleNonceStore;

    public AuthController(
        IAuthService authService,
        ICurrentUserService currentUser,
        IConfiguration configuration,
        GoogleNonceStore googleNonceStore)
    {
        _authService = authService;
        _currentUser = currentUser;
        _configuration = configuration;
        _googleNonceStore = googleNonceStore;
    }

    [HttpGet("google/config")]
    [AllowAnonymous]
    [ProducesResponseType(typeof(GoogleAuthConfigDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status503ServiceUnavailable)]
    public ActionResult<GoogleAuthConfigDto> GetGoogleConfig()
    {
        var clientId = _configuration["Google:ClientId"];
        if (string.IsNullOrWhiteSpace(clientId))
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new ProblemDetails
            {
                Status = StatusCodes.Status503ServiceUnavailable,
                Title = "Google sign-in is not configured.",
                Detail = "Configure Google:ClientId using .NET user-secrets."
            });
        }

        return Ok(new GoogleAuthConfigDto(clientId, _googleNonceStore.Create()));
    }

    [HttpPost("google")]
    [AllowAnonymous]
    [ProducesResponseType(typeof(GoogleAuthResponseDto), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<GoogleAuthResponseDto>> Google(
        [FromBody] GoogleAuthRequestDto request, CancellationToken ct)
    {
        var clientId = _configuration["Google:ClientId"];
        if (string.IsNullOrWhiteSpace(clientId))
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new ProblemDetails
            {
                Status = StatusCodes.Status503ServiceUnavailable,
                Title = "Google sign-in is not configured.",
                Detail = "Configure Google:ClientId using .NET user-secrets."
            });
        }

        if (string.IsNullOrWhiteSpace(request.Credential) ||
            string.IsNullOrWhiteSpace(request.Nonce) ||
            string.IsNullOrWhiteSpace(request.Role) ||
            string.IsNullOrWhiteSpace(request.Flow))
        {
            return BadRequest(new ProblemDetails
            {
                Status = StatusCodes.Status400BadRequest,
                Title = "Invalid Google sign-in request."
            });
        }

        GoogleJsonWebSignature.Payload payload;
        try
        {
            payload = await GoogleJsonWebSignature.ValidateAsync(
                request.Credential,
                new GoogleJsonWebSignature.ValidationSettings
                {
                    Audience = new[] { clientId }
                });
        }
        catch (InvalidJwtException)
        {
            throw new SkillBridge.Domain.Exceptions.UnauthorizedDomainException(
                "The Google credential is invalid or has expired. Please try again.");
        }

        var audienceMatches = payload.Audience switch
        {
            string audience => string.Equals(audience, clientId, StringComparison.Ordinal),
            IEnumerable<string> audiences => audiences.Contains(clientId, StringComparer.Ordinal),
            IEnumerable<object> audiences => audiences.Any(audience =>
                string.Equals(audience?.ToString(), clientId, StringComparison.Ordinal)),
            JsonElement { ValueKind: JsonValueKind.String } audience =>
                string.Equals(audience.GetString(), clientId, StringComparison.Ordinal),
            JsonElement { ValueKind: JsonValueKind.Array } audiences =>
                audiences.EnumerateArray().Any(audience =>
                    audience.ValueKind == JsonValueKind.String &&
                    string.Equals(audience.GetString(), clientId, StringComparison.Ordinal)),
            _ => string.Equals(payload.Audience?.ToString(), clientId, StringComparison.Ordinal)
        };

        if ((!string.Equals(payload.Issuer, "accounts.google.com", StringComparison.Ordinal) &&
             !string.Equals(payload.Issuer, "https://accounts.google.com", StringComparison.Ordinal)) ||
            !audienceMatches ||
            payload.EmailVerified != true ||
            string.IsNullOrWhiteSpace(payload.Email) ||
            string.IsNullOrWhiteSpace(payload.Subject))
        {
            throw new SkillBridge.Domain.Exceptions.UnauthorizedDomainException(
                "Google must provide a valid, verified email for this application.");
        }

        if (!string.Equals(payload.Nonce, request.Nonce, StringComparison.Ordinal) ||
            !_googleNonceStore.Consume(request.Nonce))
        {
            throw new SkillBridge.Domain.Exceptions.UnauthorizedDomainException(
                "The Google sign-in request expired or was already used. Please try again.");
        }

        var result = await _authService.GoogleAuthenticateAsync(
            new GoogleAuthIdentityDto(
                payload.Email,
                payload.Name ?? payload.Email,
                request.Role,
                request.Flow,
                request.InvitationCode),
            ct);
        return Ok(result);
    }

    [HttpPost("register/employee")]
[AllowAnonymous]
[ProducesResponseType(typeof(MessageResponseDto), StatusCodes.Status200OK)]
public async Task<ActionResult<MessageResponseDto>> RegisterEmployee(
    [FromBody] EmployeeRegisterRequestDto request, CancellationToken ct)
{
    return Ok(await _authService.RegisterEmployeeAsync(request, ct));
}

    [HttpPost("register/manager")]
    [AllowAnonymous]
    [ProducesResponseType(typeof(ManagerRegisterResultDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<ManagerRegisterResultDto>> RegisterManager(
        [FromBody] ManagerRegisterRequestDto request, CancellationToken ct)
    {
        return Ok(await _authService.RegisterManagerAsync(request, ct));
    }

    [HttpPost("login")]
    [AllowAnonymous]
    [ProducesResponseType(typeof(AuthResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<AuthResponseDto>> Login(
        [FromBody] LoginRequestDto request, CancellationToken ct)
    {
        return Ok(await _authService.LoginAsync(request, ct));
    }

    [HttpPost("refresh")]
    [AllowAnonymous]
    [ProducesResponseType(typeof(AuthResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<AuthResponseDto>> Refresh(
        [FromBody] RefreshTokenRequestDto request, CancellationToken ct)
    {
        return Ok(await _authService.RefreshAsync(request, ct));
    }

    [HttpPost("logout")]
    [AllowAnonymous]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> Logout([FromBody] LogoutRequestDto? request, CancellationToken ct)
    {
        await _authService.LogoutAsync(_currentUser.UserProfileId, request?.RefreshToken, ct);
        return NoContent();
    }

    [HttpPost("forgot-password")]
    [AllowAnonymous]
    [ProducesResponseType(typeof(ForgotPasswordResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<ForgotPasswordResponseDto>> ForgotPassword(
        [FromBody] ForgotPasswordRequestDto request, CancellationToken ct)
    {
        return Ok(await _authService.ForgotPasswordAsync(request, ct));
    }

    [HttpPost("reset-password")]
    [AllowAnonymous]
    [ProducesResponseType(typeof(MessageResponseDto), StatusCodes.Status200OK)]
    public async Task<ActionResult<MessageResponseDto>> ResetPassword(
        [FromBody] ResetPasswordRequestDto request, CancellationToken ct)
    {
        return Ok(await _authService.ResetPasswordAsync(request, ct));
    }
}
