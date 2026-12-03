import { useRef, useState } from 'react';
import { interviewStorage } from '../../lib/interviewStorage.js';
import {
  buildInterviewPracticeItems, interviewPracticeStorageKey,
  readInterviewPracticeProgress, saveInterviewPracticeProgress,
  recordedPracticeSkillResources
} from '../../lib/interviewPractice.js';

function ResourceLinks({ resources }) {
  return <div className="interview-practice-resources">{resources.map(resource => <a key={resource.url} href={resource.url} target="_blank" rel="noopener noreferrer">
    {resource.title}<span>{resource.provider} · opens in a new tab</span>
  </a>)}</div>;
}

function PracticeChecklist({ items, scope, storage, skillResources }) {
  const [completed, setCompleted] = useState(() => readInterviewPracticeProgress(storage, scope, items));
  const completedRef = useRef(completed);
  const [saveState, setSaveState] = useState('initial');
  const done = items.filter(item => completed.has(item.advice)).length;
  const next = items.findIndex(item => !completed.has(item.advice));
  const markPractice = (advice, checked) => {
    const changed = new Set(completedRef.current);
    if (checked) changed.add(advice); else changed.delete(advice);
    completedRef.current = changed;
    setCompleted(changed);
    setSaveState(saveInterviewPracticeProgress(storage, scope, changed, items) ? 'saved' : 'unavailable');
  };

  if (!items.length) return <div className="interview-practice-empty">
    <p>No practice recommendations were recorded for this interview. Review your confirmed answer feedback and choose an area to practise.</p>
    {skillResources.length > 0 && <><h4>Resources for your recorded skill gaps</h4><ResourceLinks resources={skillResources} /></>}
    <a href="/student/learn">Open your learning roadmap</a>
  </div>;

  return <section className="interview-practice-plan" aria-label="Interview practice checklist">
    <div className="interview-practice-summary"><strong>{done} of {items.length} practice activities marked done</strong><span>{next === -1 ? 'Review your feedback and practise again when ready.' : `Next focus: activity ${next + 1}`}</span></div>
    <ol className="interview-practice-list">{items.map((item, index) => <li key={item.advice} className={`interview-practice-card${completed.has(item.advice) ? ' is-complete' : ''}`}>
      <span className="interview-practice-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
      <div className="interview-practice-copy">
        {index === next && <span className="interview-practice-priority">Start here</span>}
        <p>{item.advice}</p>
        <ResourceLinks resources={item.resources} />
        <label className="interview-practice-check"><input type="checkbox" checked={completed.has(item.advice)} onChange={event => markPractice(item.advice, event.target.checked)} />I practised this activity</label>
      </div>
    </li>)}</ol>
    <p className="interview-practice-note" role="status">{saveState === 'unavailable' ? 'Your checklist is updated for this visit only; browser storage is unavailable. ' : saveState === 'saved' ? 'Checklist saved in this browser for this interview. ' : 'Checklist activity stays in this browser for this interview. '}These marks track your practice activity; they do not change your skills, evidence or readiness score.</p>
    {skillResources.length > 0 && <div className="interview-practice-related"><h4>Resources for your recorded skill gaps</h4><ResourceLinks resources={skillResources} /></div>}
  </section>;
}

export default function InterviewPracticePlan({ recommendations, skills, sessionId, userId, storage = interviewStorage.local }) {
  const items = buildInterviewPracticeItems(recommendations, skills);
  const scope = interviewPracticeStorageKey(sessionId, userId);
  // Re-read saved activity when either the interview/account or actual advice
  // changes. Only unchanged recommendation text can retain a checked mark.
  const identity = `${scope || 'unsaved'}:${JSON.stringify(items.map(item => item.advice))}`;
  return <PracticeChecklist key={identity} items={items} scope={scope} storage={storage} skillResources={recordedPracticeSkillResources(skills)} />;
}
