// import React, { useCallback, useEffect, useMemo, useState } from 'react';
// import {
//   Alert,
//   Autocomplete,
//   Box,
//   Button,
//   Card,
//   CardContent,
//   Checkbox,
//   Chip,
//   CircularProgress,
//   Dialog,
//   DialogActions,
//   DialogContent,
//   DialogTitle,
//   FormControlLabel,
//   Grid,
//   IconButton,
//   MenuItem,
//   Paper,
//   Radio,
//   RadioGroup,
//   Stack,
//   TextField,
//   Typography,
// } from '@mui/material';
// import AddIcon from '@mui/icons-material/Add';
// import AssignmentOutlinedIcon from '@mui/icons-material/AssignmentOutlined';
// import DeleteIcon from '@mui/icons-material/Delete';
// import SearchIcon from '@mui/icons-material/Search';
// import { ManagerWorkspaceLayout } from '../../layouts/ManagerWorkspaceLayout';
// import { KpiCard } from '../../components/common/KpiCard';
// import { authApi } from '../../api/authApi';
// import { extractApiErrorMessage } from '../../api/axiosClient';
// import { managerApi } from '../../api/managerApi';
// import type { JobRoleOption } from '../../types/common.types';
// import type {
//   AssessmentManagementDetailsDto,
//   AssessmentManagementOptionsDto,
//   AssessmentManagementSummaryDto,
// } from '../../types/manager.types';
// import { figmaTokens } from '../../theme/skillBridgeTheme';

// type AssessmentForm = {
//   title: string;
//   description: string;
//   jobRoleId: string;
//   difficulty: string;
//   durationMinutes: number;
// };

// type QuestionForm = {
//   skillId: string;
//   prompt: string;
//   options: string[];
//   correctOptionIndex: number;
//   weight: number;
// };

// const emptyAssessmentForm: AssessmentForm = {
//   title: '',
//   description: '',
//   jobRoleId: '',
//   difficulty: 'Medium',
//   durationMinutes: 30,
// };

// const emptyQuestionForm: QuestionForm = {
//   skillId: '',
//   prompt: '',
//   options: ['', '', '', ''],
//   correctOptionIndex: 0,
//   weight: 1,
// };

// export function AssessmentManagementPage() {
//   const [assessments, setAssessments] = useState<AssessmentManagementSummaryDto[]>([]);
//   const [proctoringReport, setProctoringReport] = useState<
//   Awaited<ReturnType<typeof managerApi.getProctoringViolations>> | null
// >(null);
//   const [selectedAssessmentId, setSelectedAssessmentId] = useState<string | null>(null);
//   const [options, setOptions] = useState<AssessmentManagementOptionsDto>({ employees: [], skills: [] });
//   const [jobRoles, setJobRoles] = useState<JobRoleOption[]>([]);
//   const [loading, setLoading] = useState(true);
//   const [saving, setSaving] = useState(false);
//   const [error, setError] = useState<string | null>(null);
//   const [success, setSuccess] = useState<string | null>(null);
//   const [search, setSearch] = useState('');
//   const [statusFilter, setStatusFilter] = useState('All');
//   const [dialogOpen, setDialogOpen] = useState(false);
//   const [assessment, setAssessment] = useState<AssessmentManagementDetailsDto | null>(null);
//   const [assessmentForm, setAssessmentForm] = useState<AssessmentForm>(emptyAssessmentForm);
//   const [questionForm, setQuestionForm] = useState<QuestionForm>(emptyQuestionForm);
//   const [newEmployeeIds, setNewEmployeeIds] = useState<string[]>([]);

//   const load = useCallback(async () => {
//     setLoading(true);
//     setError(null);
//     try {
//       const [assessmentList, managementOptions, roles, violationReport] =
//   await Promise.all([
//     managerApi.getAssessmentManagement(),
//     managerApi.getAssessmentManagementOptions(),
//     authApi.getJobRoles(),
//     managerApi.getProctoringViolations(),
//   ]);
//       setAssessments(assessmentList);
//       setOptions(managementOptions);
//       setJobRoles(roles);
//       setProctoringReport(violationReport);
//     } catch (err) {
//       setError(extractApiErrorMessage(err));
//     } finally {
//       setLoading(false);
//     }
//   }, []);

//   useEffect(() => {
//     void load();
//   }, [load]);

//   const filteredAssessments = useMemo(() => assessments.filter((item) => {
//     const selectedViolations =
//   proctoringReport?.violations.filter(
//     (violation) => violation.assessmentId === selectedAssessmentId
//   ) ?? [];
//     const matchesStatus = statusFilter === 'All' || item.status === statusFilter;
//     const matchesSearch = `${item.title} ${item.description} ${item.targetRoleTitle}`
//       .toLowerCase()
//       .includes(search.trim().toLowerCase());
//     return matchesStatus && matchesSearch;
//   }), [assessments, search, statusFilter]);

//   const refreshAssessment = async (assessmentId: string) => {
//     const details = await managerApi.getManagedAssessment(assessmentId);
//     setAssessment(details);
//     setAssessmentForm({
//       title: details.title,
//       description: details.description,
//       jobRoleId: details.jobRoleId,
//       difficulty: details.difficulty,
//       durationMinutes: details.durationMinutes,
//     });
//     return details;
//   };

//   const openNewAssessment = () => {
//     setAssessment(null);
//     setAssessmentForm({ ...emptyAssessmentForm, jobRoleId: jobRoles[0]?.id || '' });
//     setQuestionForm({ ...emptyQuestionForm, skillId: options.skills[0]?.skillId || '' });
//     setNewEmployeeIds([]);
//     setError(null);
//     setDialogOpen(true);
//   };

//   const openExistingAssessment = async (assessmentId: string) => {
//     setError(null);
//     try {
//       await refreshAssessment(assessmentId);
//       setQuestionForm({ ...emptyQuestionForm, skillId: options.skills[0]?.skillId || '' });
//       setNewEmployeeIds([]);
//       setDialogOpen(true);
//     } catch (err) {
//       setError(extractApiErrorMessage(err));
//     }
//   };

//   const saveAssessment = async () => {
//     setError(null);
//     if (!assessmentForm.title.trim() || !assessmentForm.description.trim() || !assessmentForm.jobRoleId) {
//       setError('Enter an assessment title and description, and choose a target role.');
//       return;
//     }
//     if (!Number.isInteger(assessmentForm.durationMinutes) ||
//         assessmentForm.durationMinutes < 1 ||
//         assessmentForm.durationMinutes > 240) {
//       setError('Duration must be between 1 and 240 minutes.');
//       return;
//     }

