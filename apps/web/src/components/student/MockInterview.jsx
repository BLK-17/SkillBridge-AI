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
import { hasInterviewFeedback, requestVoiceDevices } from '../../lib/voiceDevices';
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
    <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700 flex items-center justify-between gap-3">
      <span>{message}</span>
      {onRetry && <button type="button" onClick={onRetry} className="font-bold underline whitespace-nowrap">Retry</button>}
    </div>
  );
}

export default function MockInterview({ targetRole = 'Software Engineer' }) {
  const navigate = useNavigate();
  const location = useLocation();
  const recognitionRef = useRef(null);
  const streamRef = useRef(null);
  const cameraStreamRef = useRef(null);
  const cameraPreviewRef = useRef(null);
  const audioContextRef = useRef(null);
  const audioAnimationRef = useRef(null);
  const voiceSubmitTimerRef = useRef(null);
  const recognitionFinalTranscriptRef = useRef('');
  const pendingVoiceAnswerRef = useRef('');
  const terminationInFlightRef = useRef(false);
  const timerFinishedRef = useRef(false);
  const tabSwitchEventInFlightRef = useRef(false);
  const previousPathRef = useRef(location.pathname);
  const [step, setStep] = useState('setup');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [role, setRole] = useState(targetRole);
  const [type, setType] = useState('Technical');
  const [difficulty, setDifficulty] = useState('Medium');
  const [duration, setDuration] = useState('30 min');
  const [sessionId, setSessionId] = useState(null);
  const [currentQuestion, setCurrentQuestion] = useState(null);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [answerText, setAnswerText] = useState('');
  const [startedAt, setStartedAt] = useState(null);
  const [clockNow, setClockNow] = useState(Date.now());
  const [timerRunning, setTimerRunning] = useState(false);
  const [results, setResults] = useState(null);
  const [voiceMode, setVoiceMode] = useState(false);
  const [generationSource, setGenerationSource] = useState('');
  const [feedbackPending, setFeedbackPending] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState('idle');
  const [voiceTranscript, setVoiceTranscript] = useState('');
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
  const [conversation, setConversation] = useState([]);
  const [micLevel, setMicLevel] = useState(0);

  useEffect(() => {
    const savedSessionId = window.localStorage.getItem('skillbridge-active-mock-interview');
    if (!savedSessionId) return;
    api(`/ai/mock-interview/session/${savedSessionId}`)
      .then(payload => {
        if (payload?.status === 'completed' || payload?.status === 'terminated') {
          setSessionId(payload.sessionId);
          setRole(payload.targetRole || targetRole);
          setType(payload.interviewType || 'Technical');
          setDifficulty(payload.difficulty || 'Medium');
          setDuration(payload.duration || '30 min');
          setResults({
            ...payload,
            overallScore: payload.overallScore ?? 0,
            feedbackSummary: payload.feedbackSummary || 'Interview feedback is stored for this session.',
            strengths: [],
            weakAreas: [],
            technicalSkillsToImprove: payload.technicalSkillsToImprove || [],
            recommendedPractice: []
          });
          setTerminationReason(payload.terminationReason || '');
          setStep('results');
          window.localStorage.removeItem('skillbridge-active-mock-interview');
          return;
        }
        if (payload?.status !== 'in_progress' || !payload?.question?.question) {
          window.localStorage.removeItem('skillbridge-active-mock-interview');
          return;
        }
        setSessionId(payload.sessionId);
        setRole(payload.targetRole || targetRole);
        setType(payload.interviewType || 'Technical');
        setDifficulty(payload.difficulty || 'Medium');
        setDuration(payload.duration || '30 min');
        setCurrentQuestion(payload.question);
        setQuestionIndex(payload.questionIndex || 0);
        setStartedAt(payload.startedAt);
        setTabSwitchCount(payload.tabSwitchCount || 0);
        setExitWarningCount(payload.exitWarningCount || 0);
        setSystemChecks({ camera: false, microphone: false, audio: false, connection: true });
        setStep('setup');
      })
      .catch(() => window.localStorage.removeItem('skillbridge-active-mock-interview'));
  }, [targetRole]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach(track => track.stop());
      }
      if (voiceSubmitTimerRef.current) {
        clearTimeout(voiceSubmitTimerRef.current);
      }
      if (audioAnimationRef.current) {
        cancelAnimationFrame(audioAnimationRef.current);
      }
      audioContextRef.current?.close();
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    if (step !== 'interview' || !sessionId) return undefined;

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden' && !terminationInFlightRef.current && !tabSwitchEventInFlightRef.current) {
        processTabSwitch();
      }
      if (document.visibilityState === 'visible' && tabSwitchCount === 1 && showTabSwitchWarning) {
        setShowResumedNotice(true);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [step, sessionId, tabSwitchCount, showTabSwitchWarning]);

  useEffect(() => {
    if (step !== 'interview') return;

    const handleBackNavigation = () => {
      window.history.pushState(null, '', window.location.href);
      handleLeaveAttempt('back');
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
  }, [step, sessionId, exitWarningCount]);

  useEffect(() => {
    if (step !== 'interview') return;
    const pathChanged = previousPathRef.current !== location.pathname;
    previousPathRef.current = location.pathname;
    if (pathChanged) {
      handleLeaveAttempt('navigate');
    }
  }, [location.pathname, step]);

  useEffect(() => {
    if (step !== 'interview' || !startedAt || !timerRunning) return undefined;
    setClockNow(Date.now());
    const timer = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [step, startedAt, timerRunning]);

  useEffect(() => {
    if (step !== 'interview' || !startedAt || !timerRunning || timerFinishedRef.current) return undefined;
    const durationSeconds = Number.parseInt(duration, 10) * 60;
    const startedMilliseconds = new Date(startedAt).getTime();
    const checkExpiry = () => {
      const elapsedSeconds = (Date.now() - startedMilliseconds) / 1000;
      if (elapsedSeconds >= durationSeconds && !timerFinishedRef.current) {
        timerFinishedRef.current = true;
        terminateInterview('TIME_LIMIT');
      }
    };
    checkExpiry();
    const expiryTimer = window.setInterval(checkExpiry, 250);
    return () => window.clearInterval(expiryTimer);
  }, [step, startedAt, duration, timerRunning]);

  useEffect(() => {
    if (step !== 'interview' || !voiceMode || !currentQuestion || loading) return;

    const questionTimer = setTimeout(() => {
      speakQuestion(currentQuestion.question);
    }, 250);

    return () => {
      clearTimeout(questionTimer);
    };
  }, [step, voiceMode, currentQuestion?.question, loading]);

  useEffect(() => {
    if ((step !== 'system-check' && step !== 'interview') || !cameraPreviewRef.current || !cameraStreamRef.current) return;
    cameraPreviewRef.current.srcObject = cameraStreamRef.current;
    cameraPreviewRef.current.play().catch(() => {});
  }, [step, cameraStreamReady]);

  useEffect(() => {
    if ((step !== 'system-check' && step !== 'interview') || !cameraStreamRef.current || !window.AudioContext) return undefined;
    const audioContext = new window.AudioContext();
    const analyser = audioContext.createAnalyser();
    analyser.fftSize = 64;
    const source = audioContext.createMediaStreamSource(cameraStreamRef.current);
    source.connect(analyser);
    const samples = new Uint8Array(analyser.frequencyBinCount);
    audioContextRef.current = audioContext;
    const measure = () => {
      analyser.getByteFrequencyData(samples);
      const average = samples.reduce((sum, value) => sum + value, 0) / samples.length;
      setMicLevel(Math.min(100, Math.round(average * 1.8)));
      audioAnimationRef.current = requestAnimationFrame(measure);
    };
    measure();
    return () => {
      if (audioAnimationRef.current) cancelAnimationFrame(audioAnimationRef.current);
      audioContext.close();
      audioContextRef.current = null;
      setMicLevel(0);
    };
  }, [step, cameraStreamReady]);

  const stopListening = () => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
    }
    setIsListening(false);
    setVoiceStatus('ready');
    recognitionFinalTranscriptRef.current = '';
  };

  const stopVoiceSession = () => {
    if (recognitionRef.current) {
      recognitionRef.current.onend = null;
      recognitionRef.current.stop();
      recognitionRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach(track => track.stop());
      cameraStreamRef.current = null;
    }
    setCameraStreamReady(false);
    setCameraEnabled(false);
    setMicrophoneEnabled(false);
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsListening(false);
    setVoiceStatus('idle');
    recognitionFinalTranscriptRef.current = '';
    pendingVoiceAnswerRef.current = '';
  };

  const startListening = () => {
    if (!streamRef.current?.getAudioTracks().some(track => track.enabled && track.readyState === 'live')) return;
    const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!voiceMode || !SpeechRecognitionCtor) {
      setVoiceStatus('unavailable');
      return;
    }

    if (recognitionRef.current) {
      recognitionRef.current.stop();
    }

    const recognition = new SpeechRecognitionCtor();
    recognition.lang = 'en-US';
    recognition.continuous = false;
    recognition.interimResults = true;
    recognitionFinalTranscriptRef.current = '';
    pendingVoiceAnswerRef.current = '';

    recognition.onstart = () => {
      setIsListening(true);
      setVoiceStatus('listening');
    };

    recognition.onresult = (event) => {
      let interimText = '';
      let finalText = recognitionFinalTranscriptRef.current;

      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        const result = event.results[index];
        const transcriptFragment = result[0].transcript.trim();
        if (!transcriptFragment) continue;

        if (result.isFinal) {
          finalText = `${finalText} ${transcriptFragment}`.trim();
        } else {
          interimText += `${transcriptFragment} `;
        }
      }

      recognitionFinalTranscriptRef.current = finalText;
      const combined = `${finalText} ${interimText}`.trim();
      if (!combined) return;

      setAnswerText(combined);
      setVoiceTranscript(combined);
      if (finalText.trim()) {
        pendingVoiceAnswerRef.current = finalText.trim();
      }
    };

    recognition.onerror = (event) => {
      console.warn('[Mock Interview] Speech recognition error:', event.error);
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setVoiceStatus('denied');
        setError('Microphone access is required for the voice interview. Please allow access and retry.');
      } else {
        setVoiceStatus('ready');
      }
    };

    recognition.onend = () => {
      setIsListening(false);
      if (voiceMode && step === 'interview' && !loading && pendingVoiceAnswerRef.current) {
        const spokenAnswer = pendingVoiceAnswerRef.current;
        pendingVoiceAnswerRef.current = '';
        recognitionFinalTranscriptRef.current = '';
        setAnswerText(spokenAnswer);
        setVoiceStatus('ready');
      } else if (voiceMode && step === 'interview' && !loading) {
        setVoiceStatus('ready');
      }
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceStatus('ready');
      setError('Voice capture could not start. Retry or type your answer below.');
    }
  };

  const ensureVoiceReady = async () => {
    const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!navigator.mediaDevices?.getUserMedia || !SpeechRecognitionCtor) {
      setVoiceStatus('unavailable');
      setError('Voice interview is not supported in this browser. Please continue in text mode.');
      return false;
    }

    setVoiceStatus('requesting');
    try {
      stopVoiceSession();
      const stream = await requestVoiceDevices(navigator.mediaDevices);
      streamRef.current = stream;
      cameraStreamRef.current = stream;
      if (cameraPreviewRef.current) {
        cameraPreviewRef.current.srcObject = stream;
        await cameraPreviewRef.current.play().catch(() => {});
      }
      setCameraStreamReady(true);
      setCameraEnabled(true);
      setMicrophoneEnabled(true);
      setSystemChecks({ camera: true, microphone: true, audio: true, connection: false });
      setVoiceStatus('ready');
      return true;
    } catch (requestError) {
      console.warn('[Mock Interview] Microphone permission denied:', requestError);
      setVoiceStatus('denied');
      const message = requestError.message?.includes('timed out')
        ? requestError.message
        : 'Camera or microphone access is unavailable. Check permissions and connected devices, retry, or use text interview instead.';
      setError(message);
      throw new Error(message, { cause: requestError });
    }
  };

  const speakQuestion = (questionText) => {
    if (!voiceMode || !questionText || !('speechSynthesis' in window)) return;

    window.speechSynthesis.cancel();
    const spokenText = questionIndex === 0
      ? `Hi, welcome to your SkillBridge mock interview. I will be interviewing you for the ${role} role. We will have a short conversation about your background, technical experience, and problem-solving approach. Whenever you are ready, please begin. ${questionText}`
      : questionText;
    const utterance = new window.SpeechSynthesisUtterance(spokenText);
    utterance.lang = 'en-US';
    utterance.rate = 1;
    utterance.pitch = 1;
    utterance.onstart = () => setVoiceStatus('speaking');
    utterance.onend = () => {
      if (voiceMode && step === 'interview' && !loading) {
        setVoiceStatus('listening');
        startListening();
      }
    };
    utterance.onerror = () => setVoiceStatus('ready');
    window.speechSynthesis.speak(utterance);
  };

  const prepareSystemCheck = async () => {
    setLoading(true);
    setError('');
    setSystemCheckError('');
    try {
      const speechSupported = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
      const audioSupported = 'speechSynthesis' in window;
      if (!navigator.mediaDevices?.getUserMedia || !speechSupported) {
        throw new Error('Voice interview is not supported in this browser. Use a current Chrome or Edge browser, then allow microphone access.');
      }
      if (!await ensureVoiceReady()) throw new Error('Camera or microphone access is unavailable. Retry or continue in text mode.');
      setSystemChecks(previous => ({ ...previous, audio: audioSupported, connection: true }));
      setStep('system-check');
    } catch (requestError) {
      setSystemCheckError(requestError.message || 'Camera and microphone access are required to continue.');
      setStep('system-check');
    } finally {
      setLoading(false);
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

    setResults(nextResults);
    window.localStorage.removeItem('skillbridge-active-mock-interview');
    setTerminationReason(payload?.reason || 'Interview ended because the session was exited.');
    setShowExitWarning(false);
    setShowTabSwitchWarning(false);
    setStep('results');
    setLoading(false);
  };

  const terminateInterview = async (reason = 'EXIT') => {
    if (!sessionId || terminationInFlightRef.current) return;

    terminationInFlightRef.current = true;
    setLoading(true);
    setError('');
    setClockNow(Date.now());
    setTimerRunning(false);
    stopVoiceSession();

    try {
      const payload = await api('/ai/mock-interview/end', {
        method: 'POST',
        body: JSON.stringify({
          sessionId,
          action: 'terminate',
          reason
        })
      });

      if (payload?.terminated || payload?.status === 'terminated') {
        finalizeTermination(payload);
        return;
      }

      if (payload?.warningShown) {
        setExitWarningCount(Number(payload.exitWarningCount || 1));
        setShowExitWarning(true);
        return;
      }

      setSessionId(null);
      setCurrentQuestion(null);
      setStep('setup');
    } catch (requestError) {
      console.error('[Mock Interview] Terminate failed:', requestError);
      setError(requestError.message || 'Unable to end this interview right now.');
    } finally {
      terminationInFlightRef.current = false;
      setLoading(false);
    }
  };

  const processTabSwitch = async () => {
    if (!sessionId || tabSwitchEventInFlightRef.current || terminationInFlightRef.current) return;
    tabSwitchEventInFlightRef.current = true;
    setError('');

    try {
      if (tabSwitchCount >= 1) {
        await terminateInterview('TAB_SWITCH_SECOND_OCCURRENCE');
        return;
      }

      const payload = await api('/ai/mock-interview/end', {
        method: 'POST',
        body: JSON.stringify({ sessionId, action: 'tab_warning' })
      });
      if (payload?.warningShown) {
        setTabSwitchCount(Number(payload.tabSwitchCount || 1));
        setShowTabSwitchWarning(true);
        return;
      }
      if (payload?.terminated || payload?.status === 'terminated') {
        finalizeTermination(payload);
      }
    } catch (requestError) {
      console.error('[Mock Interview] Tab switch handling failed:', requestError);
      setError('We could not record the tab change. Please return to the interview and try again.');
    } finally {
      tabSwitchEventInFlightRef.current = false;
    }
  };

  const resumeAfterTabWarning = () => {
    setShowTabSwitchWarning(false);
    setShowResumedNotice(true);
    window.setTimeout(() => setShowResumedNotice(false), 3500);
  };

  const handleLeaveAttempt = async (origin = 'manual') => {
    if (!sessionId || step !== 'interview') return;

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
    if (!sessionId) return;
    setShowExitWarning(false);
    try {
      const payload = await api('/ai/mock-interview/end', {
        method: 'POST',
        body: JSON.stringify({ sessionId, action: 'warn' })
      });

      if (payload?.warningShown) {
        setExitWarningCount(Number(payload.exitWarningCount || 1));
      } else if (payload?.terminated || payload?.status === 'terminated') {
        finalizeTermination(payload);
      }
    } catch (requestError) {
      setError(requestError.message || 'Unable to leave the interview right now.');
    }
  };

  const joinInterview = async () => {
    if (loading) return;
    if (sessionId && currentQuestion) {
      setShowTabSwitchWarning(false);
      setShowResumedNotice(true);
      timerFinishedRef.current = false;
      setTimerRunning(true);
      setStep('interview');
      return;
    }
    const normalizedRole = role.trim();
    if (!normalizedRole || !type) {
      setError('Choose a target role and interview type to continue.');
      return;
    }

    setLoading(true);
    setError('');
    try {
      const data = await api('/ai/mock-interview/start', {
        method: 'POST',
        body: JSON.stringify({ targetRole: normalizedRole, interviewType: type, difficulty, duration })
      });
      if (!data?.sessionId || !data?.question?.question) throw new Error('The interview could not be prepared. Please try again.');
      setSessionId(data.sessionId);
      setGenerationSource(data.generationSource || '');
      window.localStorage.setItem('skillbridge-active-mock-interview', data.sessionId);
      setCurrentQuestion(data.question);
      setQuestionIndex(data.questionIndex || 0);
      setAnswerText('');
      setVoiceTranscript('');
      setConversation([{ speaker: 'interviewer', text: data.question.question }]);
      setStartedAt(data.startedAt);
      timerFinishedRef.current = false;
      setTimerRunning(true);
      setExitWarningCount(0);
      setTabSwitchCount(0);
      setShowTabSwitchWarning(false);
      setShowResumedNotice(false);
      setShowExitWarning(false);
      setTerminationReason('');
      setStep('interview');
    } catch (requestError) {
      console.error('[Mock Interview] Start failed:', requestError);
      setError(requestError.message || 'Unable to start the interview right now. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const startInterview = async () => {
    if (loading) return;
    if (!voiceMode) { await joinInterview(); return; }
    await prepareSystemCheck();
  };

  const evaluateInterview = async () => {
    if (!sessionId) return;
    const data = await api('/ai/mock-interview/evaluate', { method: 'POST', body: JSON.stringify({ sessionId }) });
    if (!hasInterviewFeedback(data)) throw new Error('Interview feedback was not available. Please try again.');
    setResults(data);
    setTimerRunning(false);
    stopVoiceSession();
    window.localStorage.removeItem('skillbridge-active-mock-interview');
    setStep('results');
  };

  const submitAnswer = async (answerOverride = answerText) => {
    const submittedAnswer = String(answerOverride || '').trim();
    if (loading || !submittedAnswer || !sessionId) return;
    setLoading(true);
    setError('');
    stopListening();
    setVoiceStatus('processing');
    try {
      if (feedbackPending) {
        await evaluateInterview();
        return;
      }
      const data = await api('/ai/mock-interview/answer', {
        method: 'POST',
        body: JSON.stringify({ sessionId, answerText: submittedAnswer })
      });
      setConversation(previous => [...previous, { speaker: 'student', text: submittedAnswer }]);
      setGenerationSource(data.generationSource || '');
      if (data.isComplete) {
        setFeedbackPending(true);
        await evaluateInterview();
      } else if (!data.question?.question) {
        throw new Error('The interviewer did not return a follow-up question. Please retry.');
      } else {
        setCurrentQuestion(data.question);
        setQuestionIndex(data.questionIndex);
        setAnswerText('');
        setVoiceTranscript('');
        setConversation(previous => [...previous, { speaker: 'interviewer', text: data.question.question }]);
      }
    } catch (requestError) {
      console.error('[Mock Interview] Answer failed:', requestError);
      setError(requestError.message || 'Unable to process that answer right now. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const endInterview = async () => {
    if (loading || !sessionId) return;
    await handleLeaveAttempt('manual');
  };

  const resetInterview = () => {
    setFeedbackPending(false);
    stopVoiceSession();
    setResults(null);
    setSessionId(null);
    window.localStorage.removeItem('skillbridge-active-mock-interview');
    setCurrentQuestion(null);
    setQuestionIndex(0);
    setStartedAt(null);
    setTimerRunning(false);
    timerFinishedRef.current = false;
    setAnswerText('');
    setVoiceTranscript('');
    setTerminationReason('');
    setExitWarningCount(0);
    setTabSwitchCount(0);
    setShowTabSwitchWarning(false);
    setShowResumedNotice(false);
    setError('');
    setSystemChecks({ camera: false, microphone: false, audio: false, connection: false });
    setSystemCheckError('');
    setConversation([]);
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

    window.sessionStorage.setItem('skillbridge-mentor-context', JSON.stringify(mentorState));
    navigate('/student/mentor', { state: mentorState });
  };

  const toggleCamera = () => {
    const videoTracks = cameraStreamRef.current?.getVideoTracks() || [];
    if (!videoTracks.length) return;
    const nextEnabled = !cameraEnabled;
    videoTracks.forEach(track => { track.enabled = nextEnabled; });
    setCameraEnabled(nextEnabled);
  };

  const toggleMicrophone = () => {
    const audioTracks = cameraStreamRef.current?.getAudioTracks() || [];
    if (!audioTracks.length) return;
    const nextEnabled = !microphoneEnabled;
    audioTracks.forEach(track => { track.enabled = nextEnabled; });
    setMicrophoneEnabled(nextEnabled);
    if (!nextEnabled) stopListening();
    else if (voiceMode && step === 'interview') startListening();
  };

  if (step === 'setup') {
    return (
      <div className="space-y-6">
        <header className="practice-hero"><div><span className="practice-eyebrow">PREPARE FOR THE CONVERSATION</span><h1>The Interview Room</h1><p>Explain your decisions, work through trade-offs, and practise answering follow-up questions with confidence.</p></div><div className="practice-sync">5 questions · Your chosen timebox<small>Practice session · AI or guided fallback</small></div></header>
        <div className="interview-brief">
        <Card>
          <div className="max-w-md mx-auto py-8">
            <div className="flex justify-center mb-6 text-teal"><BrainCircuit size={48} /></div>
            <h3 className="text-xl font-bold text-center mb-2">Configure Your Interview</h3>
            <p className="text-sm text-slate-500 text-center mb-6">You will answer one question at a time. The interviewer adapts its next question to your answer.</p>
            {error && <ErrorState message={error} onRetry={startInterview} />}
            <div className="space-y-4 mt-4">
              <div><label className="block text-sm font-semibold mb-1" htmlFor="mock-role">Target Role</label><input id="mock-role" value={role} onChange={event => setRole(event.target.value)} className="w-full border border-slate-200 rounded-lg p-3" placeholder="e.g. Frontend Developer" /></div>
              <div><label className="block text-sm font-semibold mb-1" htmlFor="mock-type">Interview Type</label><select id="mock-type" value={type} onChange={event => setType(event.target.value)} className="w-full border border-slate-200 rounded-lg p-3"><option>Technical</option><option>Behavioral</option><option>System Design</option><option>Mixed</option></select></div>
              <div><div className="block text-sm font-semibold mb-2">Difficulty</div><div className="grid grid-cols-3 gap-2">{['Easy', 'Medium', 'Hard'].map(option => <button key={option} type="button" onClick={() => setDifficulty(option)} className={`rounded-lg border px-3 py-2 text-sm font-semibold ${difficulty === option ? 'border-teal bg-teal-50 text-teal-700' : 'border-slate-200 bg-white text-slate-600'}`}>{option}</button>)}</div></div>
              <div><div className="block text-sm font-semibold mb-2">Duration</div><div className="grid grid-cols-3 gap-2">{['15 min', '30 min', '45 min'].map(option => <button key={option} type="button" onClick={() => setDuration(option)} className={`rounded-lg border px-3 py-2 text-sm font-semibold ${duration === option ? 'border-teal bg-teal-50 text-teal-700' : 'border-slate-200 bg-white text-slate-600'}`}>{option}</button>)}</div></div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-slate-800">Voice interview</div>
                    <div className="text-xs text-slate-500">Dictate, review your transcript, then submit. Browser support and microphone access required.</div>
                  </div>
                  <button type="button" onClick={() => setVoiceMode((previous) => !previous)} className={`relative inline-flex h-7 w-12 items-center rounded-full transition ${voiceMode ? 'bg-teal' : 'bg-slate-300'}`} aria-label="Toggle voice mode">
                    <span className={`inline-block h-5 w-5 rounded-full bg-white transition ${voiceMode ? 'translate-x-6' : 'translate-x-1'}`} />
                  </button>
                </div>
                {!voiceMode && <div className="mt-2 text-xs text-slate-500">Text mode is active. Use the answer box to type your response.</div>}
              </div>
              <button type="button" onClick={startInterview} disabled={loading} className="w-full bg-teal text-white font-bold rounded-lg p-3 mt-4 flex justify-center items-center gap-2 hover:bg-tealDark disabled:opacity-50">{loading ? <RefreshCw size={18} className="animate-spin" /> : <Play size={18} />}{loading ? 'Preparing your interview...' : voiceMode ? 'Start Voice Interview' : 'Start Interview'}</button>
            </div>
          </div>
        </Card>
        <aside className="interview-agenda"><h3>A conversation with structure</h3><ol><li>Introduce yourself and recent work</li><li>Explain your contribution and decisions</li><li>Work through a role-specific challenge</li><li>Discuss trade-offs and alternatives</li><li>Reflect and review your feedback</li></ol><p>Questions adapt to your answers when AI is available. Guided fallback questions keep practice available if generation fails. Your answers are saved to your account; the camera preview stays local.</p><h3 className="mt-6">Before you begin</h3><p>Have one project in mind. Explain the problem, your own work, the result and what you would improve. Text mode works without camera or microphone permissions.</p></aside>
        </div>
      </div>
    );
  }

  if (step === 'system-check') {
    const checks = [
      { key: 'camera', label: 'Camera', icon: Camera, detail: 'Live video preview ready' },
      { key: 'microphone', label: 'Microphone', icon: Mic, detail: 'Voice capture ready' },
      { key: 'audio', label: 'Audio output', icon: Headphones, detail: 'Interviewer speech ready' },
      { key: 'connection', label: 'Interview connection', icon: Radio, detail: 'SkillBridge session ready' }
    ];
    const canJoin = checks.every(check => systemChecks[check.key]);

    return (
      <div className="space-y-6">
        <Header eyebrow="Before You Join" title="System check" description="Confirm your camera, microphone, audio, and interview connection before entering the room." />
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
              {checks.map(({ key, label, icon: Icon, detail }) => (
                <div key={key} className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <Icon size={18} className={systemChecks[key] ? 'text-emerald-600' : 'text-slate-400'} />
                  <div className="min-w-0 flex-1"><div className="font-semibold text-slate-800">{label}</div><div className="text-xs text-slate-500">{systemChecks[key] ? detail : 'Check required'}</div></div>
                  {systemChecks[key] ? <CheckCircle2 size={18} className="text-emerald-600" /> : <AlertTriangle size={18} className="text-amber-500" />}
                </div>
              ))}
            </div>
            {systemCheckError && <div className="mt-4"><ErrorState message={systemCheckError} onRetry={prepareSystemCheck} /></div>}
            <button type="button" onClick={() => { stopVoiceSession(); setVoiceMode(false); setStep('setup'); }} className="mt-4 text-sm font-semibold underline">Use text interview instead</button>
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

  if (step === 'interview') {
    const progress = Math.round(((questionIndex + 1) / MAX_QUESTIONS) * 100);
    const elapsedSeconds = startedAt ? Math.max(0, (clockNow - new Date(startedAt).getTime()) / 1000) : 0;
    const durationSeconds = Number.parseInt(duration, 10) * 60;
    const remainingSeconds = Math.max(0, durationSeconds - elapsedSeconds);
    const timeTone = remainingSeconds <= 60 ? 'border-red-200 bg-red-50 text-red-700' : remainingSeconds <= 300 ? 'border-amber-200 bg-amber-50 text-amber-800' : 'bg-slate-50 text-slate-800';
    const statusLabel = loading ? 'Preparing next turn' : voiceStatus === 'speaking' ? 'Reading question' : isListening ? 'Capturing your answer' : 'Your turn';
    const statusTone = voiceStatus === 'speaking' ? 'bg-blue-400' : voiceStatus === 'processing' ? 'bg-amber-400' : 'bg-teal-400';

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
              <div className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-xs font-semibold ${timeTone}`}><Clock3 size={12} /> {formatClock(remainingSeconds)} left</div>
              <button type="button" onClick={endInterview} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-white px-3 py-2 text-sm font-bold text-red-600 hover:bg-red-50" aria-label="End interview"><Square size={14} /> End interview</button>
            </div>
            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-200" aria-label={`Interview progress: question ${questionIndex + 1} of ${MAX_QUESTIONS}`}>
              <div className="h-full rounded-full bg-teal transition-all" style={{ width: `${Math.max(8, progress)}%` }} />
            </div>
          </header>

          <div className="px-5 py-6 sm:px-7 sm:py-8">
            {error && <div className="mb-5"><ErrorState message={error} /></div>}
            <section className="mb-6 grid gap-4 lg:grid-cols-[1.15fr_0.85fr]" aria-label="Interview participants">
              <div className="relative aspect-video overflow-hidden rounded-xl bg-slate-900">
                <div className="absolute left-4 top-4 z-10 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-white"><BrainCircuit size={14} /> AI interviewer</div>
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
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-600"><span className={`h-2 w-2 rounded-full ${microphoneEnabled ? 'bg-emerald-500' : 'bg-red-500'}`} />{isListening ? 'Your turn' : microphoneEnabled ? 'Microphone ready' : 'Microphone off'}</div>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={toggleMicrophone} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50" aria-label={microphoneEnabled ? 'Turn microphone off' : 'Turn microphone on'}>{microphoneEnabled ? <Mic size={15} /> : <MicOff size={15} />}{microphoneEnabled ? 'Mic on' : 'Mic off'}</button>
                <button type="button" onClick={toggleCamera} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50" aria-label={cameraEnabled ? 'Turn camera off' : 'Turn camera on'}>{cameraEnabled ? <Video size={15} /> : <VideoOff size={15} />}{cameraEnabled ? 'Camera on' : 'Camera off'}</button>
                <button type="button" onClick={() => speakQuestion(currentQuestion?.question)} disabled={!voiceMode || !currentQuestion?.question} className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50" aria-label="Replay question"><Volume2 size={15} /> Replay</button>
              </div>
            </div>

            {conversation.length > 0 && <details className="mt-5 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
              <summary className="cursor-pointer font-semibold text-slate-600">Live transcript{voiceTranscript ? ' · response captured' : ''}</summary>
              <div className="mt-3 max-h-32 space-y-2 overflow-y-auto border-t border-slate-200 pt-3">{conversation.slice(-6).map((entry, index) => <div key={`${entry.speaker}-${index}`} className="flex gap-3"><span className="w-24 shrink-0 text-xs font-bold uppercase text-slate-400">{entry.speaker === 'interviewer' ? 'Interviewer' : 'You'}</span><span className="text-slate-700">{entry.text}</span></div>)}</div>
            </details>}

            <section className="practice-answer"><label htmlFor="interview-answer">Your answer · {voiceMode ? 'Review or edit your transcript' : 'Take a moment to structure your response'}</label><textarea id="interview-answer" value={answerText} onChange={event => setAnswerText(event.target.value)} maxLength={12000} placeholder="Explain your approach, give a concrete example, and describe the trade-offs…" disabled={loading} /><footer><span>{answerText.trim() ? answerText.trim().split(/\s+/).length : 0} words · Saved when submitted</span><button type="button" onClick={() => submitAnswer()} disabled={loading || !answerText.trim()}>{loading ? (feedbackPending ? 'Preparing feedback…' : 'Saving answer…') : feedbackPending ? 'Retry feedback →' : 'Submit answer →'}</button></footer></section>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Header eyebrow={results?.status === 'terminated' ? 'Interview Terminated' : 'Interview Complete'} title={results?.status === 'terminated' ? 'Interview Terminated' : (results?.generationSource === 'fallback' ? 'Guided practice feedback' : 'AI-generated interview feedback')} description={results?.status === 'terminated' ? 'This interview was ended early. The evaluation reflects only the questions actually attempted.' : 'This feedback is a practice aid, not an objective hiring decision.'} />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="text-center py-8">
          <Trophy size={42} className="text-teal mx-auto mb-3" />
          <div className="text-5xl font-black text-slate-800">{results?.overallScore ?? results?.score ?? 0}<span className="text-xl text-slate-400">/100</span></div>
          <p className="text-slate-500 mt-2">{results?.status === 'terminated' ? 'Terminated interview score' : 'Practice score'}</p>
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
          <ul className="list-disc pl-5 text-slate-700 mb-5">{(results?.strengths || []).map(item => <li key={item}>{item}</li>)}</ul>
          <h4 className="font-bold mb-2 flex items-center gap-2"><AlertTriangle className="text-amber-500" size={18} /> Areas to improve</h4>
          <ul className="list-disc pl-5 text-slate-700">{(results?.weakAreas || []).map(item => <li key={item}>{item}</li>)}</ul>
        </Card>
      </div>
      <Card>
        <h3 className="font-bold text-lg mb-3 flex items-center gap-2"><Target className="text-teal" /> Recommended practice</h3>
        <div className="flex flex-wrap gap-2 mb-6">{(results?.technicalSkillsToImprove || []).map(item => <span key={item} className="bg-amber-50 border border-amber-200 text-amber-700 px-3 py-1 rounded-full text-sm font-semibold">{item}</span>)}</div>
        <p className="text-slate-700 mb-6">{results?.recommendedPractice?.join(' ')}</p>
        <div className="flex flex-wrap gap-3"><button type="button" onClick={askMentorAboutResults} className="bg-teal text-white font-bold rounded-lg px-5 py-3">Ask AI Mentor</button><button type="button" onClick={resetInterview} className="bg-slate-100 text-slate-800 font-bold rounded-lg px-5 py-3 flex items-center gap-2"><RotateCcw size={16} /> Retry with new questions</button></div>
      </Card>
      <Card>
        <h3 className="font-bold text-lg mb-4">Skill Impact</h3>
        {results?.skillImpact?.length ? results.skillImpact.map(impact => (
          <div key={impact.skillName} className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm">
            <div className="font-bold text-slate-900">{impact.skillName}</div>
            <div className="mt-1 text-slate-700">Interview signal: Weak</div>
            <div className="mt-1 text-slate-600">Evidence confidence: {impact.evidence?.before?.confidence ?? 0} to {impact.evidence?.after?.confidence ?? 0}</div>
            <div className="mt-1 text-slate-600">Current gap: {impact.gap?.after?.gap ?? impact.gap?.before?.gap ?? 0}</div>
          </div>
        )) : <p className="text-sm text-slate-600">No supported skill weakness was identified in this interview.</p>}
        {results?.jobImpact?.after && <div className="mt-4 border-t border-slate-100 pt-4 text-sm text-slate-700"><div className="font-semibold">Job impact</div><div>Match score: {results.jobImpact.before?.matchScore ?? 0} to {results.jobImpact.after.matchScore}</div><div>{results.skillImpact?.[0]?.job?.after?.status === 'weak' ? 'Current blocker' : 'Updated from stored interview evidence'}</div></div>}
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
