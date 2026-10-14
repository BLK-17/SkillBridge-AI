import { useState } from 'react';
import { api } from '../../lib/api';

/**
 * SmartInterviewKit — AI-powered interview preparation from resume
 * Pattern: QuizHub ResumeInterview.js → adapted for SkillBridge Student
 *
 * Upload resume PDF → AI generates candidate profile + 20 interview
 * questions across 6 categories (technical, coding, SQL, project-based,
 * behavioral, scenario).
 */

const TABS = [
  { key: 'technical', label: '💻 Technical', icon: '💻' },
  { key: 'coding', label: '🧑‍💻 Coding', icon: '🧑‍💻' },
  { key: 'sql', label: '🗃️ SQL', icon: '🗃️' },
  { key: 'projectBased', label: '📁 Project', icon: '📁' },
  { key: 'behavioral', label: '🤝 Behavioral', icon: '🤝' },
  { key: 'scenario', label: '🔧 Scenario', icon: '🔧' },
];

function DiffBadge({ difficulty }) {
  if (!difficulty) return null;
  const d = difficulty.toLowerCase();
  const colors = {
    easy: { bg: '#ecfdf5', color: '#059669', border: '#a7f3d0' },
    medium: { bg: '#fffbeb', color: '#d97706', border: '#fde68a' },
    hard: { bg: '#fef2f2', color: '#dc2626', border: '#fecaca' },
  };
  const c = colors[d] || colors.medium;
  return (
    <span style={{
      padding: '2px 8px', borderRadius: '4px', fontSize: '10px', fontWeight: 700,
      textTransform: 'uppercase', background: c.bg, color: c.color, border: `1px solid ${c.border}`,
    }}>
      {difficulty}
    </span>
  );
}

function TypeBadge({ type }) {
  if (!type) return null;
  const styles = {
    positive: { bg: '#f0fdf4', color: '#16a34a', label: '✓ Positive' },
    negative: { bg: '#fef2f2', color: '#dc2626', label: '✗ Negative' },
    edge_case: { bg: '#fefce8', color: '#ca8a04', label: '⚡ Edge Case' },
  };
  const s = styles[type] || null;
  if (!s) return null;
  return (
    <span style={{
      padding: '2px 6px', borderRadius: '4px', fontSize: '10px', fontWeight: 600,
      background: s.bg, color: s.color,
    }}>
      {s.label}
    </span>
  );
}

