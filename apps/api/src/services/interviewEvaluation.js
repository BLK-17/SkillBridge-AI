const clean = (value, limit = 1500) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const list = value => Array.isArray(value) ? value.filter(v => typeof v === 'string').map(v => clean(v, 700)).filter(Boolean).slice(0, 8) : [];
const stopWords = new Set('the a an is are and or to of in for with how would you your what explain describe me about this that do did can could please when where why which from have has it as on'.split(' '));
const words = text => String(text || '').toLowerCase().match(/[a-z0-9]+/g) || [];
const domains = [
  ['auth', /auth|jwt|password|secur|token/, /auth|jwt|password|secur|token|hash|permission|encrypt|session/],
  ['database', /databas|sql|transaction|postgres/, /databas|sql|transaction|index|query|pool|rollback|commit|lock|acid|mvcc/],
  ['debug', /debug|slow|500|incident|investigat|error/, /debug|log|metric|trac|reproduc|error|latency|profile|monitor|test|root cause/],
  ['frontend', /react|frontend|interface|ui\b|user experience/, /react|render|component|state|accessib|user|browser|profile|latency|test|measure/],
  ['behavioral', /conflict|team|pressure|prioriti|collaborat|hr\b/, /team|conflict|listen|discuss|deadline|prioriti|collaborat|result|stakeholder/],
  ['project', /project|recent work|contribution|personally|built/, /project|built|implement|develop|design|own|result|learn|work|test/]
];

export function evaluateInterviewAnswer({ question, answer, category = '', aiEvaluation, source = 'fallback' }) {
  const text = clean(answer, 12000), tokens = words(text), q = String(question || '').toLowerCase();
  const introduction = /introduce|yourself|your background/.test(q);
  const expected = domains.filter(([, pattern]) => pattern.test(q + ' ' + category));
  const questionTerms = words(q).filter(w => w.length > 3 && !stopWords.has(w));
  const overlap = questionTerms.some(term => text.toLowerCase().includes(term));
  const relevant = introduction ? /\bi\b|\bmy\b|student|experience|learn|work|project/i.test(text)
    : expected.length ? expected.some(([, , pattern]) => pattern.test(text.toLowerCase())) : overlap;
  const varied = new Set(tokens).size / Math.max(1, tokens.length);
  const reasoning = /because|therefore|since|trade.?off|instead|risk|why|so that/i.test(text);
  const evidence = /for example|i (?:built|implemented|measured|tested|worked)|result|\b\d+(?:\.\d+)?(?:%| ms| users| seconds)/i.test(text);
  const complete = tokens.length >= 35;
  let cap = !text ? 0 : tokens.length < 4 ? 5 : !relevant ? 20 : varied < 0.25 ? 20 : tokens.length < 12 ? 40 : 100;
  const fallbackScore = !text ? 0 : Math.min(65, (relevant ? 25 : 0) + (reasoning ? 15 : 0) + (evidence ? 15 : 0) + (complete ? 10 : Math.min(10, tokens.length / 4)));
  const aiScore = Number(aiEvaluation?.score);
  const score = Math.round(Math.max(0, Math.min(cap, source === 'ai' && Number.isFinite(aiScore) ? aiScore : fallbackScore)));
  const reasons = [];
  if (!relevant) reasons.push('The response does not address the question. Answer the requested topic before adding background.');
  if (!reasoning) reasons.push('Explain why you chose your approach and one trade-off.');
  if (!evidence) reasons.push('Add a concrete example, your contribution and an observed result.');
  if (!complete) reasons.push('Develop the answer with the main steps and a way to validate the outcome.');
  const guarded = cap < 100;
  const explanation = guarded ? (tokens.length < 4 ? 'Too little substantive content to assess; a high score is not supported.' : reasons[0] || 'Repeated terms do not establish understanding.')
    : clean(aiEvaluation?.feedback) || 'Heuristic practice signal based on relevance, reasoning and evidence; technical correctness was not independently assessed.';
  const evaluation = { score, source, rubricVersion: 1, scoreExplanation: explanation,
    criteria: {
      technicalCorrectness: { score: null, explanation: 'Not independently assessed by the local heuristic; requires domain review.' },
      relevance: { score: relevant ? 80 : 0, explanation: relevant ? 'Addresses a requested topic; this does not prove correctness.' : 'No clear connection to the question was found.' },
      reasoning: { score: reasoning ? 70 : 20, explanation: reasoning ? 'An explicit rationale or trade-off is present.' : 'Add a rationale and trade-off.' },
      explanationQuality: { score: complete ? 70 : 25, explanation: complete ? 'Enough detail for a practice discussion.' : 'More substantive detail is needed.' },
      communicationClarity: { score: varied >= 0.25 && tokens.length >= 4 ? 65 : 10, explanation: 'Text-structure signal only; accent, fluency and personality are not scored.' },
      examplesAndEvidence: { score: evidence ? 70 : 15, explanation: evidence ? 'An example or result is described; its truth is not verified.' : 'Add your own example and outcome.' }
    },
    strengths: guarded ? [] : list(aiEvaluation?.strengths).length ? list(aiEvaluation.strengths) : [relevant && 'Addresses the question', reasoning && 'Includes a reason or trade-off', evidence && 'Includes an example or outcome'].filter(Boolean),
    missingConcepts: [...new Set([...reasons, ...list(aiEvaluation?.missingConcepts)])].slice(0, 8),
    suggestedAnswer: clean(aiEvaluation?.suggestedAnswer, 3000) || `Suggested structure (not a verified model answer): address "${clean(question, 400)}", explain your approach and why, describe one example and result, then discuss a limitation and validation.`,
    improvementAdvice: [...new Set([...reasons, ...list(aiEvaluation?.improvementAdvice)])].slice(0, 8),
    disclaimer: 'Practice scores are estimates, not hiring decisions or guarantees of interview success.' };
  if (source === 'ai' && !guarded && aiEvaluation?.criteria && typeof aiEvaluation.criteria === 'object') {
    for (const key of Object.keys(evaluation.criteria)) {
      const item = aiEvaluation.criteria[key];
      if (item && typeof item.explanation === 'string' && (item.score === null || typeof item.score === 'number' && Number.isFinite(item.score))) {
        evaluation.criteria[key] = { score: item.score === null ? null : Math.max(0, Math.min(100, item.score)), explanation: clean(item.explanation) };
      }
    }
  }
  return evaluation;
}

export function fallbackPracticePlan(responses) {
  return [...new Set(responses.flatMap(row => row.evaluation?.improvementAdvice || []))].slice(0, 6);
}