//     setSaving(true);
//     try {
//       const payload = {
//         ...assessmentForm,
//         title: assessmentForm.title.trim(),
//         description: assessmentForm.description.trim(),
//       };
//       const saved = assessment
//         ? await managerApi.updateManagedAssessment(assessment.assessmentId, payload)
//         : await managerApi.createManagedAssessment(payload);
//       setAssessment(saved);
//       setAssessmentForm({
//         title: saved.title,
//         description: saved.description,
//         jobRoleId: saved.jobRoleId,
//         difficulty: saved.difficulty,
//         durationMinutes: saved.durationMinutes,
//       });
//       setSuccess(assessment ? 'Draft assessment updated.' : 'Draft assessment created.');
//       await load();
//     } catch (err) {
//       setError(extractApiErrorMessage(err));
//     } finally {
//       setSaving(false);
//     }
//   };

//   const addQuestion = async () => {
//     if (!assessment) return;
//     setError(null);
//     const answers = questionForm.options.map((option) => option.trim());
//     if (!questionForm.skillId || !questionForm.prompt.trim() ||
//         answers.length < 2 || answers.some((answer) => !answer)) {
//       setError('Choose a skill, enter a question, and fill in each answer option.');
//       return;
//     }
//     if (new Set(answers.map((answer) => answer.toLowerCase())).size !== answers.length) {
//       setError('Answer options must be unique.');
//       return;
//     }
//     if (questionForm.correctOptionIndex >= answers.length) {
//       setError('Choose one of the provided answers as correct.');
//       return;
//     }

//     setSaving(true);
//     try {
//       await managerApi.addAssessmentQuestion(assessment.assessmentId, {
//         ...questionForm,
//         prompt: questionForm.prompt.trim(),
//         options: answers,
//       });
//       await refreshAssessment(assessment.assessmentId);
//       setQuestionForm({ ...emptyQuestionForm, skillId: options.skills[0]?.skillId || '' });
//       setSuccess('Question added.');
//     } catch (err) {
//       setError(extractApiErrorMessage(err));
//     } finally {
//       setSaving(false);
//     }
//   };

//   const assignEmployees = async () => {
//     if (!assessment || newEmployeeIds.length === 0) return;
//     setSaving(true);
//     setError(null);
//     try {
//       await managerApi.assignAssessment(assessment.assessmentId, newEmployeeIds);
//       await refreshAssessment(assessment.assessmentId);
//       setNewEmployeeIds([]);
//       setSuccess('Assessment assigned to selected employees.');
//       await load();
//     } catch (err) {
//       setError(extractApiErrorMessage(err));
//     } finally {
//       setSaving(false);
//     }
//   };

//   const publishAssessment = async () => {
//     if (!assessment) return;
//     setSaving(true);
//     setError(null);
//     try {
//       await managerApi.publishAssessment(assessment.assessmentId);
//       await refreshAssessment(assessment.assessmentId);
//       await load();
//       setSuccess('Assessment published to assigned employees.');
//     } catch (err) {
//       setError(extractApiErrorMessage(err));
//     } finally {
//       setSaving(false);
//     }
//   };

//   const closeAssessment = async () => {
//     if (!assessment) return;
//     setSaving(true);
//     setError(null);
//     try {
//       await managerApi.closeAssessment(assessment.assessmentId);
//       await refreshAssessment(assessment.assessmentId);
//       await load();
//       setSuccess('Assessment closed.');
//     } catch (err) {
//       setError(extractApiErrorMessage(err));
//     } finally {
//       setSaving(false);
//     }
//   };

//   const deleteAssessment = async () => {
//     if (!assessment || !window.confirm('Delete this draft assessment? This cannot be undone.')) return;
//     setSaving(true);
//     setError(null);
//     try {
//       await managerApi.deleteManagedAssessment(assessment.assessmentId);
//       setDialogOpen(false);
//       setAssessment(null);
//       await load();
//       setSuccess('Draft assessment deleted.');
//     } catch (err) {
//       setError(extractApiErrorMessage(err));
//     } finally {
//       setSaving(false);
//     }
//   };

//   const isDraft = !assessment || assessment.status === 'Draft';
//   const assignedIds = new Set(assessment?.assignedEmployees.map((employee) => employee.employeeId) || []);
//   const availableEmployees = options.employees.filter((employee) => !assignedIds.has(employee.employeeId));

//   return (
//     <ManagerWorkspaceLayout breadcrumb="Manager workspace">
//       {error && <Alert severity="error" onClose={() => setError(null)} sx={{ mb: 2 }}>{error}</Alert>}
//       {success && <Alert severity="success" onClose={() => setSuccess(null)} sx={{ mb: 2 }}>{success}</Alert>}

//       <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 3, justifyContent: 'space-between', alignItems: { sm: 'center' } }}>
//         <Box>
//           <Typography variant="h3" sx={{ fontSize: { xs: '1.75rem', md: '2.1rem' }, mb: 0.5 }}>
//             Assessment Management
//           </Typography>
//           <Typography color="text.secondary">
//             Create MCQ assessments, assign them to employees, and publish when ready.
//           </Typography>
//         </Box>
//         <Button variant="contained" startIcon={<AddIcon />} onClick={openNewAssessment}>
//           Create Assessment
//         </Button>
//       </Stack>

//       <Grid container spacing={2.25} sx={{ mb: 3 }}>
//         <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
//           <KpiCard title="Total assessments" value={assessments.length} icon={<AssignmentOutlinedIcon />} />
//         </Grid>
//         <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
//           <KpiCard title="Drafts" value={assessments.filter((item) => item.status === 'Draft').length} variant="ice" />
//         </Grid>
//         <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
//           <KpiCard title="Published" value={assessments.filter((item) => item.status === 'Published').length} variant="mint" />
//         </Grid>
//       </Grid>

//       <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
//   <KpiCard
//     title="Total violations"
//     value={proctoringReport?.totalViolations ?? 0}
//   />
// </Grid>

// <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
//   <KpiCard
//     title="Affected employees"
//     value={proctoringReport?.totalAffectedEmployees ?? 0}
//   />
// </Grid>

//       <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mb: 2.5 }}>
//         <TextField
//           size="small"
//           fullWidth
//           placeholder="Search title or target role"
//           value={search}
//           onChange={(event) => setSearch(event.target.value)}
//           slotProps={{ input: { startAdornment: <SearchIcon fontSize="small" sx={{ mr: 1, color: 'text.secondary' }} /> } }}
//         />
//         <TextField select size="small" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} sx={{ minWidth: 170 }}>
//           <MenuItem value="All">All statuses</MenuItem>
//           <MenuItem value="Draft">Draft</MenuItem>
//           <MenuItem value="Published">Published</MenuItem>
//           <MenuItem value="Closed">Closed</MenuItem>
//         </TextField>
//       </Stack>

