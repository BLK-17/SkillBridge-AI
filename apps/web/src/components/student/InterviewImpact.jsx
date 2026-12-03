import { formatEvidenceConfidence, formatImpactValue } from '../../lib/outputClarity';

export default function InterviewImpact({ results }) {
  if (results?.impactAvailable === false) return <p role="status" className="text-sm text-slate-600">Your interview feedback is saved. Skill and job impact could not be calculated right now; no impact values are available.</p>;
  return <>
    {results?.skillImpact?.length ? results.skillImpact.map(impact => (
      <div key={impact.skillName} className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm">
        <div className="font-bold text-slate-900">{impact.skillName}</div>
        <div className="mt-1 text-slate-700">Interview signal: Weak</div>
        <div className="mt-1 text-slate-600">Evidence confidence: {formatEvidenceConfidence(impact.evidence?.before?.confidence)} → {formatEvidenceConfidence(impact.evidence?.after?.confidence)}</div>
        <div className="mt-1 text-slate-600">Recorded gap to target: {formatImpactValue(impact.gap?.after?.gap ?? impact.gap?.before?.gap, ' points')}</div>
      </div>
    )) : <p className="text-sm text-slate-600">{Array.isArray(results?.skillImpact) ? 'No supported skill weakness was identified in this interview.' : 'Skill impact was not recorded for this saved interview.'}</p>}
    {results?.jobImpact && <div className="mt-4 border-t border-slate-100 pt-4 text-sm text-slate-700"><div className="font-semibold">Job impact</div><div>Match score: {formatImpactValue(results.jobImpact.before?.matchScore)} → {formatImpactValue(results.jobImpact.after?.matchScore)}</div><div>{results.skillImpact?.[0]?.job?.after?.status === 'weak' ? 'Current blocker' : results.jobImpact.after ? 'Updated from stored interview evidence' : 'Job impact is not available for this interview.'}</div></div>}
  </>;
}
