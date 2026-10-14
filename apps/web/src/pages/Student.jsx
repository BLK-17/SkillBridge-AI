import CareerToolGuide from '../components/student/CareerToolGuide';
// Student.jsx
// ============================================================
// SKILLBRIDGE AI — STUDENT MODULE
// FINAL UPGRADED VERSION
// ============================================================

import {
  useEffect,
  useMemo,
  useState
} from 'react';

import {
  BrainCircuit,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  ArrowRight,
  FileText,
  BarChart3,
  Route,
  BookOpen,
  Network,
  RefreshCw,
  Plus,
  MessageCircle,
  MessageSquare,
  CircleAlert,
  AlertTriangle,
  CheckCircle2,
  BriefcaseBusiness,
  ArrowUpRight,
  Search,
  Trash2,
  XCircle,
  RotateCcw,
  ThumbsUp,
  Star,
  Rocket
} from 'lucide-react';

import { api } from '../lib/api';

import {
  Card,
  Header,
  Bar,
  Stat,
  QuickAction
} from '../components/UI';

import { useLocation, useNavigate } from 'react-router-dom';

import Roadmap from '../components/roadmap/Roadmap';

import StudentProfile from '../components/student/StudentProfile';

import CareerReadiness from '../components/student/CareerReadiness';

import TodayAction from '../components/student/TodayAction';

import CareerSimulator from '../components/student/CareerSimulator';

import ProjectLab from '../components/student/ProjectLab';

import SkillIntelligence from '../components/student/SkillIntelligence';

import SkillGraph from '../components/student/SkillGraph';

import Achievements from '../components/student/Achievements';

import '../components/student/student-components.css';

import DynamicSkillGraph from '../components/student/DynamicSkillGraph';
import './learning-polish.css';

import DigitalSkillPassport from '../components/student/DigitalSkillPassport';

import SmartInterviewKit from '../components/student/SmartInterviewKit';
import MockInterview from '../components/student/MockInterview';