//       {loading ? (
//         <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress /></Box>
//       ) : filteredAssessments.length === 0 ? (
//         <Paper elevation={0} sx={{ p: 5, textAlign: 'center', border: '1px solid', borderColor: 'divider', borderRadius: 3 }}>
//           <Typography variant="h6" sx={{ mb: 0.5 }}>No assessments found</Typography>
//           <Typography color="text.secondary">Create a draft assessment to start building your team quiz.</Typography>
//         </Paper>
//       ) : (
//         <Grid container spacing={2}>
//           {filteredAssessments.map((item) => (
//             <Grid key={item.assessmentId} size={{ xs: 12, md: 6, lg: 4 }}>
//               <Card
//                 variant="outlined"
//                 onClick={() => void openExistingAssessment(item.assessmentId)}
//                 sx={{ height: '100%', cursor: 'pointer', borderRadius: 3, '&:hover': { borderColor: figmaTokens.emerald } }}
//               >
//                 <CardContent>
//                   <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'flex-start', mb: 1 }}>
//                     <Typography variant="h6" sx={{ fontWeight: 700, pr: 1 }}>{item.title}</Typography>
//                     <Chip size="small" label={item.status} color={item.status === 'Published' ? 'success' : 'default'} />
//                   </Stack>
//                   <Typography variant="body2" color="text.secondary" sx={{ minHeight: 40, mb: 1.5 }}>
//                     {item.description || 'No description'}
//                   </Typography>
//                   <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
//                     {item.targetRoleTitle} · {item.difficulty} · {item.durationMinutes} min
//                   </Typography>
//                   <Typography variant="caption" color="text.secondary">
//                     {item.questionCount} questions · {item.assignedEmployeesCount} assigned
//                   </Typography>
//                   <Button
//   size="small"
//   variant="outlined"
//   fullWidth
//   sx={{ mt: 1.5 }}
//   onClick={(event) => {
//     event.stopPropagation();
//     setSelectedAssessmentId(item.assessmentId);
//   }}
// >
//   View violation details
// </Button>
//                   {(() => {
//   const violationCount =
//     proctoringReport?.violations.filter(
//       (violation) => violation.assessmentId === item.assessmentId
//     ).length ?? 0;

//   return (
//     <Stack direction="row" sx={{ mt: 1, alignItems: 'center', justifyContent: 'space-between' }}>
//       <Typography variant="body2" color="text.secondary">
//         Proctoring violations
//       </Typography>
//       <Chip
//         size="small"
//         label={`${violationCount} alerts`}
//         color={violationCount > 0 ? 'warning' : 'success'}
//       />
//     </Stack>
//   );
// })()}
//                 </CardContent>
//               </Card>
//             </Grid>
//           ))}
//         </Grid>
//       )}

//       <Dialog open={dialogOpen} onClose={() => !saving && setDialogOpen(false)} fullWidth maxWidth="md">
//         <DialogTitle>{assessment ? 'Assessment details' : 'Create assessment'}</DialogTitle>
//         <DialogContent dividers>
//           {error && <Alert severity="error" onClose={() => setError(null)} sx={{ mb: 2 }}>{error}</Alert>}
//           <Stack spacing={2.25}>
//             <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>Basic details</Typography>
//             <TextField
//               label="Title"
//               required
//               fullWidth
//               value={assessmentForm.title}
//               disabled={!isDraft || saving}
//               onChange={(event) => setAssessmentForm((current) => ({ ...current, title: event.target.value }))}
//             />
//             <TextField
//               label="Description"
//               required
//               fullWidth
//               multiline
//               minRows={2}
//               value={assessmentForm.description}
//               disabled={!isDraft || saving}
//               onChange={(event) => setAssessmentForm((current) => ({ ...current, description: event.target.value }))}
//             />
//             <Grid container spacing={1.5}>
//               <Grid size={{ xs: 12, sm: 6 }}>
//                 <TextField
//                   select
//                   label="Target role"
//                   fullWidth
//                   value={assessmentForm.jobRoleId}
//                   disabled={!isDraft || saving}
//                   onChange={(event) => setAssessmentForm((current) => ({ ...current, jobRoleId: event.target.value }))}
//                 >
//                   {jobRoles.map((role) => <MenuItem key={role.id} value={role.id}>{role.title}</MenuItem>)}
//                 </TextField>
//               </Grid>
//               <Grid size={{ xs: 6, sm: 3 }}>
//                 <TextField
//                   select
//                   label="Difficulty"
//                   fullWidth
//                   value={assessmentForm.difficulty}
//                   disabled={!isDraft || saving}
//                   onChange={(event) => setAssessmentForm((current) => ({ ...current, difficulty: event.target.value }))}
//                 >
//                   {['Easy', 'Medium', 'Hard'].map((level) => <MenuItem key={level} value={level}>{level}</MenuItem>)}
//                 </TextField>
//               </Grid>
//               <Grid size={{ xs: 6, sm: 3 }}>
//                 <TextField
//                   label="Duration (minutes)"
//                   type="number"
//                   fullWidth
//                   value={assessmentForm.durationMinutes}
//                   disabled={!isDraft || saving}
//                   onChange={(event) => setAssessmentForm((current) => ({ ...current, durationMinutes: Number(event.target.value) }))}
//                   slotProps={{ htmlInput: { min: 1, max: 240 } }}
//                 />
//               </Grid>
//             </Grid>
//             {assessment?.status === 'Draft' && (
//               <Button variant="outlined" disabled={saving} onClick={() => void saveAssessment()} sx={{ alignSelf: 'flex-start' }}>
//                 Save draft details
//               </Button>
//             )}

