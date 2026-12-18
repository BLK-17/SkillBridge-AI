import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { jwtSecret } from '../config/env.js';
import { errorHandler } from '../middleware/errorHandler.js';
import { createStudentCareerRouter } from '../routes/studentCareer.js';
import { askCareerMentor, buildPersonalizedRecommendations } from '../services/careerRecommendationService.js';

function tokenFor(role = 'student', userId = randomUUID()) {
    return {
        userId,
        token: jwt.sign({ userId, role, jti: randomUUID() }, jwtSecret, { expiresIn: '1h' })
    };
}

test('buildPersonalizedRecommendations ranks courses and projects from student skill gaps', async () => {
    const recs = await buildPersonalizedRecommendations(randomUUID(), {
        query: async () => ({
            rows: [{ name: 'Aarav', target_role: 'Backend Developer', hours_per_week: 12 }]
        }),
        getStudentSkillGaps: async () => ({
            targetRole: { name: 'Backend Developer' },
            gaps: [{ name: 'PostgreSQL', currentLevel: 30, targetLevel: 85, gap: 55, demandScore: 90 }]
        }),
        getCareerOutcomeSummary: async () => ({ readiness: { skillReadiness: 68 } })
    });

    assert.equal(recs.targetRole, 'Backend Developer');
    assert.equal(recs.readinessScore, 68);
    assert.equal(recs.courses[0].skill, 'PostgreSQL');
    assert.equal(recs.projects[0].skill, 'PostgreSQL');
});

test('askCareerMentor falls back gracefully with grounded SkillBridge context when AI providers fail', async () => {
    const result = await askCareerMentor({
        userId: randomUUID(),
        question: 'What should I study next?',
        deps: {
            query: async () => ({ rows: [] }),
            buildPersonalizedRecommendations: async () => ({
                targetRole: 'Backend Developer',
                readinessScore: 70,
                hoursPerWeek: 10,
                topGaps: [{ name: 'Docker', currentLevel: 20, targetLevel: 80, gap: 60 }],
                courses: [{ title: 'Docker Containers' }],
                projects: [{ title: 'Dockerized Three-Tier App' }]
            }),
            generateAI: async () => {
                throw new Error('Offline test outage');
            }
        }
    });

    assert.equal(result.source, 'fallback');
    assert.match(result.answer, /Docker/);
    assert.match(result.answer, /Backend Developer/);
});

test('studentCareerRouter enforces student role and supports goals CRUD + recommendations', async (t) => {
    const storedGoals = [];
    const mockQuery = async (sql, params = []) => {
        if (sql.includes('FROM learning_goals') && sql.includes('ORDER BY')) {
            return { rows: storedGoals.filter((g) => g.user_id === params[0]) };
        }
        if (sql.startsWith('INSERT INTO learning_goals')) {
            const row = {
                id: randomUUID(),
                user_id: params[0],
                title: params[1],
                category: params[2],
                target_skill: params[3],
                target_date: params[4],
                weekly_hours: params[5],
                progress_percent: params[6],
                status: 'active',
                milestones: JSON.parse(params[7]),
                notes: params[8]
            };
            storedGoals.push(row);
            return { rows: [row] };
        }
        if (sql.includes('FROM learning_goals WHERE id = $1')) {
            return { rows: storedGoals.filter((g) => g.id === params[0] && g.user_id === params[1]) };
        }
        if (sql.startsWith('UPDATE learning_goals')) {
            const row = storedGoals.find((g) => g.id === params[0] && g.user_id === params[1]);
            if (row) {
                row.title = params[2];
                row.progress_percent = params[3];
                row.status = params[4];
            }
            return { rows: row ? [row] : [] };
        }
        if (sql.startsWith('DELETE FROM learning_goals')) {
            const idx = storedGoals.findIndex((g) => g.id === params[0] && g.user_id === params[1]);
            if (idx === -1) return { rows: [] };
            const [removed] = storedGoals.splice(idx, 1);
            return { rows: [{ id: removed.id }] };
        }
        return { rows: [] };
    };

    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
        const header = req.headers.authorization;
        if (header?.startsWith('Bearer ')) req.user = jwt.verify(header.slice(7), jwtSecret);
        next();
    });
    app.use('/api/students/me/career', createStudentCareerRouter({
        query: mockQuery,
        buildPersonalizedRecommendations: async () => ({
            targetRole: 'Backend Developer',
            readinessScore: 75,
            topGaps: [],
            courses: [],
            projects: []
        })
    }));
    app.use(errorHandler);

    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    t.after(() => new Promise((resolve) => server.close(resolve)));

    const base = `http://127.0.0.1:${server.address().port}`;
    const student = tokenFor('student');
    const college = tokenFor('college');

    assert.equal((await fetch(`${base}/api/students/me/career/goals`, {
        headers: { Authorization: `Bearer ${college.token}` }
    })).status, 403);

    const created = await fetch(`${base}/api/students/me/career/goals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student.token}` },
        body: JSON.stringify({ title: 'Master Indexing', category: 'skill', targetSkill: 'PostgreSQL', weeklyHours: 8 })
    });
    assert.equal(created.status, 201);
    const goalId = (await created.json()).goal.id;

    const updated = await fetch(`${base}/api/students/me/career/goals/${goalId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${student.token}` },
        body: JSON.stringify({ status: 'completed', progressPercent: 100 })
    });
    assert.equal(updated.status, 200);
    assert.equal((await updated.json()).goal.status, 'completed');

    const del = await fetch(`${base}/api/students/me/career/goals/${goalId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${student.token}` }
    });
    assert.equal(del.status, 200);
});
