import { useState } from 'react';
import { Download } from 'lucide-react';
import { downloadInterviewReport } from '../../lib/interviewReport';

export default function InterviewReportActions({ report, responses, metadata }) {
  const [notice, setNotice] = useState('');
  const download = () => {
    try {
      downloadInterviewReport({ report, responses, metadata });
      setNotice('Report download requested. Open the HTML file to read it or use Print to save as PDF.');
    } catch { setNotice('The report could not be downloaded. Please try again in a browser that supports file downloads.'); }
  };
  return <section className="interview-output-actions" aria-label="Saved report download">
    <div><p className="font-semibold text-slate-800">Keep your interview feedback</p><p className="text-sm text-slate-500">Includes confirmed answers, recorded rubric and feedback source. No audio or video.</p>{notice && <p role="status" className="mt-2 text-sm text-slate-600">{notice}</p>}</div>
    <button type="button" disabled={!report} onClick={download} className="voice-control"><Download size={16} />Download report</button>
  </section>;
}