//             {assessment && (
//               <>
//                 <Paper variant="outlined" sx={{ p: 2, borderRadius: 2 }}>
//                   <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1.5 }}>Add a manual MCQ</Typography>
//                   <Stack spacing={1.5}>
//                     <TextField
//                       select
//                       label="Skill"
//                       value={questionForm.skillId}
//                       disabled={!isDraft || saving}
//                       onChange={(event) => setQuestionForm((current) => ({ ...current, skillId: event.target.value }))}
//                     >
//                       {options.skills.map((skill) => <MenuItem key={skill.skillId} value={skill.skillId}>{skill.name}</MenuItem>)}
//                     </TextField>
//                     <TextField
//                       label="Question"
//                       multiline
//                       minRows={2}
//                       value={questionForm.prompt}
//                       disabled={!isDraft || saving}
//                       onChange={(event) => setQuestionForm((current) => ({ ...current, prompt: event.target.value }))}
//                     />
//                     <RadioGroup
//                       value={questionForm.correctOptionIndex}
//                       onChange={(event) => setQuestionForm((current) => ({ ...current, correctOptionIndex: Number(event.target.value) }))}
//                     >
//                       {questionForm.options.map((option, index) => (
//                         <Stack key={index} direction="row" spacing={1} sx={{ alignItems: 'center' }}>
//                           <FormControlLabel
//                             value={index}
//                             control={<Radio disabled={!isDraft || saving} />}
//                             label={`Correct answer ${index + 1}`}
//                             sx={{ mr: 0 }}
//                           />
//                           <TextField
//                             fullWidth
//                             size="small"
//                             label={`Option ${index + 1}`}
//                             value={option}
//                             disabled={!isDraft || saving}
//                             onChange={(event) => setQuestionForm((current) => ({
//                               ...current,
//                               options: current.options.map((value, optionIndex) => optionIndex === index ? event.target.value : value),
//                             }))}
//                           />
//                           <IconButton
//                             aria-label={`Remove option ${index + 1}`}
//                             disabled={!isDraft || saving || questionForm.options.length <= 2}
//                             onClick={() => setQuestionForm((current) => ({
//                               ...current,
//                               options: current.options.filter((_, optionIndex) => optionIndex !== index),
//                               correctOptionIndex: current.correctOptionIndex === index
//                                 ? 0
//                                 : current.correctOptionIndex > index
//                                   ? current.correctOptionIndex - 1
//                                   : current.correctOptionIndex,
//                             }))}
//                           >
//                             <DeleteIcon fontSize="small" />
//                           </IconButton>
//                         </Stack>
//                       ))}
//                     </RadioGroup>
//                     <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
//                       <Button
//                         size="small"
//                         disabled={!isDraft || saving || questionForm.options.length >= 5}
//                         onClick={() => setQuestionForm((current) => ({ ...current, options: [...current.options, ''] }))}
//                       >
//                         Add option
//                       </Button>
//                       <TextField
//                         label="Marks"
//                         type="number"
//                         size="small"
//                         value={questionForm.weight}
//                         disabled={!isDraft || saving}
//                         onChange={(event) => setQuestionForm((current) => ({ ...current, weight: Number(event.target.value) }))}
//                         slotProps={{ htmlInput: { min: 1, max: 100 } }}
//                       />
//                     </Stack>
//                     <Button
//                       variant="contained"
//                       disabled={!isDraft || saving}
//                       onClick={() => void addQuestion()}
//                       sx={{ alignSelf: 'flex-start' }}
//                     >
//                       Add question
//                     </Button>
//                   </Stack>
//                 </Paper>

//                 <Box>
//                   <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1 }}>Questions ({assessment.questions.length})</Typography>
//                   {assessment.questions.length === 0 ? (
//                     <Typography variant="body2" color="text.secondary">Add at least one MCQ before publishing.</Typography>
//                   ) : (
//                     <Stack spacing={1}>
//                       {assessment.questions.map((question, index) => (
//                         <Paper key={question.questionId} variant="outlined" sx={{ p: 1.5, borderRadius: 2 }}>
//                           <Typography variant="body2" sx={{ fontWeight: 600 }}>{index + 1}. {question.prompt}</Typography>
//                           <Typography variant="caption" color="text.secondary">
//                             {question.skillName} · {question.weight} {question.weight === 1 ? 'mark' : 'marks'} · Correct: {question.options[question.correctOptionIndex]}
//                           </Typography>
//                         </Paper>
//                       ))}
//                     </Stack>
//                   )}
//                 </Box>

//                 <Box>
//                   <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1 }}>Assign to employees</Typography>
//                   {assessment.assignedEmployees.length > 0 && (
//                     <Stack direction="row" spacing={0.75} useFlexGap sx={{ mb: 1.5, flexWrap: 'wrap' }}>
//                       {assessment.assignedEmployees.map((employee) => (
//                         <Chip key={employee.employeeId} label={employee.fullName} size="small" />
//                       ))}
//                     </Stack>
//                   )}
//                   {isDraft ? (
//                     <Stack spacing={1.25}>
//                       <Autocomplete
//                         multiple
//                         disableCloseOnSelect
//                         options={availableEmployees}
//                         value={availableEmployees.filter((employee) => newEmployeeIds.includes(employee.employeeId))}
//                         getOptionLabel={(employee) => `${employee.fullName} · ${employee.departmentName}`}
//                         isOptionEqualToValue={(option, value) => option.employeeId === value.employeeId}
//                         onChange={(_, selected) => setNewEmployeeIds(selected.map((employee) => employee.employeeId))}
//                         renderOption={(props, employee, state) => (
//                           <li {...props} key={employee.employeeId}>
//                             <Checkbox checked={state.selected} sx={{ mr: 1 }} />
//                             {employee.fullName} · {employee.email}
//                           </li>
//                         )}
//                         renderInput={(params) => <TextField {...params} label="Select active employees" />}
//                       />
//                       <Button
//                         variant="outlined"
//                         disabled={saving || newEmployeeIds.length === 0}
//                         onClick={() => void assignEmployees()}
//                         sx={{ alignSelf: 'flex-start' }}
//                       >
//                         Assign selected employees
//                       </Button>
//                     </Stack>
//                   ) : (
//                     <Typography variant="body2" color="text.secondary">
//                       This assessment is {assessment.status.toLowerCase()}; employee assignments are locked.
//                     </Typography>
//                   )}
//                 </Box>
//               </>
//             )}
//           </Stack>
//         </DialogContent>
//         <DialogActions sx={{ px: 3, py: 2, justifyContent: 'space-between' }}>
//           <Stack direction="row" spacing={1}>
//             {assessment?.status === 'Draft' && (
//               <Button color="error" disabled={saving} onClick={() => void deleteAssessment()}>Delete draft</Button>
//             )}
//             {assessment?.status === 'Published' && (
//               <Button color="warning" disabled={saving} onClick={() => void closeAssessment()}>Close assessment</Button>
//             )}
//           </Stack>
//           <Stack direction="row" spacing={1}>
//             <Button disabled={saving} onClick={() => setDialogOpen(false)}>Close</Button>
//             {!assessment && <Button variant="contained" disabled={saving} onClick={() => void saveAssessment()}>Create draft</Button>}
//             {assessment?.status === 'Draft' && (
//               <Button
//                 variant="contained"
//                 disabled={saving || assessment.questions.length === 0 || assessment.assignedEmployees.length === 0}
//                 onClick={() => void publishAssessment()}
//               >
//                 Publish
//               </Button>
//             )}
//           </Stack>
//         </DialogActions>
//       </Dialog>
//     </ManagerWorkspaceLayout>
//   );
// }