export default function Student({
  section = 'dashboard'
}) {
  const navigate = useNavigate();
  const location = useLocation();

  // ============================================================
  // UPGRADE: CENTRALIZED ROADMAP NAVIGATION
  // Keeps all student roadmap buttons using the same route.
  // ============================================================
  const openRoadmap = () => {
    navigate('/student/learn');
  };


  /*
   * =========================================
   * STATE
   * =========================================
   */

  const [data, setData] = useState(null);
  const [passport, setPassport] = useState(null);

  const [intelligence, setIntelligence] =
    useState(null);

  const [loading, setLoading] =
    useState(true);
  const [skillFilter, setSkillFilter] = useState('');

  const [intelligenceLoading, setIntelligenceLoading] =
    useState(false);

  const [error, setError] =
    useState('');

  const [showPassport, setShowPassport] =
    useState(false);


  /*
   * Skills
   */

  const [skill, setSkill] =
    useState('');

  const [have, setHave] =
    useState(50);

  const [need, setNeed] =
    useState(80);

  const [savingSkill, setSavingSkill] =
    useState(false);


  /*
   * Resume
   */

  const [resumeFile, setResumeFile] =
    useState(null);

  const [ats, setAts] =
    useState(null);

  const [analyzingResume, setAnalyzingResume] =
    useState(false);


  /*
   * AI Mentor
   */

  const [chat, setChat] =
    useState('');

  const [mentorResponseSource, setMentorResponseSource] = useState('');
  const [reply, setReply] =
    useState('');

  const [askingMentor, setAskingMentor] =
    useState(false);

  const [mentorSource, setMentorSource] = useState('');
  const [mentorInterviewContext, setMentorInterviewContext] = useState(null);

  useEffect(() => {
    const candidateState = location.state || (() => {
      try {
        return JSON.parse(window.sessionStorage.getItem('skillbridge-mentor-context') || 'null');
      } catch {
        return null;
      }
    })();

    if (section !== 'mentor' || !candidateState?.mentorPrompt) return;

    setChat(candidateState.mentorPrompt);
    setMentorSource(candidateState.mentorSource || 'Based on your recent mock interview.');
    setMentorInterviewContext(candidateState.mentorInterviewContext || null);
    window.sessionStorage.removeItem('skillbridge-mentor-context');
  }, [section, location.state?.mentorPrompt, location.state?.mentorSource, location.state?.mentorInterviewContext]);

  /*
   * Assessment Test Runner State
   */
  const [activeTest, setActiveTest] = useState(null);
  const [testAnswers, setTestAnswers] = useState({});
  const [testSubmitted, setTestSubmitted] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [submittingTest, setSubmittingTest] = useState(false);

  const handleStartTest = (test) => {
    setActiveTest(test);
    setTestAnswers({});
    setTestSubmitted(false);
    setTestResult(null);
    setError('');
  };

  const handleCloseTest = () => {
    setActiveTest(null);
    setTestAnswers({});
    setTestSubmitted(false);
    setTestResult(null);
    setError('');
  };

  const getAssessmentPerformance = (scorePct) => {
    const score = Math.max(0, Math.min(100, Math.round(Number(scorePct) || 0)));

    if (score >= 90) {
      return {
        category: 'Excellent',
        label: 'Excellent',
        badge: '🏆 Excellent',
        badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-300',
        textClass: 'text-emerald-600',
        bgLight: 'bg-emerald-50',
        borderClass: 'border-emerald-200',
        iconBg: 'bg-emerald-100 text-emerald-600',
        barClass: 'bg-emerald-500',
        passed: true,
        title: 'Outstanding Mastery! 🏆',
        message: 'Excellent! You achieved top-tier mastery in this skill domain.',
        recommendation: 'Outstanding score (90-100%). Your profile is verified for top industry placement.',
        statusText: '★ Mastered Competency',
        colorName: 'emerald'
      };
    }

    if (score >= 75) {
      return {
        category: 'Best',
        label: 'Best',
        badge: '🌟 Best',
        badgeClass: 'bg-tealLight text-teal border-teal/30',
        textClass: 'text-teal',
        bgLight: 'bg-tealLight/30',
        borderClass: 'border-teal/30',
        iconBg: 'bg-tealLight text-teal',
        barClass: 'bg-teal',
        passed: true,
        title: 'Assessment Passed! 🌟',
        message: 'Great performance! You met the industry readiness benchmark (75%).',
        recommendation: 'Certified competency (75-89%). Added directly to your Digital Skill Passport.',
        statusText: '✓ Verified Competency',
        colorName: 'teal'
      };
    }

    if (score >= 50) {
      return {
        category: 'Good',
        label: 'Good',
        badge: '👍 Good',
        badgeClass: 'bg-amber-50 text-amber-700 border-amber-300',
        textClass: 'text-amber-600',
        bgLight: 'bg-amber-50',
        borderClass: 'border-amber-200',
        iconBg: 'bg-amber-100 text-amber-600',
        barClass: 'bg-amber-500',
        passed: false,
        title: 'Good Attempt 👍',
        message: 'Good foundation! You answered core questions correctly, but need more practice to reach 75%.',
        recommendation: 'Intermediate range (50-74%). Review missed questions and retake to advance to Best/Excellent.',
        statusText: 'Review Needed (Below 75%)',
        colorName: 'amber'
      };
    }

    return {
      category: 'Fail',
      label: 'Fail',
      badge: '❌ Fail',
      badgeClass: 'bg-rose-50 text-rose-700 border-rose-300',
      textClass: 'text-rose-600',
      bgLight: 'bg-rose-50',
      borderClass: 'border-rose-200',
      iconBg: 'bg-rose-100 text-rose-600',
      barClass: 'bg-rose-500',
      passed: false,
      title: 'Assessment Failed ❌',
      message: 'Your score is in the Fail category (below 50%). You did not meet the passing criteria.',
      recommendation: 'Score is under 50%. Review the core documentation and retake the test to qualify.',
      statusText: '❌ Failed (Retake Needed)',
      colorName: 'rose'
    };
  };

  const handleSubmitTest = async () => {
    if (!activeTest || submittingTest) return;

    try {
      setSubmittingTest(true);
      setError('');

      let correctCount = 0;
      activeTest.questions.forEach((q, idx) => {
        if (testAnswers[idx] === q.answer) {
          correctCount++;
        }
      });

      const calculatedScore = Math.round((correctCount / activeTest.questions.length) * 100);
      const perf = getAssessmentPerformance(calculatedScore);

      await api('/students/me/assessments', {
        method: 'POST',
        body: JSON.stringify({
          name: activeTest.name,
          score: calculatedScore,
          maxScore: 100,
          assessmentType: activeTest.category,
          metadata: {
            skill: activeTest.skill,
            difficulty: activeTest.difficulty,
            correctCount,
            totalQuestions: activeTest.questions.length,
            category: perf.category,
            passed: perf.passed
          }
        })
      });

      await loadStudent();
      setTestSubmitted(true);
      setTestResult({
        score: calculatedScore,
        correctCount,
        total: activeTest.questions.length,
        passed: perf.passed,
        category: perf.category,
        perf
      });
    } catch (err) {
      console.error('Failed to submit assessment:', err);
      setError(err?.message || 'Unable to save assessment. Please try again.');
    } finally {
      setSubmittingTest(false);
    }
  };

  /*
   * =========================================
   * LOAD STUDENT PROFILE
   * =========================================
   */

  const loadStudent = async () => {

    try {

      setError('');

      const student =
        await api('/students/me');

      setData(student);
      api('/students/me/passport')
        .then(setPassport)
        .catch(() => setPassport(null));

      return student;

    } catch (requestError) {

      console.error(
        'Unable to load student:',
        requestError
      );

      setError(
        requestError?.message ||
        'Unable to load your student profile.'
      );

      return null;

    } finally {

      setLoading(false);

    }

  };


  /*
   * =========================================
   * RESOLVE AUTHENTICATED USER ID
   * =========================================
   */

  const resolveUserId = async (
    studentData = data
  ) => {

    const directUserId =
      studentData?.id ||
      studentData?.userId ||
      studentData?.user?.id;

    if (directUserId) {

      return directUserId;

    }

    try {

      const currentUser =
        await api('/auth/me');

      return (
        currentUser?.id ||
        currentUser?.userId ||
        currentUser?.user?.id ||
        null
      );

    } catch (requestError) {

      console.error(
        'Unable to resolve authenticated user:',
        requestError
      );

      return null;

    }

  };


  /*
   * =========================================
   * LOAD LIVE MARKET INTELLIGENCE
   * =========================================
   */

  const loadIntelligence = async (
    studentData = data
  ) => {

    try {

      setIntelligenceLoading(true);

      const userId =
        await resolveUserId(
          studentData
        );

      if (!userId) {

        console.error(
          'Unable to load intelligence: authenticated user id not found.',
          studentData
        );

        setIntelligence({
          recommendation: null,
          gaps: [],
          evidence: []
        });

        return;

      }

      const [
        recommendationResult,
        gapsResult,
        evidenceResult
      ] = await Promise.all([

        api(
          `/intelligence/recommendation?userId=${encodeURIComponent(
            userId
          )}`
        ),

        api(
          `/intelligence/gaps?userId=${encodeURIComponent(
            userId
          )}`
        ),

        api('/students/me/intelligence/evidence')

      ]);

      setIntelligence({

        recommendation:
          recommendationResult,

        gaps:
          Array.isArray(gapsResult)
            ? gapsResult
            : (
              gapsResult?.gaps ||
              []
            ),

        evidence: Array.isArray(evidenceResult?.skills)
          ? evidenceResult.skills
          : []

      });

    } catch (requestError) {

      console.error(
        'Unable to load market intelligence:',
        requestError
      );

      setIntelligence({

        recommendation: null,

        gaps: [],

        evidence: []

      });

    } finally {

      setIntelligenceLoading(false);

    }

  };


  /*
   * =========================================
   * INITIAL LOAD
   * =========================================
   */

  useEffect(() => {

    const initialise = async () => {
      console.log('🔥 STUDENT COMPONENT INITIALISE RUNNING');

      const student =
        await loadStudent();

      if (student) {

        await loadIntelligence(
          student
        );

      }

    };

    initialise();

  }, []);


  /*
   * =========================================
   * REFRESH EVERYTHING
   * =========================================
   */

  const refreshStudentIntelligence = async () => {

    const student =
      await loadStudent();

    if (student) {

      await loadIntelligence(
        student
      );

    }

  };


  /*
   * =========================================
   * DERIVED DATA
   * =========================================
   */

  const skills =
    data?.skills || [];

  const assessments =
    data?.assessments || [];

  const targetRole =
    data?.targetRole ||
    'Backend Developer';


  /*
   * =========================================
   * LIVE INTELLIGENCE DATA
   * =========================================
   */

  const recommendation =
    intelligence?.recommendation ||
    null;

  const intelligenceGaps =
    intelligence?.gaps ||
    [];


  /*
   * =========================================
   * NORMALIZE UNIFIED RECOMMENDATION
   * =========================================
   */

  const recommendationItems =
    Array.isArray(
      recommendation?.recommendations
    )
      ? recommendation.recommendations
      : [];

  const unifiedRecommendation =
    recommendation?.recommendation ||
    recommendationItems[0] ||
    null;

  const recommendationText =
    unifiedRecommendation?.skillName ||
    unifiedRecommendation?.name ||
    unifiedRecommendation?.skill ||
    null;

  const generatedFrom =
    recommendation?.generatedFrom ||
    null;


  /*
   * =========================================
   * MERGE PROFILE SKILLS WITH LIVE INTELLIGENCE
   * =========================================
   */

  const enrichedSkills = useMemo(() => {

    if (!skills.length) {

      return [];

    }

    return skills.map(
      (currentSkill) => {

        const intelligenceSkill =
          intelligenceGaps.find(
            (gap) => {

              const left =
                String(
                  gap.name ||
                  gap.skillName ||
                  ''
                )
                  .trim()
                  .toLowerCase();

              const right =
                String(
                  currentSkill.name ||
                  ''
                )
                  .trim()
                  .toLowerCase();

              return left === right;

            }
          );

        const skillEvidence =
          (intelligence?.evidence || []).find((evidence) =>
            evidence.skillId === currentSkill.id ||
            String(evidence.name || '').trim().toLowerCase() ===
              String(currentSkill.name || '').trim().toLowerCase()
          );

        return {

          ...currentSkill,

          marketDemand:
            Number(
              intelligenceSkill?.marketDemand ??
              currentSkill.marketDemand ??
              0
            ),

          postingCount:
            Number(
              intelligenceSkill?.postingCount ??
              currentSkill.postingCount ??
              0
            ),

          totalOpenings:
            Number(
              intelligenceSkill?.totalOpenings ??
              currentSkill.totalOpenings ??
              0
            ),

          gap:
            Number(
              intelligenceSkill?.gap ??
              Math.max(
                0,
                Number(
                  currentSkill.need || 0
                ) -
                Number(
                  currentSkill.have || 0
                )
              )
            ),

          evidence: skillEvidence || null

        };

      }
    );

  }, [
    skills,
    intelligenceGaps,
    intelligence?.evidence
  ]);


  /*
   * =========================================
   * CONFIDENCE SCORE
   * =========================================
   */

  const confidenceScore = useMemo(() => {

    if (!skills.length) {

      return 0;

    }

    const total =
      skills.reduce(
        (sum, currentSkill) =>
          sum +
          Number(
            currentSkill.have || 0
          ),
        0
      );

    return Math.round(
      total / skills.length
    );

  }, [skills]);


  /*
   * =========================================
   * VERIFIED SKILLS
   * =========================================
   */

  const verifiedSkills = useMemo(() => {

    return skills.filter(
      (currentSkill) =>
        Number(
          currentSkill.have || 0
        ) >=
        Number(
          currentSkill.need || 0
        )
    ).length;

  }, [skills]);


  /*
   * =========================================
   * LARGEST SKILL GAP
   * =========================================
   */

  const largestGap = useMemo(() => {

    if (!enrichedSkills.length) {

      return null;

    }

    return [...enrichedSkills].sort(
      (a, b) =>
        Number(b.gap || 0) -
        Number(a.gap || 0)
    )[0];

  }, [enrichedSkills]);


  /*
   * =========================================
   * MARKET PRIORITY
   * =========================================
   */

  const highestDemandSkill = useMemo(() => {

    if (!enrichedSkills.length) {

      return null;

    }

    return [...enrichedSkills].sort(
      (a, b) =>
        Number(b.marketDemand || 0) -
        Number(a.marketDemand || 0)
    )[0];

  }, [enrichedSkills]);


  /*
   * =========================================
   * BEST NEXT SKILL
   * =========================================
   */

  const bestNextSkill = useMemo(() => {

    return (
      unifiedRecommendation?.skillName ||
      unifiedRecommendation?.name ||
      unifiedRecommendation?.skill ||
      recommendationText ||
      largestGap?.name ||
      null
    );

  }, [
    unifiedRecommendation,
    recommendationText,
    largestGap
  ]);


  /*
   * =========================================
   * RECOMMENDATION REASON
   * =========================================
   */

  const recommendationReason =
    unifiedRecommendation?.reason ||
    recommendation?.reason ||
    (
      largestGap
        ? `${largestGap.name} is currently your largest skill gap.`
        : 'Add your skills to generate a market-aware recommendation.'
    );


  /*
   * =========================================
   * ADD SKILL
   * =========================================
   */

  const add = async () => {

    if (
      !skill.trim() ||
      savingSkill
    ) {

      return;

    }

    const currentLevel =
      Number(have);

    const targetLevel =
      Number(need);

    if (
      !Number.isInteger(currentLevel) ||
      currentLevel < 0 ||
      currentLevel > 100
    ) {

      setError(
        'Current skill level must be an integer between 0 and 100.'
      );

      return;

    }

    if (
      !Number.isInteger(targetLevel) ||
      targetLevel < 0 ||
      targetLevel > 100
    ) {

      setError(
        'Target skill level must be an integer between 0 and 100.'
      );

      return;

    }

    try {

      setSavingSkill(true);

      setError('');

      await api(
        '/students/me/skills',
        {
          method: 'POST',

          body: JSON.stringify({

            name: skill.trim(),

            have: currentLevel,

            need: targetLevel

          })

        }
      );

      const student =
        await loadStudent();

      if (student) {

        await loadIntelligence(
          student
        );

      }

      setSkill('');

      setHave(50);

      setNeed(80);

    } catch (requestError) {

      console.error(
        'Unable to save skill:',
        requestError
      );

      setError(
        requestError?.message ||
        'Unable to save this skill.'
      );

    } finally {

      setSavingSkill(false);

    }

  };


  /*
   * =========================================
   * DELETE SKILL
   * =========================================
   */

  const deleteSkill = async (
    skillId
  ) => {

    if (!skillId) {

      return;

    }

    try {

      setError('');

      await api(
        `/students/me/skills/${skillId}`,
        {
          method: 'DELETE'
        }
      );

      const student =
        await loadStudent();

      if (student) {

        await loadIntelligence(
          student
        );

      }

    } catch (requestError) {

      console.error(
        'Unable to delete skill:',
        requestError
      );

      setError(
        requestError?.message ||
        'Unable to delete this skill.'
      );

    }

  };


  // ============================================================
  // UPGRADE: PDF RESUME ANALYSIS
  //
  // The frontend now sends the selected PDF as multipart/form-data.
  // The backend can extract the PDF text and run ATS analysis.
  //
  // IMPORTANT:
  // This requires the /ai/ats backend endpoint to accept a PDF
  // file using FormData.
  // ============================================================

  const analyze = async () => {

    if (
      !resumeFile ||
      analyzingResume
    ) {

      return;

    }

    try {

      setAnalyzingResume(true);

      setError('');

      const formData =
        new FormData();

      formData.append(
        'file',
        resumeFile
      );

      formData.append(
        'targetRole',
        targetRole
      );

      const result =
        await api(
          '/ai/ats',
          {
            method: 'POST',

            // IMPORTANT:
            // Do NOT manually set Content-Type.
            // Browser automatically adds the multipart boundary.
            body: formData
          }
        );

      setAts(result);

    } catch (requestError) {

      console.error(
        'Unable to analyze PDF resume:',
        requestError
      );

      setAts(null);

      setError(
        requestError?.message ||
        'Unable to analyze the resume PDF.'
      );

    } finally {

      setAnalyzingResume(false);

    }

  };


  /*
   * =========================================
   * AI MENTOR
   * =========================================
   */

  const ask = async (overridePrompt) => {

    const messageToSend =
      typeof overridePrompt === 'string'
        ? overridePrompt
        : chat;

    if (
      !messageToSend.trim() ||
      askingMentor
    ) {

      return;

    }

    if (typeof overridePrompt === 'string') {
      setChat(overridePrompt);
    }

    try {

      setAskingMentor(true);

      setError('');

      const result =
        await api(
          '/ai/chat',
          {
            method: 'POST',

            body: JSON.stringify({

              message: messageToSend,

              context: {

                targetRole,

                interviewContext: mentorInterviewContext || undefined,

                skills: enrichedSkills,

                assessments,

                marketIntelligence:
                  intelligence

              }

            })

          }
        );

      setMentorResponseSource(result?.source || 'Not reported');
      setReply(
        result?.answer ||
        'I could not generate a response right now.'
      );

    } catch (requestError) {

      console.error(
        'Unable to contact AI mentor:',
        requestError
      );

      setReply(
        'I could not reach the AI mentor right now. Please try again.'
      );

    } finally {

      setAskingMentor(false);

    }

  };


  /*
   * =========================================
   * LOADING
   * =========================================
   */

  if (loading) {

    return (

      <div className="student-loading">

        <div className="student-loading-icon">

          <BrainCircuit size={27} />

        </div>

        <h2>
          Building your career intelligence...
        </h2>

        <p>
          Connecting your SkillBridge profile and
          current labour-market signals.
        </p>

        <div className="student-loading-bar">

          <span />

        </div>

      </div>

    );

  }


  /*
   * =========================================
   * FAILED PROFILE
   * =========================================
   */

  if (!data) {

    return (

      <div className="p-6 lg:p-10 max-w-6xl">

        <Header
          eyebrow="Student"
          title="Unable to load your profile"
        />

        <Card>

          <p className="text-sm">

            {error ||
              'Something went wrong while loading your student profile.'}

          </p>

          <button
            className="btn btn-primary mt-4"
            onClick={
              refreshStudentIntelligence
            }
          >

            <RefreshCw size={15} />

            Try again

          </button>

        </Card>

      </div>

    );

  }


  /*
   * =========================================
   * CAREER PROFILE
   * =========================================
   */

  if (section === 'profile') {

    return (

      <StudentProfile
        student={data}
        onSaved={
          refreshStudentIntelligence
        }
      />

    );

  }


  /*
   * =========================================
   * MY SKILLS
   * =========================================
   */

  if (section === 'skills') {

    const filteredAllSkills = enrichedSkills.filter(s =>
      String(s.name || '').toLowerCase().includes(skillFilter.toLowerCase()) ||
      String(s.category || '').toLowerCase().includes(skillFilter.toLowerCase())
    );

    return (
      <div className="student-page skills-polished">
        <header className="learning-hero"><div><span>KNOW YOUR STARTING POINT</span><h1>My Skills</h1><p>Track your current level, set a target, and choose what to practise next.</p></div><button onClick={openRoadmap}>Open learning roadmap <ArrowRight size={16}/></button></header>

        {error && (
          <div className="student-error">
            {error}
          </div>
        )}

        {/* 1. SKILLS OVERVIEW KPI STRIP */}
        <div className="student-stat-grid" style={{ marginBottom: '28px' }}>
          <div className="student-stat-card">
            <div className="student-stat-icon">
              <BrainCircuit size={18} />
            </div>
            <span>Total Tracked</span>
            <strong>{enrichedSkills.length}</strong>
            <small>Active skill profiles</small>
          </div>

          <div className="student-stat-card">
            <div className="student-stat-icon">
              <CheckCircle2 size={18} />
            </div>
            <span>Skills at Target</span>
            <strong>{verifiedSkills}</strong>
            <small>Goal met or exceeded</small>
          </div>

          <div className="student-stat-card">
            <div className="student-stat-icon">
              <TrendingUp size={18} />
            </div>
            <span>Average recorded level</span>
            <strong>{confidenceScore}%</strong>
            <small>From your skill profile</small>
          </div>

          <div className="student-stat-card">
            <div className="student-stat-icon">
              <Target size={18} />
            </div>
            <span>Target Role</span>
            <strong style={{ fontSize: '16px', marginTop: '6px' }}>{targetRole}</strong>
            <small>Current career focus</small>
          </div>
        </div>

        {/* 2. ADD A SKILL FORM (WITH WORKING SUBMIT BUTTON!) */}
        <section
          className="student-modern-card"
          id="student-skill-form"
          style={{ marginBottom: '28px' }}
        >
          <div className="student-card-heading">
            <div className="student-card-icon">
              <Plus size={18} />
            </div>
            <div>
              <h3>Add or Update a Skill</h3>
              <p>
                Define your current competency and target proficiency to get personalized roadmap guidance.
              </p>
            </div>
          </div>

          <form
            className="student-skill-form"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: 'var(--sb-muted)', marginBottom: '4px' }}>
                Skill Name
              </label>
              <input
                value={skill}
                onChange={(e) => setSkill(e.target.value)}
                placeholder="e.g. Docker, TypeScript, SQL..."
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: 'var(--sb-muted)', marginBottom: '4px' }}>
                Current Level (0–100)
              </label>
              <input
                type="number"
                value={have}
                onChange={(e) => setHave(e.target.value)}
                min="0"
                max="100"
                placeholder="50"
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '11px', fontWeight: '700', color: 'var(--sb-muted)', marginBottom: '4px' }}>
                Target Level (0–100)
              </label>
              <input
                type="number"
                value={need}
                onChange={(e) => setNeed(e.target.value)}
                min="0"
                max="100"
                placeholder="80"
              />
            </div>

            <div style={{ display: 'flex', gap: '8px', alignItems: 'flex-end', height: '100%' }}>
              <button
                type="submit"
                className="student-main-button"
                disabled={savingSkill || !skill.trim()}
              >
                {savingSkill ? (
                  <RefreshCw size={15} className="animate-spin" />
                ) : (
                  <Plus size={16} />
                )}
                {savingSkill ? 'Saving...' : 'Add Skill'}
              </button>

              <button
                type="button"
                className="student-secondary-button"
                onClick={openRoadmap}
                title="View Learning Roadmap"
              >
                <Route size={15} />
                Roadmap
              </button>
            </div>
          </form>

          <small className="student-form-help" style={{ display: 'block', marginTop: '10px' }}>
            Current levels are self-reported. Take an assessment to add evidence of your skills.
          </small>
        </section>

        {/* 3. ALL TRACKED SKILLS & COMPETENCIES SECTION */}
        <section className="student-dashboard-section">
          <div className="student-section-heading">
            <div>
              <span>YOUR SKILL INVENTORY</span>
              <h2>All Tracked Skills ({enrichedSkills.length})</h2>
              <p>Recorded levels and personal targets. Self-reported levels are not verified assessments.</p>
            </div>

            {/* Search Filter */}
            {enrichedSkills.length > 0 && (
              <div style={{ position: 'relative', width: '220px' }}>
                <input
                  type="text"
                  value={skillFilter}
                  onChange={(e) => setSkillFilter(e.target.value)}
                  aria-label="Search your skills"
                  placeholder="Search skills..."
                  style={{
                    width: '100%',
                    padding: '7px 12px 7px 32px',
                    fontSize: '12px',
                    borderRadius: '99px',
                    border: '1px solid var(--sb-border)',
                    outline: 'none',
                    background: '#ffffff'
                  }}
                />
                <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
              </div>
            )}
          </div>

          {filteredAllSkills.length === 0 ? (
            <div className="student-feedback">
              <CheckCircle2 size={18} />
              <div>
                <strong>No skills found</strong>
                <p>Use the form above to add your first technical skill.</p>
              </div>
            </div>
          ) : (
            <div className="student-all-skills-grid">
              {filteredAllSkills.map((s) => {
                const cur = Number(s.have || s.currentLevel || 0);
                const tgt = Number(s.need || s.targetLevel || 0);
                const gap = Math.max(0, tgt - cur);
                const progress = tgt > 0 ? Math.min(100, Math.round((cur / tgt) * 100)) : 100;
                const atTarget = cur >= tgt && tgt > 0;

                return (
                  <article key={s.id || s.name} className="student-all-skills-card">
                    <div className="student-skill-top">
                      <div className="student-skill-title">
                        <strong>{s.name}</strong>
                        <span>{s.category || 'Technical Skill'}</span>
                      </div>

                      {s.id && (
                        <button
                          type="button"
                          className="student-delete-btn"
                          title={`Remove ${s.name}`}
                          onClick={() => deleteSkill(s.id)}
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>

                    <div className="student-skill-bar-wrap">
                      <div className="student-skill-bar-header">
                        <span>Current / target</span>
                        <strong>{cur}% / {tgt}%</strong>
                      </div>
                      <div className="student-skill-bar-track">
                        <div
                          className="student-skill-bar-fill"
                          style={{
                            width: `${progress}%`,
                            background: atTarget
                              ? 'linear-gradient(90deg, #10b981, #059669)'
                              : 'linear-gradient(90deg, #3b82f6, #0d9488)'
                          }}
                        />
                      </div>
                    </div>

                    <div className="student-skill-card-footer">
                      {atTarget ? (
                        <span className="student-target-reached-pill">
                          <CheckCircle2 size={12} /> Target Met
                        </span>
                      ) : (
                        <span className="student-gap-pill">
                          <Target size={12} /> Gap: {gap} points
                        </span>
                      )}

                      {Number(s.marketDemand || 0) > 0 ? (
                        <span className="student-demand-pill">
                          <TrendingUp size={12} /> {Math.round(s.marketDemand)}% demand
                        </span>
                      ) : (
                        <span style={{ fontSize: '10.5px', color: 'var(--sb-muted-2)' }}>
                          Tracked
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* 4. SKILL GAP INTELLIGENCE & PRIORITIZED FOCUS */}
        <details className="skills-analysis"><summary>Explore skill gaps and recommendations</summary>
          <SkillIntelligence
            skills={enrichedSkills}
            targetRole={targetRole}
            onAdd={() => {
              document.getElementById('student-skill-form')?.scrollIntoView({
                behavior: 'smooth'
              });
            }}
            onDelete={deleteSkill}
          />
        </details>
      </div>
    );
  }

    if (section === 'learn') {

    return (

      <div className="student-page">

        <header className="learning-hero"><div><span>TURN INTENT INTO PROGRESS</span><h1>Learning Roadmap</h1><p>Follow your next step. Practise the skill. Build evidence of what you can do.</p></div><button onClick={() => navigate('/student/assessments')}>Assess your skills <ArrowRight size={16}/></button></header>

        <Roadmap />

      </div>

    );

  }


  /*
   * =========================================
   * SKILL GRAPH
   * =========================================
   */

  if (section === 'graph') {

    return (

      <div className="student-page">

        <Header
          eyebrow="Student · Skill Intelligence"
          title="Your Skill Workflow"
          description="See what to learn next, explore skill relationships, and turn your learning into project evidence."
        />

        <DynamicSkillGraph
          skills={enrichedSkills}
          targetRole={targetRole}
        />

      </div>

    );

  }


  /*
   * =========================================
   * ASSESSMENTS
   * =========================================
   */

  if (section === 'assessments') {
    const completedCount = assessments.length;
    const avgScore = completedCount
      ? Math.round(
          assessments.reduce(
            (sum, a) => sum + Number(a.score || 0),
            0
          ) / completedCount
        )
      : 0;

    const recommendedNext = bestNextSkill || 'Git';

    const availableAssessments = [
      {
        id: 'git-practical',
        name: 'Git & Version Control Practical Assessment',
        skill: 'Git',
        category: 'Version Control',
        badge: 'Priority Gap',
        badgeColor: 'amber',
        duration: '15 mins',
        questionsCount: 3,
        difficulty: 'Intermediate',
        description: 'Validate your knowledge of branch management, merge conflict resolution, interactive rebasing, and collaborative workflows.',
        topics: ['Branching', 'Merge Conflicts', 'Rebase', 'Pull Requests'],
        questions: [
          {
            q: 'Which Git command creates and immediately checks out a new branch named "feature-auth"?',
            options: [
              'git branch -c feature-auth',
              'git checkout -b feature-auth',
              'git switch --create-only feature-auth',
              'git merge -b feature-auth'
            ],
            answer: 1
          },
          {
            q: 'What is the primary difference between "git merge" and "git rebase"?',
            options: [
              'Git rebase creates an extra merge commit, while merge rewrites history linearly.',
              'Git merge preserves chronological commit order; git rebase replays commits onto a new base for a clean linear history.',
              'Git rebase only works on remote repositories.',
              'There is no difference; they are aliases for the same operation.'
            ],
            answer: 1
          },
          {
            q: 'How do you safely discard uncommitted local modifications in a specific tracked file?',
            options: [
              'git restore <file>',
              'git delete <file>',
              'git drop <file>',
              'git clean -f'
            ],
            answer: 0
          }
        ]
      },
      {
        id: 'python-backend',
        name: 'Python Backend & Async Architecture',
        skill: 'Python',
        category: 'Programming',
        badge: 'Core Skill',
        badgeColor: 'emerald',
        duration: '20 mins',
        questionsCount: 3,
        difficulty: 'Advanced',
        description: 'Test your understanding of object-oriented design, async/await concurrency, generators, and memory management in Python.',
        topics: ['Asyncio', 'OOP & Mixins', 'Generators', 'REST APIs'],
        questions: [
          {
            q: 'In Python, what is the main purpose of the "asyncio" event loop?',
            options: [
              'To manage multi-threaded OS CPU core allocation',
              'To execute coroutines cooperatively on a single thread and handle I/O without blocking',
              'To compile Python bytecode into C extensions',
              'To manage database transactions automatically'
            ],
            answer: 1
          },
          {
            q: 'Which built-in Python keyword is used to create a generator that lazily yields values?',
            options: [
              'yield',
              'async',
              'return iter()',
              'lambda'
            ],
            answer: 0
          },
          {
            q: 'What is the average time complexity of looking up a key in a standard Python dictionary?',
            options: [
              'O(n)',
              'O(log n)',
              'O(1)',
              'O(n log n)'
            ],
            answer: 2
          }
        ]
      },
      {
        id: 'sql-schema',
        name: 'SQL & Relational Database Design',
        skill: 'SQL',
        category: 'Database',
        badge: 'In-Demand',
        badgeColor: 'teal',
        duration: '15 mins',
        questionsCount: 3,
        difficulty: 'Intermediate',
        description: 'Evaluate query performance, B-tree indexing strategies, joins, transactions, and ACID transactional isolation.',
        topics: ['B-Tree Indexing', 'Transactions & ACID', 'HAVING vs WHERE', 'Joins'],
        questions: [
          {
            q: 'Which database index structure is most commonly used for range queries and equality lookups?',
            options: [
              'Hash Index',
              'B-Tree Index',
              'BitMap Index',
              'Full-Text Index'
            ],
            answer: 1
          },
          {
            q: 'In relational database theory, what does ACID stand for?',
            options: [
              'Atomicity, Consistency, Isolation, Durability',
              'Accuracy, Concurrency, Indexing, Data',
              'Authorization, Consistency, Integrity, Dependency',
              'Audit, Cache, Isolation, Distribution'
            ],
            answer: 0
          },
          {
            q: 'What clause in SQL is used to filter aggregated group records after a GROUP BY?',
            options: [
              'WHERE',
              'HAVING',
              'FILTER',
              'QUALIFY'
            ],
            answer: 1
          }
        ]
      },
      {
        id: 'docker-devops',
        name: 'Docker & Containerization Mastery',
        skill: 'Docker',
        category: 'DevOps',
        badge: 'Gap: 25 pts',
        badgeColor: 'amber',
        duration: '15 mins',
        questionsCount: 3,
        difficulty: 'Intermediate',
        description: 'Validate container lifecycle management, multi-stage Dockerfiles, image layer caching, volumes, and networking.',
        topics: ['Multi-Stage Builds', 'ENTRYPOINT vs CMD', 'Volumes', 'Docker Compose'],
        questions: [
          {
            q: 'Why are multi-stage Docker builds recommended in production deployments?',
            options: [
              'To run containers on multiple servers at once',
              'To separate build tools from the final runtime image, significantly reducing image size and attack surface',
              'To bypass root permission restrictions',
              'To enable hot-reloading in production'
            ],
            answer: 1
          },
          {
            q: 'Which instruction in a Dockerfile specifies the default executable and parameters for a container?',
            options: [
              'RUN',
              'ENTRYPOINT and CMD',
              'ENV',
              'EXPOSE'
            ],
            answer: 1
          },
          {
            q: 'What mechanism in Docker allows data to persist even after a container is removed?',
            options: [
              'Volumes or Bind Mounts',
              'Docker Layer Cache',
              'Container Scratchpad',
              'Overlayfs Storage'
            ],
            answer: 0
          }
        ]
      },
      {
        id: 'system-design',
        name: 'System Design & Distributed Scalability',
        skill: 'Problem Solving',
        category: 'Architecture',
        badge: 'Senior Benchmark',
        badgeColor: 'purple',
        duration: '25 mins',
        questionsCount: 2,
        difficulty: 'Advanced',
        description: 'Assess architectural trade-off reasoning in microservices, rate limiters, caching layers, and high availability systems.',
        topics: ['CAP Theorem', 'Caching Strategies', 'Microservices', 'Sharding'],
        questions: [
          {
            q: 'In the CAP theorem for distributed data systems, what does the acronym stand for?',
            options: [
              'Concurrency, Availability, Partition Tolerance',
              'Consistency, Availability, Partition Tolerance',
              'Consistency, Accuracy, Performance',
              'Caching, Asynchrony, Persistence'
            ],
            answer: 1
          },
          {
            q: 'Which caching strategy writes data to both cache and the underlying database simultaneously before acknowledging success?',
            options: [
              'Write-Through Cache',
              'Write-Back Cache',
              'Cache-Aside',
              'Read-Through Cache'
            ],
            answer: 0
          }
        ]
      },
      {
        id: 'rest-security',
        name: 'RESTful API & Security Engineering',
        skill: 'REST API',
        category: 'Web Services',
        badge: 'Security Standard',
        badgeColor: 'teal',
        duration: '15 mins',
        questionsCount: 2,
        difficulty: 'Intermediate',
        description: 'Verify understanding of stateless API design, JWT authentication, CORS, rate-limiting, and standard HTTP response semantics.',
        topics: ['JWT Authentication', 'HTTP Status Codes', 'CORS Policies', 'Rate Limiting'],
        questions: [
          {
            q: 'Which HTTP status code should be returned when a client attempts to access a protected resource without valid credentials?',
            options: [
              '400 Bad Request',
              '401 Unauthorized',
              '403 Forbidden',
              '404 Not Found'
            ],
            answer: 1
          },
          {
            q: 'Where should a JWT access token typically be transmitted in an HTTP request?',
            options: [
              'Authorization: Bearer <token>',
              'X-JWT-Token: <token>',
              'Cookie-Auth: <token>',
              'Authentication: Token <token>'
            ],
            answer: 0
          }
        ]
      }
    ];

    return (
      <div className="workspace-content p-6 lg:p-10 max-w-6xl mx-auto space-y-6">
        {/* 1. HEADER */}
        <Header
          eyebrow="Student · Skills Validation"
          title="Assessment Center"
          description={`Validate your practical competencies against live industry benchmarks for ${targetRole}. Verified test scores directly elevate your Digital Skill Passport readiness.`}
        >
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-tealLight text-teal border border-teal/20">
              <Target size={13} />
              Target: {targetRole}
            </span>
          </div>
        </Header>

        {error && (
          <Card className="border-red-200 bg-red-50/70 text-red-700">
            <div className="flex items-center gap-2 text-sm font-medium">
              <AlertTriangle size={16} />
              <span>{error}</span>
            </div>
          </Card>
        )}

        {/* 2. 4-METRIC OVERVIEW GRID */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Stat
            value={String(completedCount)}
            label="Assessments Completed"
            hint="Verified milestones"
          />

          <Stat
            value={completedCount ? `${avgScore}%` : '--'}
            label="Average Score"
            hint={completedCount ? `${getAssessmentPerformance(avgScore).badge} rating` : 'Overall performance'}
          />

          <Stat
            value="75%"
            label="Readiness Threshold"
            hint="🌟 Best benchmark"
          />

          <Stat
            value={recommendedNext}
            label="Priority Assessment"
            hint="Recommended next test"
          />
        </div>

        {/* 3. EVALUATION BENCHMARK CATEGORIES STRIP */}
        <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
              <Trophy size={14} className="text-teal" />
              Evaluation Benchmark Categories
            </span>
            <span className="text-[11px] font-semibold text-slate-500">
              Readiness Threshold: <strong className="text-teal font-bold">75%</strong>
            </span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 text-xs">
            <div className="p-3 rounded-xl bg-rose-50/70 border border-rose-200 flex flex-col justify-between">
              <div>
                <span className="inline-flex items-center gap-1 font-bold text-rose-700 text-xs mb-1">
                  ❌ Fail (0% - 49%)
                </span>
                <p className="text-[11px] text-rose-600/90 leading-tight">
                  Below passing mark. Review core concepts and retake to qualify.
                </p>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 flex flex-col justify-between">
              <div>
                <span className="inline-flex items-center gap-1 font-bold text-amber-700 text-xs mb-1">
                  👍 Good (50% - 74%)
                </span>
                <p className="text-[11px] text-amber-600/90 leading-tight">
                  Foundational competence. Practice needed to reach 75% benchmark.
                </p>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-teal-50/70 border border-teal-200 flex flex-col justify-between">
              <div>
                <span className="inline-flex items-center gap-1 font-bold text-teal text-xs mb-1">
                  🌟 Best (75% - 89%)
                </span>
                <p className="text-[11px] text-teal/90 leading-tight">
                  Industry benchmark reached! Verified competent and job-ready.
                </p>
              </div>
            </div>
            <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 flex flex-col justify-between">
              <div>
                <span className="inline-flex items-center gap-1 font-bold text-emerald-700 text-xs mb-1">
                  🏆 Excellent (90% - 100%)
                </span>
                <p className="text-[11px] text-emerald-600/90 leading-tight">
                  Top-tier domain mastery with distinguished rating.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* 4. COMPLETED ASSESSMENTS (IF ANY) */}
        {assessments.length > 0 && (
          <Card>
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                  <CheckCircle2 size={18} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-ink">Completed Assessments</h3>
                  <p className="text-xs text-slate-500">Your verified competency records and performance categories</p>
                </div>
              </div>
              <span className="text-xs font-semibold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-full">
                {assessments.length} {assessments.length === 1 ? 'record' : 'records'}
              </span>
            </div>

            <div className="space-y-3">
              {assessments.map((item) => {
                const scorePct = item.maxScore > 0 ? Math.round((item.score / item.maxScore) * 100) : Number(item.score || 0);
                const perf = getAssessmentPerformance(scorePct);

                return (
                  <div key={item.id || item.name} className="p-4 rounded-xl border border-slate-200/90 bg-white hover:border-slate-300 transition">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-2.5">
                      <div>
                        <strong className="text-sm text-slate-800 font-bold block">{item.name}</strong>
                        <span className="text-xs text-slate-400 font-medium">
                          {item.type || 'Skill Assessment'} {item.completedAt && `· ${new Date(item.completedAt).toLocaleDateString()}`}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`font-mono text-sm font-bold ${perf.textClass}`}>{scorePct}%</span>
                        <span className={`text-[10.5px] font-bold px-2.5 py-0.5 rounded-full border ${perf.badgeClass}`}>
                          {perf.badge}
                        </span>
                        <span className="text-[10.5px] font-semibold text-slate-500 hidden sm:inline">
                          ({perf.statusText})
                        </span>
                      </div>
                    </div>
                    {/* Progress bar tinted to category color */}
                    <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${perf.barClass}`}
                        style={{ width: `${scorePct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        )}

        {/* 4. AVAILABLE ROLE-ALIGNED ASSESSMENTS */}
        <div>
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="text-lg font-bold text-ink">Available Role-Aligned Assessments</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Curated evaluations mapped directly to your {targetRole} requirements
              </p>
            </div>
            <span className="text-xs font-semibold text-teal bg-tealLight px-3 py-1 rounded-full border border-teal/20">
              6 Benchmarks Available
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {availableAssessments.map((test) => {
              const isCompleted = assessments.some(a => a.name === test.name);

              return (
                <article
                  key={test.id}
                  className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm hover:shadow-md hover:border-slate-300 transition flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-3">
                      <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-md">
                        {test.category}
                      </span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        test.badgeColor === 'amber'
                          ? 'bg-amber-50 text-amber-700 border border-amber-200'
                          : test.badgeColor === 'emerald'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : test.badgeColor === 'purple'
                          ? 'bg-purple-50 text-purple-700 border border-purple-200'
                          : 'bg-tealLight text-teal border border-teal/20'
                      }`}>
                        {test.badge}
                      </span>
                    </div>

                    <h4 className="text-base font-bold text-slate-900 leading-snug mb-2">
                      {test.name}
                    </h4>

                    <p className="text-xs text-slate-500 leading-relaxed mb-4">
                      {test.description}
                    </p>

                    <div className="flex flex-wrap gap-1.5 mb-4">
                      {test.topics.map((t) => (
                        <span key={t} className="text-[10.5px] font-medium text-slate-600 bg-slate-50 px-2 py-0.5 rounded border border-slate-100">
                          {t}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400 py-3 border-t border-slate-100 mb-3">
                      <span>⏱ {test.duration}</span>
                      <span>📝 {test.questionsCount} questions</span>
                      <span className="font-semibold text-slate-600">{test.difficulty}</span>
                    </div>

                    <button
                      type="button"
                      className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 ${
                        isCompleted
                          ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          : 'btn-primary'
                      }`}
                      onClick={() => handleStartTest(test)}
                    >
                      <span>{isCompleted ? 'Retake Assessment' : 'Take Assessment'}</span>
                      <ArrowRight size={14} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>

        {/* 5. INTERACTIVE TEST RUNNER MODAL */}
        {activeTest && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 sm:p-8">
              {!testSubmitted ? (
                <div>
                  <div className="flex items-start justify-between pb-4 border-b border-slate-100 mb-5">
                    <div>
                      <span className="text-[11px] font-bold text-teal uppercase tracking-wider">
                        SKILL VALIDATION · {activeTest.skill}
                      </span>
                      <h3 className="text-lg font-bold text-slate-900 mt-1">
                        {activeTest.name}
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Answer all questions to compute your certified score.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="text-slate-400 hover:text-slate-600 font-bold text-sm p-1"
                      onClick={handleCloseTest}
                    >
                      ✕
                    </button>
                  </div>

                  {error && (
                    <div className="p-3 mb-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                      <AlertTriangle size={15} className="shrink-0" />
                      <span>{error}</span>
                    </div>
                  )}

                  <div className="space-y-6">
                    {activeTest.questions.map((qObj, qIdx) => (
                      <div key={qIdx} className="p-4 rounded-xl border border-slate-100 bg-slate-50/50">
                        <p className="text-sm font-semibold text-slate-900 mb-3">
                          <span className="font-bold text-teal mr-2">{qIdx + 1}.</span>
                          {qObj.q}
                        </p>
                        <div className="space-y-2">
                          {qObj.options.map((opt, optIdx) => {
                            const isSelected = testAnswers[qIdx] === optIdx;
                            return (
                              <label
                                key={optIdx}
                                className={`flex items-center gap-3 p-3 rounded-xl border text-xs sm:text-sm font-medium cursor-pointer transition ${
                                  isSelected
                                    ? 'border-teal bg-tealLight/40 text-teal-900'
                                    : 'border-slate-200 bg-white hover:border-slate-300 text-slate-700'
                                }`}
                              >
                                <input
                                  type="radio"
                                  name={`q-${qIdx}`}
                                  checked={isSelected}
                                  onChange={() => {
                                    setTestAnswers(prev => ({
                                      ...prev,
                                      [qIdx]: optIdx
                                    }));
                                  }}
                                  className="accent-teal text-teal w-4 h-4"
                                />
                                <span>{opt}</span>
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between pt-6 mt-6 border-t border-slate-100">
                    <button
                      type="button"
                      className="btn btn-outline text-xs px-4 py-2"
                      onClick={handleCloseTest}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary text-xs px-6 py-2.5"
                      onClick={handleSubmitTest}
                      disabled={
                        submittingTest ||
                        Object.keys(testAnswers).length < activeTest.questions.length
                      }
                    >
                      {submittingTest
                        ? 'Scoring & Saving...'
                        : `Submit Assessment (${Object.keys(testAnswers).length}/${activeTest.questions.length} answered)`}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="text-center py-5">
                  {(() => {
                    const perf = testResult?.perf || getAssessmentPerformance(testResult?.score);

                    return (
                      <>
                        {/* Dynamic Category Icon */}
                        <div className={`w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-3.5 ${perf.iconBg}`}>
                          {perf.category === 'Fail' && <XCircle size={38} className="text-rose-600" />}
                          {perf.category === 'Good' && <AlertTriangle size={38} className="text-amber-600" />}
                          {perf.category === 'Best' && <CheckCircle2 size={38} className="text-teal" />}
                          {perf.category === 'Excellent' && <Trophy size={38} className="text-emerald-600" />}
                        </div>

                        {/* Prominent Category Pill Badge */}
                        <div className="mb-2">
                          <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border uppercase tracking-wider ${perf.badgeClass}`}>
                            Category: {perf.label}
                          </span>
                        </div>

                        <h3 className="text-xl font-bold text-slate-900">
                          {perf.title}
                        </h3>
                        <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto leading-relaxed">
                          {perf.message}
                        </p>

                        {/* Final Score Stat Box */}
                        <div className={`my-5 inline-flex flex-col items-center justify-center px-8 py-4 rounded-2xl border ${perf.bgLight} ${perf.borderClass}`}>
                          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Your Final Score</span>
                          <strong className={`text-5xl font-black my-1 font-mono ${perf.textClass}`}>
                            {testResult?.score}%
                          </strong>
                          <span className="text-xs font-semibold text-slate-600">
                            {testResult?.correctCount} of {testResult?.total} questions answered correctly
                          </span>
                          <span className="text-[11px] text-slate-500 mt-1.5 max-w-xs text-center">
                            {perf.recommendation}
                          </span>
                        </div>

                        {/* 4-Tier Scale Comparison Visualizer */}
                        <div className="max-w-md mx-auto mb-6 p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 text-left">
                          <div className="text-[10.5px] font-bold text-slate-500 mb-2 flex items-center justify-between">
                            <span>Performance Category Scale</span>
                            <span className="text-teal font-semibold">Passing Threshold: 75%</span>
                          </div>
                          <div className="grid grid-cols-4 gap-1.5 text-center text-[10px]">
                            <div className={`py-1.5 px-1 rounded-lg border transition ${
                              perf.category === 'Fail'
                                ? 'bg-rose-100 text-rose-800 border-rose-400 font-extrabold ring-2 ring-rose-400/30'
                                : 'bg-white text-slate-500 border-slate-200'
                            }`}>
                              <span className="block font-bold">❌ Fail</span>
                              <span className="text-[9px] font-normal">&lt;50%</span>
                            </div>
                            <div className={`py-1.5 px-1 rounded-lg border transition ${
                              perf.category === 'Good'
                                ? 'bg-amber-100 text-amber-800 border-amber-400 font-extrabold ring-2 ring-amber-400/30'
                                : 'bg-white text-slate-500 border-slate-200'
                            }`}>
                              <span className="block font-bold">👍 Good</span>
                              <span className="text-[9px] font-normal">50-74%</span>
                            </div>
                            <div className={`py-1.5 px-1 rounded-lg border transition ${
                              perf.category === 'Best'
                                ? 'bg-tealLight text-teal font-extrabold border-teal ring-2 ring-teal/30'
                                : 'bg-white text-slate-500 border-slate-200'
                            }`}>
                              <span className="block font-bold">🌟 Best</span>
                              <span className="text-[9px] font-normal">75-89%</span>
                            </div>
                            <div className={`py-1.5 px-1 rounded-lg border transition ${
                              perf.category === 'Excellent'
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-400 font-extrabold ring-2 ring-emerald-400/30'
                                : 'bg-white text-slate-500 border-slate-200'
                            }`}>
                              <span className="block font-bold">🏆 Excellent</span>
                              <span className="text-[9px] font-normal">90-100%</span>
                            </div>
                          </div>
                        </div>

                        {/* Action Buttons */}
                        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                          <button
                            type="button"
                            className="btn btn-outline text-xs px-5 py-2.5 flex items-center gap-1.5"
                            onClick={() => handleStartTest(activeTest)}
                          >
                            <RotateCcw size={13} />
                            <span>Retake Assessment</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary text-xs px-6 py-2.5"
                            onClick={handleCloseTest}
                          >
                            Done & View in Assessment Center
                          </button>
                        </div>
                      </>
                    );
                  })()}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (section === 'resume') {

    return (

      <div className="student-page">
        <CareerToolGuide tool="resume" />

        <Header
          eyebrow="Student · Career Tools"
          title="Resume analyzer"
        />

        {error && (

          <div className="student-error">

            {error}

          </div>

        )}

        <div className="student-resume-grid">

          <section className="student-modern-card">

            <div className="student-card-heading">

              <div className="student-card-icon">

                <FileText size={18} />

              </div>

              <div>

                <h3>
                  Resume analyzer
                </h3>

                <p>
                  Check how well your resume aligns
                  with your target role using a preparation rubric.
                </p>

              </div>

            </div>


            {/* ========================================================
    UPGRADE: PDF RESUME UPLOAD

    Student uploads the actual resume PDF.
    No resume text needs to be pasted manually.
    ======================================================== */}

            <div
              className="student-resume-input"
              style={{
                minHeight: '180px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '12px',
                textAlign: 'center',
                border: '2px dashed #cbd5e1',
                borderRadius: '14px',
                padding: '24px'
              }}
            >

              <FileText size={38} />

              <div>

                <strong>
                  Upload your resume PDF
                </strong>

                <p
                  style={{
                    marginTop: '6px',
                    fontSize: '13px'
                  }}
                >
                  PDF only · Maximum 10 MB
                </p>

              </div>

              <input
                id="student-resume-pdf"
                type="file"
                accept="application/pdf,.pdf"
                style={{
                  display: 'none'
                }}
                onChange={(event) => {

                  const file =
                    event.target.files?.[0];

                  if (!file) {
                    return;
                  }

                  const fileName =
                    String(file.name || '')
                      .trim()
                      .toLowerCase();

                  if (!fileName.endsWith('.pdf')) {

                    setError(
                      'Only PDF resume files are accepted.'
                    );

                    setResumeFile(null);
                    setAts(null);

                    event.target.value = '';

                    return;
                  }

                  if (
                    file.type !== 'application/pdf' &&
                    !fileName.endsWith('.pdf')
                  ) {

                    setError(
                      'Only PDF files are accepted.'
                    );

                    setResumeFile(null);
                    setAts(null);

                    event.target.value = '';

                    return;
                  }

                  if (
                    file.size >
                    10 * 1024 * 1024
                  ) {

                    setError(
                      'Resume PDF must be smaller than 10 MB.'
                    );

                    setResumeFile(null);
                    setAts(null);

                    event.target.value = '';

                    return;
                  }

                  setError('');

                  setResumeFile(file);

                  setAts(null);

                }}
              />

              <label
                htmlFor="student-resume-pdf"
                className="student-main-button"
                style={{
                  cursor: 'pointer'
                }}
              >

                <FileText size={16} />

                Choose PDF

              </label>

              {resumeFile && (

                <div
                  style={{
                    marginTop: '8px',
                    fontSize: '13px'
                  }}
                >

                  <strong>
                    {resumeFile.name}
                  </strong>

                  <span
                    style={{
                      marginLeft: '8px',
                      opacity: 0.7
                    }}
                  >
                    (
                    {(
                      resumeFile.size /
                      (1024 * 1024)
                    ).toFixed(2)}
                    {' '}MB)
                  </span>

                </div>

              )}

            </div>


            <button
              type="button"
              className="student-main-button"
              onClick={analyze}
              disabled={
                !resumeFile ||
                analyzingResume
              }
            >

              {analyzingResume
                ? 'Analyzing PDF...'
                : 'Analyze PDF resume'
              }

              <ArrowRight size={16} />

            </button>

          </section>


          <section className="student-modern-card">

            <div className="student-card-heading">

              <div className="student-card-icon">

                <BarChart3 size={18} />

              </div>

              <div>

                <h3>
                  Resume preparation score
                </h3>

                <p>
                  Alignment with this tool's preparation rubric.
                </p>

              </div>

            </div>


            {!ats ? (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '36px 20px',
                  textAlign: 'center',
                  backgroundColor: '#f8fafc',
                  borderRadius: '16px',
                  border: '1.5px dashed #cbd5e1',
                  marginTop: '16px'
                }}
              >
                <div
                  style={{
                    width: '48px',
                    height: '48px',
                    borderRadius: '12px',
                    backgroundColor: '#e0e7ff',
                    color: '#4f46e5',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: '14px'
                  }}
                >
                  <BarChart3 size={24} />
                </div>
                <h4 style={{ fontSize: '15px', fontWeight: 600, color: '#1e293b', marginBottom: '6px' }}>
                  No Resume Analyzed Yet
                </h4>
                <p style={{ fontSize: '13px', color: '#64748b', maxWidth: '300px', lineHeight: '1.5', marginBottom: '16px' }}>
                  Upload your resume PDF on the left and click "Analyze PDF resume" to generate a rubric-based resume review, category breakdown and suggested revisions.
                </p>
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '12px',
                    color: '#475569',
                    backgroundColor: '#ffffff',
                    padding: '6px 14px',
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 1px 2px rgba(0,0,0,0.05)'
                  }}
                >
                  <Sparkles size={14} color="#f59e0b" />
                  <span>Resume preparation review</span>
                </div>
              </div>
            ) : (
              <>
                <div className="student-ats-score has-score">
                  <strong>{ats.overall}</strong>
                  <span>/100</span>
                </div>

                <div className="student-ats-categories">
                  {ats.categories?.map((category) => (
                    <div key={category.name}>
                      <div className="student-ats-row">
                        <span>{category.name}</span>
                        <b>{category.score}</b>
                      </div>
                      <Bar value={category.score} />
                    </div>
                  ))}
                </div>
              </>
            )}

          </section>

        </div>


        {ats && (

          <section className="student-modern-card student-feedback">

            <div className="student-card-heading">

              <div className="student-card-icon">

                <Sparkles size={18} />

              </div>

              <div>

                <h3>
                  Resume review feedback
                </h3>

                <p>
                  Practical improvements for your
                  next resume iteration.
                </p>

              </div>

            </div>


            <div className="student-feedback-list">

              {ats.issues?.map(
                (issue, index) => (

                  <div key={index}>

                    <CircleAlert size={15} />

                    <span>
                      {issue}
                    </span>

                  </div>

                )
              )}

            </div>

          </section>

        )}
        {/* ============================================================
    MARKET INTELLIGENCE
    ============================================================ */}

        {ats?.marketMatch && (

          <section
            className="student-modern-card"
            style={{
              marginTop: '24px'
            }}
          >

            {/* ========================================================
        HEADER
        ======================================================== */}

            <div className="student-card-heading">

              <div className="student-card-icon">

                <TrendingUp size={18} />

              </div>

              <div>

                <h3>
                  Market Intelligence
                </h3>

                <p>
                  Compare your resume with current
                  SkillBridge industry job requirements.
                </p>

              </div>

            </div>


            {/* ========================================================
        MARKET SUMMARY
        ======================================================== */}

            <div
              style={{
                display: 'grid',
                gridTemplateColumns:
                  'repeat(4, minmax(0, 1fr))',
                gap: '14px',
                marginTop: '20px'
              }}
            >

              {/* MARKET MATCH */}

              <div
                style={{
                  padding: '18px',
                  borderRadius: '14px',
                  background: '#f8fafc',
                  border: '1px solid #e5e7eb'
                }}
              >

                <span
                  style={{
                    display: 'block',
                    fontSize: '12px',
                    color: '#64748b',
                    fontWeight: 600
                  }}
                >
                  Overall Market Match
                </span>

                <strong
                  style={{
                    display: 'block',
                    marginTop: '6px',
                    fontSize: '28px'
                  }}
                >
                  {ats.marketMatch.overallMarketMatch ?? 0}%
                </strong>

              </div>


              {/* SKILLS */}

              <div
                style={{
                  padding: '18px',
                  borderRadius: '14px',
                  background: '#f8fafc',
                  border: '1px solid #e5e7eb'
                }}
              >

                <span
                  style={{
                    display: 'block',
                    fontSize: '12px',
                    color: '#64748b',
                    fontWeight: 600
                  }}
                >
                  Skills Detected
                </span>

                <strong
                  style={{
                    display: 'block',
                    marginTop: '6px',
                    fontSize: '28px'
                  }}
                >
                  {ats.marketMatch.resumeSkillCount ?? 0}
                </strong>

              </div>


              {/* JOBS */}

              <div
                style={{
                  padding: '18px',
                  borderRadius: '14px',
                  background: '#f8fafc',
                  border: '1px solid #e5e7eb'
                }}
              >

                <span
                  style={{
                    display: 'block',
                    fontSize: '12px',
                    color: '#64748b',
                    fontWeight: 600
                  }}
                >
                  Jobs Analyzed
                </span>

                <strong
                  style={{
                    display: 'block',
                    marginTop: '6px',
                    fontSize: '28px'
                  }}
                >
                  {ats.marketMatch.jobsAnalyzed ?? 0}
                </strong>

              </div>


              {/* COMPANIES */}

              <div
                style={{
                  padding: '18px',
                  borderRadius: '14px',
                  background: '#f8fafc',
                  border: '1px solid #e5e7eb'
                }}
              >

                <span
                  style={{
                    display: 'block',
                    fontSize: '12px',
                    color: '#64748b',
                    fontWeight: 600
                  }}
                >
                  Companies
                </span>

                <strong
                  style={{
                    display: 'block',
                    marginTop: '6px',
                    fontSize: '28px'
                  }}
                >
                  {ats.marketMatch.companiesAnalyzed ?? 0}
                </strong>

              </div>

            </div>


            {/* ========================================================
        TOP JOB MATCHES
        ======================================================== */}

            <div
              style={{
                marginTop: '28px'
              }}
            >

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  marginBottom: '14px'
                }}
              >

                <BriefcaseBusiness size={17} />

                <h4
                  style={{
                    margin: 0,
                    fontSize: '16px'
                  }}
                >
                  Top Job Matches
                </h4>

              </div>


              {Array.isArray(
                ats.marketMatch.topJobMatches
              ) &&
                ats.marketMatch.topJobMatches.length > 0 ? (

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px'
                  }}
                >

                  {ats.marketMatch.topJobMatches
                    .slice(0, 5)
                    .map((job) => (

                      <div
                        key={job.jobId}
                        style={{
                          display: 'grid',
                          gridTemplateColumns:
                            '1fr 1fr auto',
                          gap: '16px',
                          alignItems: 'center',
                          padding: '15px 16px',
                          borderRadius: '12px',
                          background: '#f8fafc',
                          border: '1px solid #e5e7eb'
                        }}
                      >

                        {/* COMPANY + ROLE */}

                        <div>

                          <strong
                            style={{
                              display: 'block'
                            }}
                          >
                            {job.company ||
                              'Company'}
                          </strong>

                          <span
                            style={{
                              display: 'block',
                              marginTop: '4px',
                              fontSize: '13px',
                              color: '#64748b'
                            }}
                          >
                            {job.title ||
                              'Job Role'}
                          </span>

                        </div>


                        {/* SKILL MATCH */}

                        <div
                          style={{
                            fontSize: '13px',
                            color: '#64748b'
                          }}
                        >

                          <strong>
                            {job.matchedSkillCount ?? 0}
                          </strong>

                          {' / '}

                          {job.requiredSkillCount ?? 0}

                          {' skills matched'}

                        </div>


                        {/* MATCH % */}

                        <div
                          style={{
                            textAlign: 'right'
                          }}
                        >

                          <strong
                            style={{
                              fontSize: '22px'
                            }}
                          >
                            {job.matchPercentage ?? 0}%
                          </strong>

                          <span
                            style={{
                              display: 'block',
                              fontSize: '11px',
                              color: '#64748b'
                            }}
                          >
                            Match
                          </span>

                        </div>

                      </div>

                    ))}

                </div>

              ) : (

                <div
                  style={{
                    padding: '16px',
                    borderRadius: '12px',
                    background: '#f8fafc',
                    color: '#64748b',
                    fontSize: '14px'
                  }}
                >
                  No matching job postings were found
                  in the current SkillBridge market dataset.
                </div>

              )}

            </div>


            {/* ========================================================
        PRIORITY SKILL GAPS
        ======================================================== */}

            <div
              style={{
                marginTop: '28px'
              }}
            >

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  marginBottom: '14px'
                }}
              >

                <AlertTriangle size={17} />

                <h4
                  style={{
                    margin: 0,
                    fontSize: '16px'
                  }}
                >
                  Priority Skill Gaps
                </h4>

              </div>


              {Array.isArray(
                ats.marketMatch.priorityGaps
              ) &&
                ats.marketMatch.priorityGaps.length > 0 ? (

                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '10px'
                  }}
                >

                  {ats.marketMatch.priorityGaps
                    .slice(0, 6)
                    .map((gap) => (

                      <div
                        key={gap.skill}
                        style={{
                          display: 'grid',
                          gridTemplateColumns:
                            '1fr auto auto',
                          gap: '16px',
                          alignItems: 'center',
                          padding: '15px 16px',
                          borderRadius: '12px',
                          background: '#f8fafc',
                          border: '1px solid #e5e7eb'
                        }}
                      >

                        {/* SKILL */}

                        <div>

                          <strong>
                            {gap.skill}
                          </strong>

                        </div>


                        {/* PRIORITY */}

                        <span
                          style={{
                            fontSize: '12px',
                            fontWeight: 700
                          }}
                        >
                          {gap.priority}
                        </span>


                        {/* JOB COUNT */}

                        <span
                          style={{
                            fontSize: '13px',
                            color: '#64748b'
                          }}
                        >
                          {gap.jobCount}
                          {' jobs'}
                        </span>

                      </div>

                    ))}

                </div>

              ) : (

                <div
                  style={{
                    padding: '16px',
                    borderRadius: '12px',
                    background: '#f8fafc',
                    color: '#64748b',
                    fontSize: '14px'
                  }}
                >
                  No major skill gaps detected.
                </div>

              )}

            </div>


            {/* ========================================================
        EXPLANATION
        ======================================================== */}

            <div
              style={{
                marginTop: '22px',
                padding: '14px 16px',
                borderRadius: '12px',
                background: '#f8fafc',
                fontSize: '13px',
                color: '#64748b'
              }}
            >

              <strong>
                How this works:
              </strong>

              {' '}

              SkillBridge extracts skills from your resume
              and compares them against required skills from
              current industry job postings stored in the
              platform database.

            </div>

          </section>

        )}
      </div>

    );

  }


  /*
   * =========================================
   * SMART INTERVIEW KIT (QuizHub pattern)
   * =========================================
   */

  if (section === 'interview') {
    return (
      <div className="student-page">
        <CareerToolGuide tool="interview" />
        <Header
          eyebrow="Student · Career Tools"
          title="Smart Interview Kit"
        />
        <SmartInterviewKit />
      </div>
    );
  }

  if (section === 'mock-interview') {
    return (
      <div className="student-page">
        <CareerToolGuide tool="mock-interview" />
        <MockInterview targetRole={targetRole} />
      </div>
    );
  }


  /*
   * =========================================
   * AI CAREER MENTOR
   * =========================================
   */

  if (section === 'mentor') {
    const quickPrompts = [
      {
        icon: TrendingUp,
        tag: 'Priorities',
        text: `What skills should I prioritize next for ${targetRole}?`
      },
      {
        icon: Target,
        tag: 'Readiness',
        text: `How ready am I for entry-level ${targetRole} positions?`
      },
      {
        icon: BriefcaseBusiness,
        tag: 'Portfolio',
        text: `What high-impact projects will strengthen my portfolio for ${targetRole}?`
      },
      {
        icon: Route,
        tag: 'Roadmap',
        text: `Create a structured 30-day learning roadmap for ${targetRole}`
      }
    ];

    return (
      <div className="student-page">
        <CareerToolGuide tool="mentor" />
        <Header
          eyebrow="Student · AI Intelligence"
          title="AI Career Mentor"
          description="Career guidance using your target role, recorded skills, assessments and available market data."
        />

        {error && (
          <div className="student-error">
            {error}
          </div>
        )}

        <section className="student-mentor">
          <div className="student-mentor-heading">
            <div className="student-mentor-icon">
              <BrainCircuit size={22} />
            </div>
            <div>
              <span>CAREER MENTOR · PROFILE-BASED GUIDANCE</span>
              <h2>Ask what you should do next.</h2>
              <p>
                Your questions are analyzed against your target role <span className="font-semibold text-emerald-200">({targetRole})</span>, recorded skills, assessment results, and available hiring-demand records.
              </p>
            </div>
          </div>

          <div className="student-mentor-input">
            <input
              value={chat}
              onChange={(e) => setChat(e.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !askingMentor && chat.trim()) {
                  ask();
                }
              }}
              placeholder={`Ask anything about ${targetRole}, skill gaps, learning roadmap, or interview prep...`}
              disabled={askingMentor}
            />
            <button
              onClick={() => ask()}
              disabled={askingMentor || !chat.trim()}
            >
              {askingMentor ? (
                <>
                  <RefreshCw size={15} className="animate-spin" />
                  Thinking...
                </>
              ) : (
                <>
                  Ask mentor
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </div>

          {mentorSource && (
            <div className="mt-3 rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm font-semibold text-teal-900">
              {mentorSource} Your question is ready to review and send.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
            {quickPrompts.map((item, idx) => (
              <button
                key={idx}
                type="button"
                className="student-mentor-prompt-card group"
                onClick={() => ask(item.text)}
                disabled={askingMentor}
              >
                <div className="flex items-center gap-1.5 text-teal-200 text-[11px] font-bold uppercase tracking-wider mb-1 group-hover:text-emerald-200 transition-colors">
                  <item.icon size={13} className="shrink-0 text-teal-300" />
                  <span>{item.tag}</span>
                </div>
                <p className="text-xs text-slate-100/90 leading-snug group-hover:text-white transition-colors line-clamp-2 text-left">
                  {item.text}
                </p>
              </button>
            ))}
          </div>

          {reply && (
            <div className="student-mentor-reply">
              <div className="student-mentor-reply-header">
                <span className="flex items-center gap-1.5 font-semibold tracking-wider">
                  <Sparkles size={14} className="text-teal-300" /> Mentor guidance
                </span>
                <button
                  type="button"
                  onClick={() => setReply('')}
                  title="Clear reply"
                >
                  Clear
                </button>
              </div>
              <p className="text-xs px-4 py-2">Response source: {mentorResponseSource || 'Unavailable'}. Check recommendations before acting.</p><div className="student-mentor-reply-body">
                <div className="student-mentor-reply-icon" aria-hidden="true">
                  <MessageCircle size={18} />
                </div>
                <div
                  className="student-mentor-markdown"
                  style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }} children={reply || ''}
                />
              </div>
            </div>
          )}
        </section>

        <section className="student-modern-card student-mentor-context">
          <div className="student-card-heading">
            <div className="student-card-icon">
              <Target size={18} />
            </div>
            <div>
              <h3>Active Profile Context</h3>
              <p>
                The AI Mentor synthesizes these live parameters with market intelligence when crafting every recommendation.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-xl border border-slate-200/90 shadow-sm p-4 sm:p-5 flex flex-col justify-between hover:border-teal/30 hover:shadow transition-all duration-200 min-h-[148px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Target Role</span>
                <span className="w-7 h-7 rounded-lg flex items-center justify-center bg-teal-50 text-teal-700 border border-teal-100/80">
                  <BriefcaseBusiness size={14} />
                </span>
              </div>
              <div className="my-2">
                <div className="text-lg sm:text-xl font-bold text-slate-900 leading-snug truncate" title={targetRole}>
                  {targetRole}
                </div>
                <div className="mt-1 flex items-center gap-1.5">
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-teal-50 text-teal-800 border border-teal-200/60">
                    Active Specialization
                  </span>
                </div>
              </div>
              <div className="text-[11px] text-slate-500 pt-2 border-t border-slate-100">
                Calibrated against market demand
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200/90 shadow-sm p-4 sm:p-5 flex flex-col justify-between hover:border-teal/30 hover:shadow transition-all duration-200 min-h-[148px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Career Readiness</span>
                <span className="w-7 h-7 rounded-lg flex items-center justify-center bg-teal-50 text-teal-700 border border-teal-100/80">
                  <TrendingUp size={14} />
                </span>
              </div>
              <div className="my-2">
                <div className="flex items-baseline gap-1.5">
                  <span className="mono text-2xl sm:text-3xl font-extrabold text-teal-700 leading-none">
                    {confidenceScore}%
                  </span>
                  <span className="text-xs text-slate-400 font-medium">score</span>
                </div>
                <div className="mt-2 w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                  <div
                    className="bg-teal-600 h-1.5 rounded-full transition-all duration-500"
                    style={{ width: `${Math.min(100, Math.max(0, confidenceScore))}%` }}
                  />
                </div>
              </div>
              <div className="text-[11px] text-slate-500 pt-2 border-t border-slate-100">
                Profile benchmark alignment
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200/90 shadow-sm p-4 sm:p-5 flex flex-col justify-between hover:border-teal/30 hover:shadow transition-all duration-200 min-h-[148px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Tracked Skills</span>
                <span className="w-7 h-7 rounded-lg flex items-center justify-center bg-teal-50 text-teal-700 border border-teal-100/80">
                  <BrainCircuit size={14} />
                </span>
              </div>
              <div className="my-2">
                <div className="flex items-baseline gap-1.5">
                  <span className="mono text-2xl sm:text-3xl font-extrabold text-teal-700 leading-none">
                    {skills.length}
                  </span>
                  <span className="text-xs text-slate-400 font-medium">{skills.length === 1 ? 'skill' : 'skills'}</span>
                </div>
                <div className="mt-1 flex items-center gap-1.5">
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-600">
                    {verifiedSkills > 0 ? `${verifiedSkills} verified` : 'Proficiencies tracked'}
                  </span>
                </div>
              </div>
              <div className="text-[11px] text-slate-500 pt-2 border-t border-slate-100">
                Active skill matrix inventory
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200/90 shadow-sm p-4 sm:p-5 flex flex-col justify-between hover:border-teal/30 hover:shadow transition-all duration-200 min-h-[148px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">Assessments</span>
                <span className="w-7 h-7 rounded-lg flex items-center justify-center bg-teal-50 text-teal-700 border border-teal-100/80">
                  <CheckCircle2 size={14} />
                </span>
              </div>
              <div className="my-2">
                <div className="flex items-baseline gap-1.5">
                  <span className="mono text-2xl sm:text-3xl font-extrabold text-teal-700 leading-none">
                    {assessments.length}
                  </span>
                  <span className="text-xs text-slate-400 font-medium">{assessments.length === 1 ? 'test' : 'tests'}</span>
                </div>
                <div className="mt-1 flex items-center gap-1.5">
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-600">
                    Evaluations completed
                  </span>
                </div>
              </div>
              <div className="text-[11px] text-slate-500 pt-2 border-t border-slate-100">
                Verified competency records
              </div>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
            <div className="flex items-center gap-2">
              <Sparkles size={14} className="text-teal shrink-0" />
              <span>Check recommendations against your current goals and saved learning progress.</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-medium text-[11px] border border-emerald-200/60">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
                Live Agent Connected
              </span>
            </div>
          </div>
        </section>
      </div>
    );
  }

  if (section === 'projects') {

    return (

      <div className="workspace-content p-6 lg:p-10 max-w-6xl mx-auto space-y-6">
        <CareerToolGuide tool="projects" />

        <ProjectLab
          skills={enrichedSkills}
          targetRole={targetRole}
          onExplore={() => navigate('/student/learn')}
        />

      </div>

    );

  }


  /*
   * =========================================
   * CAREER SIMULATOR
   * =========================================
   */

  if (section === 'simulator') {

    return (

      <div className="student-page">
        <CareerToolGuide tool="simulator" />

        <Header
          eyebrow="Student · Career Planning"
          title="Career Simulator"
        />

        <CareerSimulator
          skills={enrichedSkills}
          currentRole={targetRole}
        />

      </div>

    );

  }


  /*
   * =========================================
   * ACHIEVEMENTS
   * =========================================
   */

  if (section === 'achievements') {

    return (

      <div className="student-page">
        <CareerToolGuide tool="achievements" />

        <Header
          eyebrow="Student · Progress"
          title="Achievements"
        />

        <Achievements
          skills={enrichedSkills}
          assessments={assessments}
        />

      </div>

    );

  }


  /*
   * =========================================
   * UNIFIED AI RECOMMENDATION CARD
   * =========================================
   */

  const UnifiedRecommendationCard = ({
    recommendationData,
    role
  }) => {

    const item =
      recommendationData?.recommendation ||
      recommendationData?.recommendations?.[0] ||
      null;

    if (!item) {

      return (

        <section className="student-modern-card">

          <div className="student-card-heading">

            <div className="student-card-icon">

              <BrainCircuit size={18} />

            </div>

            <div>

              <h3>
                AI Career Recommendation
              </h3>

              <p>
                Add skills and keep your profile updated
                to generate a market-aware recommendation.
              </p>

            </div>

          </div>

        </section>

      );

    }

    const skillName =
      item.skillName ||
      item.name ||
      item.skill ||
      'Next skill';

    const currentLevel =
      Number(item.currentLevel || 0);

    const targetLevel =
      Number(item.targetLevel || 0);

    const gap =
      Number(item.gap || 0);

    const marketDemand =
      Number(item.marketDemand || 0);

    const roleDemand =
      Number(item.roleDemand || 0);

    const postingCount =
      Number(item.postingCount || 0);

    const recommendationScore =
      Number(item.recommendationScore || 0);

    const reason =
      item.reason ||
      `Build ${skillName} to strengthen your alignment with ${role || 'your target role'}.`;

    return (

      <section className="student-modern-card">

        <div className="student-card-heading">

          <div className="student-card-icon">

            <Sparkles size={18} />

          </div>

          <div>

            <span
              style={{
                display: 'block',
                fontSize: '11px',
                fontWeight: 800,
                letterSpacing: '0.08em',
                color: '#0f766e',
                marginBottom: '3px'
              }}
            >
              AI CAREER RECOMMENDATION
            </span>

            <h3>
              Recommended next skill: {skillName}
            </h3>

            <p>
              Evidence-driven recommendation for your
              {role ? ` ${role}` : ' target role'}.
            </p>

          </div>

          <div
            style={{
              marginLeft: 'auto',
              minWidth: '74px',
              textAlign: 'center',
              padding: '9px 12px',
              borderRadius: '12px',
              background: '#ecfdf5',
              color: '#0f766e'
            }}
          >

            <strong
              style={{
                display: 'block',
                fontSize: '20px',
                lineHeight: 1
              }}
            >
              {recommendationScore}
            </strong>

            <span
              style={{
                fontSize: '10px',
                fontWeight: 700
              }}
            >
              PRIORITY
            </span>

          </div>

        </div>


        <div
          className="student-dashboard-quick-links"
          style={{
            marginTop: '18px'
          }}
        >

          <div>

            <strong>
              {currentLevel}
            </strong>

            <span>
              Current level
            </span>

          </div>

          <div>

            <strong>
              {targetLevel}
            </strong>

            <span>
              Target level
            </span>

          </div>

          <div>

            <strong>
              {gap}
            </strong>

            <span>
              Skill gap
            </span>

          </div>

          <div>

            <strong>
              {postingCount}
            </strong>

            <span>
              Job postings
            </span>

          </div>

        </div>


        <div
          className="student-dashboard-quick-links"
          style={{
            marginTop: '10px'
          }}
        >

          <div>

            <strong>
              {Math.round(marketDemand)}
            </strong>

            <span>
              Market demand
            </span>

          </div>

          <div>

            <strong>
              {Math.round(roleDemand)}
            </strong>

            <span>
              {role || 'Target role'} demand
            </span>

          </div>

          <div
            style={{
              gridColumn: 'span 2'
            }}
          >

            <strong>
              {recommendationScore}
            </strong>

            <span>
              Recommendation score
            </span>

          </div>

        </div>


        <div
          className="student-feedback"
          style={{
            marginTop: '18px'
          }}
        >

          <BrainCircuit size={17} />

          <div>

            <strong>
              Why this skill?
            </strong>

            <p>
              {reason}
            </p>

          </div>

        </div>


        <div
          style={{
            marginTop: '16px',
            display: 'flex',
            gap: '10px',
            flexWrap: 'wrap'
          }}
        >

          {/* ========================================================
              UPGRADE: START NEXT SKILL
              
              1. Stores the recommended skill.
              2. Navigates to the Skills page.
              3. Scrolls to the Add Skill form.
              
              This makes the dashboard recommendation actionable
              instead of only changing local state.
              ======================================================== */}

          <button
            type="button"
            className="student-main-button"
            onClick={() => {

              setSkill(skillName);

              navigate('/student/skills');

              setTimeout(() => {

                document
                  .getElementById(
                    'student-skill-form'
                  )
                  ?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'center'
                  });

              }, 100);

            }}
          >

            <Target size={15} />

            Start {skillName}

            <ArrowRight size={15} />

          </button>


          {/* ========================================================
              UPGRADE: OPEN ROADMAP
              
              FIXED the broken JSX from the original file.
              
              The old code accidentally placed another onClick
              handler inside the button as visible text.
              ======================================================== */}

          <button
            type="button"
            className="student-main-button"
            onClick={openRoadmap}
          >

            <Route size={15} />

            Open Roadmap

            <ArrowRight size={15} />

          </button>

        </div>


        <small
          className="student-form-help"
          style={{
            display: 'block',
            marginTop: '12px'
          }}
        >

          Generated dynamically from PostgreSQL student
          skills, job postings, job-posting skills and
          target-role demand.

        </small>

      </section>

    );

  };


  /*
   * =========================================
   * DEFAULT DASHBOARD (NEAT & WELL STRUCTURED)
   * =========================================
   */

  return (
    <div className="workspace-content p-6 lg:p-10 max-w-6xl mx-auto space-y-6">
      {/* 1. HEADER */}
      <Header
        eyebrow={`Student · ${data?.name || 'Profile'}`}
        title="Know your skills"
        description="Track your capabilities, close skill gaps, and align with live industry demand for your target role."
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="btn btn-outline flex items-center gap-2 text-sm"
            onClick={refreshStudentIntelligence}
            disabled={intelligenceLoading}
          >
            <RefreshCw size={14} className={intelligenceLoading ? 'animate-spin' : ''} />
            {intelligenceLoading ? 'Syncing...' : 'Sync Market Data'}
          </button>
        </div>
      </Header>

      <section className="quick-actions" aria-labelledby="student-quick-actions">
        <div className="quick-actions-heading">
          <div>
            <p className="workspace-eyebrow">Next actions</p>
            <h2 id="student-quick-actions">Move your readiness forward</h2>
          </div>
          <p className="quick-actions-helper">Start with the area that matters most for {targetRole}.</p>
        </div>
        <div className="quick-actions-grid">
          <QuickAction
            Icon={BookOpen}
            label="Continue roadmap"
            description="Pick up your next milestone"
            onClick={openRoadmap}
          />
          <QuickAction
            Icon={Target}
            label="Fix skill gaps"
            description="Review your weakest skills"
            onClick={() => navigate('/student/skills')}
          />
          <QuickAction
            Icon={MessageSquare}
            label="Practice interview"
            description="Start a mock interview"
            onClick={() => navigate('/student/mock-interview')}
          />
          <QuickAction
            Icon={MessageCircle}
            label="Ask AI mentor"
            description="Get context-aware guidance"
            onClick={() => navigate('/student/mentor')}
          />
        </div>
      </section>

      {/* ERROR NOTICE IF ANY */}
      {error && (
        <Card className="border-red-200 bg-red-50/70 text-red-700">
          <div className="flex items-center gap-2 text-sm font-medium">
            <AlertTriangle size={16} />
            <span>{error}</span>
          </div>
        </Card>
      )}

      {/* 2. STATS OVERVIEW - 4 CARDS IN CLEAN RESPONSIVE GRID */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat
          value={`${confidenceScore}%`}
          label="Skill Confidence"
          hint="Weighted role readiness"
        />

        <Stat
          value={`${verifiedSkills}/${skills.length}`}
          label="Skills at Target"
          hint="Benchmarks achieved"
        />

        <Stat
          value={String(skills.length)}
          label="Tracked Skills"
          hint="Active in profile"
        />

        <Stat
          value={targetRole}
          label="Target Role"
          hint="Career benchmark"
        />
      </div>

      {/* 3. PRIMARY CARD: SKILL GAP VS TARGET ROLE (ORIGINAL FEATURE + REFINED PROGRESS) */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <div>
            <h3 className="text-lg font-bold text-ink">
              Skill gap vs target role
            </h3>
            <p className="text-sm text-slate-500 mt-1">
              Target role: <span className="font-semibold text-teal">{targetRole}</span>
            </p>
          </div>

          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-tealLight text-teal">
            <Target size={13} />
            {verifiedSkills} of {skills.length} skills ready
          </span>
        </div>

        {skills.length === 0 ? (
          <div className="border border-dashed border-slate-200 rounded-xl p-8 text-center bg-slate-50/50">
            <Target size={28} className="mx-auto text-slate-400 mb-2" />
            <p className="font-semibold text-slate-700">No skills tracked yet</p>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              Add your current skills below to compare with benchmark levels and calculate your career readiness.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {enrichedSkills.map((currentSkill) => {
              const haveVal = Number(currentSkill.have ?? currentSkill.currentLevel ?? 0);
              const needVal = Number(currentSkill.need ?? currentSkill.targetLevel ?? 100);
              const skillGap = Math.max(0, needVal - haveVal);
              const isMet = skillGap === 0;

              return (
                <div
                  key={currentSkill.id || currentSkill.name}
                  className="p-3.5 rounded-xl border border-slate-100 hover:border-slate-200 bg-white transition-all"
                >
                  <div className="flex items-center justify-between text-sm mb-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <strong className="text-slate-800 font-semibold truncate">
                        {currentSkill.name}
                      </strong>
                      {currentSkill.category && (
                        <span className="text-[11px] text-slate-400 font-normal">
                          · {currentSkill.category}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="font-mono text-xs text-slate-600 font-medium">
                        {haveVal}% / {needVal}%
                      </span>
                      {isMet ? (
                        <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                          ✓ Ready
                        </span>
                      ) : (
                        <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                          Gap: {skillGap}
                        </span>
                      )}
                      {currentSkill.id && (
                        <button
                          type="button"
                          className="text-slate-300 hover:text-red-500 transition-colors p-1"
                          title={`Remove ${currentSkill.name}`}
                          onClick={() => deleteSkill(currentSkill.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </div>

                  <Bar value={haveVal} need={needVal} />
                </div>
              );
            })}
          </div>
        )}

        {/* INLINE ADD SKILL FORM */}
        <div className="border-t border-slate-100 mt-6 pt-5">
          <div className="flex flex-col sm:flex-row flex-wrap gap-2.5 items-stretch sm:items-center">
            <input
              value={skill}
              onChange={(e) => setSkill(e.target.value)}
              placeholder="Skill name (e.g. Python, Docker, SQL)"
              className="border border-slate-200 rounded-xl px-3.5 py-2 text-sm flex-1 min-w-[180px] focus:outline-none focus:border-teal"
            />

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1">
                <span className="text-xs text-slate-400">Current %</span>
                <input
                  type="number"
                  value={have}
                  onChange={(e) => setHave(e.target.value)}
                  placeholder="Current"
                  className="border border-slate-200 rounded-xl px-3 py-2 text-sm w-20 text-center focus:outline-none focus:border-teal"
                  min="0"
                  max="100"
                />
              </div>

              <div className="flex items-center gap-1">
                <span className="text-xs text-slate-400">Target %</span>
                <input
                  type="number"
                  value={need}
                  onChange={(e) => setNeed(e.target.value)}
                  placeholder="Target"
                  className="border border-slate-200 rounded-xl px-3 py-2 text-sm w-20 text-center focus:outline-none focus:border-teal"
                  min="0"
                  max="100"
                />
              </div>

              <button
                type="button"
                className="btn btn-primary text-sm px-4 py-2 shrink-0"
                onClick={add}
                disabled={savingSkill || !skill.trim()}
              >
                {savingSkill ? 'Saving...' : 'Add Skill'}
              </button>
            </div>
          </div>

          <p className="text-[11px] text-slate-400 mt-2">
            Set your current capability percentage and your target goal for {targetRole}.
          </p>
        </div>
      </Card>

      {/* 4. BALANCED 2-COLUMN GRID: DIGITAL SKILL PASSPORT & TODAY'S ACTION */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* PASSPORT SUMMARY CARD */}
        <Card className="flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="w-10 h-10 rounded-xl bg-tealLight text-teal flex items-center justify-center shrink-0">
                <FileText size={20} />
              </div>
              <span className="text-[10.5px] font-bold text-teal uppercase tracking-wider bg-tealLight px-2.5 py-1 rounded-full">
                VERIFIED IDENTITY
              </span>
            </div>

            <h3 className="text-base font-bold text-ink">
              Digital Skill Passport
            </h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Your verified profile and cryptographically signed credentials ready to share with hiring managers.
            </p>

            <div className="grid grid-cols-2 gap-3 mt-4 pt-3 border-t border-slate-100">
              <div className="bg-slate-50 p-3 rounded-xl">
                <span className="block text-[11px] text-slate-400 font-medium">Readiness Index</span>
                <strong className="text-lg font-bold text-teal">{confidenceScore}%</strong>
              </div>
              <div className="bg-slate-50 p-3 rounded-xl">
                <span className="block text-[11px] text-slate-400 font-medium">Skills Verified</span>
                <strong className="text-lg font-bold text-ink">{enrichedSkills.length} tracked</strong>
              </div>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-outline text-xs mt-5 w-full flex items-center justify-center gap-2"
            onClick={() => setShowPassport(value => !value)}
          >
            <FileText size={14} />
            {showPassport ? 'Hide Full Passport' : 'View Full Passport'}
          </button>
        </Card>

        {/* TODAY'S BEST ACTION CARD */}
        <Card className="flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="w-10 h-10 rounded-xl bg-amberLight text-amber flex items-center justify-center shrink-0">
                <Sparkles size={20} />
              </div>
              <span className="text-[10.5px] font-bold text-amber uppercase tracking-wider bg-amberLight px-2.5 py-1 rounded-full">
                RECOMMENDED NEXT STEP
              </span>
            </div>

            <h3 className="text-base font-bold text-ink">
              {highestDemandSkill
                ? `Prioritize ${highestDemandSkill.name}`
                : 'Follow Your Career Roadmap'}
            </h3>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              {highestDemandSkill
                ? `${highestDemandSkill.name} has the strongest market demand signal (${highestDemandSkill.marketDemand || 0}%) in the industry right now.`
                : 'Take the next milestone in your personalized learning sequence to increase role alignment.'}
            </p>

            {highestDemandSkill && (
              <div className="grid grid-cols-2 gap-3 mt-4 pt-3 border-t border-slate-100">
                <div className="bg-slate-50 p-3 rounded-xl">
                  <span className="block text-[11px] text-slate-400 font-medium">Employer Demand</span>
                  <strong className="text-lg font-bold text-amber">{highestDemandSkill.marketDemand || 0}%</strong>
                </div>
                <div className="bg-slate-50 p-3 rounded-xl">
                  <span className="block text-[11px] text-slate-400 font-medium">Active Openings</span>
                  <strong className="text-lg font-bold text-ink">{highestDemandSkill.totalOpenings || 0} jobs</strong>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            className="btn btn-primary text-xs mt-5 w-full flex items-center justify-center gap-2"
            onClick={openRoadmap}
          >
            <span>Explore Learning Roadmap</span>
            <ArrowRight size={14} />
          </button>
        </Card>
      </div>

      {/* FULL PASSPORT EXPANDABLE VIEW */}
      {showPassport && (
        <Card className="border-teal/30 shadow-md">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
            <h3 className="text-base font-bold text-ink flex items-center gap-2">
              <FileText size={18} className="text-teal" />
              <span>Full Digital Skill Passport</span>
            </h3>
            <button
              type="button"
              className="text-xs text-slate-400 hover:text-slate-600 font-semibold cursor-pointer"
              onClick={() => setShowPassport(false)}
            >
              Close ✕
            </button>
          </div>

          <DigitalSkillPassport
            student={{
              ...data,
              studentId: data?.studentId || data?.id || data?.userId,
              name: data?.name || data?.user?.name || 'Student',
              email: data?.email || data?.user?.email || '',
              targetRole,
              institution:
                data?.institutionName ||
                data?.institution ||
                data?.college ||
                data?.collegeName ||
                '',
              avatar:
                data?.avatar ||
                data?.profileImage ||
                data?.photo ||
                data?.profilePhoto ||
                ''
            }}
            skills={enrichedSkills}
            passport={passport}
            readiness={
              passport?.readiness?.skillReadiness ??
              data?.readiness ??
              intelligence?.readiness ??
              confidenceScore
            }
            marketAlignedCount={
              passport?.verifiedSkills?.length ??
              enrichedSkills.filter(skill => Number(skill.gap || 0) <= 10 && Number(skill.marketDemand || 0) > 0).length
            }
            skillsToImprove={
              passport?.skillGaps?.length ??
              enrichedSkills.filter(skill => Number(skill.gap || 0) > 0).length
            }
          />
        </Card>
      )}

      {/* 5. AI SKILL MENTOR (BELOVED FEATURE FROM ORIGINAL DASHBOARD) */}
      <Card>
        <div className="flex items-start gap-3 mb-4">
          <div className="w-10 h-10 rounded-xl bg-tealLight text-teal flex items-center justify-center shrink-0">
            <MessageCircle size={20} />
          </div>
          <div>
            <h3 className="text-lg font-bold text-ink">AI Skill Mentor</h3>
            <p className="text-sm text-slate-500 mt-0.5">
              Ask for personalized guidance based on your target role ({targetRole}), capabilities, and assessments.
            </p>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 mt-4">
          <input
            value={chat}
            onChange={(e) => setChat(e.target.value)}
            className="border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm flex-1 focus:outline-none focus:border-teal"
            placeholder="e.g. What project should I build to master Docker for Backend Developer?"
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                ask();
              }
            }}
          />

          <button
            type="button"
            className="btn btn-primary text-sm px-5 py-2.5 shrink-0"
            onClick={() => ask()}
            disabled={askingMentor || !chat.trim()}
          >
            {askingMentor ? 'Thinking...' : 'Ask Mentor'}
          </button>
        </div>

        {reply && (
          <div className="mt-4 p-4 sm:p-5 rounded-2xl bg-slate-50/90 border border-slate-200/90 text-sm text-slate-800 leading-relaxed shadow-sm">
            <div className="flex items-center gap-2 text-teal font-bold text-xs mb-3 pb-2 border-b border-slate-200/60">
              <BrainCircuit size={16} />
              <span className="uppercase tracking-wider">Mentor Guidance</span>
            </div>
            <div
              className="student-dashboard-mentor-reply"
              style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }} children={reply || ''}
            />
          </div>
        )}
      </Card>
    </div>
  );
}
