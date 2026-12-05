using System.Text;
using Microsoft.EntityFrameworkCore;
using SkillBridge.Application.Common.Interfaces;
using SkillBridge.Application.DTOs;
using SkillBridge.Domain.Enums;
using SkillBridge.Domain.Exceptions;

namespace SkillBridge.Application.Services;

public sealed class AssessmentQuestionGenerationService(
    IApplicationDbContext db,
    IAiServiceClient aiClient) : IAssessmentQuestionGenerationService
{
    public async Task<GenerateAssessmentQuestionsResponseDto> GenerateQuestionsAsync(
        Guid managerProfileId,
        Guid assessmentId,
        GenerateAssessmentQuestionsRequestDto request,
        CancellationToken ct = default)
    {
        var manager = await db.UserProfiles.AsNoTracking()
            .FirstOrDefaultAsync(user => user.Id == managerProfileId, ct)
            ?? throw new NotFoundException("Manager", managerProfileId);
        if (manager.ApprovalStatus != ApprovalStatus.Active ||
            manager.Role is not (UserRole.Manager or UserRole.Admin))
        {
            throw new ForbiddenDomainException("An active Manager or Admin account is required.");
        }

        var assessment = await db.Assessments.AsNoTracking()
            .FirstOrDefaultAsync(item =>
                item.Id == assessmentId && item.ManagerProfileId == managerProfileId, ct)
            ?? throw new NotFoundException("Assessment", assessmentId);
        if (assessment.Status != AssessmentLifecycleStatus.Draft)
        {
            throw new ConflictDomainException("AI questions can only be generated for a draft assessment.");
        }

        if (request.SkillId == Guid.Empty)
        {
            throw new ValidationDomainException("skillId", "Select a valid skill.");
        }

        if (!Enum.TryParse<AssessmentDifficulty>(request.Difficulty, true, out var difficulty) ||
            !Enum.IsDefined(difficulty))
        {
            throw new ValidationDomainException("difficulty", "Difficulty must be Easy, Medium, or Hard.");
        }

        if (request.NumberOfQuestions is not (5 or 10 or 15))
        {
            throw new ValidationDomainException("numberOfQuestions", "Choose 5, 10, or 15 questions.");
        }

        var skill = await db.Skills.AsNoTracking()
            .FirstOrDefaultAsync(item => item.Id == request.SkillId, ct)
            ?? throw new ValidationDomainException("skillId", "Select a valid skill.");

        var generated = await aiClient.GenerateAssessmentQuestionsAsync(
            new AiGenerateAssessmentQuestionsRequestDto(
                skill.Name,
                difficulty.ToString(),
                request.NumberOfQuestions),
            ct);
        if (generated.Questions is null || generated.Questions.Count != request.NumberOfQuestions)
        {
            throw new ExternalServiceException(
                "The AI service returned an incomplete question batch. Please generate again.", 503);
        }

        var existingPrompts = await db.AssessmentQuestions.AsNoTracking()
            .Where(question => question.AssessmentId == assessmentId)
            .Select(question => question.Prompt)
            .ToListAsync(ct);
        var seenPrompts = existingPrompts
            .Select(NormalizePrompt)
            .Where(prompt => prompt.Length > 0)
            .ToHashSet(StringComparer.Ordinal);
        var suggestions = new List<AssessmentQuestionSuggestionDto>();
        var warnings = new List<string>();

        foreach (var question in generated.Questions)
        {
            if (!IsValidQuestion(question))
            {
                warnings.Add("An empty or malformed AI question was skipped.");
                continue;
            }

            var normalizedPrompt = NormalizePrompt(question.Prompt);
            if (!seenPrompts.Add(normalizedPrompt))
            {
                warnings.Add("A duplicate question was skipped. Duplicates are checked against this batch and the assessment.");
                continue;
            }

            suggestions.Add(new AssessmentQuestionSuggestionDto(
                skill.Id,
                skill.Name,
                question.Prompt.Trim(),
                question.Options.Select(option => option.Trim()).ToList(),
                question.CorrectOptionIndex,
                1));
        }

        return new GenerateAssessmentQuestionsResponseDto(
            request.NumberOfQuestions,
            suggestions,
            warnings.Distinct(StringComparer.Ordinal).ToList(),
            "Review topic relevance and difficulty, verify each correct answer, and approve only the questions you want to add. Suggestions are not saved or published automatically.");
    }

    private static bool IsValidQuestion(AiGeneratedAssessmentQuestionDto? question)
        => question is not null &&
           !string.IsNullOrWhiteSpace(question.Prompt) &&
           question.Prompt.Trim().Length <= 1000 &&
           NormalizePrompt(question.Prompt).Length > 0 &&
           question.Options is { Count: 4 } &&
           question.Options.All(option =>
               !string.IsNullOrWhiteSpace(option) && option.Trim().Length <= 300) &&
           question.Options.Select(option => option.Trim())
               .Distinct(StringComparer.OrdinalIgnoreCase).Count() == 4 &&
           question.CorrectOptionIndex is >= 0 and < 4;

    private static string NormalizePrompt(string prompt)
    {
        var normalized = new StringBuilder(prompt.Length);
        foreach (var character in prompt)
        {
            if (char.IsLetterOrDigit(character))
            {
                normalized.Append(char.ToUpperInvariant(character));
            }
        }

        return normalized.ToString();
    }
}
