const defaultDisclaimer = 'Practice estimates, not guarantees of interview success or a hiring decision. Guided feedback does not verify technical correctness or assess your voice.';
const criterionLabels = { technicalCorrectness: 'Technical correctness', relevance: 'Relevance and completeness', reasoning: 'Logical reasoning', explanationQuality: 'Explanation quality', communicationClarity: 'Communication clarity', examplesAndEvidence: 'Examples and evidence' };
const text = value => typeof value === 'string' ? value : '';
const list = value => Array.isArray(value) ? value.filter(item => typeof item === 'string' && item.trim()) : [];
const object = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};

export function feedbackProvenance(...values) {
  const records = values.map(object);
  const sources = records.flatMap(record => [record.source, record.generationSource, record.generation_source]);
  if (records.some(record => record.aiGenerated === false) || sources.includes('fallback')) return 'Guided practice feedback';
  if (records.some(record => record.aiGenerated === true) || sources.includes('ai')) return 'AI-generated practice feedback';
  return 'Saved feedback — source not recorded';
}

export function interviewTranscriptEntries({ entries = [], responses } = {}) {
  if (Array.isArray(responses)) {
    return responses.flatMap((response, index) => {
      const row = object(response);
      const question = text(row.question) || text(row.question_text);
      const answer = text(row.answer) || text(row.response_text);
      return [
        ...(question.trim() ? [{ speaker: 'interviewer', text: question, questionNumber: index + 1 }] : []),
        ...(answer.trim() ? [{ speaker: 'student', text: answer, questionNumber: index + 1 }] : [])
      ];
    });
  }
  let questionNumber = 0;
  return (Array.isArray(entries) ? entries : []).flatMap(entry => {
    if (!['interviewer', 'student'].includes(entry?.speaker) || !text(entry?.text).trim()) return [];
    if (entry.speaker === 'interviewer') questionNumber++;
    return [{ speaker: entry.speaker, text: entry.text, questionNumber: Math.max(1, questionNumber) }];
  });
}

export function formatInterviewTranscript(input) {
  return interviewTranscriptEntries(input).map(entry => `${entry.speaker === 'interviewer' ? `Question ${entry.questionNumber}` : `Your confirmed answer ${entry.questionNumber}`}\n${entry.text}`).join('\n\n');
}

function score(value) {
  const numeric = typeof value === 'number' ? value : typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value.trim()) ? Number(value) : NaN;
  return Number.isFinite(numeric) && numeric >= 0 && numeric <= 100 ? `${numeric}/100` : 'Not assessed';
}

function recordedDate(value) {
  if (!value || !['string', 'number'].includes(typeof value)) return 'Not recorded';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Not recorded' : date.toISOString();
}

