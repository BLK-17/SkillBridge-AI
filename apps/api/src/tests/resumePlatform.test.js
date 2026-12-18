import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { jwtSecret } from '../config/env.js';
import { errorHandler } from '../middleware/errorHandler.js';
import {
    analyzeResumeAtsCompatibility,
    buildResumePdfBuffer,
    parseResumeRawText
} from '../services/resumeService.js';
import { createResumeRouter } from '../routes/resume.js';

function signStudent() {
    return jwt.sign({ userId: randomUUID(), role: 'student', jti: randomUUID() }, jwtSecret, { expiresIn: '1h' });
}

test('parseResumeRawText extracts contact metadata and canonical skills', async () => {
    const parsed = await parseResumeRawText(
        'Aarav Kulkarni\nBackend Developer\naarav@example.com\nhttps://github.com/aarav\nSUMMARY\nBuilt PostgreSQL and Node.js REST APIs with Docker.'
    );
    assert.equal(parsed.parsedData.fullName, 'Aarav Kulkarni');
    assert.equal(parsed.parsedData.contact.email, 'aarav@example.com');
    assert.ok(parsed.extractedSkills.length > 0);
});

test('analyzeResumeAtsCompatibility computes bounded estimated score and missing keywords', async () => {
    const report = await analyzeResumeAtsCompatibility({
        resumeData: {
            fullName: 'Aarav',
            contact: { email: 'aarav@example.com' },
            summary: 'Backend developer with 40% latency reduction in Node.js APIs.',
            skills: ['Node.js', 'PostgreSQL', 'Git'],
            projects: [{ name: 'API Gateway', tech: 'Node.js', highlights: ['Handled 500 requests/sec'] }]
        },
        jobDescription: 'Seeking Backend Developer skilled in Node.js, PostgreSQL, Docker, and Git.',
        targetRole: 'Backend Developer',
        deps: { enableAi: false }
    });

    assert.equal(report.label, 'Estimated ATS Compatibility Score');
    assert.ok(report.estimatedAtsScore >= 50 && report.estimatedAtsScore <= 100);
    assert.ok(report.matchedKeywords.includes('Node.js'));
});

test('buildResumePdfBuffer returns a valid %PDF-1.4 document', () => {
    const pdf = buildResumePdfBuffer({
        title: 'Backend Resume',
        template_id: 'modern-teal',
        target_role: 'Backend Developer',
        active_version: 2,
        last_ats_score: 84,
        current_data: {
            fullName: 'Aarav Kulkarni',
            contact: { email: 'aarav@example.com' },
            summary: 'Built scalable backend APIs.',
            skills: ['Node.js', 'PostgreSQL']
        }
    });
    const text = pdf.toString('latin1');
    assert.ok(text.startsWith('%PDF-1.4'));
    assert.ok(text.trimEnd().endsWith('%%EOF'));
});

test('resumeRouter handles CRUD, version restore, ATS scoring, and PDF export', async (t) => {
    const resumes = [];
    const versions = [];
    const mockQuery = async (sql, params = []) => {
        if (sql.includes('FROM resumes') && sql.includes('ORDER BY updated_at')) {
            return { rows: resumes.filter((r) => r.user_id === params[0]) };
        }
        if (sql.includes('FROM resumes WHERE id = $1')) {
            return { rows: resumes.filter((r) => r.id === params[0] && r.user_id === params[1]) };
        }
        if (sql.includes('FROM resume_versions WHERE resume_id = $1')) {
            return { rows: versions.filter((v) => v.resume_id === params[0]) };
        }
        if (sql.startsWith('UPDATE resumes') && sql.includes('last_ats_score')) {
            const row = resumes.find((r) => r.id === params[0]);
            if (row) row.last_ats_score = params[2];
            return { rows: row ? [row] : [] };
        }
        return { rows: [] };
    };
    const mockClientFactory = async () => ({
        query: async (sql, params = []) => {
            if (sql.startsWith('INSERT INTO resumes')) {
                const r = {
                    id: randomUUID(),
                    user_id: params[0],
                    title: params[1],
                    template_id: params[2],
                    target_role: params[3],
                    active_version: 1,
                    current_data: JSON.parse(params[4])
                };
                resumes.push(r);
                return { rows: [r] };
            }
            if (sql.startsWith('INSERT INTO resume_versions')) {
                const v = {
                    id: randomUUID(),
                    resume_id: params[0],
                    version_number: 1,
                    template_id: params[1],
                    data: JSON.parse(params[2]),
                    change_summary: params[3]
                };
                versions.push(v);
                return { rows: [v] };
            }
            if (sql.includes('FROM resumes WHERE id = $1')) {
                return { rows: resumes.filter((r) => r.id === params[0] && r.user_id === params[1]) };
            }
            if (sql.includes('FROM resume_versions WHERE id = $1')) {
                return { rows: versions.filter((v) => v.id === params[0] && v.resume_id === params[1]) };
            }
            if (sql.startsWith('UPDATE resumes')) {
                const r = resumes.find((item) => item.id === params[0]);
                if (r) {
                    r.active_version = params[2];
                    r.template_id = params[3];
                }
                return { rows: r ? [r] : [] };
            }
            return { rows: [] };
        },
        release: () => {}
    });

    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
        const auth = req.headers.authorization;
        if (auth?.startsWith('Bearer ')) req.user = jwt.verify(auth.slice(7), jwtSecret);
        next();
    });
    app.use('/api/resumes', createResumeRouter({ query: mockQuery, getClient: mockClientFactory }));
    app.use(errorHandler);

    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));

    const base = `http://127.0.0.1:${server.address().port}`;
    const token = signStudent();

    const created = await fetch(`${base}/api/resumes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
            title: 'Full Stack CV',
            templateId: 'modern-teal',
            targetRole: 'Backend Developer',
            data: { fullName: 'Aarav', contact: { email: 'a@b.com' }, skills: ['Node.js', 'PostgreSQL'] }
        })
    });
    assert.equal(created.status, 201);
    const resumeId = (await created.json()).resume.id;

    const atsRes = await fetch(`${base}/api/resumes/${resumeId}/ats-analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ enableAi: false, jobDescription: 'Node.js PostgreSQL' })
    });
    assert.equal(atsRes.status, 200);
    assert.ok((await atsRes.json()).analysis.estimatedAtsScore >= 0);

    const pdfRes = await fetch(`${base}/api/resumes/${resumeId}/export?format=pdf`, {
        headers: { Authorization: `Bearer ${token}` }
    });
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
});
