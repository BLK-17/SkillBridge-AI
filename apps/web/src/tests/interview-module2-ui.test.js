import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('Module 2 StructuredInterviewStudio wires DSA, System Design, Behavioral, judge, rubric, and remediation APIs', () => {
    const studioSrc = fs.readFileSync(new URL('../components/student/StructuredInterviewStudio.jsx', import.meta.url), 'utf8');
    const mockSrc = fs.readFileSync(new URL('../components/student/MockInterview.jsx', import.meta.url), 'utf8');

    assert.match(studioSrc, /\/interviews\/config/);
    assert.match(studioSrc, /\/interviews\/sessions/);
    assert.match(studioSrc, /\/code\//);
    assert.match(studioSrc, /\/answer/);
    assert.match(studioSrc, /\/finalize/);
    assert.match(studioSrc, /\/interviews\/remediation-tasks\//);
    assert.match(studioSrc, /STAR Response Guide/);
    assert.match(studioSrc, /SYSTEM_DESIGN_TEMPLATE/);
    assert.match(studioSrc, /Isolated Coding Judge Editor/);
    assert.match(studioSrc, /AI-Assisted Practice/);
    assert.match(studioSrc, /Not Proctored/);
    // Ensure we never emit shadowed Tailwind teal numeric classes
    assert.doesNotMatch(studioSrc, /\b(?:bg|text|border)-teal-\d{2,3}\b/);

    // MockInterview preserves classic room and integrates Rubric Studio switcher
    assert.match(mockSrc, /StructuredInterviewStudio/);
    assert.match(mockSrc, /Classic Voice \/ Video Room/);
    assert.match(mockSrc, /Rubric Studio/);
});

test('Module 2 InterviewAnalyticsPanel displays category scores, rubric averages, PDF export, and remediation queue', () => {
    const src = fs.readFileSync(new URL('../components/student/InterviewAnalyticsPanel.jsx', import.meta.url), 'utf8');
    assert.match(src, /\/interview-analytics\/summary/);
    assert.match(src, /\/interviews\/remediation-tasks/);
    assert.match(src, /dsaPerformance/);
    assert.match(src, /systemDesignPerformance/);
    assert.match(src, /behavioralPerformance/);
    assert.match(src, /remediationCompletionRatePct/);
    assert.match(src, /rubricCriterionAverages/);
    assert.match(src, /Roadmap Remediation Queue/);
    assert.doesNotMatch(src, /\b(?:bg|text|border)-teal-\d{2,3}\b/);
});
