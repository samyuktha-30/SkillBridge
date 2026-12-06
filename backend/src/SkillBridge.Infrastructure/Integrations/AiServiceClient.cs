using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.Logging;
using SkillBridge.Application.Common.Interfaces;
using SkillBridge.Application.DTOs;
using SkillBridge.Domain.Exceptions;

namespace SkillBridge.Infrastructure.Integrations;

public class AiServiceClient : IAiServiceClient
{
    private readonly HttpClient _http;
    private readonly ILogger<AiServiceClient> _logger;

    private static readonly JsonSerializerOptions JsonOptions = new()
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true
    };

    public AiServiceClient(HttpClient http, ILogger<AiServiceClient> logger)
    {
        _http = http;
        _logger = logger;
    }

    public async Task<AiClusterAnalysisResponseDto> AnalyzeSkillClustersAsync(
        AiClusterAnalysisRequestDto request, CancellationToken ct = default)
    {
        try
        {
            var response = await _http.PostAsJsonAsync("/ai/v1/analysis/skill-clusters", request, JsonOptions, ct);
            if (!response.IsSuccessStatusCode)
            {
                var err = await response.Content.ReadAsStringAsync(ct);
                _logger.LogWarning("AI cluster endpoint returned {StatusCode}: {Body}", response.StatusCode, err);
                throw new DomainException($"AI Service error ({(int)response.StatusCode}): Unable to run skill cluster analysis.");
            }

            return await response.Content.ReadFromJsonAsync<AiClusterAnalysisResponseDto>(JsonOptions, ct)
                ?? throw new DomainException("AI Service returned an empty skill cluster response.");
        }
        catch (HttpRequestException ex)
        {
            _logger.LogError(ex, "Unable to reach Python FastAPI AI service for skill clustering.");
            throw new DomainException("Python FastAPI AI service is unreachable. Start ai-service on port 8000 and retry.");
        }
    }

    public async Task<AiGeneratePlanResponseDto> GenerateLearningPlanAsync(
        AiGeneratePlanRequestDto request, CancellationToken ct = default)
    {
        try
        {
            using var response = await _http.PostAsJsonAsync("/ai/v1/learning-plans/generate", request, JsonOptions, ct);
            if (!response.IsSuccessStatusCode)
            {
                var err = await response.Content.ReadAsStringAsync(ct);
                _logger.LogWarning("AI learning plan endpoint returned {StatusCode}: {Body}", response.StatusCode, err);

                if ((int)response.StatusCode == 429)
                {
                    throw new ExternalServiceException(
                        "Gemini rate limit reached. Wait briefly before trying again.", 429);
                }

                if (response.StatusCode == System.Net.HttpStatusCode.BadGateway)
                {
                    throw new ExternalServiceException(
                        "Gemini returned an invalid learning plan. Please regenerate.", 502);
                }

                throw new ExternalServiceException(
                    response.StatusCode == System.Net.HttpStatusCode.ServiceUnavailable
                        ? "Gemini is temporarily unavailable. Please try again shortly."
                        : "The AI learning-plan service could not complete the request.",
                    503);
            }

            return await response.Content.ReadFromJsonAsync<AiGeneratePlanResponseDto>(JsonOptions, ct)
                ?? throw new ExternalServiceException(
                    "The AI service returned an empty learning plan. Please regenerate.", 502);
        }
        catch (HttpRequestException ex)
        {
            _logger.LogError(ex, "Unable to reach Python FastAPI AI service for learning plan generation.");
            throw new ExternalServiceException(
                "The AI learning-plan service is unreachable. Start ai-service on port 8000 and retry.",
                503);
        }
        catch (TaskCanceledException ex) when (!ct.IsCancellationRequested)
        {
            _logger.LogWarning(ex, "AI learning-plan request timed out.");
            throw new ExternalServiceException(
                "AI learning-plan generation timed out. Please try again.", 503);
        }
        catch (JsonException ex)
        {
            _logger.LogWarning(ex, "AI learning-plan response did not match the expected structure.");
            throw new ExternalServiceException(
                "The AI service returned an invalid learning plan. Please regenerate.", 502);
        }
    }

    public async Task<AiGenerateAssessmentQuestionsResponseDto> GenerateAssessmentQuestionsAsync(
        AiGenerateAssessmentQuestionsRequestDto request, CancellationToken ct = default)
    {
        try
        {
            using var response = await _http.PostAsJsonAsync(
                "/ai/v1/assessments/questions/generate", request, JsonOptions, ct);
            if (!response.IsSuccessStatusCode)
            {
                _logger.LogWarning(
                    "AI question generation endpoint returned {StatusCode}",
                    response.StatusCode);

                if ((int)response.StatusCode == 429)
                {
                    throw new ExternalServiceException(
                        "Gemini rate limit reached. Wait briefly before trying again.", 429);
                }

                if (response.StatusCode == System.Net.HttpStatusCode.BadGateway)
                {
                    throw new ExternalServiceException(
                        "Gemini returned invalid or incomplete questions. Please generate again.", 502);
                }

                throw new ExternalServiceException(
                    response.StatusCode == System.Net.HttpStatusCode.ServiceUnavailable
                        ? "Gemini is temporarily unavailable. Please try again shortly."
                        : "The AI question generation service could not complete the request.",
                    503);
            }

            return await response.Content.ReadFromJsonAsync<AiGenerateAssessmentQuestionsResponseDto>(
                       JsonOptions, ct)
                   ?? throw new ExternalServiceException(
                       "The AI service returned an empty question response. Please generate again.", 502);
        }
        catch (HttpRequestException ex)
        {
            _logger.LogError(ex, "Unable to reach Python FastAPI AI service for question generation.");
            throw new ExternalServiceException(
                "The AI question generation service is unreachable. Start ai-service on port 8000 and retry.",
                503);
        }
        catch (TaskCanceledException ex) when (!ct.IsCancellationRequested)
        {
            _logger.LogWarning(ex, "AI question generation request timed out.");
            throw new ExternalServiceException(
                "AI question generation timed out. Please try again.", 503);
        }
        catch (JsonException ex)
        {
            _logger.LogWarning(ex, "AI question generation response did not match the expected structure.");
            throw new ExternalServiceException(
                "The AI service returned an invalid question response. Please generate again.", 502);
        }
    }

    public async Task<AiChatReplyDto> ChatAsync(AiChatRequestDto request, CancellationToken ct = default)
    {
        try
        {
            var response = await _http.PostAsJsonAsync("/ai/v1/assistant/chat", request, JsonOptions, ct);
            if (!response.IsSuccessStatusCode)
            {
                var err = await response.Content.ReadAsStringAsync(ct);
                _logger.LogWarning("AI assistant chat endpoint returned {StatusCode}: {Body}", response.StatusCode, err);
                throw new DomainException($"AI Service error ({(int)response.StatusCode}): AI Assistant could not reply.");
            }

            return await response.Content.ReadFromJsonAsync<AiChatReplyDto>(JsonOptions, ct)
                ?? throw new DomainException("AI Service returned an empty assistant reply.");
        }
        catch (HttpRequestException ex)
        {
            _logger.LogError(ex, "Unable to reach Python FastAPI AI service for AI Assistant chat.");
            throw new DomainException("Python FastAPI AI service is unreachable. Start ai-service on port 8000 and retry.");
        }
    }

    public async Task<AiResourceRecommendationResponseDto> RecommendResourcesAsync(
        AiResourceRecommendationRequestDto request, CancellationToken ct = default)
    {
        try
        {
            using var response = await _http.PostAsJsonAsync("/ai/v1/recommendations/resources", request, JsonOptions, ct);
            if (!response.IsSuccessStatusCode)
            {
                _logger.LogWarning("AI resource recommendations returned {StatusCode}", response.StatusCode);
                return new AiResourceRecommendationResponseDto(new List<AiRankedResourceDto>());
            }

            return await response.Content.ReadFromJsonAsync<AiResourceRecommendationResponseDto>(JsonOptions, ct)
                ?? new AiResourceRecommendationResponseDto(new List<AiRankedResourceDto>());
        }
        catch (HttpRequestException ex)
        {
            _logger.LogWarning(ex, "Python FastAPI AI service unavailable for optional resource ranking.");
            return new AiResourceRecommendationResponseDto(new List<AiRankedResourceDto>());
        }
        catch (TaskCanceledException ex) when (!ct.IsCancellationRequested)
        {
            _logger.LogWarning(ex, "Python FastAPI AI service timed out during optional resource ranking.");
            return new AiResourceRecommendationResponseDto(new List<AiRankedResourceDto>());
        }
        catch (JsonException ex)
        {
            _logger.LogWarning(ex, "Python FastAPI AI service returned malformed optional resource rankings.");
            return new AiResourceRecommendationResponseDto(new List<AiRankedResourceDto>());
        }
    }
}
