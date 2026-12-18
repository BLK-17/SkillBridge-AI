import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { jwtSecret } from '../config/env.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { buildPdfReport } from '../services/reporting/pdfBuilder.js';
import { buildCsvBuffer, buildXlsxBuffer, csvCell } from '../services/reporting/exportBuilders.js';
import { getTemplatesForRole } from '../services/reporting/reportTemplates.js';
import { createReportsRouter } from '../routes/reports.js';

function signUser(role) {
    return jwt.sign({ userId: randomUUID(), role, jti: randomUUID() }, jwtSecret, { expiresIn: '1h' });
}

test('buildPdfReport produces a valid multi-page %PDF-1.4 binary with xref and EOF', () => {
    const rows = Array.from({ length: 45 }, (_, idx) => ({
        skill: `Skill ${idx + 1}`,
        current: `${60 + (idx % 35)}%`,
        status: idx % 2 === 0 ? 'Verified' : 'In Progress'
    }));

    const pdf = buildPdfReport({
        title: 'SkillBridge Student Readiness Report',
        subtitle: 'Comprehensive multi-page verification export',
        generatedAt: '2026-12-18T10:00:00.000Z',
        metadata: { Student: 'Aarav Kulkarni', Role: 'Backend Developer', Locale: 'en-IN' },
        sections: [
            { heading: 'Summary', description: 'Generated directly from verified SkillBridge records.' },
            {
                heading: 'Skill Matrix',
                table: {
                    columns: [
                        { key: 'skill', label: 'Skill' },
                        { key: 'current', label: 'Current Level' },
                        { key: 'status', label: 'Verification' }
                    ],
                    rows
                }
            }
        ]
    });

    assert.ok(Buffer.isBuffer(pdf));
    const text = pdf.toString('latin1');
    assert.ok(text.startsWith('%PDF-1.4\n'));
    assert.ok(text.includes('xref\n'));
    assert.ok(text.includes('trailer\n'));
    assert.ok(text.trimEnd().endsWith('%%EOF'));
    assert.ok(text.includes('Page 2 of '));
});

test('CSV and XLSX builders escape formulas and produce valid UTF-8 BOM + OOXML ZIP archives', () => {
    assert.equal(csvCell('=SUM(A1:A2)'), '"\'=SUM(A1:A2)"');
    assert.equal(csvCell('+cmd|calc'), '"\'+cmd|calc"');

    const columns = [
        { key: 'name', label: 'Name' },
        { key: 'score', label: 'Score' }
    ];
    const rows = [
        { name: 'Node.js & Express', score: 92 },
        { name: '=1+1', score: 85 }
    ];

    const csv = buildCsvBuffer(columns, rows);
    assert.equal(csv[0], 0xef);
    assert.equal(csv[1], 0xbb);
    assert.equal(csv[2], 0xbf);
    assert.match(csv.toString('utf8'), /"'=1\+1"/);

    const xlsx = buildXlsxBuffer('Career Report', columns, rows);
    assert.equal(xlsx[0], 0x50); // P
    assert.equal(xlsx[1], 0x4b); // K
    assert.equal(xlsx[2], 0x03);
    assert.equal(xlsx[3], 0x04);
    const xlsxLatin = xlsx.toString('latin1');
    assert.ok(xlsxLatin.includes('[Content_Types].xml'));
    assert.ok(xlsxLatin.includes('xl/worksheets/sheet1.xml'));
    assert.ok(xlsxLatin.includes('xl/workbook.xml'));
});

test('reports router enforces role access and streams PDF, CSV, and XLSX exports', async (t) => {
    const mockReport = {
        templateId: 'student_career',
        locale: 'te',
        filenameBase: 'skillbridge-student-career-te',
        title: 'Student Career & Readiness Report',
        subtitle: 'Readiness summary',
        generatedAt: '2026-12-18T10:00:00.000Z',
        metadata: { Student: 'Test Student' },
        sections: [{ heading: 'Overview', description: 'Verified skill records.' }],
        table: {
            sheetName: 'Student',
            columns: [{ key: 'skill', label: 'Skill' }, { key: 'score', label: 'Score' }],
            rows: [{ skill: 'PostgreSQL', score: 88 }]
        }
    };

    const app = express();
    app.use((req, _res, next) => {
        const header = req.headers.authorization;
        if (header?.startsWith('Bearer ')) {
            req.user = jwt.verify(header.slice(7), jwtSecret);
        }
        next();
    });
    app.use('/api/reports', createReportsRouter({
        buildStudentCareerReport: async () => mockReport,
        buildCollegeCurriculumReport: async () => mockReport,
        buildIndustryWorkforceReport: async () => mockReport
    }));
    app.use(errorHandler);

    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));

    const base = `http://127.0.0.1:${server.address().port}`;
    const studentToken = signUser('student');
    const collegeToken = signUser('college');

    const templates = await (await fetch(`${base}/api/reports/templates?locale=mr`, {
        headers: { Authorization: `Bearer ${studentToken}` }
    })).json();
    assert.equal(templates.locale, 'mr');
    assert.equal(templates.templates[0].id, 'student_career');

    const forbidden = await fetch(`${base}/api/reports/student/career?format=pdf`, {
        headers: { Authorization: `Bearer ${collegeToken}` }
    });
    assert.equal(forbidden.status, 403);

    const pdfRes = await fetch(`${base}/api/reports/student/career?format=pdf&locale=te`, {
        headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    assert.ok(pdfBuf.toString('latin1').startsWith('%PDF-1.4'));

    const xlsxRes = await fetch(`${base}/api/reports/student/career?format=xlsx&locale=hi`, {
        headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal(xlsxRes.status, 200);
    const xlsxBuf = Buffer.from(await xlsxRes.arrayBuffer());
    assert.equal(xlsxBuf.subarray(0, 2).toString('ascii'), 'PK');

    const badFormat = await fetch(`${base}/api/reports/student/career?format=docx`, {
        headers: { Authorization: `Bearer ${studentToken}` }
    });
    assert.equal(badFormat.status, 422);

    assert.equal(getTemplatesForRole('industry', 'hi').templates[0].id, 'industry_workforce');
});