import React, { useCallback, useEffect, useMemo, useState } from 'react';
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

  const [proctoringReport, setProctoringReport] = useState<
    Awaited<ReturnType<typeof managerApi.getProctoringViolations>> | null
  >(null);

  const [selectedAssessmentId, setSelectedAssessmentId] = useState<string | null>(null);

    // Load protected webcam evidence only while the violation dialog is open.
  useEffect(() => {
    if (!selectedAssessmentId) {
      setEvidenceUrls({});
      setEvidenceErrors({});
      setEvidenceLoading(false);
      return;
    }

    let active = true;
    const createdUrls: string[] = [];

    setEvidenceUrls({});
    setEvidenceErrors({});

    const violationsWithEvidence = selectedViolations.filter(
      (violation) => violation.hasEvidence
    );

    if (violationsWithEvidence.length === 0) {
      setEvidenceLoading(false);
      return;
    }

    setEvidenceLoading(true);

    const loadEvidence = async () => {
      const results = await Promise.all(
        violationsWithEvidence.map(async (violation) => {
          try {
            const blob = await managerApi.getProctoringEvidence(
              violation.violationId
            );

            const url = URL.createObjectURL(blob);
            createdUrls.push(url);

            return {
              violationId: violation.violationId,
              url,
              error: null,
            };
          } catch {
            return {
              violationId: violation.violationId,
              url: null,
              error: 'Unable to load the evidence image.',
            };
          }
        })
      );

      if (!active) return;

      const urls: Record<string, string> = {};
      const errors: Record<string, string> = {};

      results.forEach((result) => {
        if (result.url) {
          urls[result.violationId] = result.url;
        } else if (result.error) {
          errors[result.violationId] = result.error;
        }
      });

      setEvidenceUrls(urls);
      setEvidenceErrors(errors);
      setEvidenceLoading(false);
    };

    void loadEvidence();

    return () => {
      active = false;
      createdUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [selectedAssessmentId, proctoringReport]);

  const [options, setOptions] = useState<AssessmentManagementOptionsDto>({
    employees: [],
    skills: [],
  });

  const [jobRoles, setJobRoles] = useState<JobRoleOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [assessment, setAssessment] =
    useState<AssessmentManagementDetailsDto | null>(null);
  const [assessmentForm, setAssessmentForm] =
    useState<AssessmentForm>(emptyAssessmentForm);
  const [questionForm, setQuestionForm] =
    useState<QuestionForm>(emptyQuestionForm);
  const [newEmployeeIds, setNewEmployeeIds] = useState<string[]>([]);
    const [evidenceUrls, setEvidenceUrls] = useState<Record<string, string>>({});
  const [evidenceLoading, setEvidenceLoading] = useState(false);
  const [evidenceErrors, setEvidenceErrors] = useState<Record<string, string>>({});
  // Load assessments, options, roles and proctoring violations.
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const [
        assessmentList,
        managementOptions,
        roles,
        violationReport,
      ] = await Promise.all([
        managerApi.getAssessmentManagement(),
        managerApi.getAssessmentManagementOptions(),
        authApi.getJobRoles(),
        managerApi.getProctoringViolations(),
      ]);

      setAssessments(assessmentList);
      setOptions(managementOptions);
      setJobRoles(roles);
      setProctoringReport(violationReport);
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Filter assessment cards.
  const filteredAssessments = useMemo(
    () =>
      assessments.filter((item) => {
        const matchesStatus =
          statusFilter === 'All' || item.status === statusFilter;

        const matchesSearch = `${item.title} ${item.description} ${item.targetRoleTitle}`
          .toLowerCase()
          .includes(search.trim().toLowerCase());

        return matchesStatus && matchesSearch;
      }),
    [assessments, search, statusFilter]
  );

  // Violations belonging to the selected assessment.
  const selectedViolations =
    proctoringReport?.violations.filter(
      (violation) => violation.assessmentId === selectedAssessmentId
    ) ?? [];

  const selectedAssessment = assessments.find(
    (item) => item.assessmentId === selectedAssessmentId
  );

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
    setAssessmentForm({
      ...emptyAssessmentForm,
      jobRoleId: jobRoles[0]?.id || '',
    });
    setQuestionForm({
      ...emptyQuestionForm,
      skillId: options.skills[0]?.skillId || '',
    });
    setNewEmployeeIds([]);
    setError(null);
    setDialogOpen(true);
  };

  const openExistingAssessment = async (assessmentId: string) => {
    setError(null);

    try {
      await refreshAssessment(assessmentId);

      setQuestionForm({
        ...emptyQuestionForm,
        skillId: options.skills[0]?.skillId || '',
      });

      setNewEmployeeIds([]);
      setDialogOpen(true);
    } catch (err) {
      setError(extractApiErrorMessage(err));
    }
  };

  const saveAssessment = async () => {
    setError(null);

    if (
      !assessmentForm.title.trim() ||
      !assessmentForm.description.trim() ||
      !assessmentForm.jobRoleId
    ) {
      setError(
        'Enter an assessment title and description, and choose a target role.'
      );
      return;
    }

    if (
      !Number.isInteger(assessmentForm.durationMinutes) ||
      assessmentForm.durationMinutes < 1 ||
      assessmentForm.durationMinutes > 240
    ) {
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
        ? await managerApi.updateManagedAssessment(
            assessment.assessmentId,
            payload
          )
        : await managerApi.createManagedAssessment(payload);

      setAssessment(saved);

      setAssessmentForm({
        title: saved.title,
        description: saved.description,
        jobRoleId: saved.jobRoleId,
        difficulty: saved.difficulty,
        durationMinutes: saved.durationMinutes,
      });

      setSuccess(
        assessment ? 'Draft assessment updated.' : 'Draft assessment created.'
      );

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

    if (
      !questionForm.skillId ||
      !questionForm.prompt.trim() ||
      answers.length < 2 ||
      answers.some((answer) => !answer)
    ) {
      setError(
        'Choose a skill, enter a question, and fill in each answer option.'
      );
      return;
    }

    if (
      new Set(answers.map((answer) => answer.toLowerCase())).size !==
      answers.length
    ) {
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

      setQuestionForm({
        ...emptyQuestionForm,
        skillId: options.skills[0]?.skillId || '',
      });

      setSuccess('Question added.');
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
      await managerApi.assignAssessment(
        assessment.assessmentId,
        newEmployeeIds
      );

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
    if (
      !assessment ||
      !window.confirm(
        'Delete this draft assessment? This cannot be undone.'
      )
    ) {
      return;
    }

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

  const assignedIds = new Set(
    assessment?.assignedEmployees.map(
      (employee) => employee.employeeId
    ) || []
  );

  const availableEmployees = options.employees.filter(
    (employee) => !assignedIds.has(employee.employeeId)
  );

  return (
    <ManagerWorkspaceLayout breadcrumb="Manager workspace">
      {error && (
        <Alert
          severity="error"
          onClose={() => setError(null)}
          sx={{ mb: 2 }}
        >
          {error}
        </Alert>
      )}

      {success && (
        <Alert
          severity="success"
          onClose={() => setSuccess(null)}
          sx={{ mb: 2 }}
        >
          {success}
        </Alert>
      )}

      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={2}
        sx={{
          mb: 3,
          justifyContent: 'space-between',
          alignItems: { sm: 'center' },
        }}
      >
        <Box>
          <Typography
            variant="h3"
            sx={{
              fontSize: { xs: '1.75rem', md: '2.1rem' },
              mb: 0.5,
            }}
          >
            Assessment Management
          </Typography>

          <Typography color="text.secondary">
            Create MCQ assessments, assign them to employees, and publish
            when ready.
          </Typography>
        </Box>

        <Button
          variant="contained"
          startIcon={<AddIcon />}
          onClick={openNewAssessment}
        >
          Create Assessment
        </Button>
      </Stack>

      {/* Dashboard KPI cards */}
      <Grid container spacing={2.25} sx={{ mb: 3 }}>
        <Grid size={{ xs: 12, sm: 6, lg: 4 }}>
          <KpiCard
            title="Total assessments"
            value={assessments.length}
            icon={<AssignmentOutlinedIcon />}
          />
        </Grid>

        <Grid size={{ xs: 12, sm: 6, lg: 4 }}>
          <KpiCard
            title="Drafts"
            value={assessments.filter((item) => item.status === 'Draft').length}
            variant="ice"
          />
        </Grid>

        <Grid size={{ xs: 12, sm: 6, lg: 4 }}>
          <KpiCard
            title="Published"
            value={
              assessments.filter((item) => item.status === 'Published').length
            }
            variant="mint"
          />
        </Grid>
      </Grid>

      {/* Search and status filter */}
      <Stack
        direction={{ xs: 'column', sm: 'row' }}
        spacing={1.5}
        sx={{ mb: 2.5 }}
      >
        <TextField
          size="small"
          fullWidth
          placeholder="Search title or target role"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          slotProps={{
            input: {
              startAdornment: (
                <SearchIcon
                  fontSize="small"
                  sx={{ mr: 1, color: 'text.secondary' }}
                />
              ),
            },
          }}
        />

        <TextField
          select
          size="small"
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
          sx={{ minWidth: 170 }}
        >
          <MenuItem value="All">All statuses</MenuItem>
          <MenuItem value="Draft">Draft</MenuItem>
          <MenuItem value="Published">Published</MenuItem>
          <MenuItem value="Closed">Closed</MenuItem>
        </TextField>
      </Stack>

      {/* Assessment cards */}
      {loading ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}>
          <CircularProgress />
        </Box>
      ) : filteredAssessments.length === 0 ? (
        <Paper
          elevation={0}
          sx={{
            p: 5,
            textAlign: 'center',
            border: '1px solid',
            borderColor: 'divider',
            borderRadius: 3,
          }}
        >
          <Typography variant="h6" sx={{ mb: 0.5 }}>
            No assessments found
          </Typography>

          <Typography color="text.secondary">
            Create a draft assessment to start building your team quiz.
          </Typography>
        </Paper>
      ) : (
        <Grid container spacing={2}>
          {filteredAssessments.map((item) => {
            const violationCount =
              proctoringReport?.violations.filter(
                (violation) =>
                  violation.assessmentId === item.assessmentId
              ).length ?? 0;

            return (
              <Grid
                key={item.assessmentId}
                size={{ xs: 12, md: 6, lg: 4 }}
              >
                <Card
                  variant="outlined"
                  onClick={() =>
                    void openExistingAssessment(item.assessmentId)
                  }
                  sx={{
                    height: '100%',
                    cursor: 'pointer',
                    borderRadius: 3,
                    '&:hover': {
                      borderColor: figmaTokens.emerald,
                    },
                  }}
                >
                  <CardContent>
                    <Stack
                      direction="row"
                      sx={{
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        mb: 1,
                      }}
                    >
                      <Typography
                        variant="h6"
                        sx={{ fontWeight: 700, pr: 1 }}
                      >
                        {item.title}
                      </Typography>

                      <Chip
                        size="small"
                        label={item.status}
                        color={
                          item.status === 'Published'
                            ? 'success'
                            : 'default'
                        }
                      />
                    </Stack>

                    <Typography
                      variant="body2"
                      color="text.secondary"
                      sx={{ minHeight: 40, mb: 1.5 }}
                    >
                      {item.description || 'No description'}
                    </Typography>

                    <Typography
                      variant="caption"
                      color="text.secondary"
                      sx={{ display: 'block' }}
                    >
                      {item.targetRoleTitle} · {item.difficulty} ·{' '}
                      {item.durationMinutes} min
                    </Typography>

                    <Typography
                      variant="caption"
                      color="text.secondary"
                    >
                      {item.questionCount} questions ·{' '}
                      {item.assignedEmployeesCount} assigned
                    </Typography>

                    <Divider sx={{ my: 1.5 }} />

                    <Stack
                      direction="row"
                      sx={{
                        mt: 1.5,
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}

                    >
                      <Typography
                        variant="body2"
                        color="text.secondary"
                      >
                        Proctoring violations
                      </Typography>

                      <Chip
                        size="small"
                        label={`${violationCount} alerts`}
                        color={
                          violationCount > 0 ? 'warning' : 'success'
                        }
                      />
                    </Stack>

                    <Button
                      size="small"
                      variant="outlined"
                      fullWidth
                      sx={{ mt: 1.5 }}
                      onClick={(event) => {
                        event.stopPropagation();
                        setSelectedAssessmentId(item.assessmentId);
                      }}
                    >
                      View violation details
                    </Button>
                  </CardContent>
                </Card>
              </Grid>
            );
          })}
        </Grid>
      )}

      {/* Proctoring violation details dialog */}
      <Dialog
        open={selectedAssessmentId !== null}
        onClose={() => setSelectedAssessmentId(null)}
        fullWidth
        maxWidth="md"
      >
        <DialogTitle>
          Proctoring Violation Details
          <Typography
            variant="body2"
            color="text.secondary"
            sx={{ mt: 0.5 }}
          >
            {selectedAssessment?.title || 'Assessment'}
          </Typography>
        </DialogTitle>

        <DialogContent dividers>
          {selectedViolations.length === 0 ? (
            <Paper
              variant="outlined"
              sx={{ p: 3, textAlign: 'center', borderRadius: 2 }}
            >
              <Typography variant="subtitle1" sx={{ fontWeight: 600 }}>
                No violations recorded
              </Typography>

              <Typography variant="body2" color="text.secondary">
                There are currently no proctoring violations for this
                assessment.
              </Typography>
            </Paper>
          ) : (
            <Stack spacing={2}>
              <Stack
                direction={{ xs: 'column', sm: 'row' }}
                spacing={2}
              >
                <Paper
                  variant="outlined"
                  sx={{ p: 2, flex: 1, borderRadius: 2 }}
                >
                  <Typography variant="caption" color="text.secondary">
                    Total violations
                  </Typography>

                  <Typography variant="h5" sx={{ fontWeight: 700 }}>
                    {selectedViolations.length}
                  </Typography>
                </Paper>

                <Paper
                  variant="outlined"
                  sx={{ p: 2, flex: 1, borderRadius: 2 }}
                >
                  <Typography variant="caption" color="text.secondary">
                    Affected employees
                  </Typography>

                  <Typography variant="h5" sx={{ fontWeight: 700 }}>
                    {
                      new Set(
                        selectedViolations.map(
                          (violation) => violation.employeeId
                        )
                      ).size
                    }
                  </Typography>
                </Paper>
              </Stack>

              {selectedViolations.map((violation) => (
                <Paper
                  key={violation.violationId}
                  variant="outlined"
                  sx={{ p: 2, borderRadius: 2 }}
                >
                  <Stack
                    direction="row"
                    sx={{
                      justifyContent: 'space-between',
                      alignItems: 'flex-start',
                      gap: 1,
                      flexWrap: 'wrap',
                    }}
                  >
                    <Box>
                      <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                        {violation.employeeName}
                      </Typography>

                      <Typography
                        variant="body2"
                        color="text.secondary"
                      >
                        {violation.employeeEmail}
                      </Typography>
                    </Box>

                    <Chip
                      size="small"
                      color="warning"
                      label={violation.violationType}
                    />
                  </Stack>

                  <Divider sx={{ my: 1.5 }} />

                  <Typography
                    variant="caption"
                    color="text.secondary"
                  >
                    Date and time
                  </Typography>

                  <Typography variant="body2" sx={{ mb: 1.5 }}>
                    {new Date(violation.occurredAtUtc).toLocaleString()}
                  </Typography>

                  <Typography
                    variant="caption"
                    color="text.secondary"
                  >
                    Description
                  </Typography>

                  <Typography variant="body2">
                    {violation.description || 'No additional description.'}
                  </Typography>

                                    <Box sx={{ mt: 2 }}>
                    <Typography
                      variant="subtitle2"
                      sx={{ fontWeight: 700, mb: 1 }}
                    >
                      Webcam Evidence
                    </Typography>

                    {!violation.hasEvidence ? (
                      <Typography variant="body2" color="text.secondary">
                        No webcam evidence was captured for this violation.
                      </Typography>
                    ) : evidenceLoading ? (
                      <Box sx={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: 1 }}>
                        <CircularProgress size={18} />
                        <Typography variant="body2" color="text.secondary">
                          Loading evidence...
                        </Typography>
                      </Box>
                    ) : evidenceErrors[violation.violationId] ? (
                      <Alert severity="warning">
                        {evidenceErrors[violation.violationId]}
                      </Alert>
                    ) : evidenceUrls[violation.violationId] ? (
                      <Box
                        component="img"
                        src={evidenceUrls[violation.violationId]}
                        alt={`Webcam evidence for ${violation.employeeName}`}
                        sx={{
                          display: 'block',
                          width: '100%',
                          maxWidth: 480,
                          maxHeight: 360,
                          objectFit: 'contain',
                          borderRadius: 2,
                          border: '1px solid',
                          borderColor: 'divider',
                          backgroundColor: 'black',
                        }}
                      />
                    ) : (
                      <Typography variant="body2" color="text.secondary">
                        Evidence image is unavailable.
                      </Typography>
                    )}
                  </Box>
                </Paper>
              ))}
            </Stack>
          )}
        </DialogContent>

        <DialogActions>
          <Button onClick={() => setSelectedAssessmentId(null)}>
            Close
          </Button>
        </DialogActions>
      </Dialog>

      {/* Existing assessment create/edit dialog */}
      <Dialog
        open={dialogOpen}
        onClose={() => !saving && setDialogOpen(false)}
        fullWidth
        maxWidth="md"
      >
        <DialogTitle>
          {assessment ? 'Assessment details' : 'Create assessment'}
        </DialogTitle>

        <DialogContent dividers>
          {error && (
            <Alert
              severity="error"
              onClose={() => setError(null)}
              sx={{ mb: 2 }}
            >
              {error}
            </Alert>
          )}

          <Stack spacing={2.25}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
              Basic details
            </Typography>

            <TextField
              label="Title"
              required
              fullWidth
              value={assessmentForm.title}
              disabled={!isDraft || saving}
              onChange={(event) =>
                setAssessmentForm((current) => ({
                  ...current,
                  title: event.target.value,
                }))
              }
            />

            <TextField
              label="Description"
              required
              fullWidth
              multiline
              minRows={2}
              value={assessmentForm.description}
              disabled={!isDraft || saving}
              onChange={(event) =>
                setAssessmentForm((current) => ({
                  ...current,
                  description: event.target.value,
                }))
              }
            />

            <Grid container spacing={1.5}>
              <Grid size={{ xs: 12, sm: 6 }}>
                <TextField
                  select
                  label="Target role"
                  fullWidth
                  value={assessmentForm.jobRoleId}
                  disabled={!isDraft || saving}
                  onChange={(event) =>
                    setAssessmentForm((current) => ({
                      ...current,
                      jobRoleId: event.target.value,
                    }))
                  }
                >
                  {jobRoles.map((role) => (
                    <MenuItem key={role.id} value={role.id}>
                      {role.title}
                    </MenuItem>
                  ))}
                </TextField>
              </Grid>

              <Grid size={{ xs: 6, sm: 3 }}>
                <TextField
                  select
                  label="Difficulty"
                  fullWidth
                  value={assessmentForm.difficulty}
                  disabled={!isDraft || saving}
                  onChange={(event) =>
                    setAssessmentForm((current) => ({
                      ...current,
                      difficulty: event.target.value,
                    }))
                  }
                >
                  {['Easy', 'Medium', 'Hard'].map((level) => (
                    <MenuItem key={level} value={level}>
                      {level}
                    </MenuItem>
                  ))}
                </TextField>
              </Grid>

              <Grid size={{ xs: 6, sm: 3 }}>
                <TextField
                  label="Duration (minutes)"
                  type="number"
                  fullWidth
                  value={assessmentForm.durationMinutes}
                  disabled={!isDraft || saving}
                  onChange={(event) =>
                    setAssessmentForm((current) => ({
                      ...current,
                      durationMinutes: Number(event.target.value),
                    }))
                  }
                  slotProps={{
                    htmlInput: { min: 1, max: 240 },
                  }}
                />
              </Grid>
            </Grid>

            {assessment?.status === 'Draft' && (
              <Button
                variant="outlined"
                disabled={saving}
                onClick={() => void saveAssessment()}
                sx={{ alignSelf: 'flex-start' }}
              >
                Save draft details
              </Button>
            )}

            {assessment && (
              <>
                <Paper
                  variant="outlined"
                  sx={{ p: 2, borderRadius: 2 }}
                >
                  <Typography
                    variant="subtitle1"
                    sx={{ fontWeight: 700, mb: 1.5 }}
                  >
                    Add a manual MCQ
                  </Typography>

                  <Stack spacing={1.5}>
                    <TextField
                      select
                      label="Skill"
                      value={questionForm.skillId}
                      disabled={!isDraft || saving}
                      onChange={(event) =>
                        setQuestionForm((current) => ({
                          ...current,
                          skillId: event.target.value,
                        }))
                      }
                    >
                      {options.skills.map((skill) => (
                        <MenuItem
                          key={skill.skillId}
                          value={skill.skillId}
                        >
                          {skill.name}
                        </MenuItem>
                      ))}
                    </TextField>

                    <TextField
                      label="Question"
                      multiline
                      minRows={2}
                      value={questionForm.prompt}
                      disabled={!isDraft || saving}
                      onChange={(event) =>
                        setQuestionForm((current) => ({
                          ...current,
                          prompt: event.target.value,
                        }))
                      }
                    />

                    <RadioGroup
                      value={questionForm.correctOptionIndex}
                      onChange={(event) =>
                        setQuestionForm((current) => ({
                          ...current,
                          correctOptionIndex: Number(event.target.value),
                        }))
                      }
                    >
                      {questionForm.options.map((option, index) => (
                        <Stack
                          key={index}
                          direction="row"
                          spacing={1}
                          sx={{ alignItems: 'center' }}
                        >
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
                            onChange={(event) =>
                              setQuestionForm((current) => ({
                                ...current,
                                options: current.options.map(
                                  (value, optionIndex) =>
                                    optionIndex === index
                                      ? event.target.value
                                      : value
                                ),
                              }))
                            }
                          />

                          <IconButton
                            aria-label={`Remove option ${index + 1}`}
                            disabled={
                              !isDraft ||
                              saving ||
                              questionForm.options.length <= 2
                            }
                            onClick={() =>
                              setQuestionForm((current) => ({
                                ...current,
                                options: current.options.filter(
                                  (_, optionIndex) =>
                                    optionIndex !== index
                                ),
                                correctOptionIndex:
                                  current.correctOptionIndex === index
                                    ? 0
                                    : current.correctOptionIndex > index
                                      ? current.correctOptionIndex - 1
                                      : current.correctOptionIndex,
                              }))
                            }
                          >
                            <DeleteIcon fontSize="small" />
                          </IconButton>
                        </Stack>
                      ))}
                    </RadioGroup>

                    <Stack
                      direction={{ xs: 'column', sm: 'row' }}
                      spacing={1.5}
                    >
                      <Button
                        size="small"
                        disabled={
                          !isDraft ||
                          saving ||
                          questionForm.options.length >= 5
                        }
                        onClick={() =>
                          setQuestionForm((current) => ({
                            ...current,
                            options: [...current.options, ''],
                          }))
                        }
                      >
                        Add option
                      </Button>

                      <TextField
                        label="Marks"
                        type="number"
                        size="small"
                        value={questionForm.weight}
                        disabled={!isDraft || saving}
                        onChange={(event) =>
                          setQuestionForm((current) => ({
                            ...current,
                            weight: Number(event.target.value),
                          }))
                        }
                        slotProps={{
                          htmlInput: { min: 1, max: 100 },
                        }}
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
                  <Typography
                    variant="subtitle1"
                    sx={{ fontWeight: 700, mb: 1 }}
                  >
                    Questions ({assessment.questions.length})
                  </Typography>

                  {assessment.questions.length === 0 ? (
                    <Typography variant="body2" color="text.secondary">
                      Add at least one MCQ before publishing.
                    </Typography>
                  ) : (
                    <Stack spacing={1}>
                      {assessment.questions.map((question, index) => (
                        <Paper
                          key={question.questionId}
                          variant="outlined"
                          sx={{ p: 1.5, borderRadius: 2 }}
                        >
                          <Typography
                            variant="body2"
                            sx={{ fontWeight: 600 }}
                          >
                            {index + 1}. {question.prompt}
                          </Typography>

                          <Typography
                            variant="caption"
                            color="text.secondary"
                          >
                            {question.skillName} · {question.weight}{' '}
                            {question.weight === 1 ? 'mark' : 'marks'} ·
                            Correct:{' '}
                            {question.options[question.correctOptionIndex]}
                          </Typography>
                        </Paper>
                      ))}
                    </Stack>
                  )}
                </Box>

                <Box>
                  <Typography
                    variant="subtitle1"
                    sx={{ fontWeight: 700, mb: 1 }}
                  >
                    Assign to employees
                  </Typography>

                  {assessment.assignedEmployees.length > 0 && (
                    <Stack
                      direction="row"
                      spacing={0.75}
                      useFlexGap
                      sx={{ mb: 1.5, flexWrap: 'wrap' }}
                    >
                      {assessment.assignedEmployees.map((employee) => (
                        <Chip
                          key={employee.employeeId}
                          label={employee.fullName}
                          size="small"
                        />
                      ))}
                    </Stack>
                  )}

                  {isDraft ? (
                    <Stack spacing={1.25}>
                      <Autocomplete
                        multiple
                        disableCloseOnSelect
                        options={availableEmployees}
                        value={availableEmployees.filter((employee) =>
                          newEmployeeIds.includes(employee.employeeId)
                        )}
                        getOptionLabel={(employee) =>
                          `${employee.fullName} · ${employee.departmentName}`
                        }
                        isOptionEqualToValue={(option, value) =>
                          option.employeeId === value.employeeId
                        }
                        onChange={(_, selected) =>
                          setNewEmployeeIds(
                            selected.map((employee) => employee.employeeId)
                          )
                        }
                        renderOption={(props, employee, state) => (
                          <li {...props} key={employee.employeeId}>
                            <Checkbox
                              checked={state.selected}
                              sx={{ mr: 1 }}
                            />
                            {employee.fullName} · {employee.email}
                          </li>
                        )}
                        renderInput={(params) => (
                          <TextField
                            {...params}
                            label="Select active employees"
                          />
                        )}
                      />

                      <Button
                        variant="outlined"
                        disabled={
                          saving || newEmployeeIds.length === 0
                        }
                        onClick={() => void assignEmployees()}
                        sx={{ alignSelf: 'flex-start' }}
                      >
                        Assign selected employees
                      </Button>
                    </Stack>
                  ) : (
                    <Typography
                      variant="body2"
                      color="text.secondary"
                    >
                      This assessment is {assessment.status.toLowerCase()};
                      employee assignments are locked.
                    </Typography>
                  )}
                </Box>
              </>
            )}
          </Stack>
        </DialogContent>

        <DialogActions
          sx={{
            px: 3,
            py: 2,
            justifyContent: 'space-between',
          }}
        >
          <Stack direction="row" spacing={1}>
            {assessment?.status === 'Draft' && (
              <Button
                color="error"
                disabled={saving}
                onClick={() => void deleteAssessment()}
              >
                Delete draft
              </Button>
            )}

            {assessment?.status === 'Published' && (
              <Button
                color="warning"
                disabled={saving}
                onClick={() => void closeAssessment()}
              >
                Close assessment
              </Button>
            )}
          </Stack>

          <Stack direction="row" spacing={1}>
            <Button
              disabled={saving}
              onClick={() => setDialogOpen(false)}
            >
              Close
            </Button>

            {!assessment && (
              <Button
                variant="contained"
                disabled={saving}
                onClick={() => void saveAssessment()}
              >
                Create draft
              </Button>
            )}

            {assessment?.status === 'Draft' && (
              <Button
                variant="contained"
                disabled={
                  saving ||
                  assessment.questions.length === 0 ||
                  assessment.assignedEmployees.length === 0
                }
                onClick={() => void publishAssessment()}
              >
                Publish
              </Button>
            )}
          </Stack>
        </DialogActions>
      </Dialog>
    </ManagerWorkspaceLayout>
  );
}