function reportSections({ report = {}, responses, metadata = {} } = {}) {
  const result = object(report);
  const rows = Array.isArray(result.responses) ? result.responses : Array.isArray(responses) ? responses : [];
  const settings = object(metadata);
  const metadataRows = [
    ['Session', text(settings.sessionId) || 'Not recorded'],
    ['Target role', text(settings.targetRole) || 'Not recorded'],
    ['Interview format', text(settings.interviewType) || 'Not recorded'],
    ['Difficulty', text(settings.difficulty) || 'Not recorded'],
    ['Timebox', text(settings.duration) || 'Not recorded'],
    ['Experience level', text(settings.experienceLevel) || 'Not recorded'],
    ['Started at (UTC)', recordedDate(settings.startedAt)],
    ['Status', result.status === 'terminated' ? 'Ended early' : result.status === 'completed' ? 'Completed' : 'Saved feedback'],
    ['Feedback source', feedbackProvenance(result)],
    ['Practice score', score(result.overallScore ?? result.score)]
  ];
  const sections = [
    { title: 'Interview summary', paragraphs: [text(result.feedbackSummary) || text(result.summary) || 'No summary was recorded.'] },
    { title: 'Strengths', items: list(result.strengths) },
    { title: 'Areas to improve', items: list(result.weakAreas) },
    { title: 'Technical skills to practise', items: list(result.technicalSkillsToImprove) },
    { title: 'Recommended practice', items: list(result.recommendedPractice) }
  ];
  for (const [title, value] of [['Communication observations', result.communicationObservations], ['Problem-solving observations', result.problemSolvingObservations], ['Role readiness', result.roleReadiness]]) {
    if (text(value).trim()) sections.push({ title, paragraphs: [value] });
  }
  if (result.status === 'terminated' && (text(result.reason) || text(result.terminationReason))) sections.push({ title: 'Reason for ending early', paragraphs: [text(result.reason) || text(result.terminationReason)] });
  const answers = rows.map((value, index) => {
    const row = object(value), evaluation = object(row.evaluation);
    return { number: index + 1, question: text(row.question) || text(row.question_text) || 'Question not recorded',
      answer: text(row.answer) || text(row.response_text) || 'No confirmed answer recorded',
      source: feedbackProvenance(row, evaluation),
      score: score(evaluation.score ?? row.score), explanation: text(evaluation.scoreExplanation) || text(row.feedback),
      criteria: Object.entries(object(evaluation.criteria)).map(([key, item]) => ({ label: criterionLabels[key] || key, score: score(object(item).score), explanation: text(object(item).explanation) })),
      strengths: list(evaluation.strengths), improvements: list(evaluation.missingConcepts), practice: list(evaluation.improvementAdvice),
      suggestedAnswer: text(evaluation.suggestedAnswer), disclaimer: text(evaluation.disclaimer) };
  });
  return { metadataRows, sections, answers, disclaimer: text(result.scoreDisclaimer) || defaultDisclaimer };
}

export function buildInterviewReportText(input) {
  const { metadataRows, sections, answers, disclaimer } = reportSections(input);
  return ['SkillBridge interview practice report', ...metadataRows.map(([label, value]) => `${label}: ${value}`), '', disclaimer,
    ...sections.flatMap(section => ['', section.title, ...(section.paragraphs || []), ...(section.items?.length ? section.items.map(item => `- ${item}`) : section.items ? ['No items recorded.'] : [])]),
    '', 'Confirmed answers and feedback', ...(answers.length ? answers.flatMap(answer => ['', `Question ${answer.number}`, answer.question, 'Your confirmed answer', answer.answer,
      answer.source, `Practice score: ${answer.score}`, answer.explanation, ...answer.criteria.map(item => `${item.label}: ${item.score}${item.explanation ? ` — ${item.explanation}` : ''}`),
      ...answer.strengths.map(item => `Strength: ${item}`), ...answer.improvements.map(item => `Improvement: ${item}`), ...answer.practice.map(item => `Next practice: ${item}`),
      ...(answer.suggestedAnswer ? ['Suggested answer structure', answer.suggestedAnswer] : []), answer.disclaimer]) : ['No confirmed answers were recorded.'])].filter(line => line !== undefined).join('\n');
}

export function escapeInterviewHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

