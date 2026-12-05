import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FaceDetector, ObjectDetector, FilesetResolver } from '@mediapipe/tasks-vision';
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  Grid,
  InputAdornment,
  MenuItem,
  Paper,
  Radio,
  RadioGroup,
  Skeleton,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import AssignmentOutlinedIcon from '@mui/icons-material/AssignmentOutlined';
import SchoolOutlinedIcon from '@mui/icons-material/SchoolOutlined';
import SearchIcon from '@mui/icons-material/Search';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import CalendarTodayOutlinedIcon from '@mui/icons-material/CalendarTodayOutlined';
import AccessTimeOutlinedIcon from '@mui/icons-material/AccessTimeOutlined';
import { EmployeeWorkspaceLayout } from '../../layouts/EmployeeWorkspaceLayout';
import { KpiCard } from '../../components/common/KpiCard';
import { employeeApi } from '../../api/employeeApi';
import { extractApiErrorMessage } from '../../api/axiosClient';
import type {
  AssessmentResultDto,
  AssessmentSessionDto,
  AssessmentsOverviewDto,
} from '../../types/employee.types';
import { figmaTokens } from '../../theme/skillBridgeTheme';

const parseUtcDate = (dateString: string): number => {
  const hasTimezone = /Z$|[+-]\d{2}:\d{2}$/.test(dateString);

  return new Date(
    hasTimezone ? dateString : `${dateString}Z`
  ).getTime();
};
export function AssessmentsPage() {
  const autoSubmitStartedRef = useRef<string | null>(null);
  const fullscreenExitCountRef = useRef(0);
  const tabSwitchCountRef = useRef(0);
  const proctoringActiveRef = useRef(false);
  const intentionalFullscreenExitRef = useRef(false);
  const [data, setData] = useState<AssessmentsOverviewDto | null>(null);
  const [statusFilter, setStatusFilter] = useState<'All' | 'Completed' | 'Pending' | 'Upcoming'>('All');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const categories: string[] = Array.from(
    new Set(
      (data?.assessments ?? [])
        .map((item) => item.category)
        .filter((category): category is string => Boolean(category))
    )
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [session, setSession] = useState<AssessmentSessionDto | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submitting, setSubmitting] = useState(false);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);

const [bookmarkedQuestionIds, setBookmarkedQuestionIds] = useState<string[]>([]);
  const [resultModal, setResultModal] = useState<AssessmentResultDto | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [proctorWarning, setProctorWarning] = useState<string | null>(null);
  const [proctorWarningType, setProctorWarningType] = useState<'fullscreen' | 'tab' | 'face' | 'object' | null>(null);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [videoElementReady, setVideoElementReady] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [faceStatus, setFaceStatus] = useState<'initializing' | 'one' | 'none' | 'multiple'>('initializing');
  const [faceViolationEvents, setFaceViolationEvents] = useState<Array<{ type: 'no-face' | 'multiple-faces'; timestamp: string }>>([]);
  const [phoneViolationEvents, setPhoneViolationEvents] = useState<Array<{ type: 'mobile-phone'; timestamp: string }>>([]);
  const captureWebcamSnapshot = (video: HTMLVideoElement): Promise<Blob | null> => {
  if (
    video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
    video.videoWidth === 0 ||
    video.videoHeight === 0
  ) {
    return Promise.resolve(null);
  }

  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;

  const context = canvas.getContext('2d');

  if (!context) {
    return Promise.resolve(null);
  }

  context.drawImage(video, 0, 0, canvas.width, canvas.height);

  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => resolve(blob),
      'image/jpeg',
      0.75
    );
  });
};
  const recordViolation = async (
  violationType: string,
  description: string,
  evidence?: Blob
) => {
  if (!session?.attemptId) return;

  try {
    await employeeApi.recordProctoringViolation(
      session.attemptId,
      {
        violationType,
        description,
      },
      evidence
    );
  } catch (error) {
    console.error('Failed to record proctoring violation:', error);
  }
};
  const setVideoElement = useCallback(
    (element: HTMLVideoElement | null) => {
      videoRef.current = element;
      setVideoElementReady(element !== null);
    },
    []
  );
  const faceDetectorRef = useRef<FaceDetector | null>(null);
  const objectDetectorRef = useRef<ObjectDetector | null>(null);
  const lastObjectDetectionTimeRef = useRef(0);
  const phoneDetectionStreakRef = useRef(0);
  const phoneWarningActiveRef = useRef(false);
  const proctorWarningTypeRef = useRef(proctorWarningType);

useEffect(() => {
  proctorWarningTypeRef.current = proctorWarningType;
}, [proctorWarningType]);
  const faceAnimationFrameRef = useRef<number | null>(null);
  const lastFaceWarningRef = useRef<'no-face' | 'multiple-faces' | null>(null);
  const submissionLockRef = useRef(false);
