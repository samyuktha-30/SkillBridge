// import React, { useEffect, useState } from 'react';
// import {
//   Alert,
//   Box,
//   Button,
//   CircularProgress,
//   Dialog,
//   DialogActions,
//   DialogContent,
//   DialogTitle,
//   Paper,
//   Stack,
//   Table,
//   TableBody,
//   TableCell,
//   TableHead,
//   TableRow,
//   Typography,
// } from '@mui/material';
// import { extractApiErrorMessage } from '../../api/axiosClient';
// import { managerApi } from '../../api/managerApi';

// type ProctoringViolation = Awaited<
//   ReturnType<typeof managerApi.getProctoringViolations>
// >['violations'][number];

// export function ProctoringViolationsPanel() {
//   const [report, setReport] = useState<
//     Awaited<ReturnType<typeof managerApi.getProctoringViolations>> | null
//   >(null);
//   const [error, setError] = useState<string | null>(null);
//   const [selectedViolation, setSelectedViolation] = useState<ProctoringViolation | null>(null);
//   const [evidenceUrl, setEvidenceUrl] = useState<string | null>(null);
//   const [evidenceLoading, setEvidenceLoading] = useState(false);
//   const [evidenceError, setEvidenceError] = useState<string | null>(null);

//   useEffect(() => {
//     let active = true;
//     managerApi.getProctoringViolations()
//       .then((result) => {
//         if (active) setReport(result);
//       })
//       .catch((err: unknown) => {
//         if (active) setError(extractApiErrorMessage(err));
//       });

//     return () => {
//       active = false;
//     };
//   }, []);

//   useEffect(() => {
//     if (!selectedViolation?.hasEvidence) return;

//     let active = true;
//     let createdUrl: string | null = null;
//     setEvidenceUrl(null);
//     setEvidenceError(null);
//     setEvidenceLoading(true);

//     managerApi.getProctoringEvidence(selectedViolation.violationId)
//       .then((blob) => {
//         const url = URL.createObjectURL(blob);
//         if (!active) {
//           URL.revokeObjectURL(url);
//           return;
//         }
//         createdUrl = url;
//         setEvidenceUrl(url);
//       })
//       .catch((err: unknown) => {
//         if (active) setEvidenceError(extractApiErrorMessage(err));
//       })
//       .finally(() => {
//         if (active) setEvidenceLoading(false);
//       });

//     return () => {
//       active = false;
//       if (createdUrl) URL.revokeObjectURL(createdUrl);
//     };
//   }, [selectedViolation]);

//   return (
//     <>
//       <Paper elevation={0} sx={{ p: 3, borderRadius: '14px', border: '1px solid', borderColor: 'divider', mt: 3 }}>
//         <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ mb: 2, alignItems: { sm: 'center' }, justifyContent: 'space-between' }}>
//           <Box>
//             <Typography variant="h6" sx={{ fontWeight: 700 }}>Assessment proctoring</Typography>
//             <Typography variant="body2" color="text.secondary">
//               {report
//                 ? `${report.totalViolations} violations · ${report.totalAffectedEmployees} employees`
//                 : 'Loading proctoring records…'}
//             </Typography>
//           </Box>
//         </Stack>

//         {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
//         {!error && report?.violations.length === 0 && (
//           <Typography variant="body2" color="text.secondary">
//             No proctoring violations have been recorded for your assessments.
//           </Typography>
//         )}
//         {report && report.violations.length > 0 && (
//           <Box sx={{ overflowX: 'auto' }}>
//             <Table size="small">
//               <TableHead>
//                 <TableRow>
//                   <TableCell>Assessment</TableCell>
//                   <TableCell>Employee</TableCell>
//                   <TableCell>Violation</TableCell>
//                   <TableCell>Occurred (UTC)</TableCell>
//                   <TableCell>Evidence</TableCell>
//                 </TableRow>
//               </TableHead>
//               <TableBody>
//                 {report.violations.map((violation) => (
//                   <TableRow key={violation.violationId}>
//                     <TableCell>{violation.assessmentTitle}</TableCell>
//                     <TableCell>{violation.employeeName}</TableCell>
//                     <TableCell>{violation.violationType}</TableCell>
//                     <TableCell>{new Date(violation.occurredAtUtc).toLocaleString()}</TableCell>
//                     <TableCell>
//                       <Button
//                         size="small"
//                         disabled={!violation.hasEvidence}
//                         onClick={() => setSelectedViolation(violation)}
//                       >
//                         {violation.hasEvidence ? 'View evidence' : 'No image'}
//                       </Button>
//                     </TableCell>
//                   </TableRow>
//                 ))}
//               </TableBody>
//             </Table>
//           </Box>
//         )}
//       </Paper>

