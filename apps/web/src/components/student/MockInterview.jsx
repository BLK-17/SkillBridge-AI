import { useEventCallback } from '../../hooks/useEventCallback';
import { useInterviewProgress } from '../../hooks/useInterviewProgress';
import { useInterviewRequests } from '../../hooks/useInterviewRequests';
import { useInterviewLive } from '../../hooks/useInterviewLive';
import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BrainCircuit,
  Camera,
  CheckCircle2,
  Clock3,
  Headphones,
  Mic,
  MicOff,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  Square,
  Target,
  Trophy,
  UserRound,
  Video,
  VideoOff,
  Volume2
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../../lib/api';
import { releaseInterviewMedia, requestVoiceDevices, voiceDeviceErrorMessage } from '../../lib/voiceDevices';
import { createVoiceCapture, createQuestionSpeaker, checkInterviewVoiceReadiness } from '../../lib/interviewVoice';
import { loadSavedInterview, interviewFeedbackTitle } from '../../lib/interviewSession';
import { interviewStorage } from '../../lib/interviewStorage';
import { interviewAttemptKey, interviewStartAttemptKey, readInterviewAttempt, recoverInterviewStart } from '../../lib/interviewRequests';
import { assertInterviewStartResponse, assertInterviewAnswerResponse, assertInterviewReportResponse, parseInterviewSetup } from '../../../../../shared/interviewContract.mjs';
import InterviewEvaluation from './InterviewEvaluation';
import InterviewImpact from './InterviewImpact';
import InterviewTranscript from './InterviewTranscript';
import InterviewReportActions from './InterviewReportActions';
import InterviewPracticePlan from './InterviewPracticePlan';
import InterviewLiveStatus from './InterviewLiveStatus';
import StructuredInterviewStudio from './StructuredInterviewStudio';
import { canBeginInterviewCapture, interviewRemainingSeconds, interviewNeedsReconciliation } from '../../lib/interviewFlow';
import { Card, Header } from '../UI';
import './practice-workspace.css';

const MAX_QUESTIONS = 5;

function formatStartedAt(timestamp) {
  if (!timestamp) return 'Starting...';
  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    day: '2-digit',
    month: 'short',
    year: 'numeric'
  }).format(new Date(timestamp));
}

function formatClock(totalSeconds) {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds || 0));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;
  return hours > 0
    ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function ErrorState({ message, onRetry }) {
  return (
    <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 flex items-center justify-between gap-3">
      <span>{message}</span>
      {onRetry && <button type="button" onClick={onRetry} className="font-bold underline whitespace-nowrap">Retry</button>}
    </div>
  );
}

