import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInterviewReportHtml, buildInterviewReportText, copyInterviewTranscript, downloadInterviewReport, escapeInterviewHtml, feedbackProvenance, formatInterviewTranscript, interviewTranscriptEntries } from '../lib/interviewReport.js';

const responses = Array.from({ length: 5 }, (_, index) => ({ question: `Question text ${index + 1}?`, response_text: `Confirmed answer ${index + 1}.`, evaluation: { source: 'fallback', score: 0, scoreExplanation: 'Recorded estimate.', criteria: { technicalCorrectness: { score: null, explanation: 'Not verified by guided practice.' } }, strengths: [], missingConcepts: ['Show an example'], improvementAdvice: ['Practise transactions'] } }));
const report = { overallScore: 0, aiGenerated: false, generationSource: 'fallback', feedbackSummary: 'Saved summary.', recommendedPractice: ['Use a concrete example.'], responses };

test('full transcript retains all five confirmed answers and excludes draft fields', () => {
  const entries = interviewTranscriptEntries({ responses: responses.map(row => ({ ...row, draft: 'UNCONFIRMED DRAFT' })) });
  assert.equal(entries.length, 10);
  const full = formatInterviewTranscript({ responses });
  assert.match(full, /Question 1\nQuestion text 1/);
  assert.match(full, /Your confirmed answer 5\nConfirmed answer 5/);
  assert.doesNotMatch(full, /UNCONFIRMED DRAFT/);
});

test('saved responses take precedence over live entries and malformed entries are ignored', () => {
  assert.equal(formatInterviewTranscript({ responses: [], entries: [{ speaker: 'student', text: 'draft' }] }), '');
  const entries = interviewTranscriptEntries({ entries: [null, { speaker: 'draft', text: 'draft' }, { speaker: 'interviewer', text: 'Question?' }, { speaker: 'student', text: 'Confirmed' }, { speaker: 'student', text: {} }] });
  assert.deepEqual(entries, [{ speaker: 'interviewer', text: 'Question?', questionNumber: 1 }, { speaker: 'student', text: 'Confirmed', questionNumber: 1 }]);
});

test('feedback provenance conservatively distinguishes AI, fallback and unrecorded sources', () => {
  assert.match(feedbackProvenance({ generationSource: 'ai' }), /^AI-generated/);
  assert.match(feedbackProvenance({ source: 'ai', aiGenerated: false }), /^Guided/);
  assert.match(feedbackProvenance({ source: 'ai', generation_source: 'fallback' }), /^Guided/);
  assert.match(feedbackProvenance({}), /source not recorded/);
  assert.doesNotMatch(feedbackProvenance({ aiGenerated: 'true' }), /^AI-generated/);
});

test('report export preserves fallback precedence across conflicting legacy response and evaluation records', () => {
  for (const row of [
    { source: 'fallback', evaluation: { source: 'ai' } },
    { source: 'ai', evaluation: { source: 'fallback' } },
    { aiGenerated: false, evaluation: { source: 'ai', aiGenerated: true } }
  ]) {
    const saved = buildInterviewReportText({ report: { responses: [{ question: 'Q', response_text: 'Confirmed answer', ...row }] } });
    assert.match(saved, /Guided practice feedback/);
    assert.doesNotMatch(saved, /AI-generated practice feedback/);
  }
});

test('HTML export escapes untrusted content in every report surface and loads no scripts', () => {
  const attack = '<script>alert("unsafe")</script><img src=x onerror=alert(1)> & \'quoted\'';
  const html = buildInterviewReportHtml({ metadata: { targetRole: attack, startedAt: 'invalid' }, report: { ...report, feedbackSummary: attack, recommendedPractice: [attack], responses: [{ question: attack, answer: attack, evaluation: { score: 1, suggestedAnswer: attack, criteria: { [attack]: { explanation: attack } }, strengths: [attack] } }] } });
  assert.doesNotMatch(html, /<(?:script|img|iframe|a)\b|<[^>]+\s(?:href|src)\s*=/i);
  assert.ok(html.includes(escapeInterviewHtml(attack)));
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /default-src 'none'/);
  assert.match(html, /Not recorded/);
  assert.match(html, /@media print/);
});