//       <Dialog
//         open={selectedViolation !== null}
//         onClose={() => setSelectedViolation(null)}
//         fullWidth
//         maxWidth="sm"
//       >
//         <DialogTitle>Proctoring evidence</DialogTitle>
//         <DialogContent dividers>
//           {selectedViolation && (
//             <Stack spacing={1.5}>
//               <Typography variant="body2">
//                 {selectedViolation.employeeName} · {selectedViolation.assessmentTitle}
//               </Typography>
//               <Typography variant="body2">
//                 {selectedViolation.violationType}: {selectedViolation.description}
//               </Typography>
//               {evidenceLoading && <CircularProgress size={24} />}
//               {evidenceError && <Alert severity="error">{evidenceError}</Alert>}
//               {evidenceUrl && (
//                 <Box
//                   component="img"
//                   src={evidenceUrl}
//                   alt={`Proctoring evidence for ${selectedViolation.employeeName}`}
//                   sx={{ display: 'block', width: '100%', maxHeight: 420, objectFit: 'contain' }}
//                 />
//               )}
//             </Stack>
//           )}
//         </DialogContent>
//         <DialogActions>
//           <Button onClick={() => setSelectedViolation(null)}>Close</Button>
//         </DialogActions>
//       </Dialog>
//     </>
//   );
// }


import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material';

import { extractApiErrorMessage } from '../../api/axiosClient';
import { managerApi } from '../../api/managerApi';

type ProctoringViolation = Awaited<
  ReturnType<typeof managerApi.getProctoringViolations>
>['violations'][number];

type ProctoringViolationsPanelProps = {
  assessmentId?: string;
};

