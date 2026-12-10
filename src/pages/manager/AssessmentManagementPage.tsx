import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Card,
  CardContent,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  Grid,
  IconButton,
  MenuItem,
  Paper,
  Radio,
  RadioGroup,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import AssignmentOutlinedIcon from '@mui/icons-material/AssignmentOutlined';
import DeleteIcon from '@mui/icons-material/Delete';
import SearchIcon from '@mui/icons-material/Search';
import { ManagerWorkspaceLayout } from '../../layouts/ManagerWorkspaceLayout';
import { KpiCard } from '../../components/common/KpiCard';
import { authApi } from '../../api/authApi';
import { extractApiErrorMessage } from '../../api/axiosClient';
import { managerApi } from '../../api/managerApi';
import { ProctoringViolationsPanel } from './ProctoringViolationsPanel';
import type { JobRoleOption } from '../../types/common.types';
import type {
  AssessmentManagementDetailsDto,
  AssessmentManagementOptionsDto,
  AssessmentManagementSummaryDto,
} from '../../types/manager.types';
import { figmaTokens } from '../../theme/skillBridgeTheme';

type AssessmentForm = {
  title: string;
  description: string;
  jobRoleId: string;
  difficulty: string;
  durationMinutes: number;
};

type QuestionForm = {
  skillId: string;
  prompt: string;
  options: string[];
  correctOptionIndex: number;
  weight: number;
};

const emptyAssessmentForm: AssessmentForm = {
  title: '',
  description: '',
  jobRoleId: '',
  difficulty: 'Medium',
  durationMinutes: 30,
};

const emptyQuestionForm: QuestionForm = {
  skillId: '',
  prompt: '',
  options: ['', '', '', ''],
  correctOptionIndex: 0,
  weight: 1,
};

