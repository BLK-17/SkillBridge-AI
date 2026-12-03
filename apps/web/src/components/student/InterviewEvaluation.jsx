const labels = { technicalCorrectness: 'Technical correctness', relevance: 'Relevance & completeness', reasoning: 'Logical reasoning', explanationQuality: 'Explanation quality', communicationClarity: 'Communication clarity', examplesAndEvidence: 'Examples & evidence' };

export default function InterviewEvaluation({ evaluation, question, answer, title = 'Your answer feedback' }) {
  if (!evaluation) return null;
  return <section className="interview-evaluation" aria-label={title}>
    <header><div><p>{evaluation.source === 'ai' ? 'AI ESTIMATE' : evaluation.source === 'fallback' ? 'GUIDED HEURISTIC FEEDBACK' : 'SAVED FEEDBACK'}</p><h3>{title}</h3></div><strong>{evaluation.score ?? '—'}<small>/100</small></strong></header>
    {question && <p className="evaluation-question"><b>Question:</b> {question}</p>}
    {answer && <details><summary>Your confirmed answer</summary><p className="whitespace-pre-wrap">{answer}</p></details>}
    <p>{evaluation.scoreExplanation}</p>
    <dl>{Object.entries(evaluation.criteria || {}).map(([key, item]) => <div key={key}><dt>{labels[key] || key} <b>{item.score == null ? 'Not assessed' : `${item.score}/100`}</b></dt><dd>{item.explanation}</dd></div>)}</dl>
    <div className="evaluation-columns"><div><h4>Strengths</h4><ul>{(evaluation.strengths || []).map((text, i) => <li key={i}>{text}</li>)}</ul>{!evaluation.strengths?.length && <p>No supported strengths identified yet.</p>}</div><div><h4>Missing concepts / improvements</h4><ul>{(evaluation.missingConcepts || []).map((text, i) => <li key={i}>{text}</li>)}</ul></div></div>
    {evaluation.suggestedAnswer && <details><summary>Better answer / suggested structure</summary><p className="whitespace-pre-wrap">{evaluation.suggestedAnswer}</p></details>}
    <h4>Next practice</h4><ul>{(evaluation.improvementAdvice || []).map((text, i) => <li key={i}>{text}</li>)}</ul>
    <small>{evaluation.disclaimer || 'Practice estimates, not guarantees of interview success or a hiring decision.'}</small>
  </section>;
}
