using FluentValidation;
using SkillBridge.Application.DTOs;
using SkillBridge.Domain.Enums;

namespace SkillBridge.Application.Validators;

public class EmployeeRegisterValidator : AbstractValidator<EmployeeRegisterRequestDto>
{
    public EmployeeRegisterValidator()
    {
        RuleFor(x => x.FullName).NotEmpty().MaximumLength(120);
        RuleFor(x => x.Email).NotEmpty().EmailAddress();
        RuleFor(x => x.Password).NotEmpty().MinimumLength(8)
            .Matches("[A-Z]").WithMessage("Password must contain an uppercase letter.")
            .Matches("[0-9]").WithMessage("Password must contain a digit.");
    }
}

public class ManagerRegisterValidator : AbstractValidator<ManagerRegisterRequestDto>
{
    public ManagerRegisterValidator()
    {
        RuleFor(x => x.FullName).NotEmpty().MaximumLength(120);
        RuleFor(x => x.Email).NotEmpty().EmailAddress();
        RuleFor(x => x.Password).NotEmpty().MinimumLength(8)
            .Matches("[A-Z]").WithMessage("Password must contain an uppercase letter.")
            .Matches("[0-9]").WithMessage("Password must contain a digit.");
    }
}

public class LoginRequestValidator : AbstractValidator<LoginRequestDto>
{
    public LoginRequestValidator()
    {
        RuleFor(x => x.Email).NotEmpty().EmailAddress();
        RuleFor(x => x.Password).NotEmpty();
    }
}

public class CreateCandidateValidator : AbstractValidator<CreateCandidateDto>
{
    public CreateCandidateValidator()
    {
        RuleFor(x => x.FullName).NotEmpty().MaximumLength(120);
        RuleFor(x => x.Email).NotEmpty().EmailAddress();
        RuleFor(x => x.JobRoleId).NotEmpty();
        RuleFor(x => x.DepartmentId).NotEmpty();
        RuleFor(x => x.Stage).NotEmpty();
    }
}

public class AssignLearningPlanValidator : AbstractValidator<AssignLearningPlanDto>
{
    public AssignLearningPlanValidator()
    {
        RuleFor(x => x.EmployeeId).NotEmpty();
        RuleFor(x => x.LearningPlanId).NotEmpty();
    }
}

public class SendChatMessageValidator : AbstractValidator<SendChatMessageRequestDto>
{
    public SendChatMessageValidator()
    {
        RuleFor(x => x.Mode).NotEmpty().Must(m => new[]
        {
            "Ask a Question", "Coding Help", "Explain Concept", "My Mistakes", "Practice Exercise"
        }.Contains(m)).WithMessage("Invalid AI Assistant mode.");
        RuleFor(x => x.Message).NotEmpty().MaximumLength(2000);
    }
}

public class GenerateReportValidator : AbstractValidator<GenerateReportRequestDto>
{
    public GenerateReportValidator()
    {
        RuleFor(x => x.ReportType)
            .Must(type => new[] { "Skill gap summary", "Assessment summary", "Training progress", "Proctoring summary" }
                .Contains(type, StringComparer.OrdinalIgnoreCase))
            .WithMessage("Choose a supported report type.");
        RuleFor(x => x.Format)
            .Must(format => format == "PDF" || format == "CSV")
            .WithMessage("Format must be PDF or CSV.");
        RuleFor(x => x.FromDate).NotEqual(default(DateOnly));
        RuleFor(x => x.ToDate).NotEqual(default(DateOnly));
        RuleFor(x => x.ToDate)
            .GreaterThanOrEqualTo(x => x.FromDate)
            .WithMessage("The end date must be on or after the start date.");
    }
}

public class SaveAssessmentValidator : AbstractValidator<SaveAssessmentRequestDto>
{
    public SaveAssessmentValidator()
    {
        RuleFor(x => x.Title).NotEmpty().MaximumLength(180);
        RuleFor(x => x.Description).MaximumLength(2000);
        RuleFor(x => x.JobRoleId).NotEmpty();
        RuleFor(x => x.DurationMinutes).InclusiveBetween(1, 240);
        RuleFor(x => x.Difficulty)
            .Must(value => Enum.GetNames<AssessmentDifficulty>().Contains(value, StringComparer.OrdinalIgnoreCase))
            .WithMessage("Difficulty must be Easy, Medium, or Hard.");
    }
}

public class SaveAssessmentQuestionValidator : AbstractValidator<SaveAssessmentQuestionRequestDto>
{
    public SaveAssessmentQuestionValidator()
    {
        RuleFor(x => x.SkillId).NotEmpty();
        RuleFor(x => x.Prompt).NotEmpty().MaximumLength(1000);
        RuleFor(x => x.Options)
            .NotNull()
            .Must(options => options != null && options.Count is >= 2 and <= 5)
            .WithMessage("Provide between two and five answer options.");
        RuleForEach(x => x.Options).NotEmpty().MaximumLength(300);
        RuleFor(x => x.Options)
            .Must(options => options != null &&
                             options.All(option => !string.IsNullOrWhiteSpace(option)) &&
                             options.Select(option => option.Trim())
                                 .Distinct(StringComparer.OrdinalIgnoreCase).Count() == options.Count)
            .When(x => x.Options != null)
            .WithMessage("Answer options must be distinct.");
        RuleFor(x => x.CorrectOptionIndex)
            .GreaterThanOrEqualTo(0)
            .Must((request, index) => request.Options != null && index < request.Options.Count)
            .WithMessage("Select one of the provided options as the correct answer.");
        RuleFor(x => x.Weight).InclusiveBetween(1, 100);
    }
}

public class AssignAssessmentEmployeesValidator : AbstractValidator<AssignAssessmentEmployeesRequestDto>
{
    public AssignAssessmentEmployeesValidator()
    {
        RuleFor(x => x.EmployeeIds)
            .NotNull()
            .NotEmpty()
            .Must(ids => ids != null && ids.Count <= 200)
            .WithMessage("Select between one and 200 employees.");
        RuleFor(x => x.EmployeeIds)
            .Must(ids => ids.Distinct().Count() == ids.Count)
            .When(x => x.EmployeeIds != null)
            .WithMessage("Employee selections must be unique.");
        RuleForEach(x => x.EmployeeIds).NotEmpty();
    }
}