export function AssessmentManagementPage() {
  const [assessments, setAssessments] = useState<AssessmentManagementSummaryDto[]>([]);
  const [options, setOptions] = useState<AssessmentManagementOptionsDto>({ employees: [], skills: [] });
  const [jobRoles, setJobRoles] = useState<JobRoleOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [assessment, setAssessment] = useState<AssessmentManagementDetailsDto | null>(null);
  const [assessmentForm, setAssessmentForm] = useState<AssessmentForm>(emptyAssessmentForm);
  const [questionForm, setQuestionForm] = useState<QuestionForm>(emptyQuestionForm);
  const [newEmployeeIds, setNewEmployeeIds] = useState<string[]>([]);
  const [generationSkillId, setGenerationSkillId] = useState('');
  const [generationDifficulty, setGenerationDifficulty] = useState('Medium');
  const [generationCount, setGenerationCount] = useState<5 | 10 | 15>(5);
  const [generatedQuestions, setGeneratedQuestions] = useState<{
    skillId: string;
    skillName: string;
    prompt: string;
    options: string[];
    correctOptionIndex: number;
    weight: number;
  }[]>([]);
  const [generationWarnings, setGenerationWarnings] = useState<string[]>([]);
  const [generationReviewNotice, setGenerationReviewNotice] = useState('');
  const [generating, setGenerating] = useState(false);
  const generationInProgress = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [assessmentList, managementOptions, roles] = await Promise.all([
        managerApi.getAssessmentManagement(),
        managerApi.getAssessmentManagementOptions(),
        authApi.getJobRoles(),
      ]);
      setAssessments(assessmentList);
      setOptions(managementOptions);
      setJobRoles(roles);
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredAssessments = useMemo(() => assessments.filter((item) => {
    const matchesStatus = statusFilter === 'All' || item.status === statusFilter;
    const matchesSearch = `${item.title} ${item.description} ${item.targetRoleTitle}`
      .toLowerCase()
      .includes(search.trim().toLowerCase());
    return matchesStatus && matchesSearch;
  }), [assessments, search, statusFilter]);

  const refreshAssessment = async (assessmentId: string) => {
    const details = await managerApi.getManagedAssessment(assessmentId);
    setAssessment(details);
    setAssessmentForm({
      title: details.title,
      description: details.description,
      jobRoleId: details.jobRoleId,
      difficulty: details.difficulty,
      durationMinutes: details.durationMinutes,
    });
    return details;
  };

  const openNewAssessment = () => {
    setAssessment(null);
    setAssessmentForm({ ...emptyAssessmentForm, jobRoleId: jobRoles[0]?.id || '' });
    setQuestionForm({ ...emptyQuestionForm, skillId: options.skills[0]?.skillId || '' });
    setGenerationSkillId(options.skills[0]?.skillId || '');
    setGenerationDifficulty('Medium');
    setGenerationCount(5);
    setGeneratedQuestions([]);
    setGenerationWarnings([]);
    setGenerationReviewNotice('');
    setNewEmployeeIds([]);
    setError(null);
    setDialogOpen(true);
  };

  const openExistingAssessment = async (assessmentId: string) => {
    setError(null);
    try {
      await refreshAssessment(assessmentId);
      setQuestionForm({ ...emptyQuestionForm, skillId: options.skills[0]?.skillId || '' });
      setGenerationSkillId(options.skills[0]?.skillId || '');
      setGenerationDifficulty('Medium');
      setGenerationCount(5);
      setGeneratedQuestions([]);
      setGenerationWarnings([]);
      setGenerationReviewNotice('');
      setNewEmployeeIds([]);
      setDialogOpen(true);
    } catch (err) {
      setError(extractApiErrorMessage(err));
    }
  };

  const saveAssessment = async () => {
    setError(null);
    if (!assessmentForm.title.trim() || !assessmentForm.description.trim() || !assessmentForm.jobRoleId) {
      setError('Enter an assessment title and description, and choose a target role.');
      return;
    }
    if (!Number.isInteger(assessmentForm.durationMinutes) ||
        assessmentForm.durationMinutes < 1 ||
        assessmentForm.durationMinutes > 240) {
      setError('Duration must be between 1 and 240 minutes.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...assessmentForm,
        title: assessmentForm.title.trim(),
        description: assessmentForm.description.trim(),
      };
      const saved = assessment
        ? await managerApi.updateManagedAssessment(assessment.assessmentId, payload)
        : await managerApi.createManagedAssessment(payload);
      setAssessment(saved);
      setAssessmentForm({
        title: saved.title,
        description: saved.description,
        jobRoleId: saved.jobRoleId,
        difficulty: saved.difficulty,
        durationMinutes: saved.durationMinutes,
      });
      setSuccess(assessment ? 'Draft assessment updated.' : 'Draft assessment created.');
      await load();
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const addQuestion = async () => {
    if (!assessment) return;
    setError(null);
    const answers = questionForm.options.map((option) => option.trim());
    if (!questionForm.skillId || !questionForm.prompt.trim() ||
        answers.length < 2 || answers.some((answer) => !answer)) {
      setError('Choose a skill, enter a question, and fill in each answer option.');
      return;
    }
    if (new Set(answers.map((answer) => answer.toLowerCase())).size !== answers.length) {
      setError('Answer options must be unique.');
      return;
    }
    if (questionForm.correctOptionIndex >= answers.length) {
      setError('Choose one of the provided answers as correct.');
      return;
    }

    setSaving(true);
    try {
      await managerApi.addAssessmentQuestion(assessment.assessmentId, {
        ...questionForm,
        prompt: questionForm.prompt.trim(),
        options: answers,
      });
      await refreshAssessment(assessment.assessmentId);
      setQuestionForm({ ...emptyQuestionForm, skillId: options.skills[0]?.skillId || '' });
      setSuccess('Question added.');
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const generateQuestions = async () => {
    if (!assessment || assessment.status !== 'Draft' || generationInProgress.current) return;
    if (!generationSkillId) {
      setError('Choose a skill before generating questions.');
      return;
    }
    if (generatedQuestions.length > 0 &&
        !window.confirm('Replace the current AI question preview? Unsaved edits will be lost.')) {
      return;
    }

    generationInProgress.current = true;
    setGenerating(true);
    setError(null);
    setGenerationWarnings([]);
    setGenerationReviewNotice('');
    try {
      const result = await managerApi.generateAssessmentQuestions(assessment.assessmentId, {
        skillId: generationSkillId,
        difficulty: generationDifficulty,
        numberOfQuestions: generationCount,
      });
      setGeneratedQuestions(result.questions);
      setGenerationWarnings(result.warnings);
      setGenerationReviewNotice(result.reviewNotice);
      if (result.questions.length === 0) {
        setError('No valid new questions were returned. Review the warnings and try generating again.');
      } else {
        setSuccess(`${result.questions.length} question suggestions are ready for review. They have not been saved.`);
      }
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      generationInProgress.current = false;
      setGenerating(false);
    }
  };

  const updateGeneratedQuestion = (
    questionIndex: number,
    update: (question: typeof generatedQuestions[number]) => typeof generatedQuestions[number]
  ) => {
    setGeneratedQuestions((current) =>
      current.map((question, index) => index === questionIndex ? update(question) : question));
  };

  const approveGeneratedQuestion = async (questionIndex: number) => {
    if (!assessment || assessment.status !== 'Draft') return;
    const question = generatedQuestions[questionIndex];
    if (!question) return;
    const answers = question.options.map((option) => option.trim());
    if (!question.skillId || !question.prompt.trim() || answers.length !== 4 ||
        answers.some((answer) => !answer) || new Set(answers.map((answer) => answer.toLowerCase())).size !== 4 ||
        question.correctOptionIndex < 0 || question.correctOptionIndex >= 4 ||
        !Number.isInteger(question.weight) || question.weight < 1 || question.weight > 100) {
      setError('Fix the question, four distinct options, correct answer, and marks before approving it.');
      return;
    }
    const normalizePrompt = (prompt: string) => prompt.toLocaleLowerCase().replace(/[^a-z0-9]/g, '');
    const normalizedPrompt = normalizePrompt(question.prompt);
    if (assessment.questions.some((saved) => normalizePrompt(saved.prompt) === normalizedPrompt)) {
      setError('This question duplicates one already in the assessment. Edit or remove it before approval.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await managerApi.addAssessmentQuestion(assessment.assessmentId, {
        skillId: question.skillId,
        prompt: question.prompt.trim(),
        options: answers,
        correctOptionIndex: question.correctOptionIndex,
        weight: question.weight,
      });
      await refreshAssessment(assessment.assessmentId);
      setGeneratedQuestions((current) => current.filter((_, index) => index !== questionIndex));
      setSuccess('Approved question saved to the draft assessment. It has not been published.');
      await load();
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const assignEmployees = async () => {
    if (!assessment || newEmployeeIds.length === 0) return;
    setSaving(true);
    setError(null);
    try {
      await managerApi.assignAssessment(assessment.assessmentId, newEmployeeIds);
      await refreshAssessment(assessment.assessmentId);
      setNewEmployeeIds([]);
      setSuccess('Assessment assigned to selected employees.');
      await load();
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const publishAssessment = async () => {
    if (!assessment) return;
    setSaving(true);
    setError(null);
    try {
      await managerApi.publishAssessment(assessment.assessmentId);
      await refreshAssessment(assessment.assessmentId);
      await load();
      setSuccess('Assessment published to assigned employees.');
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const closeAssessment = async () => {
    if (!assessment) return;
    setSaving(true);
    setError(null);
    try {
      await managerApi.closeAssessment(assessment.assessmentId);
      await refreshAssessment(assessment.assessmentId);
      await load();
      setSuccess('Assessment closed.');
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const deleteAssessment = async () => {
    if (!assessment || !window.confirm('Delete this draft assessment? This cannot be undone.')) return;
    setSaving(true);
    setError(null);
    try {
      await managerApi.deleteManagedAssessment(assessment.assessmentId);
      setDialogOpen(false);
      setAssessment(null);
      await load();
      setSuccess('Draft assessment deleted.');
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const isDraft = !assessment || assessment.status === 'Draft';
  const assignedIds = new Set(assessment?.assignedEmployees.map((employee) => employee.employeeId) || []);
  const availableEmployees = options.employees.filter((employee) => !assignedIds.has(employee.employeeId));

  return (
    <ManagerWorkspaceLayout breadcrumb="Manager workspace">
      {error && <Alert severity="error" onClose={() => setError(null)} sx={{ mb: 2 }}>{error}</Alert>}
      {success && <Alert severity="success" onClose={() => setSuccess(null)} sx={{ mb: 2 }}>{success}</Alert>}

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 3, justifyContent: 'space-between', alignItems: { sm: 'center' } }}>
        <Box>
          <Typography variant="h3" sx={{ fontSize: { xs: '1.75rem', md: '2.1rem' }, mb: 0.5 }}>
            Assessment Management
          </Typography>
          <Typography color="text.secondary">
            Create MCQ assessments, assign them to employees, and publish when ready.
          </Typography>
        </Box>
        <Button variant="contained" startIcon={<AddIcon />} onClick={openNewAssessment}>
          Create Assessment
        </Button>
      </Stack>

      <Grid container spacing={2.25} sx={{ mb: 3 }}>
        <Grid size={{ xs: 12, sm: 4 }}>
          <KpiCard title="Total assessments" value={assessments.length} icon={<AssignmentOutlinedIcon />} />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <KpiCard title="Drafts" value={assessments.filter((item) => item.status === 'Draft').length} variant="ice" />
        </Grid>
        <Grid size={{ xs: 12, sm: 4 }}>
          <KpiCard title="Published" value={assessments.filter((item) => item.status === 'Published').length} variant="mint" />
        </Grid>
      </Grid>

      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 2.5 }}>
        <TextField
          size="small"
          fullWidth
          placeholder="Search title or target role"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          slotProps={{ input: { startAdornment: <SearchIcon fontSize="small" sx={{ mr: 1, color: 'text.secondary' }} /> } }}
        />
        <TextField select size="small" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} sx={{ minWidth: 170 }}>
          <MenuItem value="All">All statuses</MenuItem>
          <MenuItem value="Draft">Draft</MenuItem>
          <MenuItem value="Published">Published</MenuItem>
          <MenuItem value="Closed">Closed</MenuItem>
        </TextField>
      </Stack>

      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress /></Box>
      ) : filteredAssessments.length === 0 ? (
        <Paper elevation={0} sx={{ p: 5, textAlign: 'center', border: '1px solid', borderColor: 'divider', borderRadius: 3 }}>
          <Typography variant="h6" sx={{ mb: 0.5 }}>No assessments found</Typography>
          <Typography color="text.secondary">Create a draft assessment to start building your team quiz.</Typography>
        </Paper>
      ) : (
        <Grid container spacing={2}>
          {filteredAssessments.map((item) => (
            <Grid key={item.assessmentId} size={{ xs: 12, md: 6, lg: 4 }}>
              <Card
                variant="outlined"
                onClick={() => void openExistingAssessment(item.assessmentId)}
                sx={{ height: '100%', cursor: 'pointer', borderRadius: 3, '&:hover': { borderColor: figmaTokens.emerald } }}
              >
                <CardContent>
                  <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'flex-start', mb: 1 }}>
                    <Typography variant="h6" sx={{ fontWeight: 700, pr: 1 }}>{item.title}</Typography>
                    <Chip size="small" label={item.status} color={item.status === 'Published' ? 'success' : 'default'} />
                  </Stack>
                  <Typography variant="body2" color="text.secondary" sx={{ minHeight: 40, mb: 1.5 }}>
                    {item.description || 'No description'}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
                    {item.targetRoleTitle} · {item.difficulty} · {item.durationMinutes} min
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {item.questionCount} questions · {item.assignedEmployeesCount} assigned
                  </Typography>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}

      <Dialog open={dialogOpen} onClose={() => !saving && setDialogOpen(false)} fullWidth maxWidth="md">
        <DialogTitle>{assessment ? 'Assessment details' : 'Create assessment'}</DialogTitle>
        <DialogContent dividers>
          {error && <Alert severity="error" onClose={() => setError(null)} sx={{ mb: 2 }}>{error}</Alert>}
          <Stack spacing={2.25}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>Basic details</Typography>
            <TextField
              label="Title"
              required
              fullWidth
              value={assessmentForm.title}
              disabled={!isDraft || saving}
              onChange={(event) => setAssessmentForm((current) => ({ ...current, title: event.target.value }))}
            />
            <TextField
              label="Description"
              required
              fullWidth
              multiline
              minRows={2}
              value={assessmentForm.description}
              disabled={!isDraft || saving}
              onChange={(event) => setAssessmentForm((current) => ({ ...current, description: event.target.value }))}
            />
            <Grid container spacing={1.5}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  select
                  label="Target role"
                  fullWidth
                  value={assessmentForm.jobRoleId}
                  disabled={!isDraft || saving}
                  onChange={(event) => setAssessmentForm((current) => ({ ...current, jobRoleId: event.target.value }))}
                >
                  {jobRoles.map((role) => <MenuItem key={role.id} value={role.id}>{role.title}</MenuItem>)}
                </TextField>
              </Grid>
              <Grid size={{ xs: 6, sm: 3 }}>
                <TextField
                  select
                  label="Difficulty"
                  fullWidth
                  value={assessmentForm.difficulty}
                  disabled={!isDraft || saving}
                  onChange={(event) => setAssessmentForm((current) => ({ ...current, difficulty: event.target.value }))}
                >
                  {['Easy', 'Medium', 'Hard'].map((level) => <MenuItem key={level} value={level}>{level}</MenuItem>)}
                </TextField>
              </Grid>
              <Grid size={{ xs: 6, sm: 3 }}>
                <TextField
                  label="Duration (minutes)"
                  type="number"
                  fullWidth
                  value={assessmentForm.durationMinutes}
                  disabled={!isDraft || saving}
                  onChange={(event) => setAssessmentForm((current) => ({ ...current, durationMinutes: Number(event.target.value) }))}
                  slotProps={{ htmlInput: { min: 1, max: 240 } }}
                />
              </Grid>
            </Grid>
            {assessment?.status === 'Draft' && (
              <Button variant="outlined" disabled={saving} onClick={() => void saveAssessment()} sx={{ alignSelf: 'flex-start' }}>
                Save draft details
              </Button>
            )}

            {assessment && (
              <>
                {assessment.status === 'Draft' && (
                  <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
                    <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1.5 }}>Generate with AI</Typography>
                    <Stack spacing={1.5}>
                      <Alert severity="info">
                        {generationReviewNotice || 'AI suggestions are not saved automatically. Review topic relevance, difficulty and answers, then approve each question you want to add.'}
                      </Alert>
                      <Grid container spacing={1.5}>
                        <Grid size={{ xs: 12, sm: 6 }}>
                          <TextField
                            select
                            fullWidth
                            label="Skill or topic"
                            value={generationSkillId}
                            disabled={saving || generating}
                            onChange={(event) => setGenerationSkillId(event.target.value)}
                          >
                            {options.skills.map((skill) => (
                              <MenuItem key={skill.skillId} value={skill.skillId}>{skill.name}</MenuItem>
                            ))}
                          </TextField>
                        </Grid>
                        <Grid size={{ xs: 6, sm: 3 }}>
                          <TextField
                            select
                            fullWidth
                            label="Difficulty"
                            value={generationDifficulty}
                            disabled={saving || generating}
                            onChange={(event) => setGenerationDifficulty(event.target.value)}
                          >
                            {['Easy', 'Medium', 'Hard'].map((level) => <MenuItem key={level} value={level}>{level}</MenuItem>)}
                          </TextField>
                        </Grid>
                        <Grid size={{ xs: 6, sm: 3 }}>
                          <TextField
                            select
                            fullWidth
                            label="Number of questions"
                            value={generationCount}
                            disabled={saving || generating}
                            onChange={(event) => setGenerationCount(Number(event.target.value) as 5 | 10 | 15)}
                          >
                            {[5, 10, 15].map((count) => <MenuItem key={count} value={count}>{count}</MenuItem>)}
                          </TextField>
                        </Grid>
                      </Grid>
                      <Button
                        variant="outlined"
                        disabled={saving || generating || options.skills.length === 0}
                        onClick={() => void generateQuestions()}
                        startIcon={generating ? <CircularProgress size={16} /> : undefined}
                        sx={{ alignSelf: 'flex-start' }}
                      >
                        {generating ? 'Generating questions…' : generatedQuestions.length > 0 ? 'Regenerate questions' : 'Generate questions'}
                      </Button>
                      {generationWarnings.map((warning) => (
                        <Alert key={warning} severity="warning">{warning}</Alert>
                      ))}
                      {generatedQuestions.length > 0 && (
                        <Box>
                          <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1 }}>
                            Preview and approve ({generatedQuestions.length} remaining)
                          </Typography>
                          <Stack spacing={1.5}>
                            {generatedQuestions.map((question, questionIndex) => (
                              <Paper key={`${questionIndex}-${question.prompt}`} variant="outlined" sx={{ p: 1.5, borderRadius: 2 }}>
                                <Stack spacing={1.25}>
                                  <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
                                    <TextField
                                      select
                                      label="Skill mapping"
                                      size="small"
                                      value={question.skillId}
                                      disabled={saving}
                                      onChange={(event) => updateGeneratedQuestion(questionIndex, (current) => ({
                                        ...current,
                                        skillId: event.target.value,
                                        skillName: options.skills.find((skill) => skill.skillId === event.target.value)?.name || current.skillName,
                                      }))}
                                      sx={{ minWidth: 180 }}
                                    >
                                      {options.skills.map((skill) => <MenuItem key={skill.skillId} value={skill.skillId}>{skill.name}</MenuItem>)}
                                    </TextField>
                                    <TextField
                                      label="Marks"
                                      type="number"
                                      size="small"
                                      value={question.weight}
                                      disabled={saving}
                                      onChange={(event) => updateGeneratedQuestion(questionIndex, (current) => ({
                                        ...current,
                                        weight: Number(event.target.value),
                                      }))}
                                      slotProps={{ htmlInput: { min: 1, max: 100 } }}
                                      sx={{ width: 100 }}
                                    />
                                    <IconButton
                                      aria-label={`Remove generated question ${questionIndex + 1}`}
                                      disabled={saving}
                                      onClick={() => setGeneratedQuestions((current) => current.filter((_, index) => index !== questionIndex))}
                                    >
                                      <DeleteIcon />
                                    </IconButton>
                                  </Stack>
                                  <TextField
                                    label={`Question ${questionIndex + 1}`}
                                    multiline
                                    minRows={2}
                                    value={question.prompt}
                                    disabled={saving}
                                    onChange={(event) => updateGeneratedQuestion(questionIndex, (current) => ({
                                      ...current,
                                      prompt: event.target.value,
                                    }))}
                                  />
                                  <RadioGroup
                                    value={question.correctOptionIndex}
                                    onChange={(event) => updateGeneratedQuestion(questionIndex, (current) => ({
                                      ...current,
                                      correctOptionIndex: Number(event.target.value),
                                    }))}
                                  >
                                    {question.options.map((option, optionIndex) => (
                                      <Stack key={optionIndex} direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                                        <FormControlLabel
                                          value={optionIndex}
                                          control={<Radio disabled={saving} />}
                                          label="Correct"
                                          sx={{ mr: 0 }}
                                        />
                                        <TextField
                                          fullWidth
                                          size="small"
                                          label={`Option ${optionIndex + 1}`}
                                          value={option}
                                          disabled={saving}
                                          onChange={(event) => updateGeneratedQuestion(questionIndex, (current) => ({
                                            ...current,
                                            options: current.options.map((value, index) => index === optionIndex ? event.target.value : value),
                                          }))}
                                        />
                                      </Stack>
                                    ))}
                                  </RadioGroup>
                                  <Button
                                    variant="contained"
                                    disabled={saving || generating}
                                    onClick={() => void approveGeneratedQuestion(questionIndex)}
                                    sx={{ alignSelf: 'flex-start' }}
                                  >
                                    Approve &amp; add to draft
                                  </Button>
                                </Stack>
                              </Paper>
                            ))}
                          </Stack>
                        </Box>
                      )}
                    </Stack>
                  </Paper>
                )}

                <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
                  <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1.5 }}>Add a manual MCQ</Typography>
                  <Stack spacing={1.5}>
                    <TextField
                      select
                      label="Skill"
                      value={questionForm.skillId}
                      disabled={!isDraft || saving}
                      onChange={(event) => setQuestionForm((current) => ({ ...current, skillId: event.target.value }))}
                    >
                      {options.skills.map((skill) => <MenuItem key={skill.skillId} value={skill.skillId}>{skill.name}</MenuItem>)}
                    </TextField>
                    <TextField
                      label="Question"
                      multiline
                      minRows={2}
                      value={questionForm.prompt}
                      disabled={!isDraft || saving}
                      onChange={(event) => setQuestionForm((current) => ({ ...current, prompt: event.target.value }))}
                    />
                    <RadioGroup
                      value={questionForm.correctOptionIndex}
                      onChange={(event) => setQuestionForm((current) => ({ ...current, correctOptionIndex: Number(event.target.value) }))}
                    >
                      {questionForm.options.map((option, index) => (
                        <Stack key={index} direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                          <FormControlLabel
                            value={index}
                            control={<Radio disabled={!isDraft || saving} />}
                            label={`Correct answer ${index + 1}`}
                            sx={{ mr: 0 }}
                          />
                          <TextField
                            fullWidth
                            size="small"
                            label={`Option ${index + 1}`}
                            value={option}
                            disabled={!isDraft || saving}
                            onChange={(event) => setQuestionForm((current) => ({
                              ...current,
                              options: current.options.map((value, optionIndex) => optionIndex === index ? event.target.value : value),
                            }))}
                          />
                          <IconButton
                            aria-label={`Remove option ${index + 1}`}
                            disabled={!isDraft || saving || questionForm.options.length <= 2}
                            onClick={() => setQuestionForm((current) => ({
                              ...current,
                              options: current.options.filter((_, optionIndex) => optionIndex !== index),
                              correctOptionIndex: current.correctOptionIndex === index
                                ? 0
                                : current.correctOptionIndex > index
                                  ? current.correctOptionIndex - 1
                                  : current.correctOptionIndex,
                            }))}
                          >
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </Stack>
                      ))}
                    </RadioGroup>
                    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                      <Button
                        size="small"
                        disabled={!isDraft || saving || questionForm.options.length >= 5}
                        onClick={() => setQuestionForm((current) => ({ ...current, options: [...current.options, ''] }))}
                      >
                        Add option
                      </Button>
                      <TextField
                        label="Marks"
                        type="number"
                        size="small"
                        value={questionForm.weight}
                        disabled={!isDraft || saving}
                        onChange={(event) => setQuestionForm((current) => ({ ...current, weight: Number(event.target.value) }))}
                        slotProps={{ htmlInput: { min: 1, max: 100 } }}
                      />
                    </Stack>
                    <Button
                      variant="contained"
                      disabled={!isDraft || saving}
                      onClick={() => void addQuestion()}
                      sx={{ alignSelf: 'flex-start' }}
                    >
                      Add question
                    </Button>
                  </Stack>
                </Paper>

                <Box>
                  <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1 }}>Questions ({assessment.questions.length})</Typography>
                  {assessment.questions.length === 0 ? (
                    <Typography variant="body2" color="text.secondary">Add at least one MCQ before publishing.</Typography>
                  ) : (
                    <Stack spacing={1}>
                      {assessment.questions.map((question, index) => (
                        <Paper key={question.questionId} variant="outlined" sx={{ p: 1.5, borderRadius: 2 }}>
                          <Typography variant="body2" sx={{ fontWeight: 600 }}>{index + 1}. {question.prompt}</Typography>
                          <Typography variant="caption" color="text.secondary">
                            {question.skillName} · {question.weight} {question.weight === 1 ? 'mark' : 'marks'} · Correct: {question.options[question.correctOptionIndex]}
                          </Typography>
                        </Paper>
                      ))}
                    </Stack>
                  )}
                </Box>

                <Box>
                  <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1 }}>Assign to employees</Typography>
                  {assessment.assignedEmployees.length > 0 && (
                    <Stack direction="row" spacing={0.75} useFlexGap sx={{ mb: 1.5, flexWrap: 'wrap' }}>
                      {assessment.assignedEmployees.map((employee) => (
                        <Chip key={employee.employeeId} label={employee.fullName} size="small" />
                      ))}
                    </Stack>
                  )}
                  {isDraft ? (
                    <Stack spacing={1.25}>
                      <Autocomplete
                        multiple
                        disableCloseOnSelect
                        options={availableEmployees}
                        value={availableEmployees.filter((employee) => newEmployeeIds.includes(employee.employeeId))}
                        getOptionLabel={(employee) => `${employee.fullName} · ${employee.departmentName}`}
                        isOptionEqualToValue={(option, value) => option.employeeId === value.employeeId}
                        onChange={(_, selected) => setNewEmployeeIds(selected.map((employee) => employee.employeeId))}
                        renderOption={(props, employee, state) => (
                          <li {...props} key={employee.employeeId}>
                            <Checkbox checked={state.selected} sx={{ mr: 1 }} />
                            {employee.fullName} · {employee.email}
                          </li>
                        )}
                        renderInput={(params) => <TextField {...params} label="Select active employees" />}
                      />
                      <Button
                        variant="outlined"
                        disabled={saving || newEmployeeIds.length === 0}
                        onClick={() => void assignEmployees()}
                        sx={{ alignSelf: 'flex-start' }}
                      >
                        Assign selected employees
                      </Button>
                    </Stack>
                  ) : (
                    <Typography variant="body2" color="text.secondary">
                      This assessment is {assessment.status.toLowerCase()}; employee assignments are locked.
                    </Typography>
                  )}
                </Box>
                {(assessment.status === 'Published' ||
  assessment.status === 'Closed') && (
  <>
    <Divider sx={{ my: 1 }} />

    <ProctoringViolationsPanel
      assessmentId={assessment.assessmentId}
    />
  </>
)}
              </>
            )}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, justifyContent: 'space-between' }}>
          <Stack direction="row" spacing={1}>
            {assessment?.status === 'Draft' && (
              <Button color="error" disabled={saving} onClick={() => void deleteAssessment()}>Delete draft</Button>
            )}

          </Stack>
          <Stack direction="row" spacing={1}>
            <Button disabled={saving} onClick={() => setDialogOpen(false)}>Close</Button>
            {!assessment && <Button variant="contained" disabled={saving} onClick={() => void saveAssessment()}>Create draft</Button>}
            {assessment?.status === 'Draft' && (
              <Button
                variant="contained"
                disabled={saving || assessment.questions.length === 0 || assessment.assignedEmployees.length === 0}
                onClick={() => void publishAssessment()}
              >
                Publish
              </Button>
            )}
          </Stack>
        </DialogActions>
      </Dialog>
      <ProctoringViolationsPanel />
    </ManagerWorkspaceLayout>
  );
}
