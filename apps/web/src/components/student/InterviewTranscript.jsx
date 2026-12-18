import { useEffect, useRef, useState } from 'react';
import { Copy, FileText } from 'lucide-react';
import { copyInterviewTranscript, formatInterviewTranscript, interviewTranscriptEntries } from '../../lib/interviewReport';

export default function InterviewTranscript({ entries, responses, title = 'Full interview transcript' }) {
  const transcript = interviewTranscriptEntries({ entries, responses });
  const formatted = formatInterviewTranscript({ entries, responses });
  const [notice, setNotice] = useState('');
  const [copying, setCopying] = useState(false);
  const lifetimeRef = useRef({ active: true });
  useEffect(() => {
    const lifetime = { active: true };
    lifetimeRef.current = lifetime;
    setNotice(''); setCopying(false);
    return () => { lifetime.active = false; };
  }, [formatted]);
  const copy = async () => {
    const lifetime = lifetimeRef.current;
    setCopying(true); setNotice('');
    try {
      await copyInterviewTranscript({ entries, responses });
      if (lifetime.active) setNotice('Full transcript copied.');
    } catch (error) {
      if (lifetime.active) setNotice(error.message);
    } finally { if (lifetime.active) setCopying(false); }
  };
  return <section className="interview-transcript" aria-label={title}>
    <div className="interview-output-actions">
      <div><h3 className="font-bold flex items-center gap-2"><FileText size={17} />{title}</h3><p className="text-xs text-slate-500">{transcript.filter(entry => entry.speaker === 'student').length} confirmed answers · Drafts and recordings are excluded.</p></div>
      <button type="button" onClick={copy} disabled={!transcript.length || copying} className="voice-control"><Copy size={15} />{copying ? 'Copying…' : 'Copy full transcript'}</button>
    </div>
    {notice && <p role="status" className="mt-2 text-sm text-slate-600">{notice}</p>}
    <details className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
      <summary className="cursor-pointer font-semibold text-slate-700">View all {transcript.length} transcript entries</summary>
      {transcript.length ? <ol className="interview-transcript-entries mt-4 max-h-96 space-y-4 overflow-y-auto" tabIndex={0} aria-label="All confirmed interview text">{transcript.map((entry, index) => <li key={`${entry.speaker}-${index}`} className="border-l-2 border-teal-200 pl-3"><p className="text-xs font-bold uppercase tracking-wide text-slate-500">{entry.speaker === 'interviewer' ? `Question ${entry.questionNumber}` : `Your confirmed answer ${entry.questionNumber}`}</p><p className="mt-1 whitespace-pre-wrap break-words text-slate-800">{entry.text}</p></li>)}</ol> : <p className="mt-3 text-slate-600">Your confirmed answers will appear here after submission.</p>}
    </details>
  </section>;
}