export function buildInterviewReportHtml(input) {
  const { metadataRows, sections, answers, disclaimer } = reportSections(input);
  const escape = escapeInterviewHtml;
  const items = values => values.length ? `<ul>${values.map(value => `<li>${escape(value)}</li>`).join('')}</ul>` : '<p class="muted">No items recorded.</p>';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><title>SkillBridge interview practice report</title><style>body{font:16px/1.6 system-ui,sans-serif;color:#19332e;max-width:900px;margin:36px auto;padding:0 24px}h1,h2,h3{line-height:1.25}h1{font-size:30px}h2{margin-top:32px;font-size:22px}h3{font-size:18px}p,li,dd{white-space:pre-wrap;overflow-wrap:anywhere}dl{display:grid;grid-template-columns:minmax(120px,1fr) 2fr;gap:8px 20px}dt{font-weight:650}dd{margin:0}.muted,small{color:#526762}.answer{padding:20px 0;border-top:1px solid #dbe5e0}table{width:100%;border-collapse:collapse}th,td{text-align:left;vertical-align:top;padding:10px;border:1px solid #dbe5e0;overflow-wrap:anywhere}th{background:#f0f6f2}.notice{padding:16px;background:#f0f6f2;border-left:4px solid #24705b}@media print{body{max-width:none;margin:0;padding:10mm;font-size:11pt}h2,h3{break-after:avoid}tr{break-inside:avoid}a{color:inherit}}</style></head><body><header><p class="muted">SKILLBRIDGE · SAVED PRACTICE FEEDBACK</p><h1>Interview practice report</h1><p>Use your browser Print option to save this report as PDF.</p></header><dl>${metadataRows.map(([label, value]) => `<dt>${escape(label)}</dt><dd>${escape(value)}</dd>`).join('')}</dl><p class="notice">${escape(disclaimer)}</p>${sections.map(section => `<section><h2>${escape(section.title)}</h2>${(section.paragraphs || []).map(value => `<p>${escape(value)}</p>`).join('')}${section.items ? items(section.items) : ''}</section>`).join('')}<section><h2>Confirmed answers and feedback</h2>${answers.length ? answers.map(answer => `<article class="answer"><h3>Question ${answer.number}</h3><p>${escape(answer.question)}</p><h3>Your confirmed answer</h3><p>${escape(answer.answer)}</p><p class="muted">${escape(answer.source)} · Practice score: ${escape(answer.score)}</p>${answer.explanation ? `<p>${escape(answer.explanation)}</p>` : ''}${answer.criteria.length ? `<table><thead><tr><th scope="col">Criterion</th><th scope="col">Score</th><th scope="col">Recorded feedback</th></tr></thead><tbody>${answer.criteria.map(item => `<tr><th scope="row">${escape(item.label)}</th><td>${escape(item.score)}</td><td>${escape(item.explanation || 'Not recorded')}</td></tr>`).join('')}</tbody></table>` : '<p class="muted">No rubric was recorded for this answer.</p>'}<h3>Strengths</h3>${items(answer.strengths)}<h3>Missing concepts / improvements</h3>${items(answer.improvements)}<h3>Next practice</h3>${items(answer.practice)}${answer.suggestedAnswer ? `<h3>Suggested answer structure</h3><p>${escape(answer.suggestedAnswer)}</p>` : ''}${answer.disclaimer ? `<small>${escape(answer.disclaimer)}</small>` : ''}</article>`).join('') : '<p>No confirmed answers were recorded.</p>'}</section><footer><p class="muted">This file contains confirmed text and saved feedback. It does not contain microphone audio or camera recordings.</p></footer></body></html>`;
}

export async function copyInterviewTranscript(input, clipboard = globalThis.navigator?.clipboard) {
  const transcript = formatInterviewTranscript(input);
  if (!transcript) throw new Error('No confirmed transcript is available to copy.');
  if (typeof clipboard?.writeText !== 'function') throw new Error('Copy is unavailable. Select the transcript text and copy it manually.');
  try { await clipboard.writeText(transcript); }
  catch { throw new Error('Copy was not permitted. Select the transcript text and copy it manually.'); }
}

export function downloadInterviewReport(input, browser = globalThis) {
  const document = browser.document, urls = browser.URL;
  if (!document?.createElement || !document.body || !urls?.createObjectURL || !urls?.revokeObjectURL || !browser.Blob) throw new Error('Report download is unavailable in this browser.');
  const blob = new browser.Blob([buildInterviewReportHtml(input)], { type: 'text/html;charset=utf-8' });
  const anchor = document.createElement('a');
  const url = urls.createObjectURL(blob);
  const session = text(input?.metadata?.sessionId).replace(/[^a-z0-9-]/gi, '').slice(0, 80);
  let triggered = false;
  try {
    anchor.href = url;
    anchor.download = `SkillBridge-interview${session ? `-${session}` : ''}.html`;
    anchor.hidden = true;
    document.body.appendChild(anchor);
    anchor.click();
    triggered = true;
  } finally {
    try { anchor.remove(); }
    finally {
      if (triggered && typeof browser.setTimeout === 'function') {
        try { browser.setTimeout(() => urls.revokeObjectURL(url), 1000); }
        catch { urls.revokeObjectURL(url); }
      } else urls.revokeObjectURL(url);
    }
  }
}