const autoSubmitTriggeredRef = useRef(false);
  useEffect(() => {
  if (!session) return;

  const updateTimer = () => {
    const remaining = Math.max(
      0,
      Math.floor(
        (parseUtcDate(session.deadlineUtc) - Date.now()) / 1000
      )
    );

    setRemainingSeconds(remaining);
  };

  updateTimer();

  const interval = window.setInterval(updateTimer, 1000);

  return () => window.clearInterval(interval);
}, [session]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await employeeApi.getAssessments({
        status: statusFilter === 'All' ? undefined : statusFilter,
        search: search || undefined,
        category: categoryFilter === 'All' ? undefined : categoryFilter,
      });
      setData(res);
    } catch (err) {
      setError(extractApiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search, categoryFilter]);

  useEffect(() => {
    load();
  }, [load]);

  
const handleStart = async (assessmentId: string) => {
  setError(null);

  // Camera permission is required before an assessment can begin.
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
    setCameraStream(stream);
  } catch {
    setError('Camera access is required for this proctored assessment. Please allow camera permission in your browser and try again.');
    return;
  }

  // Load the face detector before creating the assessment attempt.
  try {
    const vision = await FilesetResolver.forVisionTasks(
      'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.3.0/wasm'
    );
    faceDetectorRef.current = await FaceDetector.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      minDetectionConfidence: 0.5,
    });
    objectDetectorRef.current = await ObjectDetector.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float32/1/efficientdet_lite0.tflite',
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      scoreThreshold: 0.55,
      maxResults: 10,
    });
  } catch {
    faceDetectorRef.current?.close();
    faceDetectorRef.current = null;
    objectDetectorRef.current?.close();
    objectDetectorRef.current = null;
    stream.getTracks().forEach((track) => track.stop());
    setCameraStream(null);
    setError('Face and object detection could not be initialized. Check your internet connection and try again.');
    return;
  }

  // Full-screen must be requested directly from the user's Start button click.
  try {
    if (!document.fullscreenElement) {
      if (!document.documentElement.requestFullscreen) {
        setError('This browser does not support full-screen mode. Please use a supported browser.');
        return;
      }

      await document.documentElement.requestFullscreen();
    }
  } catch {
    stream.getTracks().forEach((track) => track.stop());
    setCameraStream(null);
    faceDetectorRef.current?.close();
    faceDetectorRef.current = null;
    objectDetectorRef.current?.close();
    objectDetectorRef.current = null;
    setError('Full-screen permission is required to start this assessment. Please allow full-screen mode and try again.');
    return;
  }

  try {
    const s = await employeeApi.startAssessment(assessmentId);

    // Reset submission guards for the new attempt.
    submissionLockRef.current = false;
    autoSubmitTriggeredRef.current = false;
    fullscreenExitCountRef.current = 0;
    tabSwitchCountRef.current = 0;
    intentionalFullscreenExitRef.current = false;
    proctoringActiveRef.current = true;
    setProctorWarning(null);
    setProctorWarningType(null);
    setFaceViolationEvents([]);
    setPhoneViolationEvents([]);
    phoneDetectionStreakRef.current = 0;
    phoneWarningActiveRef.current = false;
    lastObjectDetectionTimeRef.current = 0;
    setFaceStatus('initializing');
    lastFaceWarningRef.current = null;

    // Debug: inspect the deadline returned by the backend.
    console.log("ASSESSMENT SESSION:", s);
    console.log("DEADLINE:", s.deadlineUtc);
    console.log("CURRENT TIME:", new Date().toISOString());

    const deadlineTime = parseUtcDate(s.deadlineUtc);

    console.log(
      "REMAINING TIME (seconds):",
      (deadlineTime - Date.now()) / 1000
    );

    setAnswers({});
setCurrentQuestionIndex(0);
setBookmarkedQuestionIds([]);
setSession(s);
  } catch (err) {
    proctoringActiveRef.current = false;
    stream.getTracks().forEach((track) => track.stop());
    setCameraStream(null);
    faceDetectorRef.current?.close();
    faceDetectorRef.current = null;
    objectDetectorRef.current?.close();
    objectDetectorRef.current = null;
    intentionalFullscreenExitRef.current = true;
    if (document.fullscreenElement && document.exitFullscreen) {
      try {
        await document.exitFullscreen();
      } catch {
        // Keep the original start error visible if browser cleanup is blocked.
      }
    }
    setError(extractApiErrorMessage(err));
  }
};


  const handleViewResults = async (attemptId: string) => {
    setError(null);
    try {
      const res = await employeeApi.getAssessmentResult(attemptId);
      setResultModal(res);
    } catch (err) {
      setError(extractApiErrorMessage(err));
    }
  };

  const handleSubmitAttempt = useCallback(async () => {
  if (!session || submissionLockRef.current) return;

  submissionLockRef.current = true;
  proctoringActiveRef.current = false;
  setSubmitting(true);

  try {
    const payload = {
      attemptId: session.attemptId,
      answers: session.questions
        .filter((q) => answers[q.questionId] !== undefined)
        .map((q) => ({
          questionId: q.questionId,
          selectedOptionIndex: answers[q.questionId],
        })),
    };

    const result = await employeeApi.submitAssessment(
      session.assessmentId,
      payload
    );

    setSession(null);
    setResultModal(result);
    cameraStream?.getTracks().forEach((track) => track.stop());
    setCameraStream(null);
    faceDetectorRef.current?.close();
    faceDetectorRef.current = null;
    objectDetectorRef.current?.close();
    objectDetectorRef.current = null;
    intentionalFullscreenExitRef.current = true;
    if (document.fullscreenElement && document.exitFullscreen) {
      try {
        await document.exitFullscreen();
      } catch {
        // The assessment is already submitted; a browser may block this cleanup.
      }
    }
    await load();
  } catch (err) {
    setError(extractApiErrorMessage(err));
  } finally {
    submissionLockRef.current = false;
    setSubmitting(false);
  }
}, [session, answers, load, cameraStream]);

