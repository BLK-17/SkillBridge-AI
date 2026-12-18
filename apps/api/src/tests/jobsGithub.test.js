import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { jwtSecret } from '../config/env.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { computeSkillMatchScore } from '../services/jobPortalService.js';
import { analyzeImportedRepos, normalizeGitHubUsername } from '../services/githubService.js';
import { createJobsRouter } from '../routes/jobs.js';
import { createGithubRouter } from '../routes/github.js';

function signUser(role) {
    return jwt.sign({ userId: randomUUID(), role, jti: randomUUID() }, jwtSecret, { expiresIn: '1h' });
}

test('computeSkillMatchScore and GitHub analyzer calculate deterministic metrics', () => {
    assert.equal(computeSkillMatchScore(['Node.js', 'PostgreSQL'], [{ name: 'Node.js' }, { name: 'Docker' }]), 50);
    assert.equal(normalizeGitHubUsername('https://github.com/BLK-17/SkillBridge-AI'), 'BLK-17');
    assert.equal(normalizeGitHubUsername('bad user!!'), null);

    const analysis = analyzeImportedRepos([
        { name: 'api', language: 'JavaScript', stargazers_count: 5, description: 'Full backend REST platform' },
        { name: 'ml', language: 'Python', stargazers_count: 2, description: 'Short' }
    ]);
    assert.equal(analysis.repoCount, 2);
    assert.equal(analysis.totalStars, 7);
    assert.ok(analysis.engineeringScore > 0);
});

test('jobsRouter and githubRouter enforce roles and track job applications + portfolio', async (t) => {
    const jobId = randomUUID();
    const appId = randomUUID();
    const mockQuery = async (sql) => {
        if (sql.includes('COUNT(*)::int AS total')) return { rows: [{ total: 1 }] };
        if (sql.includes('FROM job_postings jp') && sql.includes('LIMIT')) {
            return { rows: [{ id: jobId, title: 'Backend Intern', company_name: 'TechCo', employment_type: 'Internship', skills: [{ name: 'Node.js' }] }] };
        }
        if (sql.includes('FROM job_postings jp') && sql.includes('WHERE jp.id = $1')) {
            return { rows: [{ id: jobId, skill_names: ['Node.js'] }] };
        }
        if (sql.startsWith('INSERT INTO job_applications')) {
            return { rows: [{ id: appId, job_posting_id: jobId, status: 'applied', match_score: 100 }] };
        }
        if (sql.startsWith('UPDATE job_applications')) {
            return { rows: [{ id: appId, status: 'shortlisted' }] };
        }
        if (sql.includes('FROM github_connections')) {
            return { rows: [{ github_username: 'octocat', imported_repos: [], project_analysis: { engineeringScore: 80 } }] };
        }
        return { rows: [{ name: 'Node.js' }] };
    };

    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
        const auth = req.headers.authorization;
        if (auth?.startsWith('Bearer ')) req.user = jwt.verify(auth.slice(7), jwtSecret);
        next();
    });
    app.use('/api/jobs', createJobsRouter({ query: mockQuery }));
    app.use('/api/github', createGithubRouter({ query: mockQuery }));
    app.use(errorHandler);

    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));

    const base = `http://127.0.0.1:${server.address().port}`;
    const studentToken = signUser('student');
    const industryToken = signUser('industry');

    const jobsRes = await (await fetch(`${base}/api/jobs?type=Internship`, {
        headers: { Authorization: `Bearer ${studentToken}` }
    })).json();
    assert.equal(jobsRes.items.length, 1);

    const applyRes = await fetch(`${base}/api/jobs/${jobId}/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${studentToken}` },
        body: JSON.stringify({ status: 'applied' })
    });
    assert.equal(applyRes.status, 201);

    const reviewRes = await fetch(`${base}/api/jobs/applications/${appId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${industryToken}` },
        body: JSON.stringify({ status: 'shortlisted' })
    });
    assert.equal(reviewRes.status, 200);
    assert.equal((await reviewRes.json()).application.status, 'shortlisted');

    const portfolioRes = await (await fetch(`${base}/api/github/portfolio`, {
        headers: { Authorization: `Bearer ${studentToken}` }
    })).json();
    assert.equal(portfolioRes.portfolio.github.github_username, 'octocat');
});
