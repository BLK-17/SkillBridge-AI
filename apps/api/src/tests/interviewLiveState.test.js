import test from 'node:test';
import assert from 'node:assert/strict';
import { buildInterviewLiveState } from '../services/interviewLiveState.js';

const row = { id: 'session', status: 'in_progress', created_at: new Date('2026-12-03T10:00:00Z'),
    server_now: new Date('2026-12-03T10:05:00Z'), duration: '30 min', responses_count: '2',
    current_question_id: 'question3', report_available: false };

test('live timing uses the original stored start and supported duration rather than receipt time', () => {
    for (const [duration, expected] of [['15 min', '10:15'], ['30 min', '10:30'], ['45 min', '10:45']]) {
        const live = buildInterviewLiveState({ ...row, duration });
        assert.equal(live.expiresAt, `2026-12-03T${expected}:00.000Z`);
        assert.equal(live.serverNow, '2026-12-03T10:05:00.000Z');
        assert.equal(live.confirmedAnswers, 2);
        assert.equal(live.currentQuestionId, 'question3');
        assert.equal(buildInterviewLiveState({ ...row, duration, server_now: '2026-12-03T11:00:00Z' }).expiresAt, live.expiresAt);
    }
});

test('invalid legacy start or duration does not invent a new deadline', () => {
    for (const change of [{ created_at: null }, { created_at: 'invalid' }, { duration: '60 min' }, { duration: 30 }]) {
        assert.equal(buildInterviewLiveState({ ...row, ...change }).expiresAt, null);
    }
    assert.equal(buildInterviewLiveState({ ...row, created_at: null }).startedAt, null);
});

test('completed, terminated and fully answered sessions do not advertise another question', () => {
    for (const change of [{ status: 'completed' }, { status: 'terminated' }, { responses_count: '5' }]) {
        assert.equal(buildInterviewLiveState({ ...row, ...change }).currentQuestionId, null);
    }
    assert.equal(buildInterviewLiveState({ ...row, report_available: true }).reportAvailable, true);
    assert.equal(buildInterviewLiveState({ ...row, report_available: 'true' }).reportAvailable, false);
});

test('live projection contains only allowlisted progress fields and rejects invalid server progress', () => {
    const live = buildInterviewLiveState({ ...row, response_text: 'private answer', evaluation_report: { secret: 'private' }, user_id: 'private user' });
    assert.deepEqual(Object.keys(live).sort(), ['confirmedAnswers', 'currentQuestionId', 'expiresAt', 'reportAvailable', 'serverNow', 'sessionId', 'startedAt', 'status', 'totalQuestions'].sort());
    assert.throws(() => buildInterviewLiveState({ ...row, server_now: null }), TypeError);
    assert.throws(() => buildInterviewLiveState({ ...row, responses_count: 'bad' }), TypeError);
});
