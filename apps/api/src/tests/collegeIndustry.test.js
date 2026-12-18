import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { jwtSecret } from '../config/env.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { createCollegeDrivesRouter } from '../routes/collegeDrives.js';
import { createWorkforceRouter } from '../routes/workforce.js';

function signUser(role) {
    return jwt.sign({ userId: randomUUID(), role, jti: randomUUID() }, jwtSecret, { expiresIn: '1h' });
}

test('collegeDrivesRouter and workforceRouter enforce roles and manage drives/analytics', async (t) => {
    const companies = [];
    const drives = [];
    const mockQuery = async (sql, params = []) => {
        if (sql.startsWith('INSERT INTO college_companies')) {
            const c = { id: randomUUID(), company_name: params[1], partnership_status: params[5] };
            companies.push(c);
            return { rows: [c] };
        }
        if (sql.includes('FROM college_companies')) return { rows: companies };
        if (sql.startsWith('INSERT INTO placement_drives')) {
            const d = { id: randomUUID(), company_name: params[2], role_title: params[3], status: params[8], required_skills: JSON.parse(params[7]) };
            drives.push(d);
            return { rows: [d] };
        }
        if (sql.includes('FROM placement_drives pd')) return { rows: drives };
        if (sql.includes('FROM skill_demand_scores')) return { rows: [{ skill_name: 'PostgreSQL', demand_score: 88 }] };
        if (sql.includes('FROM districts d')) return { rows: [{ district: 'Pune', total_openings: 42 }] };
        if (sql.includes('FROM job_roles jr')) return { rows: [{ role_name: 'Backend Developer', openings: 42 }] };
        if (sql.includes('COUNT(DISTINCT u.id)::int AS total')) return { rows: [{ total: 1 }] };
        if (sql.includes('COALESCE(sp.talent_visible, FALSE) = TRUE')) {
            return { rows: [{ id: randomUUID(), name: 'Visible Student', target_role: 'Backend Developer', avg_skill_level: 80, skills: [] }] };
        }
        return { rows: [] };
    };

    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
        const auth = req.headers.authorization;
        if (auth?.startsWith('Bearer ')) req.user = jwt.verify(auth.slice(7), jwtSecret);
        next();
    });
    app.use('/api/college/drives', createCollegeDrivesRouter({ query: mockQuery }));
    app.use('/api/workforce', createWorkforceRouter({ query: mockQuery }));
    app.use(errorHandler);

    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));

    const base = `http://127.0.0.1:${server.address().port}`;
    const collegeToken = signUser('college');
    const industryToken = signUser('industry');
    const studentToken = signUser('student');

    const compRes = await fetch(`${base}/api/college/drives/companies`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${collegeToken}` },
        body: JSON.stringify({ companyName: 'Pune Cloud Systems', location: 'Pune' })
    });
    assert.equal(compRes.status, 201);

    const driveRes = await fetch(`${base}/api/college/drives`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${collegeToken}` },
        body: JSON.stringify({ companyName: 'Pune Cloud Systems', roleTitle: 'Backend Engineer', packageLpa: 8 })
    });
    assert.equal(driveRes.status, 201);

    assert.equal((await fetch(`${base}/api/workforce/talent`, {
        headers: { Authorization: `Bearer ${studentToken}` }
    })).status, 403);

    const analyticsRes = await (await fetch(`${base}/api/workforce/analytics`, {
        headers: { Authorization: `Bearer ${industryToken}` }
    })).json();
    assert.equal(analyticsRes.analytics.regionalHeatmap[0].district, 'Pune');
});