export function ProctoringViolationsPanel({
  assessmentId,
}: ProctoringViolationsPanelProps) {
  const [report, setReport] = useState<
    Awaited<ReturnType<typeof managerApi.getProctoringViolations>> | null
  >(null);

  const [error, setError] = useState<string | null>(null);

  const [selectedViolation, setSelectedViolation] =
    useState<ProctoringViolation | null>(null);

  const [evidenceUrl, setEvidenceUrl] = useState<string | null>(null);
  const [evidenceLoading, setEvidenceLoading] = useState(false);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);

  // Load proctoring records.
  useEffect(() => {
    let active = true;

    managerApi.getProctoringViolations()
      .then((result) => {
        if (active) {
          setReport(result);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setError(extractApiErrorMessage(err));
        }
      });

    return () => {
      active = false;
    };
  }, []);

  // Filter records when an assessment ID is supplied.
  const filteredViolations = (report?.violations ?? []).filter(
    (violation) =>
      !assessmentId || violation.assessmentId === assessmentId
  );

  // Load selected evidence image.
  useEffect(() => {
    if (!selectedViolation?.hasEvidence) {
      setEvidenceUrl(null);
      setEvidenceError(null);
      setEvidenceLoading(false);
      return;
    }

    let active = true;
    let createdUrl: string | null = null;

    setEvidenceUrl(null);
    setEvidenceError(null);
    setEvidenceLoading(true);

    managerApi.getProctoringEvidence(selectedViolation.violationId)
      .then((blob) => {
        const url = URL.createObjectURL(blob);

        if (!active) {
          URL.revokeObjectURL(url);
          return;
        }

        createdUrl = url;
        setEvidenceUrl(url);
      })
      .catch((err: unknown) => {
        if (active) {
          setEvidenceError(extractApiErrorMessage(err));
        }
      })
      .finally(() => {
        if (active) {
          setEvidenceLoading(false);
        }
      });

    return () => {
      active = false;

      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [selectedViolation]);

  return (
    <>
      <Paper
        elevation={0}
        sx={{
          p: 2,
          borderRadius: '14px',
          border: '1px solid',
          borderColor: 'divider',
          mt: assessmentId ? 0 : 3,
        }}
      >
        <Stack
          direction={{ xs: 'column', sm: 'row' }}
          spacing={1}
          sx={{
            mb: 2,
            alignItems: { sm: 'center' },
            justifyContent: 'space-between',
          }}
        >
          <Box>
            <Typography variant="h6" sx={{ fontWeight: 700 }}>
              {assessmentId
                ? 'Proctoring Details'
                : 'Assessment proctoring'}
            </Typography>

            <Typography variant="body2" color="text.secondary">
              {report
                ? assessmentId
                  ? `${filteredViolations.length} violations recorded`
                  : `${report.totalViolations} violations · ${report.totalAffectedEmployees} employees`
                : 'Loading proctoring records…'}
            </Typography>
          </Box>
        </Stack>

        {error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {error}
          </Alert>
        )}

        {!error && report && filteredViolations.length === 0 && (
          <Typography variant="body2" color="text.secondary">
            {assessmentId
              ? 'No proctoring violations have been recorded for this assessment.'
              : 'No proctoring violations have been recorded for your assessments.'}
          </Typography>
        )}

        {report && filteredViolations.length > 0 && (
          <Box sx={{ overflowX: 'auto' }}>
            <Table size="small">
              <TableHead>
                <TableRow>
                  {!assessmentId && <TableCell>Assessment</TableCell>}
                  <TableCell>Employee</TableCell>
                  <TableCell>Violation</TableCell>
                  <TableCell>Occurred</TableCell>
                  <TableCell>Evidence</TableCell>
                </TableRow>
              </TableHead>

              <TableBody>
                {filteredViolations.map((violation) => (
                  <TableRow key={violation.violationId}>
                    {!assessmentId && (
                      <TableCell>
                        {violation.assessmentTitle}
                      </TableCell>
                    )}

                    <TableCell>
                      {violation.employeeName}
                    </TableCell>

                    <TableCell>
                      {violation.violationType}
                    </TableCell>

                    <TableCell>
                      {new Date(
                        violation.occurredAtUtc
                      ).toLocaleString()}
                    </TableCell>

                    <TableCell>
                      <Button
                        size="small"
                        disabled={!violation.hasEvidence}
                        onClick={() =>
                          setSelectedViolation(violation)
                        }
                      >
                        {violation.hasEvidence
                          ? 'View evidence'
                          : 'No image'}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>
        )}
      </Paper>

      {/* Proctoring Evidence Dialog */}
      <Dialog
        open={selectedViolation !== null}
        onClose={() => setSelectedViolation(null)}
        fullWidth
        maxWidth="sm"
      >
        <DialogTitle>
          Proctoring Evidence
        </DialogTitle>

        <DialogContent dividers>
          {selectedViolation && (
            <Stack spacing={1.5}>
              <Typography variant="body2">
                <strong>Employee:</strong>{' '}
                {selectedViolation.employeeName}
              </Typography>

              <Typography variant="body2">
                <strong>Assessment:</strong>{' '}
                {selectedViolation.assessmentTitle}
              </Typography>

              <Typography variant="body2">
                <strong>Violation:</strong>{' '}
                {selectedViolation.violationType}
              </Typography>

              <Typography variant="body2">
                {selectedViolation.description}
              </Typography>

              {evidenceLoading && (
                <Box sx={{ display: 'flex', justifyContent: 'center', py: 2 }}>
                  <CircularProgress size={28} />
                </Box>
              )}

              {evidenceError && (
                <Alert severity="error">
                  {evidenceError}
                </Alert>
              )}

              {evidenceUrl && (
                <Box
                  component="img"
                  src={evidenceUrl}
                  alt={`Proctoring evidence for ${selectedViolation.employeeName}`}
                  sx={{
                    display: 'block',
                    width: '100%',
                    maxHeight: 420,
                    objectFit: 'contain',
                    borderRadius: 2,
                  }}
                />
              )}

              {!selectedViolation.hasEvidence && (
                <Alert severity="info">
                  No evidence image is available for this violation.
                </Alert>
              )}
            </Stack>
          )}
        </DialogContent>

        <DialogActions>
          <Button onClick={() => setSelectedViolation(null)}>
            Close
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
