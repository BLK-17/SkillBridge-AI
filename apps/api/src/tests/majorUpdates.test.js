import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import express from 'express';
import jwt from 'jsonwebtoken';
import { query, closeDatabase } from '../services/db.js';
import { jwtSecret } from '../config/env.js';
import { roadmapRouter, refreshAdaptiveRoadmapForStudent } from '../routes/roadmap.js';
import { collegeRouter } from '../routes/college.js';
import { industryRouter, recalculateDemandScores } from '../routes/industry.js';
import { studentRouter } from '../routes/student.js';
import { authenticateToken, requireRole } from '../middleware/authMiddleware.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { getStudentSkillEvidence } from '../services/skillEvidenceService.js';
import { getStudentSkillGaps, getRoleSkillRequirements, getIndustrySkillSignal } from '../services/skillIntelligenceService.js';
import { pool } from '../services/db.js';

const student = randomUUID(), outsider = randomUUID(), college = randomUUID();
const industry = randomUUID(), otherCollege = randomUUID();
let server, base, skillId;
const token = (id = student, role = 'student') => jwt.sign({ userId: id, role }, jwtSecret, { expiresIn: '1h' });
const request = (path, method = 'GET', auth = token()) => fetch(base + path, {
    method, headers: { Authorization: `Bearer ${auth}` }
});

test.before(async () => {
    for (const [id, role] of [[student, 'student'], [outsider, 'student'], [college, 'college'], [industry, 'industry'], [otherCollege, 'college']]) {
        await query('INSERT INTO users(id,name,email,password_hash,role) VALUES($1,$2,$3,$4,$5)',
            [id, 'Major update fixture', `${id}@example.invalid`, 'test-only', role]);
    }
    await query("INSERT INTO student_profiles(user_id,target_role,hours_per_week) VALUES($1,'Backend Developer',10)", [student]);
    skillId = (await query("SELECT id FROM skills WHERE name='Git'")).rows[0].id;
    await query('INSERT INTO user_skills(user_id,skill_id,current_level,target_level,confidence) VALUES($1,$2,30,80,80)', [student, skillId]);
    const app = express();
    app.use(express.json());
    app.use('/roadmap', roadmapRouter);
    app.use('/college', authenticateToken, collegeRouter);
    app.use('/industry', authenticateToken, requireRole('industry'), industryRouter);
    app.use('/students', authenticateToken, requireRole('student'), studentRouter);
    app.use(errorHandler);
    server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.on('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
});

test('default interview refresh is valid and repeated recalculation keeps one roadmap and stable nodes', async () => {
    const first = await refreshAdaptiveRoadmapForStudent(student);
    assert.ok(first.nextFocus, 'the refresh response must include its calculated next learning step');
    const before = await query('SELECT id,activity_at FROM roadmap_nodes WHERE roadmap_id=$1 ORDER BY id', [first.id]);
    const second = await refreshAdaptiveRoadmapForStudent(student);
    assert.equal(second.id, first.id);
    assert.deepEqual((await query('SELECT id,activity_at FROM roadmap_nodes WHERE roadmap_id=$1 ORDER BY id', [second.id])).rows, before.rows);
    assert.equal((await query('SELECT count(*)::int AS n FROM roadmaps WHERE user_id=$1', [student])).rows[0].n, 1);
    const reloaded = await (await request('/roadmap/me')).json();
    assert.equal(reloaded.analysis.requiredWeeks, Math.ceil(reloaded.totalHours / reloaded.analysis.weeklyHours));
    assert.ok(reloaded.analysis.requiredWeeks > 0, 'stored roadmaps must include their real timeline estimate');
});

test('regeneration preserves completed learning activity and unlocks prerequisites without changing proficiency', async () => {
    const first = await refreshAdaptiveRoadmapForStudent(student, 'system');
    const node = (await query("SELECT id FROM roadmap_nodes WHERE roadmap_id=$1 AND metadata->>'roadmapKey'='programming-fundamentals'", [first.id])).rows[0];
    const problems = [0, 1, 2].map(index => ({ id: `practice-${index}`, title: `Exercise ${index + 1}`, solved: index === 0, exerciseIndex: index }));
    const saved = await fetch(base + `/roadmap/nodes/${node.id}/practice`, { method: 'PUT', headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ problems }) });
    assert.equal(saved.status, 200);
    assert.equal(Number((await saved.json()).node.progress), 33);
    await refreshAdaptiveRoadmapForStudent(student, 'system');
    const partial = await (await request('/roadmap/me')).json();
    assert.equal(Number(partial.nodes.find(item => item.id === node.id).data.progress), 33);
    assert.equal(partial.nodes.find(item => item.id === node.id).data.problems[0].solved, true);
    assert.equal((await request(`/roadmap/nodes/${node.id}/complete`, 'POST')).status, 200);
    const completedActivity = (await query('SELECT completed_at,activity_at FROM roadmap_nodes WHERE id=$1', [node.id])).rows[0];
    assert.equal((await request('/roadmap/optimize', 'POST')).status, 201);
    assert.equal((await query('SELECT status FROM roadmaps WHERE id=$1', [first.id])).rows[0].status, 'archived');
    await refreshAdaptiveRoadmapForStudent(student, 'system');
    const current = await (await request('/roadmap/me')).json();
    const nodes = (await query("SELECT metadata->>'roadmapKey' AS key,status,progress,completed_at,activity_at FROM roadmap_nodes WHERE roadmap_id=$1", [current.roadmap.id])).rows;
    assert.equal(nodes.find(n => n.key === 'programming-fundamentals').status, 'completed');
    assert.equal(Number(nodes.find(n => n.key === 'programming-fundamentals').progress), 100);
    assert.equal(nodes.find(n => n.key === 'programming-fundamentals').completed_at.toISOString(), completedActivity.completed_at.toISOString());
    assert.equal(nodes.find(n => n.key === 'programming-fundamentals').activity_at.toISOString(), completedActivity.activity_at.toISOString());
    assert.notEqual(nodes.find(n => n.key === 'python').status, 'locked');
    const regeneratedPractice = (await query("SELECT metadata->'practiceProblems' AS problems FROM roadmap_nodes WHERE roadmap_id=$1 AND metadata->>'roadmapKey'='programming-fundamentals'", [current.roadmap.id])).rows[0];
    assert.equal(regeneratedPractice.problems[0].solved, true);
    assert.equal((await query('SELECT current_level FROM user_skills WHERE user_id=$1 AND skill_id=$2', [student, skillId])).rows[0].current_level, '30.00');
});