// Automatically submit when the assessment timer expires.
// useEffect(() => {
//   if (!session || submitting) {
//     return;
//   }

//   // Check the actual assessment deadline.
//   const deadline = new Date(session.deadlineUtc).getTime();

//   // Do not submit if this assessment has not expired.
//   if (Date.now() < deadline) {
//     return;
//   }

//   // Prevent duplicate automatic submissions.
//   if (autoSubmitStartedRef.current === session.attemptId) {
//     return;
//   }

//   autoSubmitStartedRef.current = session.attemptId;

//   handleSubmitAttempt();
// }, [session, remainingSeconds, submitting]);

useEffect(() => {
  if (!session || remainingSeconds !== 0) return;

  const deadlineTime = parseUtcDate(session.deadlineUtc);

  // Confirm that the actual deadline has passed.
  if (Date.now() < deadlineTime) return;

  // Trigger automatic submission only once.
  if (autoSubmitTriggeredRef.current) return;
  console.log("AUTO-SUBMIT TRIGGERED");
console.log("Attempt ID:", session.attemptId);
console.log("Remaining seconds:", remainingSeconds);
console.log("Deadline:", session.deadlineUtc);
console.log("Current time:", new Date().toISOString());
  autoSubmitTriggeredRef.current = true;

  void handleSubmitAttempt();
}, [session, remainingSeconds, handleSubmitAttempt]);

  // Monitor full-screen exits and tab switches during an active attempt.
  useEffect(() => {
    if (!session) return;

    const handleFullscreenChange = () => {
      if (
        !proctoringActiveRef.current ||
        intentionalFullscreenExitRef.current ||
        document.fullscreenElement
      ) {
        return;
      }

      fullscreenExitCountRef.current += 1;

      void recordViolation(
  'fullscreen-exit',
  `Employee exited fullscreen mode. Exit count: ${fullscreenExitCountRef.current}.`
);

      if (fullscreenExitCountRef.current === 1) {
        setProctorWarningType('fullscreen');
        setProctorWarning(
          'Warning 1/2: You exited full-screen mode. Click Return to Full Screen below to continue. A second exit will automatically submit your assessment.'
        );
        return;
      }

      setProctorWarningType('fullscreen');
      setProctorWarning(
        'Second full-screen exit detected. Your assessment is being submitted automatically.'
      );
      proctoringActiveRef.current = false;
      void handleSubmitAttempt();
    };

    const handleVisibilityChange = () => {
      if (!proctoringActiveRef.current || document.visibilityState !== 'hidden') {
        return;
      }

      tabSwitchCountRef.current += 1;
      void recordViolation(
  'tab-switch',
  `Employee switched away from the assessment tab. Switch count: ${tabSwitchCountRef.current}.`
);

      if (tabSwitchCountRef.current === 1) {
        setProctorWarningType('tab');
        setProctorWarning(
          'Warning 1/2: You switched tabs or moved away from the assessment. Return to the assessment window. A second tab switch will automatically submit it.'
        );
        return;
      }

      setProctorWarningType('tab');
      setProctorWarning(
        'Second tab switch detected. Your assessment is being submitted automatically.'
      );
      proctoringActiveRef.current = false;
      void handleSubmitAttempt();
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [session, handleSubmitAttempt]);

  // Run face detection locally in the browser while the assessment is active.
  useEffect(() => {
    if (
      !session ||
      !cameraStream ||
      !faceDetectorRef.current ||
      !videoElementReady ||
      !videoRef.current
    ) {
      return;
    }

    const video = videoRef.current;
    video.srcObject = cameraStream;
    let stopped = false;

  
    const startDetection = async () => {
      try {
        // Confirm that getUserMedia returned a live camera track.
        const videoTracks = cameraStream.getVideoTracks();
        console.log('Camera tracks:', videoTracks);
        console.log('Camera stream active:', cameraStream.active);

        if (
          videoTracks.length === 0 ||
          videoTracks.every((track) => track.readyState !== 'live')
        ) {
          throw new Error('No active camera video track was found.');
        }

        // Ensure the video element is configured for inline, muted playback.
        video.muted = true;
        video.playsInline = true;
        video.autoplay = true;

        // Listen for the first decoded frame before starting playback so we
        // cannot miss the loadeddata event.
        const frameReady = new Promise<void>((resolve, reject) => {
          let timeoutId: number | undefined;

          const cleanup = () => {
            video.removeEventListener('loadeddata', handleLoaded);
            video.removeEventListener('error', handleError);
            if (timeoutId !== undefined) window.clearTimeout(timeoutId);
          };

          const handleLoaded = () => {
            cleanup();
            resolve();
          };

          const handleError = () => {
            cleanup();
            reject(new Error('The browser could not decode camera video.'));
          };

          if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
            resolve();
            return;
          }

          video.addEventListener('loadeddata', handleLoaded, { once: true });
          video.addEventListener('error', handleError, { once: true });
          timeoutId = window.setTimeout(() => {
            cleanup();
            reject(new Error('Timed out waiting for camera video frames.'));
          }, 10000);
        });

        await video.play();
        await frameReady;

        if (stopped) return;

        console.log('Webcam playback started successfully.');
        console.log('Camera dimensions:', video.videoWidth, video.videoHeight);

        if (video.videoWidth === 0 || video.videoHeight === 0) {
          throw new Error('Camera is not producing video frames.');
        }
      } catch (error) {
        console.error('Webcam initialization failed:', error);
        setFaceStatus('initializing');
        setError(
          'The webcam could not start. Please check browser camera permission, close other apps using the camera, and try again.'
        );
        return;
      }

      if (stopped) return;

      const detect = () => {
        if (
          stopped ||
          !faceDetectorRef.current ||
          video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA
        ) {
          if (!stopped) {
            faceAnimationFrameRef.current =
              window.requestAnimationFrame(detect);
          }
          return;
        }

        try {
          const now = performance.now();
          const result = faceDetectorRef.current.detectForVideo(video, now);
          const count = result.detections.length;

          const violationType =
            count === 0
              ? 'no-face'
              : count > 1
                ? 'multiple-faces'
                : null;

          setFaceStatus(
            count === 0 ? 'none' : count > 1 ? 'multiple' : 'one'
          );

          // Run phone detection at a lower frequency to reduce CPU/GPU load.
          if (
            objectDetectorRef.current &&
            now - lastObjectDetectionTimeRef.current >= 650
          ) {
            lastObjectDetectionTimeRef.current = now;

            const objectResult =
              objectDetectorRef.current.detectForVideo(video, now);

            const phoneFound = objectResult.detections.some((detection) =>
              detection.categories.some(
                (category) =>
                  category.categoryName?.toLowerCase() === 'cell phone' &&
                  category.score >= 0.55
              )
            );

            if (phoneFound) {
              phoneDetectionStreakRef.current += 1;
            } else {
              phoneDetectionStreakRef.current = 0;

              if (phoneWarningActiveRef.current) {
                phoneWarningActiveRef.current = false;

                setProctorWarning((current) =>
                  current && proctorWarningTypeRef.current === 'object'
                    ? null
                    : current
                );

                setProctorWarningType((current) =>
                  current === 'object' ? null : current
                );
              }
            }

            // Record a phone violation after one confirmed detector result.
            if (
              phoneDetectionStreakRef.current >= 1 &&
              !phoneWarningActiveRef.current
            ) {
              phoneWarningActiveRef.current = true;

              const timestamp = new Date().toISOString();

              setPhoneViolationEvents((previous) => [
                ...previous,
                { type: 'mobile-phone', timestamp },
              ]);

              // Capture one webcam snapshot for this confirmed detection event.
              void captureWebcamSnapshot(video)
                .then((evidence) =>
                  recordViolation(
                    'mobile-phone',
                    'A mobile phone was detected near the employee during the assessment.',
                    evidence ?? undefined
                  )
                )
                .catch((error) => {
                  console.error('Failed to capture webcam evidence:', error);

                  // Still record the violation if snapshot capture fails.
                  return recordViolation(
                    'mobile-phone',
                    'A mobile phone was detected near the employee during the assessment.'
                  );
                });

              setProctorWarningType('object');

              setProctorWarning(
                'A mobile phone has been detected near you. Please keep unauthorised devices away during the assessment. This event has been flagged for review.'
              );
            }
          }

          // Record face violations only when the violation changes.
          if (
            violationType &&
            lastFaceWarningRef.current !== violationType
          ) {
            const timestamp = new Date().toISOString();

            setFaceViolationEvents((previous) => [
              ...previous,
              { type: violationType, timestamp },
            ]);

            const description =
              violationType === 'no-face'
                ? 'No face was detected during the assessment.'
                : 'Multiple faces were detected during the assessment.';

            // Capture one webcam snapshot for this face violation.
            void captureWebcamSnapshot(video)
              .then((evidence) =>
                recordViolation(
                  violationType,
                  description,
                  evidence ?? undefined
                )
              )
              .catch((error) => {
                console.error(
                  'Failed to capture face violation evidence:',
                  error
                );

                // Record the violation even if snapshot capture fails.
                return recordViolation(violationType, description);
              });

            setProctorWarningType('face');

            setProctorWarning(
              violationType === 'no-face'
                ? 'Face not detected properly. Please position your face in the centre and look at the screen.'
                : 'Multiple faces detected. Please ensure only the employee taking the assessment is visible.'
            );
          } else if (!violationType && lastFaceWarningRef.current) {
            setProctorWarning((current) =>
              current && proctorWarningTypeRef.current === 'face'
                ? null
                : current
            );

            setProctorWarningType((current) =>
              current === 'face' ? null : current
            );
          }

          lastFaceWarningRef.current = violationType;
        } catch (detectionError) {
          console.error('Face detection error:', detectionError);
        }

        if (!stopped) {
          faceAnimationFrameRef.current =
            window.requestAnimationFrame(detect);
        }
      };

      // Start the detection loop after the webcam is ready.
      detect();
    };

    void startDetection();

    return () => {
      stopped = true;

      if (faceAnimationFrameRef.current !== null) {
        window.cancelAnimationFrame(faceAnimationFrameRef.current);
        faceAnimationFrameRef.current = null;
      }

      video.pause();
      video.srcObject = null;
    };
  }, [session, cameraStream, videoElementReady]);


  const currentQuestion = session?.questions[currentQuestionIndex];

const totalQuestions = session?.questions.length ?? 0;

const isCurrentQuestionBookmarked = currentQuestion
  ? bookmarkedQuestionIds.includes(currentQuestion.questionId)
  : false;

const toggleBookmark = () => {
  if (!currentQuestion) return;

  setBookmarkedQuestionIds((prev) =>
    prev.includes(currentQuestion.questionId)
      ? prev.filter((id) => id !== currentQuestion.questionId)
      : [...prev, currentQuestion.questionId]
  );
};

const handleReturnToFullscreen = async () => {
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
    }
    setProctorWarning(null);
    setProctorWarningType(null);
  } catch {
    setError('The browser could not restore full-screen mode. Click Return to Full Screen again and allow the browser prompt if one appears.');
  }
};

  return (
    <EmployeeWorkspaceLayout
      searchPlaceholder="Search assessments..."
      searchValue={search}
      onSearchChange={setSearch}
    >
      {error && <Alert severity="error" sx={{ mb: 2.5 }}>{error}</Alert>}
      <Alert severity="info" sx={{ mb: 2.5 }}>
        Proctored assessments require camera permission. Face detection runs in your browser. When a proctoring violation is detected, a webcam snapshot may be uploaded and stored as evidence for manager review. Continuous webcam video is not uploaded.
      </Alert>

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mb: 3, justifyContent: "space-between", alignItems: { xs: 'flex-start', md: 'center' } }}>
        <Box>
          <Typography variant="h3" sx={{ fontSize: { xs: '1.75rem', md: '2.1rem' }, mb: 0.5 }}>
            My Assessments
          </Typography>
          <Typography variant="body1" color="text.secondary">
            Take assessments, track your performance and identify skill gaps.
          </Typography>
        </Box>

        <Paper
          elevation={0}
          sx={{
            px: 2.5,
            py: 1.5,
            borderRadius: '12px',
            backgroundColor: figmaTokens.iceBlue,
            border: `1px solid ${figmaTokens.iceBorder}`,
            display: 'flex',
            alignItems: 'center',
            gap: 2.5,
          }}
        >
          <SchoolOutlinedIcon sx={{ color: figmaTokens.navy }} />
          <Box>
            <Typography variant="caption" color={figmaTokens.slate} sx={{ display: "block" }}>
              Your Next Assessment
            </Typography>
            <Typography variant="body2" color={figmaTokens.navy} sx={{ fontWeight: 700 }}>
              {data?.nextAssessmentTitle || 'All assigned assessments completed'}
            </Typography>
          </Box>
          {data?.nextAssessmentDueLabel && (
            <Stack direction="row" spacing={0.75} sx={{ alignItems: "center" }}>
              <CalendarTodayOutlinedIcon fontSize="small" sx={{ color: figmaTokens.slate }} />
              <Typography variant="body2" color={figmaTokens.navy} sx={{ fontWeight: 600 }}>
                {data.nextAssessmentDueLabel}
              </Typography>
            </Stack>
          )}
        </Paper>
      </Stack>

      <Grid container spacing={2.25} sx={{ mb: 3 }}>
        {loading ? (
          [0, 1, 2, 3].map((i) => (
            <Grid key={i} size={{ xs: 12, sm: 6, lg: 3 }}>
              <Skeleton variant="rounded" height={96} sx={{ borderRadius: '12px' }} />
            </Grid>
          ))
        ) : (
          <>
            <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
              <KpiCard title="Total Assessments" value={data?.totalCount ?? 0} icon={<AssignmentOutlinedIcon />} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
              <KpiCard title="Completed" value={data?.completedCount ?? 0} variant="mint" icon={<AssignmentOutlinedIcon />} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
              <KpiCard title="Pending" value={data?.pendingCount ?? 0} icon={<AssignmentOutlinedIcon />} />
            </Grid>
            <Grid size={{ xs: 12, sm: 6, lg: 3 }}>
              <KpiCard title="Upcoming" value={data?.upcomingCount ?? 0} icon={<AssignmentOutlinedIcon />} />
            </Grid>
          </>
        )}
      </Grid>

      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ mb: 2.5, justifyContent: "space-between", alignItems: { xs: 'stretch', md: 'center' } }}>
        <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap" }}>
          {[
            { key: 'All' as const, label: `All (${data?.totalCount ?? 0})` },
            { key: 'Completed' as const, label: `Completed (${data?.completedCount ?? 0})` },
            { key: 'Pending' as const, label: `Pending (${data?.pendingCount ?? 0})` },
            { key: 'Upcoming' as const, label: `Upcoming (${data?.upcomingCount ?? 0})` },
          ].map((tab) => {
            const active = statusFilter === tab.key;
            return (
              <Button
                key={tab.key}
                size="small"
                variant={active ? 'contained' : 'outlined'}
                onClick={() => setStatusFilter(tab.key)}
                sx={{
                  borderRadius: '99px',
                  backgroundColor: active ? figmaTokens.emerald : figmaTokens.mint,
                  color: active ? '#FFFFFF' : figmaTokens.navy,
                  borderColor: figmaTokens.mintBorder,
                }}
              >
                {tab.label}
              </Button>
            );
          })}
        </Stack>

        <Stack direction="row" spacing={1.5}>
          <TextField size="small" placeholder="Search assessments..." value={search} onChange={(e) => setSearch(e.target.value)} slotProps={{ input: {
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon fontSize="small" />
                </InputAdornment>
              ),
            } }} />
          <TextField
            select
            size="small"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            sx={{ minWidth: 130 }}
          >
            <MenuItem value="All">All Categories</MenuItem>
            {categories.map((cat) => (
              <MenuItem key={cat} value={cat}>
                {cat}
              </MenuItem>
            ))}
          </TextField>
        </Stack>
      </Stack>

      <Stack spacing={1.75}>
        {(data?.assessments || []).map((item) => {
          const isCompleted = item.status === 'Completed';
          const isPending = item.status === 'Pending' || item.status === 'InProgress';
          return (
            <Paper
              key={item.assessmentId}
              elevation={0}
              sx={{
                p: 2.25,
                borderRadius: '14px',
                border: '1px solid',
                borderColor: 'divider',
                display: 'grid',
                gridTemplateColumns: { xs: '1fr', md: '2.2fr 1fr 1fr 0.9fr 1fr' },
                alignItems: 'center',
                gap: 2,
              }}
            >
              <Stack direction="row" spacing={2} sx={{ alignItems: "center" }}>
                <Box
                  sx={{
                    width: 44,
                    height: 44,
                    borderRadius: '10px',
                    backgroundColor: figmaTokens.iceBlue,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: figmaTokens.navy,
                    flexShrink: 0,
                  }}
                >
                  <AssignmentOutlinedIcon fontSize="small" />
                </Box>
                <Box>
                  <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>
                    {item.title}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {item.subtitle}
                  </Typography>
                </Box>
              </Stack>

              <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                <CalendarTodayOutlinedIcon fontSize="small" color="action" />
                <Box>
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                    {item.dateCaption}
                  </Typography>
                  <Typography variant="body2" sx={{ fontWeight: 600 }}>
                    {item.dateLabel}
                  </Typography>
                </Box>
              </Stack>

              <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
                <AccessTimeOutlinedIcon fontSize="small" color="action" />
                <Box>
                  <Typography variant="caption" color="text.secondary" sx={{ display: "block" }}>
                    {item.durationOrScoreCaption}
                  </Typography>
                  <Typography variant="body2" className="tabular-nums" sx={{ fontWeight: 600 }}>
                    {item.durationOrScoreLabel}
                  </Typography>
                </Box>
              </Stack>

              <Box>
                <Box
                  sx={{
                    display: 'inline-block',
                    px: 1.75,
                    py: 0.45,
                    borderRadius: '99px',
                    backgroundColor: isCompleted ? figmaTokens.mint : figmaTokens.iceBlue,
                    color: figmaTokens.navy,
                    fontSize: '0.78rem',
                    fontWeight: 600,
                  }}
                >
                  {item.status}
                </Box>
              </Box>

              <Box sx={{ textAlign: { xs: 'left', md: 'right' } }}>
                {isCompleted && item.attemptId ? (
                  <Button variant="outlined" endIcon={<ArrowForwardIcon />} onClick={() => handleViewResults(item.attemptId!)}>
                    View Results
                  </Button>
                ) : isPending ? (
                  <Button variant="contained" endIcon={<ArrowForwardIcon />} onClick={() => handleStart(item.assessmentId)}>
                    Start Assessment
                  </Button>
                ) : (
                  <Button variant="outlined" endIcon={<ArrowForwardIcon />} onClick={() => handleStart(item.assessmentId)}>
                    View Details
                  </Button>
                )}
              </Box>
            </Paper>
          );
        })}
      </Stack>

      {/* Live Assessment Runner Modal */}
      <Dialog open={Boolean(session)} onClose={() => undefined} fullWidth maxWidth="md">
        <DialogTitle>
  <Stack
    direction="row"
    sx={{ justifyContent: 'space-between', alignItems: 'center' }}
  >
    <span>{session?.title}</span>

    <Typography
      variant="h6"
      color={remainingSeconds <= 60 ? 'error' : 'primary'}
    >
      {Math.floor(remainingSeconds / 60)
        .toString()
        .padStart(2, '0')}
      :
      {(remainingSeconds % 60).toString().padStart(2, '0')}
    </Typography>
  </Stack>
