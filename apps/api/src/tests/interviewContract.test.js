import test from 'node:test';
import assert from 'node:assert/strict';
import {
    parseInterviewSetup, parseInterviewAnswer, parseInterviewSessionId,
    isInterviewStartResponse, isInterviewAnswerResponse, isInterviewReport,
    assertInterviewStartResponse, assertInterviewAnswerResponse, assertInterviewReportResponse
} from '../../../../shared/interviewContract.mjs';

const sessionId = '12345678-1234-1234-1234-123456789012';
const question = { id: sessionId, question: 'Explain a transaction.', index: 0 };
const progress = { sessionId, questionIndex: 0, totalQuestions: 5, progress: 0, generationSource: 'fallback' };

test('shared setup validation preserves defaults and normalized text', () => {
    assert.deepEqual(parseInterviewSetup({ targetRole: ' Developer ', interviewType: 'Technical' }), {
        success: true, data: { targetRole: 'Developer', interviewType: 'Technical', difficulty: 'Medium', duration: '30 min', experienceLevel: 'Student', experienceContext: '' }
    });
    for (const input of [null, [], 'text', { targetRole: 12 }, { targetRole: 'Developer', interviewType: {} }]) {
        assert.equal(parseInterviewSetup(input).error.code, 'INVALID_INTERVIEW_INPUT');
    }
});

test('shared setup validation enforces supported settings and length limits', () => {
    const setup = { targetRole: 'Developer', interviewType: 'Technical' };
    for (const [change, code] of [[{ targetRole: '' }, 'TARGET_ROLE_REQUIRED'], [{ interviewType: 'unknown' }, 'INVALID_INTERVIEW_TYPE'],
        [{ difficulty: 'unknown' }, 'INVALID_INTERVIEW_DIFFICULTY'], [{ duration: 'unlimited' }, 'INVALID_INTERVIEW_DURATION'],
        [{ experienceContext: 'a'.repeat(2001) }, 'INVALID_INTERVIEW_CONTEXT'], [{ targetRole: 'a'.repeat(201) }, 'INVALID_INTERVIEW_CONTEXT']]) {
        assert.equal(parseInterviewSetup({ ...setup, ...change }).error.code, code);
    }
});

test('shared answer and session parsers reject coercion, invalid identifiers and oversized answers', () => {
    assert.deepEqual(parseInterviewAnswer({ sessionId: ` ${sessionId} `, answerText: ' answer ' }), { success: true, data: { sessionId, answerText: 'answer' } });
    assert.equal(parseInterviewAnswer({ sessionId, answerText: 12 }).error.code, 'INVALID_ANSWER');
    assert.equal(parseInterviewAnswer({ sessionId, answerText: ' ' }).error.code, 'ANSWER_REQUIRED');
    assert.equal(parseInterviewAnswer({ sessionId, answerText: 'a'.repeat(12001) }).error.code, 'INVALID_ANSWER');
    assert.equal(parseInterviewAnswer({ sessionId, answerText: 'ok', questionId: [] }).error.code, 'INVALID_QUESTION');
    for (const input of [null, [], sessionId, { sessionId: [sessionId] }, { sessionId: { toString: () => sessionId } }]) {
        assert.equal(parseInterviewSessionId(input).error.code, 'INVALID_SESSION');
    }
    assert.deepEqual(parseInterviewSessionId({ sessionId }), { success: true, data: { sessionId } });
});

test('shared start response guard rejects malformed success payloads', () => {
    const response = { ...progress, question, status: 'in_progress' };
    assert.strictEqual(assertInterviewStartResponse(response), response);
    assert.equal(isInterviewStartResponse({ ...response, question: { ...question, question: '' } }), false);
    assert.equal(isInterviewStartResponse({ ...response, sessionId: 'bad' }), false);
    assert.throws(() => assertInterviewStartResponse({ ...response, totalQuestions: 0 }), TypeError);
});

test('shared answer response guard enforces next-question and completion consistency', () => {
    const response = { ...progress, question, questionIndex: 1, progress: 20, status: 'in_progress', isComplete: false, answerSaved: true, evaluation: { score: 30 } };
    assert.strictEqual(assertInterviewAnswerResponse(response), response);
    const complete = { ...response, question: null, questionIndex: 5, progress: 100, status: 'ready_for_evaluation', isComplete: true };
    assert.equal(isInterviewAnswerResponse(complete), true);
    assert.equal(isInterviewAnswerResponse({ ...complete, question }), false);
    assert.equal(isInterviewAnswerResponse({ ...complete, answerSaved: false }), false);
    assert.equal(isInterviewAnswerResponse({ ...complete, evaluation: undefined }), false);
    assert.throws(() => assertInterviewAnswerResponse({ ...complete, questionIndex: 4 }), TypeError);
});

test('shared report guard verifies truthful generation provenance and typed feedback', () => {
    const report = { overallScore: 30, aiGenerated: false, generationSource: 'fallback', feedbackSummary: 'Recorded feedback.',
        strengths: [], weakAreas: [], technicalSkillsToImprove: [], recommendedPractice: [], communicationObservations: '', problemSolvingObservations: '', roleReadiness: '' };
    assert.strictEqual(assertInterviewReportResponse(report), report);
    assert.equal(isInterviewReport({ ...report, generationSource: 'ai' }), false);
    assert.equal(isInterviewReport({ ...report, strengths: [42] }), false);
    assert.equal(isInterviewReport({ ...report, overallScore: NaN }), false);
    assert.throws(() => assertInterviewReportResponse({ ...report, overallScore: 101 }), TypeError);
});