test('roadmap mutations enforce role, ownership, prerequisites and idempotent completion', async () => {
    const roadmap = await refreshAdaptiveRoadmapForStudent(student, 'system');
    const locked = (await query("SELECT id FROM roadmap_nodes WHERE roadmap_id=$1 AND status='locked' LIMIT 1", [roadmap.id])).rows[0];
    for (const action of ['start', 'complete']) {
        assert.equal((await request(`/roadmap/nodes/${locked.id}/${action}`, 'POST')).status, 409);
        assert.equal((await request(`/roadmap/nodes/${locked.id}/${action}`, 'POST', token(outsider))).status, 404);
        assert.equal((await request(`/roadmap/nodes/${locked.id}/${action}`, 'POST', token(college, 'college'))).status, 403);
    }
    for (const [auth, expected] of [[token(), 409], [token(outsider), 404], [token(college, 'college'), 403]]) {
        const response = await fetch(base + `/roadmap/nodes/${locked.id}/practice`, { method: 'PUT', headers: { Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ problems: [{ id: 'p1', title: 'Practice', solved: true }] }) });
        assert.equal(response.status, expected);
    }
    const complete = (await query("SELECT id,completed_at FROM roadmap_nodes WHERE roadmap_id=$1 AND status='completed' LIMIT 1", [roadmap.id])).rows[0];
    assert.ok(complete);
    assert.equal((await request(`/roadmap/nodes/${complete.id}/complete`, 'POST')).status, 200);
    assert.equal((await request(`/roadmap/nodes/${complete.id}/start`, 'POST')).status, 200);
    const saved = (await query('SELECT status,completed_at FROM roadmap_nodes WHERE id=$1', [complete.id])).rows[0];
    assert.equal(saved.status, 'completed');
    assert.equal(saved.completed_at.toISOString(), complete.completed_at.toISOString());
});