</DialogTitle>
        
<DialogContent
  dividers
  onCopy={(event) => event.preventDefault()}
  onCut={(event) => event.preventDefault()}
  onContextMenu={(event) => event.preventDefault()}
  onKeyDownCapture={(event: React.KeyboardEvent<HTMLDivElement>) => {
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && ['c', 'x', 'a'].includes(key)) {
      event.preventDefault();
    }
  }}
  sx={{ userSelect: 'none', WebkitUserSelect: 'none' }}
>
  {cameraStream && (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 2, alignItems: 'center' }}>
      <Box sx={{ width: 180, maxWidth: '100%', borderRadius: 2, overflow: 'hidden', backgroundColor: '#111' }}>
        <video
          ref={setVideoElement}
          autoPlay
          muted
          playsInline
          style={{
            display: 'block',
            width: '100%',
            minHeight: 120,
            objectFit: 'cover',
            transform: 'scaleX(-1)',
          }}
        />
      </Box>
      <Box>
        <Typography variant="body2" sx={{ fontWeight: 700 }}>
          Camera status: {faceStatus === 'initializing' ? 'Initializing face detection…' : faceStatus === 'one' ? 'One face detected' : faceStatus === 'none' ? 'Face not detected' : 'Multiple faces detected'}
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
          Face alerts recorded locally: {faceViolationEvents.length}
        </Typography>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>
          Mobile phone alerts recorded locally: {phoneViolationEvents.length}
        </Typography>
      </Box>
    </Stack>
  )}
  {proctorWarning && (
    <Alert
      severity="warning"
      sx={{ mb: 2, alignItems: 'center' }}
      action={
        proctorWarningType === 'fullscreen' && fullscreenExitCountRef.current === 1 ? (
          <Button color="inherit" size="small" variant="outlined" onClick={handleReturnToFullscreen}>
            Return to Full Screen
          </Button>
        ) : undefined
      }
    >
      {proctorWarning}
    </Alert>
  )}
  {currentQuestion && (
    <Stack spacing={3}>
      <Stack direction="row" sx={{ justifyContent: "space-between" }}>
        <Typography color="text.secondary">
          Question {currentQuestionIndex + 1} of {totalQuestions}
        </Typography>
        <Typography color="text.secondary">
          {Object.keys(answers).length} Answered
        </Typography>
      </Stack>

      <Box>
        <Typography variant="caption" color="primary" sx={{ fontWeight: 700 }}>
          Question {currentQuestionIndex + 1} · {currentQuestion.skillName}
        </Typography>

        <Typography variant="h6" sx={{ mt: 1, mb: 2 }}>
          {currentQuestion.prompt}
        </Typography>

        <RadioGroup
          value={answers[currentQuestion.questionId] ?? ''}
          onChange={(e) =>
            setAnswers((prev) => ({
              ...prev,
              [currentQuestion.questionId]: Number(e.target.value),
            }))
          }
        >
          {currentQuestion.options.map((option, index) => (
            <FormControlLabel
              key={index}
              value={index}
              control={<Radio />}
              disabled={remainingSeconds <= 0 || submitting}
              label={option}
              sx={{
                border: '1px solid',
                borderColor: 'divider',
                borderRadius: 2,
                px: 1,
                py: 0.5,
                mb: 1,
              }}
            />
          ))}
        </RadioGroup>
      </Box>

      <Button
        variant="outlined"
        onClick={toggleBookmark}
        disabled={remainingSeconds <= 0 || submitting}
      >
        {isCurrentQuestionBookmarked
          ? '★ Remove Bookmark'
          : '☆ Bookmark for Review'}
      </Button>

      <Stack direction="row" sx={{ justifyContent: "space-between" }}>
        <Button
          variant="outlined"
          disabled={currentQuestionIndex === 0}
          onClick={() => setCurrentQuestionIndex((prev) => prev - 1)}
        >
          Previous
        </Button>

        <Button
          variant="contained"
          disabled={currentQuestionIndex === totalQuestions - 1}
          onClick={() => setCurrentQuestionIndex((prev) => prev + 1)}
        >
          Next
        </Button>
      </Stack>

      <Divider />

      <Typography sx={{ fontWeight: 700 }}>Question Palette</Typography>

      <Grid container spacing={1}>
        {session.questions.map((question, index) => {
          const isAnswered = answers[question.questionId] !== undefined;
          const isBookmarked = bookmarkedQuestionIds.includes(question.questionId);
          const isCurrent = currentQuestionIndex === index;

          return (
            <Grid key={question.questionId} size={2}>
              <Button
                fullWidth
                onClick={() => setCurrentQuestionIndex(index)}
                sx={{
                  minWidth: 0,
                  minHeight: 44,
                  color: '#FFFFFF',
                  backgroundColor: isCurrent
                    ? '#2563EB'
                    : isAnswered
                      ? '#16A34A'
                      : '#DC2626',
                  '&:hover': { opacity: 0.85 },
                }}
              >
                {index + 1}{isBookmarked ? ' ★' : ''}
              </Button>
            </Grid>
          );
        })}
      </Grid>

      <Stack direction="row" sx={{ flexWrap: "wrap", gap: 2 }}>
        <Typography variant="caption" color="primary">● Current</Typography>
        <Typography variant="caption" color="success.main">● Answered</Typography>
        <Typography variant="caption" color="error.main">● Not Answered</Typography>
        <Typography variant="caption" color="secondary">★ Bookmarked</Typography>
      </Stack>
    </Stack>
  )}