export default function MockInterview({ targetRole = 'Software Engineer' }) {
  const navigate = useNavigate();
  const location = useLocation();
  const captureRef = useRef(null);
  const speakerRef = useRef(null);
  const voiceMountedRef = useRef(true);
  const spokenQuestionRef = useRef(null);
  const resumedNoticeTimerRef = useRef(null);
  const cameraStreamRef = useRef(null);
  const cameraPreviewRef = useRef(null);
  const deviceRequestVersionRef = useRef(0);
  const cameraRequestPendingRef = useRef(false);
  const terminationInFlightRef = useRef(false);
  const timerFinishedRef = useRef(false);
  const tabSwitchEventInFlightRef = useRef(false);
  const previousPathRef = useRef(location.pathname);
  const restoreRequestRef = useRef(null);
  const startAttemptRef = useRef(readInterviewAttempt(interviewStorage.session, interviewStartAttemptKey));
  const [step, setStep] = useState('setup');
  const [studioMode, setStudioMode] = useState('classic'); // classic | rubric
  const [loading, setLoading] = useState(false);
  const { runRequest, cancelRequests, isRequestPending } = useInterviewRequests(setLoading);
  const [progress, dispatchProgress] = useInterviewProgress();
  const { sessionId, currentQuestion, questionIndex, startedAt, turnEvaluation, pendingTurn, evaluations,
    generationSource, feedbackPending, results, conversation, answerAttempt } = progress;
  const [error, setError] = useState('');
  const [role, setRole] = useState(targetRole);
  const [type, setType] = useState('Technical');
  const [experienceLevel, setExperienceLevel] = useState('Student');
  const [experienceContext, setExperienceContext] = useState('');
  const [audioState, setAudioState] = useState('idle');
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [practicePaused, setPracticePaused] = useState(false);
  const practicePausedRef = useRef(false);
  const changePracticePause = paused => { practicePausedRef.current = paused; setPracticePaused(paused); };
  const [difficulty, setDifficulty] = useState('Medium');
  const [duration, setDuration] = useState('30 min');
  const [answerText, setAnswerText] = useState('');
  const [clockNow, setClockNow] = useState(Date.now());
  const [timerRunning, setTimerRunning] = useState(false);
  const [voiceMode, setVoiceMode] = useState(false);
  const [interviewFlow, setInterviewFlow] = useState(() => interviewStorage.local.getItem('skillbridge-interview-flow') === 'coach' ? 'coach' : 'simulation');
  const [autoMicrophone, setAutoMicrophone] = useState(false);
  const autoMicrophoneConsentRef = useRef(false);
  const changeAutoMicrophone = enabled => {
    // Opt-out is synchronous even before React commits the next render.
    autoMicrophoneConsentRef.current = Boolean(enabled);
    setAutoMicrophone(Boolean(enabled));
  };
  const [voiceStatus, setVoiceStatus] = useState('idle');
  const [isListening, setIsListening] = useState(false);
  const [showExitWarning, setShowExitWarning] = useState(false);
  const [exitWarningCount, setExitWarningCount] = useState(0);
  const [terminationReason, setTerminationReason] = useState('');
  const [tabSwitchCount, setTabSwitchCount] = useState(0);
  const [showTabSwitchWarning, setShowTabSwitchWarning] = useState(false);
  const [showResumedNotice, setShowResumedNotice] = useState(false);
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [microphoneEnabled, setMicrophoneEnabled] = useState(false);
  const [systemChecks, setSystemChecks] = useState({ camera: false, microphone: false, audio: false, connection: false });
  const [systemCheckError, setSystemCheckError] = useState('');
  const [cameraStreamReady, setCameraStreamReady] = useState(false);
  const [recentSessions, setRecentSessions] = useState([]);
  const [selectedSessionId, setSelectedSessionId] = useState(null);
  const [restoring, setRestoring] = useState(false);
  const [restoreError, setRestoreError] = useState('');
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const live = useInterviewLive({ sessionId, active: step === 'interview' });
  const sessionChanged = interviewNeedsReconciliation(live.snapshot, { sessionId, confirmedAnswers: evaluations.length,
    busy: loading, answerPending: Boolean(answerAttempt) });

  useEffect(() => {
    if (step !== 'setup') return;
    let active = true;
    api('/ai/mock-interview/history?limit=5').then(rows => {
      if (active) setRecentSessions(Array.isArray(rows) ? rows : []);
    }).catch(() => { if (active) setRecentSessions([]); });
    return () => { active = false; };
  }, [step]);

  useEffect(() => {
    cancelRequests();
    terminationInFlightRef.current = false; tabSwitchEventInFlightRef.current = false;
    const savedSessionId = selectedSessionId || interviewStorage.local.getItem('skillbridge-active-mock-interview');
    if (!savedSessionId) return;
    changeAutoMicrophone(false);
    deviceRequestVersionRef.current += 1;
    captureRef.current?.cancel(); speakerRef.current?.stop();
    releaseInterviewMedia(null, [cameraStreamRef.current]); cameraStreamRef.current = null;
    setCameraStreamReady(false); setCameraEnabled(false);
    setRestoring(true); setRestoreError('');
    const restore = loadSavedInterview({
      request: signal => api(`/ai/mock-interview/session/${savedSessionId}`, { signal }),
      onValue: payload => {
        if (payload?.status === 'completed' || payload?.status === 'terminated') {
          setRole(payload.targetRole || targetRole);
          setType(payload.interviewType || 'Technical');
          setDifficulty(payload.difficulty || 'Medium');
          setDuration(payload.duration || '30 min');
          dispatchProgress({ type: 'restored', payload, report: {
            ...payload,
            overallScore: payload.overallScore,
            ...payload.report,
            feedbackSummary: payload.report?.feedbackSummary || payload.feedbackSummary || 'Interview feedback is stored for this session.',
            strengths: payload.report?.strengths || [],
            weakAreas: payload.report?.weakAreas || [],
            technicalSkillsToImprove: payload.report?.technicalSkillsToImprove || payload.technicalSkillsToImprove || [],
            recommendedPractice: payload.report?.recommendedPractice || []
          } });
          interviewStorage.session.removeItem(interviewAttemptKey(payload.sessionId));
          setTerminationReason(payload.terminationReason || '');
          setStep('results');
          interviewStorage.local.setItem('skillbridge-active-mock-interview', payload.sessionId);
          return;
        }
        if (payload?.status !== 'in_progress' || !payload?.question?.question) {
          interviewStorage.local.removeItem('skillbridge-active-mock-interview');
          return;
        }
        setRole(payload.targetRole || targetRole);
        setType(payload.interviewType || 'Technical');
        setDifficulty(payload.difficulty || 'Medium');
        setDuration(payload.duration || '30 min');
        setExperienceLevel(payload.experienceLevel || 'Student');
        setExperienceContext(payload.experienceContext || '');
        const attempt = readInterviewAttempt(interviewStorage.session, interviewAttemptKey(payload.sessionId));
        dispatchProgress({ type: 'restored', payload, attempt });
        setAnswerText(attempt?.input.answerText || '');
        const draft = interviewStorage.session.getItem(`skillbridge-interview-draft:${payload.sessionId}`);
        try { const saved = JSON.parse(draft || 'null'); if (!attempt && saved?.questionId === payload.question.id) setAnswerText(saved.text || ''); } catch { /* Ignore a malformed local draft. */ }
        setTabSwitchCount(payload.tabSwitchCount || 0);
        setExitWarningCount(payload.exitWarningCount || 0);
        setSystemChecks({ camera: false, microphone: false, audio: false, connection: true });
        setStep('setup');
      },
      onError: error => {
        if (error.status === 404) {
          interviewStorage.local.removeItem('skillbridge-active-mock-interview');
          setRestoring(false); setRestoreError(''); dispatchProgress({ type: 'reset' });
          setSelectedSessionId(null);
          setError('That saved interview is unavailable for this account. Start a new interview or choose another saved report.');
        } else setRestoreError(error.message?.includes('timed out') ? error.message : 'Your saved interview could not be loaded. Retry; your progress is preserved.');
      },
      onSettled: () => setRestoring(false)
    });
    restoreRequestRef.current = restore;
    return () => restore.cancel();
  }, [targetRole, selectedSessionId, restoreAttempt, cancelRequests, dispatchProgress]);

  useEffect(() => {
    voiceMountedRef.current = true;
    return () => {
      voiceMountedRef.current = false;
      deviceRequestVersionRef.current += 1;
      clearTimeout(resumedNoticeTimerRef.current);
      captureRef.current?.cancel(); speakerRef.current?.stop();
      releaseInterviewMedia(null, [cameraStreamRef.current]); cameraStreamRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!sessionId || !currentQuestion?.id || feedbackPending || results) return;
    interviewStorage.session.setItem(`skillbridge-interview-draft:${sessionId}`, JSON.stringify({ questionId: currentQuestion.id, text: answerText }));
  }, [sessionId, currentQuestion?.id, answerText, feedbackPending, results]);

  const onTabSwitch = useEventCallback(() => processTabSwitch());
  const onLeaveAttempt = useEventCallback(origin => handleLeaveAttempt(origin));
  const onTimeLimit = useEventCallback(() => terminateInterview('TIME_LIMIT'));
  const onSpeakQuestion = useEventCallback(text => speakQuestion(text));
  const onEvaluateReady = useEventCallback(() => evaluateInterview());
  const onQuestionComplete = useEventCallback(({ text }) => {
    const remaining = interviewRemainingSeconds({ startedAt, duration, expiresAt: live.snapshot?.expiresAt, now: Date.now() + (live.clockOffsetMs || 0) });
    if (voiceMountedRef.current && !timerFinishedRef.current && remaining > 0 && spokenQuestionRef.current === currentQuestion?.id && canBeginInterviewCapture({ enabled: autoMicrophoneConsentRef.current, voiceMode, step, loading, paused: practicePausedRef.current,
      listening: isListening, hasDraft: Boolean(answerText.trim()), answerPending: Boolean(answerAttempt),
      feedbackPending, reviewing: Boolean(turnEvaluation), connected: live.connection === 'connected',
      visible: document.visibilityState === 'visible', currentText: currentQuestion?.question,
      spokenText: text, sessionChanged: sessionChanged || showTabSwitchWarning || showExitWarning })) startListening();
  });
  const onRemoteSessionChanged = useEventCallback(() => { stopVoiceSession(); setTimerRunning(false); changePracticePause(true); });

  useEffect(() => { if (sessionChanged && step === 'interview') onRemoteSessionChanged(); }, [sessionChanged, step, onRemoteSessionChanged]);

  useEffect(() => {
    if (interviewFlow === 'simulation' && step === 'interview' && feedbackPending && !loading && !error && !practicePaused && !sessionChanged) onEvaluateReady();
  }, [interviewFlow, step, feedbackPending, loading, error, practicePaused, sessionChanged, onEvaluateReady]);

  useEffect(() => {
    if (step !== 'interview' || !sessionId) return undefined;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden' && !terminationInFlightRef.current && !tabSwitchEventInFlightRef.current) {
        onTabSwitch();
      }
      if (document.visibilityState === 'visible' && tabSwitchCount === 1 && showTabSwitchWarning) {
        setShowResumedNotice(true);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [step, sessionId, tabSwitchCount, showTabSwitchWarning, onTabSwitch]);

  useEffect(() => {
    if (step !== 'interview') return;

    const handleBackNavigation = () => {
      window.history.pushState(null, '', window.location.href);
      onLeaveAttempt('back');
    };

    window.history.pushState(null, '', window.location.href);
    window.addEventListener('popstate', handleBackNavigation);
    const handleBeforeUnload = (event) => {
      if (step === 'interview') {
        event.preventDefault();
        event.returnValue = '';
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('popstate', handleBackNavigation);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [step, sessionId, exitWarningCount, onLeaveAttempt]);

  useEffect(() => {
    if (step !== 'interview') return;
    const pathChanged = previousPathRef.current !== location.pathname;
    previousPathRef.current = location.pathname;
    if (pathChanged) {
      onLeaveAttempt('navigate');
    }
  }, [location.pathname, step, onLeaveAttempt]);

  useEffect(() => {
    if (step !== 'interview' || !startedAt || !timerRunning) return undefined;
    setClockNow(Date.now());
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [step, startedAt, timerRunning]);

  useEffect(() => {
    if (step !== 'interview' || !startedAt || !timerRunning || timerFinishedRef.current || live.snapshot?.sessionId !== sessionId) return undefined;
    const checkExpiry = () => {
      const remaining = interviewRemainingSeconds({ startedAt, duration, expiresAt: live.snapshot?.expiresAt, now: Date.now() + (live.clockOffsetMs || 0) });
      if (remaining === 0 && !timerFinishedRef.current) {
        timerFinishedRef.current = true;
        onTimeLimit();
      }
    };
    checkExpiry();
    const expiryTimer = window.setInterval(checkExpiry, 250);
    return () => window.clearInterval(expiryTimer);
  }, [step, sessionId, startedAt, duration, timerRunning, onTimeLimit, live.snapshot?.sessionId, live.snapshot?.expiresAt, live.clockOffsetMs]);

  useEffect(() => {
    if (step !== 'interview' || !voiceMode || !currentQuestion || loading || turnEvaluation || practicePaused || feedbackPending || sessionChanged || spokenQuestionRef.current === currentQuestion.id) return;

    const questionTimer = setTimeout(() => {
      spokenQuestionRef.current = currentQuestion.id;
      onSpeakQuestion(currentQuestion.question);
    }, 250);

    return () => {
      clearTimeout(questionTimer);
    };
  }, [step, voiceMode, currentQuestion, loading, turnEvaluation, practicePaused, feedbackPending, sessionChanged, onSpeakQuestion]);

  useEffect(() => {
    if ((step !== 'system-check' && step !== 'interview') || !cameraPreviewRef.current || !cameraStreamRef.current) return;
    cameraPreviewRef.current.srcObject = cameraStreamRef.current;
    cameraPreviewRef.current.play().catch(() => {});
  }, [step, cameraStreamReady]);


  const getCapture = () => {
    if (!captureRef.current) captureRef.current = createVoiceCapture({
      mediaDevices: navigator.mediaDevices, Recognition: window.SpeechRecognition || window.webkitSpeechRecognition,
      onPhase: phase => { if (voiceMountedRef.current) { setVoiceStatus(phase); setIsListening(['requesting', 'starting', 'listening', 'transcribing'].includes(phase)); setMicrophoneEnabled(['starting', 'listening'].includes(phase)); } },
      onTranscript: text => { if (voiceMountedRef.current) setAnswerText(text); },
      onDuration: seconds => { if (voiceMountedRef.current) setRecordingSeconds(seconds); },
      onError: message => { if (voiceMountedRef.current) setError(message); }
    });
    return captureRef.current;
  };
  const getSpeaker = () => {
    if (!speakerRef.current) speakerRef.current = createQuestionSpeaker({ synthesis: window.speechSynthesis, Utterance: window.SpeechSynthesisUtterance,
      onState: state => { if (voiceMountedRef.current) setAudioState(state); },
      onComplete: onQuestionComplete,
      onError: message => { if (voiceMountedRef.current) setError(message); } });
    return speakerRef.current;
  };
  const stopListening = () => captureRef.current?.stop();
  const stopVoiceSession = () => {
    deviceRequestVersionRef.current += 1;
    captureRef.current?.cancel(); speakerRef.current?.stop();
    releaseInterviewMedia(null, [cameraStreamRef.current]); cameraStreamRef.current = null;
    setCameraStreamReady(false); setCameraEnabled(false); setMicrophoneEnabled(false);
    setIsListening(false); setVoiceStatus('idle');
  };
  const startListening = async () => {
    if (!voiceMode || loading || practicePaused || turnEvaluation || feedbackPending || answerAttempt || sessionChanged) return;
    setError(''); getSpeaker().stop(); await getCapture().start();
  };
  const ensureVoiceReady = async requestVersion => {
    if (!voiceMountedRef.current || requestVersion !== deviceRequestVersionRef.current) return false;
    if (!navigator.mediaDevices?.getUserMedia || !(window.SpeechRecognition || window.webkitSpeechRecognition)) {
      throw new Error('Browser speech recognition is unavailable. Use supported Chrome or Edge, or continue in text mode.');
    }
    let stream;
    try {
      stream = await requestVoiceDevices(navigator.mediaDevices);
      if (!voiceMountedRef.current || requestVersion !== deviceRequestVersionRef.current) return false;
      setSystemChecks(previous => ({ ...previous, microphone: true })); setVoiceStatus('ready');
      return true;
    } catch (error) { throw new Error(error.message?.includes('timed out') ? error.message : voiceDeviceErrorMessage(error), { cause: error }); }
    finally { releaseInterviewMedia(null, [stream]); }
  };
  const speakQuestion = question => {
    if (!voiceMode || !question || practicePaused || turnEvaluation) return;
    captureRef.current?.cancel(); getSpeaker().speak(question);
  };
  const togglePracticePause = () => {
    captureRef.current?.cancel();
    if (practicePausedRef.current) { changePracticePause(false); getSpeaker().resume(); }
    else { changePracticePause(true); getSpeaker().pause(); }
  };

  const prepareSystemCheck = async () => {
    const requestVersion = ++deviceRequestVersionRef.current;
    const isCurrent = () => voiceMountedRef.current && requestVersion === deviceRequestVersionRef.current;
    setLoading(true);
    setError('');
    setSystemCheckError('');
    try {
      const speechSupported = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
      const audioSupported = 'speechSynthesis' in window;
      if (!navigator.mediaDevices?.getUserMedia || !speechSupported) {
        throw new Error('Voice interview is not supported in this browser. Use a current Chrome or Edge browser, then allow microphone access.');
      }
      const ready = await checkInterviewVoiceReadiness({
        checkConnection: () => api('/ready'),
        checkMicrophone: () => ensureVoiceReady(requestVersion),
        isCurrent
      });
      if (!ready || !isCurrent()) return;
      setSystemChecks(previous => ({ ...previous, audio: audioSupported, connection: true }));
      setStep('system-check');
    } catch (requestError) {
      if (!isCurrent()) return;
      setSystemCheckError(requestError.message || 'Microphone access is required to continue.');
      setStep('system-check');
    } finally {
      if (isCurrent()) setLoading(false);
    }
  };

  const finalizeTermination = (payload) => {
    const nextResults = {
      ...payload,
      overallScore: payload?.overallScore ?? payload?.score ?? 0,
      feedbackSummary: payload?.feedbackSummary || payload?.summary || 'Interview ended before completion.',
      strengths: payload?.strengths || [],
      weakAreas: payload?.weakAreas || [],
      technicalSkillsToImprove: payload?.technicalSkillsToImprove || [],
      communicationObservations: payload?.communicationObservations || '',
      problemSolvingObservations: payload?.problemSolvingObservations || '',
      roleReadiness: payload?.roleReadiness || '',
      recommendedPractice: payload?.recommendedPractice || []
    };

    dispatchProgress({ type: 'finished', sessionId, report: nextResults });
    if (sessionId) interviewStorage.local.setItem('skillbridge-active-mock-interview', sessionId);
    setTerminationReason(payload?.reason || 'Interview ended because the session was exited.');
    setShowExitWarning(false);
    setShowTabSwitchWarning(false);
    setStep('results');
    setLoading(false);
  };

  const terminateInterview = async (reason = 'EXIT') => {
    if (!sessionId || terminationInFlightRef.current) return;

    cancelRequests();
    terminationInFlightRef.current = true;
    setLoading(true);
    setError('');
    setClockNow(Date.now());
    setTimerRunning(false);
    stopVoiceSession();

    return runRequest({
      deadlineMs: 15000,
      message: 'Ending the interview timed out. Your progress is saved; retry or reopen the saved session to check its status.',
      request: signal => api('/ai/mock-interview/end', {
        method: 'POST',
        signal,
        body: JSON.stringify({
          sessionId,
          action: 'terminate',
          reason
        })
      }),
      onValue: payload => {
      if (payload?.terminated || payload?.status === 'terminated') {
        finalizeTermination(payload);
        return;
      }

      if (payload?.warningShown) {
        setExitWarningCount(Number(payload.exitWarningCount || 1));
        setShowExitWarning(true);
        return;
      }

      dispatchProgress({ type: 'reset' });
      setStep('setup');
      },
      onError: requestError => setError(requestError.message || 'Unable to end this interview right now.'),
      onSettled: () => { terminationInFlightRef.current = false; }
    });
  };

  const processTabSwitch = async () => {
    if (!sessionId || tabSwitchEventInFlightRef.current || terminationInFlightRef.current) return;
    captureRef.current?.cancel(); speakerRef.current?.stop();
    if (tabSwitchCount >= 1) return terminateInterview('TAB_SWITCH_SECOND_OCCURRENCE');
    tabSwitchEventInFlightRef.current = true;
    cancelRequests(); setError('');
    return runRequest({
      deadlineMs: 15000,
      message: 'Recording the tab change timed out. Your answer is preserved; reopen saved progress to check the session.',
      request: signal => api('/ai/mock-interview/end', {
        method: 'POST',
        signal,
        body: JSON.stringify({ sessionId, action: 'tab_warning' })
      }),
      onValue: payload => {
      if (payload?.warningShown) {
        setTabSwitchCount(Number(payload.tabSwitchCount || 1));
        setShowTabSwitchWarning(true);
        return;
      }
      if (payload?.terminated || payload?.status === 'terminated') {
        finalizeTermination(payload);
      }
      },
      onError: requestError => setError(requestError.message || 'We could not record the tab change. Please return to the interview and try again.'),
      onSettled: () => { tabSwitchEventInFlightRef.current = false; }
    });
  };

  const resumeAfterTabWarning = () => {
    setShowTabSwitchWarning(false);
    setShowResumedNotice(true);
    clearTimeout(resumedNoticeTimerRef.current);
    resumedNoticeTimerRef.current = window.setTimeout(() => setShowResumedNotice(false), 3500);
  };

  const handleLeaveAttempt = async (origin = 'manual') => {
    if (!sessionId || step !== 'interview') return;
    captureRef.current?.cancel(); speakerRef.current?.stop();

    if (exitWarningCount > 0) {
      await terminateInterview('EXIT');
      return;
    }

    setShowExitWarning(true);
    if (origin === 'back') {
      window.history.pushState(null, '', window.location.href);
    }
  };

  const confirmLeaveInterview = async () => {
    if (!sessionId || isRequestPending()) return;
    setShowExitWarning(false);
    return runRequest({
      deadlineMs: 15000,
      message: 'Recording the exit warning timed out. Reopen saved progress before leaving again.',
      request: signal => api('/ai/mock-interview/end', {
        method: 'POST',
        signal,
        body: JSON.stringify({ sessionId, action: 'warn' })
      }),
      onValue: payload => {
      if (payload?.warningShown) {
        setExitWarningCount(Number(payload.exitWarningCount || 1));
      } else if (payload?.terminated || payload?.status === 'terminated') {
        finalizeTermination(payload);
      }
      },
      onError: requestError => setError(requestError.message || 'Unable to leave the interview right now.')
    });
  };

  const joinInterview = async () => {
    if (loading || restoring || restoreError || isRequestPending()) return;
    clearTimeout(resumedNoticeTimerRef.current);
    if (sessionId && currentQuestion) {
      setShowTabSwitchWarning(false);
      setShowResumedNotice(true);
      timerFinishedRef.current = false;
      setTimerRunning(true);
      setStep('interview');
      return;
    }
    const parsed = parseInterviewSetup({ targetRole: role, interviewType: type, difficulty, duration, experienceLevel, experienceContext });
    if (!parsed.success) {
      setError(parsed.error.message);
      return;
    }

    setError('');
    const recovering = Boolean(startAttemptRef.current);
    const attempt = startAttemptRef.current || { attemptedAt: Date.now(), input: parsed.data };
    startAttemptRef.current = attempt;
    interviewStorage.session.setItem(interviewStartAttemptKey, JSON.stringify(attempt));
    return runRequest({
      message: 'Starting the interview timed out. Retry to check whether it was saved; a second start will not be sent.',
      request: async signal => recovering
        ? { recovered: await recoverInterviewStart({ attempt, request: api, signal }) }
        : { started: assertInterviewStartResponse(await api('/ai/mock-interview/start', { method: 'POST', signal, body: JSON.stringify(attempt.input) })) },
      onValue: response => {
        const data = response.recovered || response.started;
        startAttemptRef.current = null;
        interviewStorage.session.removeItem(interviewStartAttemptKey);
        dispatchProgress({ type: response.recovered ? 'restored' : 'started', payload: data });
        changePracticePause(false);
        interviewStorage.local.setItem('skillbridge-active-mock-interview', data.sessionId);
        setRole(attempt.input.targetRole); setType(attempt.input.interviewType); setDifficulty(attempt.input.difficulty);
        setDuration(attempt.input.duration); setExperienceLevel(attempt.input.experienceLevel); setExperienceContext(attempt.input.experienceContext);
        setAnswerText('');
        timerFinishedRef.current = false; setTimerRunning(true);
        setExitWarningCount(data.exitWarningCount || 0); setTabSwitchCount(data.tabSwitchCount || 0); setShowTabSwitchWarning(false);
        setShowResumedNotice(false); setShowExitWarning(false); setTerminationReason(''); setStep('interview');
      },
      onError: requestError => {
        // A definite validation/auth rejection cannot have created a session.
        if (requestError.status >= 400 && requestError.status < 500) {
          startAttemptRef.current = null; interviewStorage.session.removeItem(interviewStartAttemptKey);
        }
        setError(requestError.message || 'The start could not be confirmed. Retry to check saved interviews.');
      }
    });
  };

  const startInterview = async () => {
    if (loading || restoring || restoreError) return;
    if (!voiceMode) { await joinInterview(); return; }
    await prepareSystemCheck();
  };

  const evaluateInterview = async () => {
    if (!sessionId || isRequestPending()) return;
    const requestedSessionId = sessionId;
    setError('');
    return runRequest({
      message: 'Preparing feedback timed out. All answers are saved; retry to retrieve your report.',
      request: async signal => assertInterviewReportResponse(await api('/ai/mock-interview/evaluate', { method: 'POST', signal, body: JSON.stringify({ sessionId: requestedSessionId }) })),
      onValue: data => {
        dispatchProgress({ type: 'finished', sessionId: requestedSessionId, report: data });
        setTimerRunning(false); stopVoiceSession();
        interviewStorage.local.setItem('skillbridge-active-mock-interview', requestedSessionId);
        setStep('results');
      },
      onError: requestError => setError(requestError.message || 'Feedback is unavailable. All answers are saved; retry feedback.')
    });
  };

  const submitAnswer = async (answerOverride = answerText) => {
    const submittedAnswer = String(answerOverride || '').trim();
    if (loading || isRequestPending() || isListening || practicePaused || (!submittedAnswer && !feedbackPending) || !sessionId || turnEvaluation) return;
    if (live.connection === 'offline') { setError('You are offline. Keep editing your draft, then reconnect before submitting.'); return; }
    setError('');
    captureRef.current?.cancel(); speakerRef.current?.stop();
    setVoiceStatus('processing');
    if (feedbackPending) return evaluateInterview();
    // Keep the confirmed text and question together until the server confirms
    // the write. Retrying an uncertain write must send this exact same answer.
    const attempt = answerAttempt || { input: { sessionId, questionId: currentQuestion?.id, answerText: submittedAnswer },
      question: currentQuestion, questionIndex };
    dispatchProgress({ type: 'answerPending', attempt });
    interviewStorage.session.setItem(interviewAttemptKey(sessionId), JSON.stringify(attempt));
    setAnswerText(attempt.input.answerText);
    return runRequest({
      message: 'Saving your answer timed out. Your exact answer is preserved; retry to retrieve its saved feedback.',
      request: async signal => assertInterviewAnswerResponse(await api('/ai/mock-interview/answer', {
        method: 'POST', signal, body: JSON.stringify(attempt.input)
      })),
      onValue: data => {
        dispatchProgress({ type: 'answerSaved', attempt, payload: data });
        if (interviewFlow === 'simulation') {
          dispatchProgress({ type: 'advance' });
          setAnswerText(''); setVoiceStatus('ready'); setRecordingSeconds(0);
        }
        interviewStorage.session.removeItem(interviewAttemptKey(attempt.input.sessionId));
        interviewStorage.session.removeItem(`skillbridge-interview-draft:${attempt.input.sessionId}`);
      },
      onError: requestError => setError(requestError.message || 'Your answer could not be confirmed. Retry the preserved answer to retrieve its feedback.'),
      onSettled: () => live.refresh()
    });
  };

  const continueInterview = async () => {
    if (!pendingTurn || loading || isRequestPending()) return;
    const data = pendingTurn; dispatchProgress({ type: 'advance' });
    if (data.isComplete) {
      await evaluateInterview();
    } else {
      setAnswerText(''); setVoiceStatus('ready'); setRecordingSeconds(0);
    }
  };

  const endInterview = async () => {
    if (loading || !sessionId) return;
    stopVoiceSession();
    await handleLeaveAttempt('manual');
  };

  const resetInterview = () => {
    cancelRequests(); restoreRequestRef.current?.cancel();
    terminationInFlightRef.current = false; tabSwitchEventInFlightRef.current = false;
    startAttemptRef.current = null; interviewStorage.session.removeItem(interviewStartAttemptKey);
    clearTimeout(resumedNoticeTimerRef.current);
    setRestoring(false); setRestoreError('');
    dispatchProgress({ type: 'reset' }); changePracticePause(false);
    changeAutoMicrophone(false);
    stopVoiceSession();
    interviewStorage.local.removeItem('skillbridge-active-mock-interview');
    setTimerRunning(false);
    timerFinishedRef.current = false;
    setAnswerText('');
    setTerminationReason('');
    setExitWarningCount(0);
    setTabSwitchCount(0);
    setShowTabSwitchWarning(false);
    setShowResumedNotice(false);
    setError('');
    setSystemChecks({ camera: false, microphone: false, audio: false, connection: false });
    setSystemCheckError('');
    setSelectedSessionId(null);
    setStep('setup');
  };

  const askMentorAboutResults = () => {
    const weakArea = [
      ...(results?.technicalSkillsToImprove || []),
      ...(results?.weakAreas || [])
    ].find(Boolean) || '';
    const feedback = String(results?.feedbackSummary || results?.problemSolvingObservations || '').trim();
    const normalizedWeakArea = String(weakArea).replace(/[.。]+$/, '').trim();
    const prompt = weakArea
      ? `I struggled with ${normalizedWeakArea} during my ${role} ${type} mock interview. Can you explain ${normalizedWeakArea} with a practical example and give me one realistic interview practice problem?`
      : `Can you help me review my recent ${role} ${type} mock interview performance and suggest the most important area I should practice next?`;

    const mentorState = {
      mentorPrompt: prompt,
      mentorSource: `Based on your recent ${role} ${type} mock interview${normalizedWeakArea ? `, especially: ${normalizedWeakArea}` : ''}.`,
      mentorInterviewContext: {
        targetRole: role,
        interviewType: type,
        difficulty: results?.difficulty || difficulty,
        weakArea: normalizedWeakArea || null,
          weakAreas: (results?.weakAreas || []).slice(0, 3),
          technicalSkillsToImprove: (results?.technicalSkillsToImprove || []).slice(0, 3),
          strengths: (results?.strengths || []).slice(0, 3),
        feedback: feedback.slice(0, 500),
          recommendedPractice: (results?.recommendedPractice || []).slice(0, 3),
        attemptedQuestions: results?.questionsAttempted ?? null,
        score: results?.overallScore ?? results?.score ?? null,
        status: results?.status || 'completed'
      }
    };

    interviewStorage.session.setItem('skillbridge-mentor-context', JSON.stringify(mentorState));
    navigate('/student/mentor', { state: mentorState });
  };

  const toggleCamera = async () => {
    const videoTracks = cameraStreamRef.current?.getVideoTracks() || [];
    if (!videoTracks.length) {
      if (cameraRequestPendingRef.current) return;
      cameraRequestPendingRef.current = true;
      const requestVersion = deviceRequestVersionRef.current;
      try {
        const stream = await requestVoiceDevices(navigator.mediaDevices, 15000, { audio: false, video: true });
        if (requestVersion !== deviceRequestVersionRef.current) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        cameraStreamRef.current = stream;
        setCameraStreamReady(true);
        setCameraEnabled(true);
        setSystemChecks(previous => ({ ...previous, camera: true }));
      } catch {
        if (requestVersion === deviceRequestVersionRef.current) setError('Camera preview is unavailable. You can continue the interview using your microphone.');
      } finally {
        cameraRequestPendingRef.current = false;
      }
      return;
    }
    const nextEnabled = !cameraEnabled;
    videoTracks.forEach(track => { track.enabled = nextEnabled; });
    setCameraEnabled(nextEnabled);
  };

  const toggleMicrophone = () => { if (isListening) stopListening(); else startListening(); };

  if (step === 'setup') {
    return (
      <div className="space-y-6">
        <header className="practice-hero"><div><span className="practice-eyebrow">PREPARE FOR THE CONVERSATION</span><h1>The Interview Room</h1><p>Explain your decisions, work through trade-offs, and practise answering follow-up questions with confidence.</p></div><div className="practice-sync">{studioMode === 'rubric' ? 'DSA · System Design · Behavioral' : '5 questions · Your chosen timebox'}<small>Practice session · AI-assisted (not proctored)</small></div></header>
        <div role="tablist" aria-label="Interview workspace mode" className="inline-flex flex-wrap gap-1.5 rounded-xl border border-border bg-white p-1.5">
          <button type="button" role="tab" aria-selected={studioMode === 'rubric'} onClick={() => setStudioMode('rubric')} className={`rounded-lg px-4 py-2 text-xs font-semibold transition-all ${studioMode === 'rubric' ? 'bg-teal text-white shadow-sm' : 'text-ink-soft hover:bg-tealLight'}`}>Rubric Studio (DSA · System Design · Behavioral)</button>
          <button type="button" role="tab" aria-selected={studioMode === 'classic'} onClick={() => setStudioMode('classic')} className={`rounded-lg px-4 py-2 text-xs font-semibold transition-all ${studioMode === 'classic' ? 'bg-teal text-white shadow-sm' : 'text-ink-soft hover:bg-tealLight'}`}>Classic Voice / Video Room</button>
        </div>
        {studioMode === 'rubric' ? (
          <StructuredInterviewStudio defaultRole={targetRole} />
        ) : (<>
        {recentSessions.some(item => ['in_progress', 'completed', 'terminated'].includes(item.status)) && <Card>
          <h2 className="text-lg font-bold">Saved interviews</h2>
          <p className="mt-1 text-sm text-slate-500">Resume a saved session or reopen its feedback.</p>
          <div className="mt-3 flex flex-wrap gap-2">{recentSessions.filter(item => ['in_progress', 'completed', 'terminated'].includes(item.status)).map(item => <button key={item.id} type="button" className="rounded-lg border border-slate-200 px-4 py-3 text-left text-sm" onClick={() => { cancelRequests(); restoreRequestRef.current?.cancel(); stopVoiceSession(); startAttemptRef.current = null; interviewStorage.session.removeItem(interviewStartAttemptKey); interviewStorage.local.setItem('skillbridge-active-mock-interview', item.id); setSelectedSessionId(item.id); setRestoreAttempt(value => value + 1); }}>
            <span className="block font-semibold">{item.target_role} · {item.interview_type}</span><span className="text-slate-500">{formatStartedAt(item.created_at)} · {item.status === 'in_progress' ? 'Resume interview' : 'View feedback'}</span>
          </button>)}</div>
        </Card>}
        <div className="interview-brief">
        <Card>
          <div className="max-w-lg mx-auto py-8">
            <div className="flex justify-center mb-6 text-teal"><BrainCircuit size={48} /></div>
            <h3 className="text-xl font-bold text-center mb-2">Configure Your Interview</h3>
            <p className="text-sm text-slate-500 text-center mb-6">You will answer one question at a time. The interviewer adapts its next question to your answer.</p>
            {restoring && <p role="status" className="text-sm text-slate-600">Loading your saved interview…</p>}
            {restoreError && <ErrorState message={restoreError} onRetry={() => setRestoreAttempt(value => value + 1)} />}
            {error && <ErrorState message={error} onRetry={startInterview} />}
            {error && !sessionId && startAttemptRef.current && <button type="button" onClick={resetInterview} className="mt-2 text-sm font-semibold underline">Reset setup for a new session (any earlier saved interview remains in history)</button>}
            <fieldset disabled={loading || restoring} className="min-w-0 space-y-4 mt-4">
              <div><label className="block text-sm font-semibold mb-1" htmlFor="mock-role">Target Role</label><input id="mock-role" disabled={Boolean(sessionId)} maxLength={200} value={role} onChange={event => setRole(event.target.value)} className="w-full border border-slate-200 rounded-lg p-3" placeholder="e.g. Frontend Developer" /></div>
              {sessionId && <p className="rounded-lg bg-teal-50 p-3 text-sm">Saved interview ready to resume. Its original settings will be used.</p>}
              <div><label className="block text-sm font-semibold mb-1" htmlFor="mock-type">Interview Type</label><select id="mock-type" value={type} disabled={Boolean(sessionId)} onChange={event => setType(event.target.value)} className="w-full border border-slate-200 rounded-lg p-3"><option>Technical</option><option>HR</option><option>Behavioral</option><option>Project-based</option><option>System Design</option><option>Mixed</option></select></div>
              <div><label className="block text-sm font-semibold mb-1" htmlFor="mock-experience">Experience</label><select id="mock-experience" value={experienceLevel} disabled={Boolean(sessionId)} onChange={event => setExperienceLevel(event.target.value)} className="w-full border border-slate-200 rounded-lg p-3"><option>Student</option><option>Entry-level</option><option>Experienced</option></select></div>
              <div><label className="block text-sm font-semibold mb-1" htmlFor="mock-context">Your experience or project (optional)</label><textarea id="mock-context" value={experienceContext} disabled={Boolean(sessionId)} maxLength={2000} onChange={event => setExperienceContext(event.target.value)} className="w-full border border-slate-200 rounded-lg p-3" placeholder="Your own contribution, technologies and a challenge you want to discuss" /></div>
              <div><div className="block text-sm font-semibold mb-2">Difficulty</div><div className="grid grid-cols-3 gap-2">{['Easy', 'Medium', 'Hard'].map(option => <button key={option} type="button" disabled={Boolean(sessionId)} aria-pressed={difficulty === option} onClick={() => setDifficulty(option)} className={`rounded-lg border px-3 py-2 text-sm font-semibold ${difficulty === option ? 'border-teal bg-teal-50 text-teal-700' : 'border-slate-200 bg-white text-slate-600'}`}>{option}</button>)}</div></div>
              <div><div className="block text-sm font-semibold mb-2">Duration</div><div className="grid grid-cols-3 gap-2">{['15 min', '30 min', '45 min'].map(option => <button key={option} type="button" disabled={Boolean(sessionId)} aria-pressed={duration === option} onClick={() => setDuration(option)} className={`rounded-lg border px-3 py-2 text-sm font-semibold ${duration === option ? 'border-teal bg-teal-50 text-teal-700' : 'border-slate-200 bg-white text-slate-600'}`}>{option}</button>)}</div></div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-800">Voice interview</div>
                    <div className="text-xs text-slate-500">Dictate, review your transcript, then submit. Browser support and microphone access required.</div>
                  </div>
                  <button type="button" onClick={() => { setVoiceMode(previous => !previous); changeAutoMicrophone(false); }} className={`relative inline-flex h-7 w-12 items-center rounded-full transition ${voiceMode ? 'bg-teal' : 'bg-slate-300'}`} aria-label="Toggle voice mode" aria-pressed={voiceMode}>
                    <span className={`inline-block h-5 w-5 rounded-full bg-white transition ${voiceMode ? 'translate-x-6' : 'translate-x-1'}`} />
                  </button>
                </div>
                {!voiceMode && <div className="mt-2 text-xs text-slate-500">Text mode is active. Use the answer box to type your response.</div>}
                {voiceMode && <label className="interview-consent"><input type="checkbox" checked={autoMicrophone} onChange={event => changeAutoMicrophone(event.target.checked)} /><span>Start my microphone after each spoken question ends.<small>I will stop, review and submit each answer myself. I can turn this off at any time.</small></span></label>}
              </div>
              <div><label className="block text-sm font-semibold mb-1" htmlFor="interview-flow">Interview style</label><select id="interview-flow" value={interviewFlow} disabled={Boolean(sessionId)} onChange={event => { setInterviewFlow(event.target.value); interviewStorage.local.setItem('skillbridge-interview-flow', event.target.value); }} className="w-full border border-slate-200 rounded-lg p-3"><option value="simulation">Interview simulation — feedback at the end</option><option value="coach">Coached practice — feedback after each answer</option></select><p className="mt-2 text-xs text-slate-500">{interviewFlow === 'simulation' ? 'Submitting confirms your answer and moves to the next question. Your full evaluation appears after five answers.' : 'Review each saved answer evaluation, then choose Continue.'}</p></div>
              <button type="button" onClick={startInterview} disabled={loading || restoring || Boolean(restoreError)} className="w-full bg-teal text-white font-bold rounded-lg p-3 mt-4 flex justify-center items-center gap-2 hover:bg-tealDark disabled:opacity-50">{loading || restoring ? <RefreshCw size={18} className="animate-spin" /> : <Play size={18} />}{restoring ? 'Loading saved interview…' : loading ? 'Preparing your interview...' : sessionId ? 'Resume interview' : voiceMode ? 'Start Voice Interview' : 'Start Interview'}</button>
            </fieldset>
          </div>
        </Card>
        <aside className="interview-agenda"><h3>A conversation with structure</h3><ol><li>Introduce yourself and recent work</li><li>Explain your contribution and decisions</li><li>Work through a role-specific challenge</li><li>Discuss trade-offs and alternatives</li><li>Reflect and review your feedback</li></ol><p>Questions adapt to your answers when AI is available. Guided fallback questions keep practice available if generation fails. Your answers are saved to your account; the camera preview stays local.</p><h3 className="mt-6">Before you begin</h3><p>Have one project in mind. Explain the problem, your own work, the result and what you would improve. Text mode works without camera or microphone permissions.</p></aside>
        </div>
        </>)}
      </div>
    );
  }

  if (step === 'system-check') {
    const checks = [
      { key: 'camera', label: 'Camera (optional)', icon: Camera, detail: 'Live video preview ready', optional: true },
      { key: 'microphone', label: 'Microphone', icon: Mic, detail: 'Voice capture ready' },
      { key: 'audio', label: 'Audio output (optional)', icon: Headphones, detail: 'Interviewer speech ready', optional: true },
      { key: 'connection', label: 'Interview connection', icon: Radio, detail: 'SkillBridge session ready' }
    ];
    const canJoin = checks.filter(check => !check.optional).every(check => systemChecks[check.key]);

    return (
      <div className="space-y-6">
        <Header eyebrow="Before You Join" title="System check" description="Confirm your microphone and connection. Camera preview and spoken questions are optional." />
        <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
          <Card>
            <div className="relative aspect-video overflow-hidden rounded-xl bg-slate-900">
              <video ref={cameraPreviewRef} autoPlay muted playsInline className={`h-full w-full object-cover ${cameraEnabled ? '' : 'opacity-20'}`} />
              {!cameraStreamReady && <div className="absolute inset-0 flex items-center justify-center text-sm text-slate-300">Camera preview unavailable</div>}
              <div className="absolute bottom-3 left-3 rounded-full bg-slate-950/70 px-3 py-1 text-xs font-semibold text-white">YOU · {cameraEnabled ? 'Camera ready' : 'Camera off'}</div>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm text-slate-500">Your camera is shown locally and is not recorded.</div>
              <button type="button" onClick={toggleCamera} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700">{cameraEnabled ? <Video size={16} /> : <VideoOff size={16} />}{cameraEnabled ? 'Camera on' : 'Camera off'}</button>
            </div>
          </Card>
          <Card>
            <h3 className="mb-4 text-lg font-bold text-slate-800">Ready to join?</h3>
            <div className="space-y-3">
              {checks.map(({ key, label, icon: Icon, detail, optional }) => (
                <div key={key} className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <Icon size={18} className={systemChecks[key] ? 'text-emerald-600' : 'text-slate-400'} />
                  <div className="min-w-0 flex-1"><div className="font-semibold text-slate-800">{label}</div><div className="text-xs text-slate-500">{systemChecks[key] ? detail : optional ? 'Optional · you can continue without this' : 'Check required'}</div></div>
                  {systemChecks[key] ? <CheckCircle2 size={18} className="text-emerald-600" /> : optional ? null : <AlertTriangle size={18} className="text-amber-500" />}
                </div>
              ))}
            </div>
            {systemCheckError && <div className="mt-4"><ErrorState message={systemCheckError} onRetry={prepareSystemCheck} /></div>}
            {error && error !== systemCheckError && <div className="mt-4"><ErrorState message={error} /></div>}
            <button type="button" onClick={() => { stopVoiceSession(); setLoading(false); setVoiceMode(false); setStep('setup'); }} className="mt-4 text-sm font-semibold underline">Use text interview instead</button>
            <div className="mt-5 flex flex-wrap gap-3">
              <button type="button" onClick={prepareSystemCheck} disabled={loading} className="rounded-lg border border-slate-200 px-4 py-3 font-semibold text-slate-700">Run checks again</button>
              <button type="button" onClick={joinInterview} disabled={loading || !canJoin} className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-teal px-4 py-3 font-bold text-white disabled:opacity-50">{loading ? <RefreshCw size={17} className="animate-spin" /> : <Play size={17} />} Join interview</button>
            </div>
          </Card>
        </div>
      </div>
    );
  }

  if (showExitWarning) {
    return (
      <div className="space-y-6">
        <Header eyebrow="Interview Exit" title="Leave interview?" description="Your progress will be saved, but unanswered questions will not be completed." />
        <Card>
          <div className="max-w-lg mx-auto py-6">
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              Leaving the interview now will terminate your interview. Your current progress will be saved, but unanswered questions will not be completed.
            </div>
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button type="button" onClick={() => setShowExitWarning(false)} className="rounded-lg bg-slate-100 px-5 py-3 font-semibold text-slate-800">STAY IN INTERVIEW</button>
              <button type="button" onClick={async () => {
                if (exitWarningCount > 0) {
                  await terminateInterview();
                  return;
                }
                await confirmLeaveInterview();
              }} className="rounded-lg bg-red-600 px-5 py-3 font-semibold text-white">LEAVE INTERVIEW</button>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  if (showTabSwitchWarning) {
    return (
      <div className="space-y-6">
        <Header eyebrow="Interview Attention" title="Interview tab changed" description="Your interview is still active." />
        <Card>
          <div className="mx-auto max-w-lg py-6">
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-amber-900">
              <div className="mb-2 flex items-center gap-2 text-lg font-bold"><AlertTriangle size={20} /> Warning</div>
              <p className="leading-relaxed">Warning: You have left the interview tab. Returning to another tab again will terminate this interview.</p>
            </div>
            <div className="mt-6 flex justify-end">
              <button type="button" onClick={resumeAfterTabWarning} className="rounded-lg bg-teal px-5 py-3 font-bold text-white">Return to interview</button>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  if (step === 'interview' && sessionChanged) return <div className="space-y-5">
    <Header eyebrow="Saved session updated" title="Review your latest saved progress" description="This interview changed on the server. Recording has stopped so an old question cannot overwrite your saved work." />
    <Card><p className="text-sm text-slate-600">{live.snapshot?.status === 'in_progress' ? 'More answers are already saved for this session.' : 'This interview has ended or its report is ready.'}</p>
      {answerText.trim() && <details className="mt-4"><summary>Your current local draft</summary><p className="whitespace-pre-wrap mt-2 text-sm">{answerText}</p></details>}
      <button type="button" className="voice-control mt-4" onClick={() => { cancelRequests(); stopVoiceSession(); setStep('setup'); setRestoreAttempt(value => value + 1); }}>Load saved interview</button>
    </Card></div>;

  if (step === 'interview') {
    const progress = Math.round((evaluations.length / MAX_QUESTIONS) * 100);
    const remainingSeconds = live.snapshot ? interviewRemainingSeconds({ startedAt, duration, expiresAt: live.snapshot.expiresAt, now: clockNow + (live.clockOffsetMs || 0) }) : null;
    const timeTone = remainingSeconds !== null && remainingSeconds <= 60 ? 'border-red-200 bg-red-50 text-red-700' : remainingSeconds !== null && remainingSeconds <= 300 ? 'border-amber-200 bg-amber-50 text-amber-800' : 'bg-slate-50 text-slate-800';
    const statusLabel = loading ? 'Saving and evaluating' : practicePaused ? 'Practice paused · timer continues' : turnEvaluation ? 'Answer saved · review feedback' : audioState === 'speaking' ? 'Interviewer speaking' : audioState === 'paused' ? 'Question audio paused' : voiceStatus === 'requesting' ? 'Waiting for microphone permission' : voiceStatus === 'starting' ? 'Starting speech recognition' : voiceStatus === 'transcribing' ? 'Finalizing transcript' : isListening ? 'Listening · speak now' : 'Ready · review or record your answer';
    const statusTone = audioState === 'speaking' ? 'bg-blue-400' : loading ? 'bg-amber-400' : 'bg-teal-400';

    return (
      <div className="space-y-4">
        {showResumedNotice && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">Interview resumed.</div>}
        <Card className="overflow-hidden border-slate-200 bg-white p-0">
          <header className="border-b border-slate-200 bg-slate-50/70 px-5 py-4 sm:px-7">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
              <div className="min-w-0 flex-1 basis-48">
                <div className="truncate text-base font-bold text-slate-900">{role}</div>
                <div className="mt-0.5 text-xs font-semibold text-slate-500">{type} · {difficulty}</div>
              </div>
              <div className="text-xs font-semibold text-slate-600">Question {questionIndex + 1} of {MAX_QUESTIONS}</div>
              <div className="text-xs text-slate-500">Started {formatStartedAt(startedAt)}</div>
              <div className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-xs font-semibold ${timeTone}`}><Clock3 size={12} /> {remainingSeconds === null ? live.snapshot ? 'Timing unavailable' : 'Syncing session time…' : `${formatClock(remainingSeconds)} left`}</div>
              <button type="button" onClick={endInterview} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-white px-3 py-2 text-sm font-bold text-red-600 hover:bg-red-50" aria-label="End interview"><Square size={14} /> End interview</button>
              <button type="button" onClick={togglePracticePause} disabled={loading || feedbackPending} className="voice-control">{practicePaused ? 'Resume practice' : 'Pause practice'}</button>
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-label="Confirmed answers" aria-valuemin={0} aria-valuemax={MAX_QUESTIONS} aria-valuenow={evaluations.length}>
              <div className="h-full rounded-full bg-teal transition-all" style={{ width: `${progress}%` }} />
            </div>
          </header>

          <div className="px-5 py-6 sm:px-7 sm:py-8">
            <InterviewLiveStatus connection={live.connection} snapshot={live.snapshot} lastSyncedAt={live.lastSyncedAt} onRetry={live.refresh} stage={statusLabel} generationSource={generationSource} hasDraft={Boolean(answerText.trim()) && !turnEvaluation && !answerAttempt && !feedbackPending} saving={loading} />
            {error && <div className="mb-5"><ErrorState message={error} /></div>}
            <section className="mb-6 grid gap-4 lg:grid-cols-[1.15fr_0.85fr]" aria-label="Interview participants">
              <div className="relative aspect-video overflow-hidden rounded-xl bg-slate-900">
                <div className="absolute left-4 top-4 z-10 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-white"><BrainCircuit size={14} /> {generationSource === 'ai' ? 'AI interviewer' : generationSource === 'fallback' ? 'Guided interviewer' : 'Practice interviewer'}</div>
                <div className="flex h-full items-center justify-center bg-gradient-to-br from-slate-800 to-slate-950"><div className="flex h-24 w-24 items-center justify-center rounded-full border border-teal-300/40 bg-teal-500/20 text-teal-200"><BrainCircuit size={44} /></div></div>
                <div className="absolute bottom-4 left-4 flex items-center gap-2 text-sm font-semibold text-white"><span className={`h-2.5 w-2.5 rounded-full ${statusTone}`} />{statusLabel}</div>
              </div>
              <div className="relative aspect-video overflow-hidden rounded-xl bg-slate-900">
                <video ref={cameraPreviewRef} autoPlay muted playsInline className={`h-full w-full object-cover ${cameraEnabled ? '' : 'opacity-20'}`} />
                {!cameraEnabled && <div className="absolute inset-0 flex items-center justify-center text-slate-300"><VideoOff size={28} /></div>}
                <div className="absolute bottom-4 left-4 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-white"><UserRound size={14} /> You</div>
              </div>
            </section>

            <section className="mb-6 border-y border-slate-100 py-6" aria-labelledby="current-question">
              <div className="mb-3 flex items-center gap-3">
                <p className="text-xs font-bold uppercase tracking-widest text-teal">Current question</p>
                <span className={`h-2 w-2 rounded-full ${statusTone}`} />
                <span className="text-xs font-semibold text-slate-500">{statusLabel}</span>
              </div>
              <h2 id="current-question" className="max-w-4xl text-2xl font-semibold leading-tight text-slate-900 sm:text-3xl">{currentQuestion?.question}</h2>
              <p className="mt-3 text-xs text-slate-500">{currentQuestion?.phase || currentQuestion?.category || 'Interview question'}{generationSource === 'fallback' ? ' · Guided fallback question' : generationSource === 'ai' ? ' · AI-generated question' : ''}</p>
            </section>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-5">
              {voiceMode && <label className="interview-consent"><input type="checkbox" checked={autoMicrophone} onChange={event => { changeAutoMicrophone(event.target.checked); if (!event.target.checked) captureRef.current?.stop(); }} /><span>Auto microphone after spoken questions<small>Answers still require your Submit confirmation.</small></span></label>}
              <div className="interview-voice-state" role="status" aria-live="polite"><span className={`h-2 w-2 rounded-full ${microphoneEnabled ? 'bg-emerald-500' : 'bg-slate-400'}`} /><span>{statusLabel}</span><b>{formatClock(recordingSeconds)} / 02:00</b></div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={toggleMicrophone} disabled={!voiceMode || loading || practicePaused || Boolean(turnEvaluation) || feedbackPending || Boolean(answerAttempt) || voiceStatus === 'transcribing'} className="voice-control">{isListening ? <MicOff size={15} /> : <Mic size={15} />}{isListening ? 'Stop recording' : 'Start recording'}</button>
                <button type="button" onClick={startListening} disabled={!voiceMode || isListening || loading || practicePaused || Boolean(turnEvaluation) || feedbackPending || Boolean(answerAttempt)} className="voice-control">Retry recording</button>
                <button type="button" onClick={() => { captureRef.current?.cancel(); speakerRef.current?.stop(); document.getElementById('interview-answer')?.focus(); }} disabled={loading || practicePaused || Boolean(turnEvaluation) || feedbackPending || Boolean(answerAttempt)} className="voice-control">Edit transcript</button>
                <button type="button" onClick={toggleCamera} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50" aria-label={cameraEnabled ? 'Turn camera off' : 'Turn camera on'}>{cameraEnabled ? <Video size={15} /> : <VideoOff size={15} />}{cameraEnabled ? 'Camera on' : 'Camera off'}</button>
                <button type="button" onClick={() => speakQuestion(currentQuestion?.question)} disabled={!voiceMode || loading || practicePaused || Boolean(turnEvaluation) || feedbackPending} className="voice-control"><Volume2 size={15} /> Speak again</button>
                <button type="button" onClick={() => getSpeaker().pause()} disabled={audioState !== 'speaking'} className="voice-control">Pause audio</button>
                <button type="button" onClick={() => getSpeaker().resume()} disabled={audioState !== 'paused' || practicePaused} className="voice-control">Resume audio</button>
                <button type="button" onClick={() => getSpeaker().stop()} disabled={audioState === 'idle'} className="voice-control">Stop audio</button>
              </div>
            </div>

            <InterviewTranscript entries={conversation} title="Session transcript" />

            {voiceMode && <p className="mt-4 text-xs text-slate-500">Recording ends after two minutes. Stop, review and edit before submitting. Retry replaces the draft when speech is recognized. SkillBridge stores confirmed text and feedback, not audio. Your browser may send speech to its recognition service; internet access may be required.</p>}
            {turnEvaluation ? <><InterviewEvaluation evaluation={turnEvaluation} question={currentQuestion?.question} answer={answerText} /><button type="button" onClick={continueInterview} disabled={loading || practicePaused} className="voice-control mt-4">{pendingTurn?.isComplete ? 'View saved report' : 'Continue to next question'}</button></> : <section className="practice-answer"><label htmlFor="interview-answer">{feedbackPending ? 'All five answers are saved. Request your feedback.' : `Your answer · ${voiceMode ? 'Review or edit your transcript' : 'Take a moment to structure your response'}`}</label><textarea id="interview-answer" value={answerText} onChange={event => setAnswerText(event.target.value)} maxLength={12000} placeholder="Explain your approach, give a concrete example, and describe the trade-offs…" disabled={loading || feedbackPending || isListening || practicePaused || Boolean(answerAttempt)} />{answerAttempt && !loading && <p role="status" className="text-sm text-slate-600">Your submitted answer is preserved while its save is unconfirmed. Retry sends the same answer and retrieves any feedback already saved.</p>}<footer><span>{answerText.trim() ? answerText.trim().split(/\s+/).length : 0} words · {isListening ? 'Stop recording to review' : 'Only Submit answer confirms this response'}</span><button type="button" onClick={() => submitAnswer()} disabled={loading || isListening || practicePaused || (!feedbackPending && !answerText.trim())}>{loading ? (feedbackPending ? 'Preparing feedback…' : 'Saving and evaluating…') : feedbackPending ? 'Retry feedback →' : answerAttempt ? 'Retry saved answer →' : 'Submit answer →'}</button></footer></section>}
          </div>
        </Card>
      </div>
    );
  }

  const reportResponses = (Array.isArray(results?.responses) ? results.responses : evaluations)
    .filter(item => item && typeof item === 'object' && !Array.isArray(item));
  const recordedTextItems = items => Array.isArray(items) ? items.filter(item => typeof item === 'string' && item.trim()) : [];
  const recordedStrengths = recordedTextItems(results?.strengths);
  const recordedWeakAreas = recordedTextItems(results?.weakAreas);
  const recordedSkills = recordedTextItems(results?.technicalSkillsToImprove);
  const rawPracticeScore = results?.overallScore ?? results?.score;
  const practiceScore = typeof rawPracticeScore === 'number' && Number.isFinite(rawPracticeScore)
    && rawPracticeScore >= 0 && rawPracticeScore <= 100 ? Math.round(rawPracticeScore) : null;
  const reportMetadata = { sessionId, targetRole: role, interviewType: type, difficulty, duration,
    experienceLevel: results?.experienceLevel ?? (results?.sessionId ? '' : experienceLevel), startedAt };

  return (
    <div className="space-y-6">
      <Header eyebrow={results?.status === 'terminated' ? 'Interview Terminated' : 'Interview Complete'} title={interviewFeedbackTitle(results)} description={results?.status === 'terminated' ? 'This interview was ended early. The evaluation reflects only the questions actually attempted.' : 'This feedback is a practice aid, not an objective hiring decision.'} />
      <section className="interview-report-toolbar" aria-label="Saved report tools">
        <div><span className="interview-output-kicker">YOUR PRACTICE RECORD</span><h2>{role || 'Interview'} <span>· {type}</span></h2><p>Review your confirmed answers, take your feedback with you, and choose your next practice action.</p></div>
        <InterviewReportActions report={results} responses={reportResponses} metadata={reportMetadata} />
      </section>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="text-center py-8">
          <Trophy size={42} className="text-teal mx-auto mb-3" />
          <div className="text-5xl font-black text-slate-800">{practiceScore ?? '—'}{practiceScore !== null && <span className="text-xl text-slate-400">/100</span>}</div>
          <p className="text-slate-500 mt-2">{practiceScore === null ? 'Score not available' : results?.status === 'terminated' ? 'Terminated interview score' : 'Practice score'}</p>
          {results?.status === 'terminated' && <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">Reason: {terminationReason || 'Interview ended because the session was exited.'}</div>}
        </Card>
        <Card className="lg:col-span-2">
          <h3 className="font-bold text-lg mb-3 flex items-center gap-2"><CheckCircle2 className="text-teal" /> {results?.status === 'terminated' ? 'Termination summary' : 'Interview Summary'}</h3>
          <p className="text-slate-700 leading-relaxed mb-6">{results?.feedbackSummary}</p>
          {results?.status === 'terminated' && (
            <div className="mb-5 grid grid-cols-2 gap-3 text-sm text-slate-600">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3"><div className="font-semibold text-slate-700">Questions attempted</div><div>{results?.questionsAttempted ?? 0}</div></div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3"><div className="font-semibold text-slate-700">Questions remaining</div><div>{results?.questionsRemaining ?? 0}</div></div>
            </div>
          )}
          <h4 className="font-bold mb-2">Strengths</h4>
          {recordedStrengths.length ? <ul className="list-disc pl-5 text-slate-700 mb-5">{recordedStrengths.map((item, index) => <li key={index}>{item}</li>)}</ul> : <p className="text-sm text-slate-500 mb-5">No supported strengths were recorded. Review the answer feedback below.</p>}
          <h4 className="font-bold mb-2 flex items-center gap-2"><AlertTriangle className="text-amber-500" size={18} /> Areas to improve</h4>
          {recordedWeakAreas.length ? <ul className="list-disc pl-5 text-slate-700">{recordedWeakAreas.map((item, index) => <li key={index}>{item}</li>)}</ul> : <p className="text-sm text-slate-500">No specific improvement areas were recorded; this does not certify proficiency.</p>}
        </Card>
      </div>
      <p className="text-sm text-slate-500">{results?.scoreDisclaimer || 'Scores are practice estimates, not guarantees of interview success. Guided feedback does not verify technical correctness or assess your voice.'}</p>
      <InterviewTranscript responses={reportResponses} title="Full confirmed transcript" />
      {reportResponses.map((item, index) => <InterviewEvaluation key={item.questionId || item.question_id || index} title={`Question ${index + 1} feedback`} question={item.question || item.question_text} answer={item.answer || item.response_text} evaluation={item.evaluation || { source: 'legacy', score: item.score, scoreExplanation: item.feedback }} />)}
      <Card>
        <h3 className="font-bold text-lg mb-3 flex items-center gap-2"><Target className="text-teal" /> Recommended practice</h3>
        {recordedSkills.length > 0 && <div className="flex flex-wrap gap-2 mb-6">{recordedSkills.map(item => <span key={item} className="bg-amber-50 border border-amber-200 text-amber-700 px-3 py-1 rounded-full text-sm font-semibold">{item}</span>)}</div>}
        <InterviewPracticePlan key={sessionId || 'unsaved-report'} recommendations={results?.recommendedPractice} skills={recordedSkills} sessionId={sessionId} />
        <div className="flex flex-wrap gap-3"><button type="button" onClick={askMentorAboutResults} className="bg-teal text-white font-bold rounded-lg px-5 py-3">Ask AI Mentor</button><button type="button" onClick={resetInterview} className="bg-slate-100 text-slate-800 font-bold rounded-lg px-5 py-3 flex items-center gap-2"><RotateCcw size={16} /> Retry with new questions</button></div>
      </Card>
      <Card>
        <h3 className="font-bold text-lg mb-4">Skill Impact</h3>
        <InterviewImpact results={results} />
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="button" onClick={() => navigate('/student/learn')} className="rounded-lg bg-teal px-4 py-2 font-bold text-white">Open Roadmap</button>
          <button type="button" onClick={() => navigate('/student/skills')} className="rounded-lg border border-slate-200 px-4 py-2 font-bold text-slate-700">Practice Skill</button>
          <button type="button" onClick={() => navigate('/student/profile')} className="rounded-lg border border-slate-200 px-4 py-2 font-bold text-slate-700">Review target role</button>
          <button type="button" onClick={askMentorAboutResults} className="rounded-lg border border-slate-200 px-4 py-2 font-bold text-slate-700">Ask Copilot</button>
        </div>
      </Card>
    </div>
  );
}