test('one interview contributes one item per canonical skill even if aliases repeat', async () => {
    const session = (await query("INSERT INTO interview_sessions(user_id,target_role,interview_type,status,weak_skills,ended_at) VALUES($1,'Backend Developer','Technical','completed',$2,NOW()) RETURNING id", [student, JSON.stringify(['Git', 'git', 'GIT'])])).rows[0];
    try {
        const evidence = await getStudentSkillEvidence(student);
        const skill = evidence.skills.find(item => item.skillId === skillId);
        assert.equal(skill.evidence.filter(item => item.source === 'mock_interview' && item.sourceId === session.id).length, 1);
        assert.deepEqual(await getStudentSkillEvidence(student), evidence);
    } finally { await query('DELETE FROM interview_sessions WHERE id=$1', [session.id]); }
});

test('college cannot enumerate students without an explicit sharing relationship', async () => {
    const response = await request('/college/me/talent-pipeline', 'GET', token(college, 'college'));
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(JSON.stringify(body).includes(`${student}@example.invalid`), false);
    assert.equal(body.summary.verifiedStudents, 0);
});

test('student opt-in persists through profile reload and withdrawal removes talent discovery', async () => {
    const industryToken = token(industry, 'industry');
    const candidates = async () => (await (await request('/industry/candidates', 'GET', industryToken)).json()).some(row => row.id === student);
    assert.equal(await candidates(), false);
    for (const visible of [true, false]) {
        const saved = await fetch(base + '/students/me/profile', { method: 'PUT', headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ targetRole: 'Backend Developer', hoursPerWeek: 10, talentVisible: visible }) });
        assert.equal(saved.status, 200);
        assert.equal((await (await request('/students/me')).json()).talentVisible, visible);
        assert.equal(await candidates(), visible);
    }
});

test('reviewer consent scopes the college pipeline and withdrawal removes access immediately', async () => {
    await query("INSERT INTO student_project_progress(student_id,project_id,reviewer_id,pilot_consent) VALUES($1,'major-fixture',$2,TRUE)", [student, college]);
    const own = await (await request('/college/me/talent-pipeline', 'GET', token(college, 'college'))).json();
    assert.equal(own.summary.verifiedStudents, 1);
    assert.equal(JSON.stringify(own).includes(`${student}@example.invalid`), false);
    const other = await (await request('/college/me/talent-pipeline', 'GET', token(otherCollege, 'college'))).json();
    assert.equal(other.summary.verifiedStudents, 0);
    await query('UPDATE student_project_progress SET pilot_consent=FALSE WHERE student_id=$1', [student]);
    assert.equal((await (await request('/college/me/talent-pipeline', 'GET', token(college, 'college'))).json()).summary.verifiedStudents, 0);
});

test('industry requirements reach college and student APIs without multiplying survey or district totals', async () => {
    const role = randomUUID(), skill = randomUUID();
    const districts = (await query('SELECT id FROM districts LIMIT 2')).rows.map(row => row.id);
    assert.equal(districts.length, 2);
    let posting;
    try {
        await query('INSERT INTO job_roles(id,name) VALUES($1,$2)', [role, `Audit role ${role}`]);
        await query('INSERT INTO skills(id,name) VALUES($1,$2)', [skill, `Audit skill ${skill}`]);
        for (const district of districts) await query('INSERT INTO skill_demand_scores(skill_id,job_role_id,district_id,demand_score) VALUES($1,$2,$3,40)', [skill, role, district]);
        for (const score of [40, 80]) await query('INSERT INTO employer_surveys(industry_user_id,job_role_id,skill_id,demand_level) VALUES($1,$2,$3,$4)', [industry, role, skill, score]);
        const response = await fetch(base + '/industry/job-postings', { method: 'POST', headers: { Authorization: `Bearer ${token(industry, 'industry')}`, 'Content-Type': 'application/json' },
            body: JSON.stringify({ title: 'Audit requirement', companyName: 'Audit fixture', jobRoleId: role, districtId: districts[0], openings: 3, skills: [{ skillId: skill, requiredLevel: 75, importance: 80 }] }) });
        const payload = await response.json();
        assert.equal(response.status, 201, JSON.stringify(payload));
        posting = payload.posting.id;
        const requirements = await getRoleSkillRequirements(role);
        assert.equal(requirements.skills[0].totalOpenings, 3);
        assert.equal(requirements.skills[0].requiredLevel, 75);
        const signal = await getIndustrySkillSignal(skill);
        assert.equal(signal.totalOpenings, 3);
        assert.equal(signal.postingCount, 1);
        assert.ok(signal.demandScore <= 100);
        const demand = (await query('SELECT demand_count FROM skill_demand_scores WHERE skill_id=$1 AND district_id=$2', [skill, districts[0]])).rows[0];
        assert.equal(Number(demand.demand_count), 1);
        const gaps = await (await request('/college/me/intelligence/curriculum-gaps', 'GET', token(college, 'college'))).json();
        assert.ok(gaps.skills.some(row => row.skillId === skill && row.totalOpenings === 3));
        await query('UPDATE student_profiles SET target_role=$2 WHERE user_id=$1', [student, `Audit role ${role}`]);
        assert.equal((await getStudentSkillGaps(student)).gaps.find(row => row.skillId === skill).gap, 75);
        assert.equal((await request('/industry/candidates', 'GET', token())).status, 403);
        assert.equal((await request('/students/me', 'GET', token(industry, 'industry'))).status, 403);
        assert.equal((await request(`/industry/job-postings/${posting}`, 'DELETE', token(industry, 'industry'))).status, 200);
        posting = null;
        assert.equal(Number((await query('SELECT demand_count FROM skill_demand_scores WHERE skill_id=$1 AND district_id=$2', [skill, districts[0]])).rows[0].demand_count), 0);
    } finally {
        if (posting) await query('DELETE FROM job_postings WHERE id=$1', [posting]);
        await query('DELETE FROM employer_surveys WHERE skill_id=$1', [skill]);
        await query('DELETE FROM skills WHERE id=$1', [skill]);
        await query('DELETE FROM job_roles WHERE id=$1', [role]);
        await query("UPDATE student_profiles SET target_role='Backend Developer' WHERE user_id=$1", [student]);
    }
});

