import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { RESUME_TEMPLATES, getResumeTemplate } from '../components/student/resumeTemplates.js';

test('resumeTemplates provides 3 distinct templates and safe default fallback', () => {
    assert.equal(RESUME_TEMPLATES.length, 3);
    assert.equal(getResumeTemplate('classic-editorial').id, 'classic-editorial');
    assert.equal(getResumeTemplate('missing').id, 'modern-teal');
});

test('ResumeBuilderStudio integrates ATS analysis, version history, and PDF export', () => {
    const src = fs.readFileSync(new URL('../components/student/ResumeBuilderStudio.jsx', import.meta.url), 'utf8');
    assert.match(src, /\/resumes\/parse/);
    assert.match(src, /ats-analyze/);
    assert.match(src, /downloadWithAuth/);
    assert.match(src, /ResumeLivePreview/);
    assert.match(src, /ResumeVersionHistory/);
});