</DialogContent>

<DialogActions>
  <Button
    variant="contained"
    disabled={submitting}
    onClick={handleSubmitAttempt}
  >
    {submitting ? 'Grading...' : 'Submit Assessment'}
  </Button>
</DialogActions>
      </Dialog>

      {/* Assessment Results Modal */}
      <Dialog open={Boolean(resultModal)} onClose={() => setResultModal(null)} fullWidth maxWidth="sm">
        <DialogTitle>Assessment Results — {resultModal?.title}</DialogTitle>
        <DialogContent dividers>
          <Typography variant="h4" className="tabular-nums" sx={{ mb: 1, color: figmaTokens.emerald }}>
            {resultModal?.scorePercent}% ({resultModal?.passed ? 'Passed' : 'Needs Review'})
          </Typography>
          <Stack spacing={1.5} sx={{ mt: 2 }}>
            {resultModal?.skillBreakdown.map((item) => (
              <Paper key={item.skillName} elevation={0} sx={{ p: 1.5, border: '1px solid', borderColor: 'divider' }}>
                <Stack direction="row" sx={{ justifyContent: "space-between" }}>
                  <Typography sx={{ fontWeight: 700 }}>{item.skillName}</Typography>
                  <Typography className="tabular-nums">
                    {item.correctCount}/{item.totalQuestions} correct · Level {item.updatedLevel}/5 (Target {item.requiredLevel}/5)
                  </Typography>
                </Stack>
              </Paper>
            ))}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button variant="contained" onClick={() => setResultModal(null)}>
            Close
          </Button>
        </DialogActions>
      </Dialog>
    </EmployeeWorkspaceLayout>
  );
}