test('demand recalculation failures propagate instead of reporting false success', async () => {
    await assert.rejects(() => recalculateDemandScores(async () => { throw new Error('Injected recalculation failure'); }), /Injected/);
});

test('job publication rejects invalid and unknown fields before persistence', async () => {
    const role = (await query('SELECT id FROM job_roles LIMIT 1')).rows[0].id;
    const district = (await query('SELECT id FROM districts LIMIT 1')).rows[0].id;
    const valid = { title: 'Fixture role', companyName: 'Fixture company', jobRoleId: role, districtId: district,
        openings: 2, skills: [{ skillId, requiredLevel: 70, importance: 80 }] };
    const count = async () => Number((await query('SELECT count(*) AS n FROM job_postings WHERE industry_user_id=$1', [industry])).rows[0].n);
    const before = await count();
    for (const invalid of [{ title: {} }, { jobRoleId: randomUUID() }, { districtId: randomUUID() },
        { districtId: '' }, { openings: Infinity }, { openings: 1.5 }, { experienceMin: 5, experienceMax: 2 },
        { skills: [{ skillId, requiredLevel: 'bad' }] }]) {
        const response = await fetch(base + '/industry/job-postings', { method: 'POST', headers: { Authorization: `Bearer ${token(industry, 'industry')}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ...valid, ...invalid }) });
        assert.equal(response.status, 400);
    }
    assert.equal(await count(), before);
});

test('placements remain scoped to their owning institution', async () => {
    const placement = (await query("INSERT INTO placement_outcomes(student_user_id,institution_user_id,placement_status) VALUES($1,$2,'placed') RETURNING id", [student, college])).rows[0];
    try {
        const own = await (await request('/college/me/placements', 'GET', token(college, 'college'))).json();
        const other = await (await request('/college/me/placements', 'GET', token(otherCollege, 'college'))).json();
        assert.equal(own.summary.totalOutcomes, 1);
        assert.equal(other.summary.totalOutcomes, 0);
        assert.equal(JSON.stringify(other).includes(placement.id), false);
    } finally { await query('DELETE FROM placement_outcomes WHERE id=$1', [placement.id]); }
});

test('missing accounts and database outages never return a fabricated student profile', async t => {
    assert.equal((await request('/students/me', 'GET', token(randomUUID()))).status, 404);
    t.mock.method(pool, 'query', async () => { throw new Error('Injected database outage'); });
    const response = await request('/students/me');
    assert.equal(response.status, 503);
    assert.equal(JSON.stringify(await response.json()).includes('Student Demo'), false);
});

test.after(async () => {
    try { await query('DELETE FROM users WHERE id=ANY($1::uuid[])', [[student, outsider, college, industry, otherCollege]]); }
    finally {
        if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
        await closeDatabase();
    }
});
