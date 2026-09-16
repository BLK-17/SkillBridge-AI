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
import { marked } from 'marked';

marked.setOptions({
  gfm: true,
  breaks: true
});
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
  Network,
  RefreshCw,
  Plus,
  MessageCircle,
  CircleAlert,
  AlertTriangle,
  CheckCircle2,
  BriefcaseBusiness,
  ArrowUpRight
} from 'lucide-react';

import { api } from '../lib/api';

import {
  Card,
  Header,
  Bar,
  Stat
} from '../components/UI';

import { useNavigate } from 'react-router-dom';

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

import DigitalSkillPassport from '../components/student/DigitalSkillPassport';


export default function Student({
  section = 'dashboard'
}) {
  const navigate = useNavigate();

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

  const [intelligence, setIntelligence] =
    useState(null);

  const [loading, setLoading] =
    useState(true);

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

  const [reply, setReply] =
    useState('');

  const [askingMentor, setAskingMentor] =
    useState(false);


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
          gaps: []
        });

        return;

      }

      const [
        recommendationResult,
        gapsResult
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
        )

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
            )

      });

    } catch (requestError) {

      console.error(
        'Unable to load market intelligence:',
        requestError
      );

      setIntelligence({

        recommendation: null,

        gaps: []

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
            )

        };

      }
    );

  }, [
    skills,
    intelligenceGaps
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

                skills: enrichedSkills,

                assessments,

                marketIntelligence:
                  intelligence

              }

            })

          }
        );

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

    return (

      <div className="student-page">

        <Header
          eyebrow="Student · Skills"
          title="My skills"
        />

        {error && (

          <div className="student-error">

            {error}

          </div>

        )}

        <SkillIntelligence
          skills={enrichedSkills}

          onAdd={() => {

            document
              .getElementById(
                'student-skill-form'
              )
              ?.scrollIntoView({
                behavior: 'smooth'
              });

          }}

          onDelete={
            deleteSkill
          }

        />


        <section
          className="student-modern-card"
          id="student-skill-form"
        >

          <div className="student-card-heading">

            <div className="student-card-icon">

              <Plus size={18} />

            </div>

            <div>

              <h3>
                Add a skill
              </h3>

              <p>
                Tell SkillBridge what you currently
                know and where you want to reach.
              </p>

            </div>

          </div>


          <div className="student-skill-form">

            <input
              value={skill}
              onChange={(e) =>
                setSkill(e.target.value)
              }
              placeholder="e.g. Node.js"
            />

            <input
              type="number"
              value={have}
              onChange={(e) =>
                setHave(e.target.value)
              }
              min="0"
              max="100"
              placeholder="Current"
            />

            <input
              type="number"
              value={need}
              onChange={(e) =>
                setNeed(e.target.value)
              }
              min="0"
              max="100"
              placeholder="Target"
            />

            {/* ========================================================
                UPGRADE: SKILLS → ROADMAP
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

          <small className="student-form-help">

            Current level · Target level · 0–100

          </small>

        </section>

      </div>

    );

  }


  /*
   * =========================================
   * LEARNING ROADMAP
   * =========================================
   */

  if (section === 'learn') {

    return (

      <div className="student-page">

        <Header
          eyebrow="Student · Learning Roadmap"
          title="Your Career Roadmap"
          description="Follow the personalized sequence of skills, projects, and milestones needed for your target role."
        />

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
          title="Skill Dependency Graph"
          description="Interactive dependency graph showing skill prerequisites, relationship trees, and career progression pathways."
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

    const averageScore =
      assessments.length
        ? Math.round(
          assessments.reduce(
            (
              sum,
              assessment
            ) =>
              sum +
              Number(
                assessment.score || 0
              ),
            0
          ) /
          assessments.length
        )
        : 0;

    const recommendedNext =
      bestNextSkill || '--';


    return (

      <div className="student-page">

        <Header
          eyebrow="Student · Assessment"
          title="Assessment center"
        />

        {error && (

          <div className="student-error">

            {error}

          </div>

        )}

        <div className="student-stat-grid">

          <Stat
            value={
              String(
                assessments.length
              )
            }
            label="Assessments completed"
          />

          <Stat
            value={
              assessments.length
                ? `${averageScore}`
                : '--'
            }
            label="Average score"
          />

          <Stat
            value={
              recommendedNext
            }
            label="Recommended next"
          />

        </div>


        {assessments.length === 0 ? (

          <section className="student-modern-card student-empty-card">

            <Trophy size={35} />

            <h3>
              Your assessment journey starts here
            </h3>

            <p>
              Complete an assessment to help
              SkillBridge understand your strengths
              and identify learning gaps.
            </p>

            <button
              className="student-main-button"
              onClick={() => {

                if (bestNextSkill) {

                  setSkill(
                    bestNextSkill
                  );

                }

              }}
            >

              Start assessment

              <ArrowRight size={16} />

            </button>

          </section>

        ) : (

          <section className="student-modern-card">

            <div className="student-card-heading">

              <div className="student-card-icon">

                <BarChart3 size={18} />

              </div>

              <div>

                <h3>
                  Assessment history
                </h3>

                <p>
                  Review your previous results.
                </p>

              </div>

            </div>


            <div className="student-assessment-list">

              {assessments.map(
                (assessment) => {

                  const percentage =
                    assessment.maxScore > 0
                      ? Math.round(
                        (
                          assessment.score /
                          assessment.maxScore
                        ) * 100
                      )
                      : 0;

                  return (

                    <div
                      className="student-assessment-item"
                      key={assessment.id}
                    >

                      <div>

                        <strong>
                          {assessment.name}
                        </strong>

                        {assessment.type && (

                          <small>
                            {assessment.type}
                          </small>

                        )}

                      </div>

                      <b>
                        {percentage}%
                      </b>

                    </div>

                  );

                }
              )}

            </div>

          </section>

        )}

      </div>

    );

  }


  /*
   * =========================================
   * RESUME ANALYZER
   * =========================================
   */

  if (section === 'resume') {

    return (

      <div className="student-page">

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
                  with your target role.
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
                  ATS compatibility
                </h3>

                <p>
                  Your resume's current alignment
                  score.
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
                  Upload your resume PDF on the left and click "Analyze PDF resume" to generate your live ATS alignment score, category breakdown, and market gap analysis.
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
                  <span>GenAI Powered Evaluation</span>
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
                  AI feedback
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
        <Header
          eyebrow="Student · AI Intelligence"
          title="AI Career Mentor"
          description="Personalized career guidance enriched with your target role, tracked skills, assessments, and real-time labor market intelligence."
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
              <span>AI CAREER MENTOR · REAL-TIME ADVISOR</span>
              <h2>Ask what you should do next.</h2>
              <p>
                Your questions are analyzed against your target role <span className="font-semibold text-emerald-200">({targetRole})</span>, verified skills, assessment results, and current hiring demand.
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
                  <Sparkles size={14} className="text-teal-300" /> AI Mentor Response
                </span>
                <button
                  type="button"
                  onClick={() => setReply('')}
                  title="Clear reply"
                >
                  Clear
                </button>
              </div>
              <div className="student-mentor-reply-body">
                <div className="student-mentor-reply-icon" aria-hidden="true">
                  <MessageCircle size={18} />
                </div>
                <div
                  className="student-mentor-markdown"
                  dangerouslySetInnerHTML={{ __html: marked.parse(reply || '') }}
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
              <span>Recommendations continuously calibrate against market benchmarks and your active learning roadmap.</span>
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

      <div className="student-page">

        <Header
          eyebrow="Student · Portfolio & Evidence"
          title="Project Lab"
          description="Build industry-aligned production projects designed to transform verified skill gaps into portfolio evidence employers look for."
        />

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
   * DEFAULT DASHBOARD
   * =========================================
   */

  return (

    <div className="student-dashboard">

      {/* =====================================
          HERO
          ===================================== */}

      <section className="student-dashboard-hero">

        <div>

          <span>
            STUDENT · CAREER INTELLIGENCE
          </span>

          <h1>

            Welcome back,{' '}

            {data.name?.split(' ')[0] ||
              'Student'}.

          </h1>

          <p>
            Focus on your next career milestone
            using your skills and current market
            demand.
          </p>

        </div>


        <div className="student-dashboard-target">

          <Target size={16} />

          <div>

            <small>
              TARGET ROLE
            </small>

            <strong>
              {targetRole}
            </strong>

          </div>

        </div>

      </section>


      {/* =====================================
          ERROR
          ===================================== */}

      {error && (

        <div className="student-error">

          {error}

        </div>

      )}


      {/* =====================================
          DAILY METRICS
          ===================================== */}

      <div className="student-stat-grid">

        <div className="student-stat-card">

          <div className="student-stat-icon">

            <BrainCircuit size={18} />

          </div>

          <span>
            Skill confidence
          </span>

          <strong>
            {confidenceScore}%
          </strong>

          <small>
            Across tracked skills
          </small>

        </div>


        <div className="student-stat-card">

          <div className="student-stat-icon">

            <CheckCircle2 size={18} />

          </div>

          <span>
            Skills at target
          </span>

          <strong>

            {verifiedSkills}/
            {skills.length}

          </strong>

          <small>
            Ready signals
          </small>

        </div>


        <div className="student-stat-card">

          <div className="student-stat-icon">

            <TrendingUp size={18} />

          </div>

          <span>
            Market signals
          </span>

          <strong>

            {intelligenceLoading
              ? '...'
              : intelligenceGaps.length}

          </strong>

          <small>
            Live skill signals
          </small>

        </div>


        <div className="student-stat-card">

          <div className="student-stat-icon">

            <Target size={18} />

          </div>

          <span>
            Biggest gap
          </span>

          <strong>

            {largestGap
              ? `${Math.max(
                0,
                Number(
                  largestGap.gap || 0
                )
              )}%`
              : '--'
            }

          </strong>

          <small>

            {largestGap?.name ||
              'Add your skills'}

          </small>

        </div>

      </div>


      {/* =====================================
          UNIFIED AI RECOMMENDATION
          ===================================== */}

      <UnifiedRecommendationCard
        recommendationData={intelligence}
        role={targetRole}
      />


      {/* =====================================
          DIGITAL SKILL PASSPORT
          Kept compact by default so it does not overwhelm
          the dashboard. The full printable passport remains
          available on demand.
          ===================================== */}

      <section className="student-dashboard-section">

        <div className="student-dashboard-passport-summary">

          <div className="student-dashboard-passport-icon">
            <FileText size={20} />
          </div>

          <div className="student-dashboard-passport-copy">
            <span>VERIFIED CAREER IDENTITY</span>
            <h2>Digital Skill Passport</h2>
            <p>
              Your verified profile is ready to share when you need it.
            </p>
          </div>

          <div className="student-dashboard-passport-stats">
            <div>
              <strong>{confidenceScore}%</strong>
              <span>readiness</span>
            </div>
            <div>
              <strong>{enrichedSkills.length}</strong>
              <span>skills tracked</span>
            </div>
          </div>

          <button
            type="button"
            className="student-main-button"
            onClick={() => setShowPassport(value => !value)}
          >
            {showPassport ? 'Hide passport' : 'View passport'}
            <ArrowRight size={15} />
          </button>

        </div>

        {showPassport && (
          <div className="student-dashboard-passport-detail">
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
              readiness={
                data?.readiness ??
                intelligence?.readiness ??
                confidenceScore
              }
              marketAlignedCount={
                enrichedSkills.filter(
                  skill =>
                    Number(skill.gap || 0) <= 10 &&
                    Number(skill.marketDemand || 0) > 0
                ).length
              }
              skillsToImprove={
                enrichedSkills.filter(
                  skill => Number(skill.gap || 0) > 0
                ).length
              }
            />
          </div>
        )}

      </section>


      {/* =====================================
          CAREER READINESS
          ===================================== */}

      <section className="student-dashboard-section">

        <div className="student-section-heading">

          <div>

            <span>
              CAREER READINESS
            </span>

            <h2>
              Where you stand today
            </h2>

          </div>

        </div>


        <CareerReadiness
          skills={enrichedSkills}
          assessments={assessments}
          atsScore={
            ats?.overall || 0
          }
        />

      </section>


      {/* =====================================
          TODAY'S ACTION
          ===================================== */}

      <section className="student-dashboard-section">

        <div className="student-section-heading">

          <div>

            <span>
              TODAY
            </span>

            <h2>
              Your best next action
            </h2>

          </div>

        </div>


        {/* ========================================================
            UPGRADE: DASHBOARD START LEARNING
            ========================================================
            Use the centralized roadmap handler.
            This keeps Dashboard navigation consistent with all
            other Open Roadmap buttons.
            ======================================================== */}

        <TodayAction
          skills={enrichedSkills}
          targetRole={targetRole}
          onStart={openRoadmap}
        />

      </section>


      {/* =====================================
          DETAILED SKILL GAP INTELLIGENCE
          ===================================== */}

      <section className="student-dashboard-section">

        <div className="student-section-heading">

          <div>

            <span>
              STUDENT · SKILL GAP
            </span>

            <h2>
              Skills you need to strengthen
            </h2>

            <p>
              Your current capability compared with
              the target level, enriched with live
              labour-market demand.
            </p>

          </div>


          <button
            type="button"
            className="student-main-button"
            onClick={refreshStudentIntelligence}
            disabled={intelligenceLoading}
          >

            <RefreshCw
              size={15}
              className={
                intelligenceLoading
                  ? 'animate-spin'
                  : ''
              }
            />

            {intelligenceLoading
              ? 'Refreshing...'
              : 'Refresh'
            }

          </button>

        </div>


        {intelligenceLoading ? (

          <div className="student-modern-card">

            <div className="student-feedback">

              <BrainCircuit size={18} />

              <span>
                Calculating your latest skill gaps
                from your profile and current market
                signals...
              </span>

            </div>

          </div>

        ) : enrichedSkills.length === 0 ? (

          <div className="student-modern-card">

            <div className="student-feedback">

              <CheckCircle2 size={20} />

              <div>

                <h3>
                  No skill data available yet
                </h3>

                <p>
                  Add your skills and target levels
                  above to generate your personalised
                  skill-gap intelligence.
                </p>

              </div>

            </div>

          </div>

        ) : (

          <div className="student-skill-gap-grid">

            {[...enrichedSkills]
              .filter(
                skill =>
                  Number(skill.gap || 0) > 0
              )
              .sort(
                (a, b) =>
                  Number(b.gap || 0) -
                  Number(a.gap || 0)
              )
              .map((skill) => {

                const current =
                  Number(
                    skill.have ||
                    skill.currentLevel ||
                    0
                  );

                const target =
                  Number(
                    skill.need ||
                    skill.targetLevel ||
                    0
                  );

                const gap =
                  Math.max(
                    0,
                    Number(skill.gap || 0)
                  );

                const demand =
                  Math.max(
                    0,
                    Number(
                      skill.marketDemand || 0
                    )
                  );

                const postings =
                  Math.max(
                    0,
                    Number(
                      skill.postingCount || 0
                    )
                  );

                const openings =
                  Math.max(
                    0,
                    Number(
                      skill.totalOpenings || 0
                    )
                  );

                const progress =
                  target > 0
                    ? Math.min(
                      100,
                      Math.round(
                        (current / target) *
                        100
                      )
                    )
                    : 0;

                const gapLabel =
                  gap >= 50
                    ? 'High priority'
                    : gap >= 25
                      ? 'Medium priority'
                      : 'Low priority';

                return (

                  <article
                    key={
                      skill.id ||
                      skill.name
                    }
                    className="student-skill-gap-card"
                  >

                    {/* SKILL HEADER */}

                    <div className="student-skill-gap-header">

                      <div>

                        <span className="student-skill-gap-category">

                          {skill.category ||
                            'Technical skill'}

                        </span>

                        <h3>
                          {skill.name}
                        </h3>

                      </div>

                      <span
                        className="student-skill-gap-badge"
                      >

                        {gapLabel}

                      </span>

                    </div>


                    {/* CURRENT / TARGET */}

                    <div className="student-skill-gap-levels">

                      <div>

                        <span>
                          Current
                        </span>

                        <strong>
                          {current}
                        </strong>

                      </div>


                      <ArrowRight
                        size={18}
                      />


                      <div>

                        <span>
                          Target
                        </span>

                        <strong>
                          {target}
                        </strong>

                      </div>


                      <div className="student-skill-gap-value">

                        <span>
                          Gap
                        </span>

                        <strong>
                          {gap}
                        </strong>

                      </div>

                    </div>


                    {/* PROGRESS */}

                    <div className="student-skill-gap-progress">

                      <div className="student-skill-gap-progress-label">

                        <span>
                          Target readiness
                        </span>

                        <strong>
                          {progress}%
                        </strong>

                      </div>

                      <div className="student-skill-gap-progress-track">

                        <div
                          className="student-skill-gap-progress-fill"
                          style={{
                            width:
                              `${progress}%`
                          }}
                        />

                      </div>

                    </div>


                    {/* MARKET INTELLIGENCE */}

                    <div className="student-skill-market">

                      <div>

                        <TrendingUp
                          size={15}
                        />

                        <span>
                          Market demand
                        </span>

                        <strong>
                          {Math.round(
                            demand
                          )}
                        </strong>

                      </div>


                      <div>

                        <BriefcaseBusiness
                          size={15}
                        />

                        <span>
                          Job postings
                        </span>

                        <strong>
                          {postings}
                        </strong>

                      </div>


                      <div>

                        <ArrowUpRight
                          size={15}
                        />

                        <span>
                          Openings
                        </span>

                        <strong>
                          {openings}
                        </strong>

                      </div>

                    </div>


                    {/* RECOMMENDATION */}

                    <div className="student-skill-gap-reason">

                      {gap >= 50 ? (

                        <CircleAlert size={16} />

                      ) : (

                        <Target
                          size={16}
                        />

                      )}

                      <span>

                        {demand > 0
                          ? `${skill.name} needs attention because your current level is below the target and the skill has measurable market demand.`
                          : `${skill.name} is below your target level and should be strengthened.`}

                      </span>

                    </div>

                  </article>

                );

              })}

          </div>

        )}

      </section>
      {/* =====================================
          MARKET SIGNAL
          ===================================== */}

      {highestDemandSkill && (

        <section className="student-modern-card">

          <div className="student-card-heading">

            <div className="student-card-icon">

              <TrendingUp size={18} />

            </div>

            <div>

              <h3>
                Your strongest market signal
              </h3>

              <p>
                Among your tracked skills,
                this currently has the strongest
                live demand signal.
              </p>

            </div>

          </div>


          <div className="student-dashboard-quick-links">

            <div>

              <strong>
                {highestDemandSkill.name}
              </strong>

              <span>
                Skill
              </span>

            </div>


            <div>

              <strong>

                {highestDemandSkill.marketDemand || 0}%

              </strong>

              <span>
                Market demand
              </span>

            </div>


            <div>

              <strong>

                {highestDemandSkill.postingCount || 0}

              </strong>

              <span>
                Job postings
              </span>

            </div>


            <div>

              <strong>

                {highestDemandSkill.totalOpenings || 0}

              </strong>

              <span>
                Openings
              </span>

            </div>

          </div>

        </section>

      )}


      {/* =====================================
          QUICK STATUS
          ===================================== */}

      <section className="student-modern-card">

        <div className="student-card-heading">

          <div className="student-card-icon">

            <Sparkles size={18} />

          </div>

          <div>

            <h3>
              Keep your momentum
            </h3>

            <p>
              Your profile and market intelligence
              update as your skills and industry
              demand change.
            </p>

          </div>

        </div>


        <div className="student-dashboard-quick-links">

          <div>

            <strong>
              {skills.length}
            </strong>

            <span>
              skills tracked
            </span>

          </div>


          <div>

            <strong>
              {verifiedSkills}
            </strong>

            <span>
              skills at target
            </span>

          </div>


          <div>

            <strong>
              {assessments.length}
            </strong>

            <span>
              assessments completed
            </span>

          </div>


          <div>

            <strong>
              {confidenceScore}%
            </strong>

            <span>
              current confidence
            </span>

          </div>

        </div>

      </section>

    </div>

  );

}
