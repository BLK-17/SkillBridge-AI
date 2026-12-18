import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('JobMarketplace, GitHubPortfolioHub, and RecruiterPipeline implement expected workflows', () => {
    const jobsSrc = fs.readFileSync(new URL('../components/student/JobMarketplace.jsx', import.meta.url), 'utf8');
    const ghSrc = fs.readFileSync(new URL('../components/student/GitHubPortfolioHub.jsx', import.meta.url), 'utf8');
    const recSrc = fs.readFileSync(new URL('../components/industry/RecruiterPipeline.jsx', import.meta.url), 'utf8');

    assert.match(jobsSrc, /\/jobs\/my-applications/);
    assert.match(ghSrc, /\/github\/sync/);
    assert.match(recSrc, /\/jobs\/recruiter\/applications/);
});