test('report preserves genuine zero scores, missing rubric values and complete confirmed answers', () => {
  const html = buildInterviewReportHtml({ report, metadata: { sessionId: 'session-1', targetRole: 'Backend Developer' } });
  assert.match(html, /0\/100/);
  assert.match(html, /Not assessed/);
  assert.match(html, /Confirmed answer 1/);
  assert.match(html, /Confirmed answer 5/);
  assert.match(html, /Guided practice feedback/);
  const saved = buildInterviewReportText({ report: { responses: [{ question: 'Q', response_text: 'A', generation_source: 'fallback', evaluation: { scoreExplanation: 'Legacy feedback' } }] } });
  assert.match(saved, /Practice score: Not assessed/);
  assert.match(saved, /Guided practice feedback/);
  assert.match(saved, /Legacy feedback/);
});

test('terminated and empty legacy reports export only recorded data without invented scores', () => {
  const saved = buildInterviewReportText({ report: { status: 'terminated', reason: 'Ended by student.' }, metadata: { startedAt: {} } });
  assert.match(saved, /Status: Ended early/);
  assert.match(saved, /Ended by student/);
  assert.match(saved, /Practice score: Not assessed/);
  assert.match(saved, /No confirmed answers were recorded/);
  assert.doesNotMatch(saved, /0\/100|AI-generated/);
});

test('copy reports success only after writing full confirmed text and rejects unavailable/denied clipboard', async () => {
  let written;
  await copyInterviewTranscript({ responses }, { writeText: async value => { written = value; } });
  assert.match(written, /Confirmed answer 5/);
  await assert.rejects(copyInterviewTranscript({ responses }, {}), /unavailable/);
  await assert.rejects(copyInterviewTranscript({ responses }, { writeText: async () => { throw new Error('denied'); } }), /not permitted/);
  await assert.rejects(copyInterviewTranscript({ responses: [] }, {}), /No confirmed transcript/);
});

function fakeBrowser(failClick = false) {
  const events = [], timers = [];
  const anchor = { remove() { events.push('removed'); }, click() { events.push('clicked'); if (failClick) throw new Error('Download blocked'); } };
  return { events, timers, anchor, Blob: globalThis.Blob,
    document: { body: { appendChild: item => { assert.equal(item, anchor); events.push('attached'); } }, createElement: tag => { assert.equal(tag, 'a'); return anchor; } },
    URL: { createObjectURL: blob => { assert.match(blob.type, /text\/html/); events.push('created'); return 'blob:local-report'; }, revokeObjectURL: value => { assert.equal(value, 'blob:local-report'); events.push('revoked'); } },
    setTimeout: callback => { timers.push(callback); } };
}

test('download creates a local HTML file only on explicit call and revokes its blob URL after dispatch', () => {
  const browser = fakeBrowser();
  downloadInterviewReport({ report, metadata: { sessionId: '../unsafe/name.html' } }, browser);
  assert.equal(browser.anchor.href, 'blob:local-report');
  assert.equal(browser.anchor.download, 'SkillBridge-interview-unsafenamehtml.html');
  assert.deepEqual(browser.events, ['created', 'attached', 'clicked', 'removed']);
  assert.equal(browser.timers.length, 1);
  browser.timers[0]();
  assert.equal(browser.events.at(-1), 'revoked');
});

test('blocked downloads still clean up anchor and blob URL and fail honestly', () => {
  const browser = fakeBrowser(true);
  assert.throws(() => downloadInterviewReport({ report }, browser), /blocked/);
  assert.deepEqual(browser.events, ['created', 'attached', 'clicked', 'removed', 'revoked']);
  assert.throws(() => downloadInterviewReport({ report }, {}), /unavailable/);
});