export default function SmartInterviewKit() {
  const [file, setFile] = useState(null);
  const [includeJd, setIncludeJd] = useState(false);
  const [jd, setJd] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [activeTab, setActiveTab] = useState('technical');

  const handleGenerate = async () => {
    if (loading) return;
    if (!file) { setError('Please select a resume PDF file.'); return; }
    if (!file.name.toLowerCase().endsWith('.pdf') || file.size > 10 * 1024 * 1024) { setError('Choose a PDF no larger than 10 MB.'); return; }
    if (includeJd && jd.trim().length < 20) { setError('Add a job description of at least 20 characters or turn off the option.'); return; }
    setLoading(true);
    setError('');
    setResult(null);

    try {
      const formData = new FormData();
      formData.append('file', file);
      if (includeJd && jd.trim()) formData.append('jobDescription', jd.trim());

      const data = await api('/ai/interview-kit', {
        method: 'POST',
        body: formData,
        headers: {}, // Let browser set Content-Type for FormData
      });

      if (data.error) {
        setError(data.error);
      } else {
        setResult(data);
      }
    } catch (err) {
      setError(err.message || 'Interview kit generation failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const getQuestions = (tab) => result?.questions?.[tab] || [];
  const totalQuestions = result?.totalQuestions || 0;

  return (
    <div style={{ maxWidth: '900px', margin: '0 auto' }}>

      {/* Header */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '24px',
      }}>
        <span style={{ fontSize: '32px' }}>🎯</span>
        <div>
          <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 700, color: 'var(--sb-ink, #142534)' }}>
            Smart Interview Kit
          </h2>
          <p style={{ margin: '4px 0 0', fontSize: '13px', color: 'var(--sb-muted, #64748b)' }}>
            Upload your resume and get AI-generated interview questions tailored to your skills and experience
          </p>
        </div>
      </div>

      {/* Upload Card */}
      <div style={{
        background: 'var(--sb-surface, #fff)', borderRadius: '12px',
        border: '1px solid var(--sb-border, #e2e8f0)', padding: '24px', marginBottom: '24px',
      }}>
        {/* File Input */}
        <div style={{ marginBottom: '16px' }}>
          <label style={{
            display: 'block', fontSize: '11px', fontWeight: 700, textTransform: 'uppercase',
            letterSpacing: '0.04em', color: 'var(--sb-muted, #64748b)', marginBottom: '6px',
          }}>
            Upload Resume (PDF)
          </label>
          <div style={{
            position: 'relative', border: '2px dashed var(--sb-border, #d1d5db)',
            borderRadius: '8px', padding: '16px', textAlign: 'center', cursor: 'pointer',
            background: file ? '#f0fdf4' : 'var(--sb-bg, #f8fafc)',
            transition: 'all 0.2s',
          }}>
            <input
              type="file"
              accept=".pdf"
              aria-label="Resume PDF for interview preparation"
              disabled={loading}
              onChange={e => { setFile(e.target.files[0] || null); setResult(null); setError(''); }}
              style={{
                position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer',
              }}
            />
            <span style={{ fontSize: '13px', color: file ? '#16a34a' : '#94a3b8' }}>
              {file ? `📎 ${file.name}` : '📄 Drop your resume PDF here or click to browse'}
            </span>
          </div>
        </div>

        {/* JD Toggle */}
        <div style={{ marginBottom: '12px' }}>
          <label style={{
            display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px',
          }}>
            <input
              type="checkbox"
              checked={includeJd}
              disabled={loading}
              onChange={e => { setIncludeJd(e.target.checked); setResult(null); }}
              style={{ accentColor: 'var(--sb-accent, #0ea5e9)' }}
            />
            <span>Include Job Description for targeted questions</span>
            <span style={{ fontSize: '11px', color: '#94a3b8' }}>(Optional)</span>
          </label>
        </div>

        {/* JD Textarea */}
        {includeJd && (
          <div style={{ marginBottom: '16px' }}>
            <textarea
              rows={4}
              placeholder="Paste the job description here..."
              value={jd}
              disabled={loading}
              aria-label="Target job description"
              onChange={e => { setJd(e.target.value); setResult(null); }}
              style={{
                width: '100%', padding: '10px', borderRadius: '8px',
                border: '1px solid var(--sb-border, #d1d5db)',
                fontSize: '13px', fontFamily: 'inherit', resize: 'vertical',
                background: 'var(--sb-bg, #f8fafc)',
              }}
            />
          </div>
        )}

        {/* Generate Button */}
        <button
          onClick={handleGenerate}
          disabled={loading || !file}
          style={{
            width: '100%', padding: '12px', borderRadius: '8px', border: 'none',
            background: loading || !file ? '#94a3b8' : 'linear-gradient(135deg, #0ea5e9, #6366f1)',
            color: '#fff', fontWeight: 700, fontSize: '14px', cursor: loading || !file ? 'not-allowed' : 'pointer',
            transition: 'all 0.2s',
          }}
        >
          {loading
            ? (includeJd && jd.trim()
              ? '🔄 Analyzing resume + JD... (30-60 seconds)'
              : '🔄 Analyzing resume... (30-60 seconds)')
            : '🎯 Generate Interview Kit'}
        </button>

        {error && (
          <p style={{ marginTop: '12px', color: '#dc2626', fontSize: '13px', textAlign: 'center' }}>
            ❌ {error}
          </p>
        )}
      </div>

      {/* Results */}
      {result && result.profile && (
        <>
          <div role="status" style={{padding:16,background:'#eff6ed',borderRadius:12,marginBottom:16,lineHeight:1.7}}>
            <strong>{result.generationSource === 'fallback' ? 'Guided question bank · general practice' : 'AI-generated preparation · review before use'}</strong>
            <p>{result.totalQuestions} questions. Resume keywords are claims to explore, not verified skills. Suggested answers are discussion guides; use your own experience.</p>
          </div>
          {/* Profile Card */}
          <div style={{
            background: 'var(--sb-surface, #fff)', borderRadius: '12px',
            border: '1px solid var(--sb-border, #e2e8f0)', padding: '24px', marginBottom: '24px',
          }}>
            <h3 style={{ margin: '0 0 16px', fontSize: '16px', fontWeight: 700 }}>
              👤 Candidate Profile
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <ProfileItem label="Name" value={result.profile.name} />
              <ProfileItem label="Experience" value={result.profile.experience} />
              {result.profile.level && <ProfileItem label="Level" value={result.profile.level} />}
              <div style={{ gridColumn: '1 / -1' }}>
                <ProfileItem label="Summary" value={result.profile.summary} />
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                  Skills Detected
                </span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px' }}>
                  {(result.profile.skills || []).map((s, i) => (
                    <span key={i} style={{
                      padding: '3px 10px', borderRadius: '12px', fontSize: '12px', fontWeight: 600,
                      background: '#eff6ff', color: '#2563eb', border: '1px solid #bfdbfe',
                    }}>{s}</span>
                  ))}
                </div>
              </div>
              {result.profile.strengths?.length > 0 && (
                <div style={{ gridColumn: '1 / -1' }}>
                  <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                    Strengths
                  </span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px' }}>
                    {result.profile.strengths.map((s, i) => (
                      <span key={i} style={{
                        padding: '3px 10px', borderRadius: '12px', fontSize: '12px', fontWeight: 600,
                        background: '#f0fdf4', color: '#16a34a', border: '1px solid #bbf7d0',
                      }}>✓ {s}</span>
                    ))}
                  </div>
                </div>
              )}
              {result.profile.gaps?.length > 0 && (
                <div style={{ gridColumn: '1 / -1' }}>
                  <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                    Areas to Probe
                  </span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px' }}>
                    {result.profile.gaps.map((s, i) => (
                      <span key={i} style={{
                        padding: '3px 10px', borderRadius: '12px', fontSize: '12px', fontWeight: 600,
                        background: '#fff7ed', color: '#ea580c', border: '1px solid #fed7aa',
                      }}>⚠ {s}</span>
                    ))}
                  </div>
                </div>
              )}
              {result.hasJdMatch && result.profile.jdMatch?.matched?.length > 0 && (
                <div style={{ gridColumn: '1 / -1' }}>
                  <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                    JD Match — Skills Found ✅
                  </span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px' }}>
                    {result.profile.jdMatch.matched.map((s, i) => (
                      <span key={i} style={{
                        padding: '3px 10px', borderRadius: '12px', fontSize: '12px', fontWeight: 600,
                        background: '#f0fdf4', color: '#16a34a', border: '1px solid #bbf7d0',
                      }}>{s}</span>
                    ))}
                  </div>
                </div>
              )}
              {result.hasJdMatch && result.profile.jdMatch?.missing?.length > 0 && (
                <div style={{ gridColumn: '1 / -1' }}>
                  <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                    JD Match — Missing ❌
                  </span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px' }}>
                    {result.profile.jdMatch.missing.map((s, i) => (
                      <span key={i} style={{
                        padding: '3px 10px', borderRadius: '12px', fontSize: '12px', fontWeight: 600,
                        background: '#fef2f2', color: '#dc2626', border: '1px solid #fecaca',
                      }}>{s}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Questions Card */}
          <div style={{
            background: 'var(--sb-surface, #fff)', borderRadius: '12px',
            border: '1px solid var(--sb-border, #e2e8f0)', padding: '24px',
          }}>
            <h3 style={{ margin: '0 0 16px', fontSize: '16px', fontWeight: 700 }}>
              📋 Interview Questions ({totalQuestions})
            </h3>

            {/* Tabs */}
            <div style={{
              display: 'flex', gap: '4px', overflowX: 'auto', paddingBottom: '12px',
              borderBottom: '1px solid var(--sb-border, #e2e8f0)', marginBottom: '16px',
            }}>
              {TABS.map(tab => {
                const count = getQuestions(tab.key).length;
                const isActive = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    onClick={() => setActiveTab(tab.key)}
                    style={{
                      padding: '8px 14px', borderRadius: '8px', border: 'none',
                      background: isActive ? '#0ea5e9' : 'transparent',
                      color: isActive ? '#fff' : '#64748b',
                      fontWeight: isActive ? 700 : 500, fontSize: '12px',
                      cursor: 'pointer', whiteSpace: 'nowrap', transition: 'all 0.2s',
                    }}
                  >
                    {tab.label} {count > 0 && <span style={{
                      marginLeft: '4px', padding: '1px 6px', borderRadius: '8px',
                      background: isActive ? 'rgba(255,255,255,0.25)' : '#f1f5f9',
                      fontSize: '10px', fontWeight: 700,
                    }}>{count}</span>}
                  </button>
                );
              })}
            </div>

            {/* Question List */}
            <div>
              {getQuestions(activeTab).map((q, i) => (
                <div key={i} style={{
                  padding: '16px', borderRadius: '8px', marginBottom: '12px',
                  border: '1px solid var(--sb-border, #e2e8f0)',
                  background: 'var(--sb-bg, #f8fafc)',
                }}>
                  {/* Question Header */}
                  <div style={{
                    display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px',
                    flexWrap: 'wrap',
                  }}>
                    <span style={{
                      display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                      width: '28px', height: '28px', borderRadius: '50%',
                      background: '#0ea5e9', color: '#fff', fontSize: '12px', fontWeight: 700,
                    }}>
                      {i + 1}
                    </span>
                    <DiffBadge difficulty={q.difficulty} />
                    {q.area && <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '4px', background: '#f1f5f9', color: '#475569' }}>{q.area}</span>}
                    {q.skill && <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '4px', background: '#eff6ff', color: '#2563eb' }}>{q.skill}</span>}
                    {q.language && <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '4px', background: '#faf5ff', color: '#7c3aed' }}>{q.language}</span>}
                    {q.concepts && <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '4px', background: '#fefce8', color: '#a16207' }}>{q.concepts}</span>}
                    {q.context && <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '4px', background: '#f0fdf4', color: '#16a34a' }}>📁 {q.context}</span>}
                    {q.evaluates && <span style={{ fontSize: '11px', padding: '2px 8px', borderRadius: '4px', background: '#fdf2f8', color: '#be185d' }}>🎯 {q.evaluates}</span>}
                    <TypeBadge type={q.type} />
                  </div>

                  {/* Question Text */}
                  <p style={{ margin: '0 0 8px', fontSize: '14px', lineHeight: 1.6, color: 'var(--sb-ink, #142534)' }}>
                    {q.question}
                  </p>

                  {/* Answer (collapsible) */}
                  {q.answer && (
                    <details style={{ marginTop: '8px' }}>
                      <summary style={{
                        cursor: 'pointer', fontSize: '12px', fontWeight: 600, color: '#0ea5e9',
                        userSelect: 'none',
                      }}>
                        💡 Show Answer
                      </summary>
                      <div style={{
                        marginTop: '8px', padding: '12px', borderRadius: '6px',
                        background: '#fff', border: '1px solid #e2e8f0', fontSize: '13px',
                        lineHeight: 1.6, color: '#334155',
                        ...(activeTab === 'coding' || activeTab === 'sql'
                          ? { fontFamily: 'var(--font-mono, monospace)', whiteSpace: 'pre-wrap' }
                          : {}),
                      }}>
                        {q.answer}
                      </div>
                    </details>
                  )}
                </div>
              ))}

              {getQuestions(activeTab).length === 0 && (
                <p style={{ textAlign: 'center', color: '#94a3b8', fontSize: '13px', padding: '24px' }}>
                  No questions generated for this category.
                </p>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function ProfileItem({ label, value }) {
  if (!value) return null;
  return (
    <div>
      <span style={{ fontSize: '11px', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
        {label}
      </span>
      <p style={{ margin: '4px 0 0', fontSize: '14px', color: 'var(--sb-ink, #142534)' }}>{value}</p>
    </div>
  );
}
