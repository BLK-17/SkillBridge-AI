import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { getCurrentUser } from '../lib/api';

/**
 * KeyboardShortcuts — Global keyboard navigation
 * Pattern: QuizHub KeyboardShortcuts.js → adapted for SkillBridge roles
 *
 * Shortcuts:
 *   ? → Toggle help overlay
 *   G + key → Navigate to section (role-specific)
 *   Escape → Close overlay / modals
 */

const STUDENT_SHORTCUTS = [
  { keys: 'G D', label: 'Dashboard', path: '/student/dashboard' },
  { keys: 'G P', label: 'Career Profile', path: '/student/profile' },
  { keys: 'G S', label: 'My Skills', path: '/student/skills' },
  { keys: 'G R', label: 'Learning Roadmap', path: '/student/learn' },
  { keys: 'G A', label: 'Assessments', path: '/student/assessments' },
  { keys: 'G V', label: 'Resume Analyzer', path: '/student/resume' },
  { keys: 'G M', label: 'AI Career Mentor', path: '/student/mentor' },
];

const COLLEGE_SHORTCUTS = [
  { keys: 'G D', label: 'Dashboard', path: '/college/dashboard' },
  { keys: 'G C', label: 'Curriculum Alignment', path: '/college/curriculum' },
  { keys: 'G W', label: 'What-If Simulator', path: '/college/whatif' },
  { keys: 'G H', label: 'District Heatmap', path: '/college/heatmap' },
  { keys: 'G E', label: 'Early Warning System', path: '/college/early-warning' },
  { keys: 'G T', label: 'Talent Pipeline', path: '/college/talent' },
  { keys: 'G A', label: 'Curriculum Actions', path: '/college/curriculum-actions' },
];

const INDUSTRY_SHORTCUTS = [
  { keys: 'G D', label: 'Overview', path: '/industry/talent' },
  { keys: 'G J', label: 'Job Postings', path: '/industry/jobs' },
  { keys: 'G S', label: 'Skill Demand', path: '/industry/demand' },
  { keys: 'G T', label: 'Verified Talent', path: '/industry/search' },
  { keys: 'G F', label: 'Employer Feedback', path: '/industry/feedback' },
  { keys: 'G H', label: 'Hiring Map', path: '/industry/hiring-map' },
  { keys: 'G A', label: 'AI Copilot', path: '/industry/assist' },
];

function getShortcutsForRole(role) {
  switch (role) {
    case 'student': return STUDENT_SHORTCUTS;
    case 'college': return COLLEGE_SHORTCUTS;
    case 'industry': return INDUSTRY_SHORTCUTS;
    default: return [];
  }
}

export default function KeyboardShortcuts() {
  const [showHelp, setShowHelp] = useState(false);
  const [pendingG, setPendingG] = useState(false);
  const navigate = useNavigate();
  const user = getCurrentUser();
  const shortcuts = getShortcutsForRole(user?.role);

  const handleKeyDown = useCallback((e) => {
    // Skip when typing in inputs
    const tag = e.target?.tagName?.toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) {
      return;
    }

    // ? → Toggle help
    if (e.key === '?' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      setShowHelp(prev => !prev);
      return;
    }

    // Escape → Close help
    if (e.key === 'Escape') {
      setShowHelp(false);
      setPendingG(false);
      return;
    }

    // G-key sequence: first press G, then press letter
    if (!e.ctrlKey && !e.metaKey && !e.altKey) {
      if (e.key === 'g' || e.key === 'G') {
        if (!pendingG) {
          setPendingG(true);
          // Auto-cancel after 1.5s
          setTimeout(() => setPendingG(false), 1500);
          return;
        }
      }

      if (pendingG) {
        const secondKey = e.key.toUpperCase();
        const combo = `G ${secondKey}`;
        const match = shortcuts.find(s => s.keys === combo);
        if (match) {
          e.preventDefault();
          navigate(match.path);
          setShowHelp(false);
        }
        setPendingG(false);
      }
    }
  }, [pendingG, shortcuts, navigate]);

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  if (!showHelp) return null;

  const roleLabel = user?.role === 'college' ? '🏫 College' :
                    user?.role === 'industry' ? '🏢 Industry' :
                    '🎓 Student';

  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 9999,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(4px)',
      }}
      onClick={() => setShowHelp(false)}
    >
      <div
        style={{
          background: 'var(--sb-surface, #fff)', borderRadius: '16px',
          padding: '32px', maxWidth: '480px', width: '90%',
          boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
          color: 'var(--sb-ink, #142534)',
        }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
          <h2 style={{ margin: 0, fontSize: '18px', fontWeight: 700 }}>⌨️ Keyboard Shortcuts</h2>
          <button
            onClick={() => setShowHelp(false)}
            style={{
              background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer',
              color: 'var(--sb-muted, #64748b)', padding: '4px',
            }}
          >✕</button>
        </div>

        <div style={{ marginBottom: '16px' }}>
          <div style={{
            fontSize: '11px', fontWeight: 700, textTransform: 'uppercase',
            letterSpacing: '0.08em', color: 'var(--sb-muted, #64748b)', marginBottom: '8px',
          }}>
            Global
          </div>
          <ShortcutRow keys="?" label="Toggle this help panel" />
          <ShortcutRow keys="Esc" label="Close panels / modals" />
        </div>

        <div>
          <div style={{
            fontSize: '11px', fontWeight: 700, textTransform: 'uppercase',
            letterSpacing: '0.08em', color: 'var(--sb-muted, #64748b)', marginBottom: '8px',
          }}>
            {roleLabel} Navigation
          </div>
          {shortcuts.map(s => (
            <ShortcutRow key={s.keys} keys={s.keys} label={s.label} />
          ))}
        </div>

        <div style={{
          marginTop: '16px', padding: '10px 12px', borderRadius: '8px',
          background: 'var(--sb-bg, #f1f5f9)', fontSize: '12px',
          color: 'var(--sb-muted, #64748b)',
        }}>
          Press <Kbd>G</Kbd> then a letter key within 1.5s to navigate.
        </div>
      </div>
    </div>
  );
}

function ShortcutRow({ keys, label }) {
  const parts = keys.split(' ');
  return (
    <div style={{
      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
      padding: '6px 0', borderBottom: '1px solid var(--sb-border, #e2e8f0)',
    }}>
      <span style={{ fontSize: '13px' }}>{label}</span>
      <span>
        {parts.map((k, i) => (
          <span key={i}>
            {i > 0 && <span style={{ margin: '0 4px', fontSize: '10px', color: '#94a3b8' }}>then</span>}
            <Kbd>{k}</Kbd>
          </span>
        ))}
      </span>
    </div>
  );
}

function Kbd({ children }) {
  return (
    <kbd style={{
      display: 'inline-block', padding: '2px 7px', fontSize: '11px', fontWeight: 600,
      fontFamily: 'var(--font-mono, monospace)',
      background: 'var(--sb-bg, #f1f5f9)', border: '1px solid var(--sb-border, #d1d5db)',
      borderRadius: '4px', boxShadow: '0 1px 2px rgba(0,0,0,0.06)',
      color: 'var(--sb-ink, #142534)',
    }}>
      {children}
    </kbd>
  );
}
