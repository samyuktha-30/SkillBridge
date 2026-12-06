
using SkillBridge.Domain.Common;

namespace SkillBridge.Domain.Entities;

public class ProctoringViolation : BaseEntity
{
    public Guid AttemptId { get; set; }
    public AssessmentAttempt Attempt { get; set; } = null!;

    public string ViolationType { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;

    public string? EvidenceFileName { get; set; }
    public DateTime OccurredAtUtc { get; set; }
}
