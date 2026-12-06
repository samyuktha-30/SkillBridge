using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.RateLimiting;

namespace SkillBridge.API.RateLimiting;

public static class ProctoringRateLimitPolicy
{
    public const string Name = "proctoring-violations";
    public const int PermitLimit = 20;

    public static RateLimitPartition<string> GetEmployeeConcurrencyPartition(HttpContext context)
    {
        var profileId = context.User.FindFirst("profile_id")?.Value ?? "anonymous";

        return RateLimitPartition.GetConcurrencyLimiter(
            profileId,
            _ => new ConcurrencyLimiterOptions
            {
                PermitLimit = 1,
                QueueLimit = 0,
                QueueProcessingOrder = QueueProcessingOrder.OldestFirst
            });
    }

    public static RateLimitPartition<string> GetGlobalPartition(HttpContext context)
    {
        var isProctoringViolationRequest =
            context.Request.RouteValues.ContainsKey("attemptId") &&
            context.Request.Path.Value?.EndsWith(
                "/proctoring-violations",
                StringComparison.OrdinalIgnoreCase) == true;

        return isProctoringViolationRequest
            ? GetEmployeeConcurrencyPartition(context)
            : RateLimitPartition.GetNoLimiter("not-proctoring");
    }

    public static RateLimitPartition<string> GetPartition(HttpContext context)
    {
        var profileId = context.User.FindFirst("profile_id")?.Value ?? "anonymous";

        return RateLimitPartition.GetFixedWindowLimiter(
            profileId,
            _ => new FixedWindowRateLimiterOptions
            {
                AutoReplenishment = true,
                PermitLimit = PermitLimit,
                QueueLimit = 0,
                Window = TimeSpan.FromMinutes(1)
            });
    }
}
