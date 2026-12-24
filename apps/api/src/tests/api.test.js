import assert from 'node:assert/strict';
import { closeDatabase } from '../services/db.js';
import { createTestFixtureContext, DEFAULT_FIXTURE_PASSWORD } from './fixtures/dbTestFixtures.js';

const API_BASE = process.env.TEST_API_URL || 'http://localhost:4000/api';

async function request(path, options = {}) {
    const url = `${API_BASE}${path}`;
    const headers = {
        'Content-Type': 'application/json',
        ...(options.headers || {})
    };
    const res = await fetch(url, {
        ...options,
        headers
    });
    const data = await res.json().catch(() => null);
    return { status: res.status, data, ok: res.ok };
}

async function runTests() {
    console.log('--- Running SkillBridge API Integration Test Suite ---');
    console.log(`Targeting API at: ${API_BASE}\n`);

    let passed = 0;
    let failed = 0;
    const fixtures = createTestFixtureContext();
    let collegeUser = null;
    let studentUser = null;
    let industryUser = null;

    async function test(name, fn) {
        try {
            await fn();
            console.log(`PASS: ${name}`);
            passed++;
        } catch (err) {
            console.error(`FAIL: ${name}`);
            console.error(`      ${err.message}`);
            failed++;
        }
    }

    try {
        const market = await fixtures.ensureMarketRole({
            roleName: 'Backend Developer',
            skillNames: ['Node.js', 'PostgreSQL', 'Git']
        });
        const primarySkill = market.skills[0];
        const secondarySkill = market.skills[1] || market.skills[0];
        collegeUser = await fixtures.createCollegeFixture({
            label: 'api-suite',
            courses: [
                {
                    name: 'Backend Engineering Fundamentals',
                    skills: [{ skillId: primarySkill.id, coverageWeight: 1.0 }]
                }
            ]
        });
        studentUser = await fixtures.createStudentFixture({
            label: 'api-suite',
            targetRole: market.roleName,
            skills: [
                { skillId: primarySkill.id, currentLevel: 40, targetLevel: 85, source: 'self_reported' },
                ...(secondarySkill.id !== primarySkill.id
                    ? [{ skillId: secondarySkill.id, currentLevel: 35, targetLevel: 80, source: 'self_reported' }]
                    : [])
            ],
            assessments: [
                {
                    name: 'Backend Fundamentals Practice',
                    score: 74,
                    maxScore: 100,
                    skillId: primarySkill.id,
                    metadata: { skill: primarySkill.name, source: 'server_practice_v1' }
                }
            ],
            roadmapNodes: [
                { skillId: primarySkill.id, title: `Build ${primarySkill.name} APIs`, status: 'in-progress', progress: 35 }
            ]
        });
        industryUser = await fixtures.createIndustryFixture({ label: 'api-suite' });

    // 1. Health check
    await test('GET /api/health responds with 200 OK', async () => {
        const { status, data } = await request('/health');
        assert.equal(status, 200);
        assert.equal(data?.ok, true);
        assert.equal(data?.service, 'skillbridge-api');
    });

    // 2. Auth: invalid login returns 401
    await test('POST /api/auth/login with wrong credentials returns 401', async () => {
        const { status, data } = await request('/auth/login', {
            method: 'POST',
            body: JSON.stringify({ email: 'nonexistent@skillbridge.test', password: 'wrong' })
        });
        assert.equal(status, 401);
        assert.ok(data?.error);
    });

    // 3. Auth: college fixture login returns valid token
    let collegeToken = null;
    await test('POST /api/auth/login with isolated college fixture succeeds with token', async () => {
        const { status, data } = await request('/auth/login', {
            method: 'POST',
            body: JSON.stringify({
                email: collegeUser.email,
                password: DEFAULT_FIXTURE_PASSWORD
            })
        });
        assert.equal(status, 200);
        assert.ok(data?.token);
        assert.equal(data?.user?.role, 'college');
        collegeToken = data.token;
    });

    // 4. Role Authorization: college user cannot access student-private /api/students/me
    await test('Role Guard: College user receives 403 when accessing /api/students/me', async () => {
        assert.ok(collegeToken, 'collegeToken is required');
        const { status } = await request('/students/me', {
            headers: { Authorization: `Bearer ${collegeToken}` }
        });
        assert.equal(status, 403);
    });

    // 5. Auth: student fixture login returns valid token
    let studentToken = null;
    await test('POST /api/auth/login with isolated student fixture succeeds with token', async () => {
        const { status, data } = await request('/auth/login', {
            method: 'POST',
            body: JSON.stringify({
                email: studentUser.email,
                password: DEFAULT_FIXTURE_PASSWORD
            })
        });
        assert.equal(status, 200);
        assert.ok(data?.token);
        assert.equal(data?.user?.role, 'student');
        studentToken = data.token;
    });

    let industryToken = null;
    await test('POST /api/auth/login with isolated industry fixture succeeds with token', async () => {
        const { status, data } = await request('/auth/login', {
            method: 'POST',
            body: JSON.stringify({
                email: industryUser.email,
                password: DEFAULT_FIXTURE_PASSWORD
            })
        });
        assert.equal(status, 200);
        assert.ok(data?.token);
        assert.equal(data?.user?.role, 'industry');
        industryToken = data.token;
    });

    await test('Phase 7 institutional endpoints enforce role scope', async () => {
        assert.ok(collegeToken && studentToken && industryToken);
        const collegeView = await request('/college/me/intelligence/curriculum-gaps', {
            headers: { Authorization: `Bearer ${collegeToken}` }
        });
        assert.equal(collegeView.status, 200);
        const studentView = await request('/students/me/intelligence/industry-impact', {
            headers: { Authorization: `Bearer ${studentToken}` }
        });
        assert.equal(studentView.status, 200);
        const industryView = await request('/industry/intelligence/skill-signals', {
            headers: { Authorization: `Bearer ${industryToken}` }
        });
        assert.equal(industryView.status, 200);
        assert.equal((await request('/college/me/intelligence/curriculum-gaps', {
            headers: { Authorization: `Bearer ${studentToken}` }
        })).status, 403);
        assert.equal((await request('/industry/intelligence/skill-signals', {
            headers: { Authorization: `Bearer ${collegeToken}` }
        })).status, 403);
    });

    await test('Phase 8 student simulations are deterministic and role-scoped', async () => {
        const graphResponse = await request('/students/me/intelligence/graph', {
            headers: { Authorization: `Bearer ${studentToken}` }
        });
        assert.equal(graphResponse.status, 200);
        const skill = graphResponse.data?.skills?.[0];
        assert.ok(skill?.skillId);
        const simulation = await request('/students/me/intelligence/simulation', {
            method: 'POST',
            headers: { Authorization: `Bearer ${studentToken}` },
            body: JSON.stringify({ scenario: 'skill_addition', skillId: skill.skillId, simulatedLevel: 75 })
        });
        assert.equal(simulation.status, 200);
        assert.equal(simulation.data?.label, 'SIMULATION - NOT SAVED');
        assert.equal((await request('/students/me/intelligence/simulation', {
            method: 'POST',
            headers: { Authorization: `Bearer ${collegeToken}` },
            body: JSON.stringify({ scenario: 'skill_addition', skillId: skill.skillId, simulatedLevel: 75 })
        })).status, 403);
        assert.equal((await request('/students/me/intelligence/simulation', {
            method: 'POST',
            headers: { Authorization: `Bearer ${studentToken}` },
            body: JSON.stringify({ scenario: 'unsupported' })
        })).status, 400);
    });

    await test('Phase 9 passport is student-scoped and evidence-backed', async () => {
        const passport = await request('/students/me/passport', {
            headers: { Authorization: `Bearer ${studentToken}` }
        });
        assert.equal(passport.status, 200);
        assert.ok(Array.isArray(passport.data?.skills));
        assert.ok(passport.data?.readiness);
        assert.equal((await request('/students/me/passport', {
            headers: { Authorization: `Bearer ${collegeToken}` }
        })).status, 403);
    });

    // 6. Role Authorization: student user cannot access college-private /api/college/me/alignment
    await test('Role Guard: Student user receives 403 when accessing /api/college/me/alignment', async () => {
        assert.ok(studentToken, 'studentToken is required');
        const { status } = await request('/college/me/alignment', {
            headers: { Authorization: `Bearer ${studentToken}` }
        });
        assert.equal(status, 403);
    });

    // 7. Protected Route: /api/auth/me returns the authenticated user
    await test('GET /api/auth/me returns authenticated user details', async () => {
        const { status, data } = await request('/auth/me', {
            headers: { Authorization: `Bearer ${studentToken}` }
        });
        assert.equal(status, 200);
        assert.equal(data?.user?.role, 'student');
        assert.equal(data?.user?.email, studentUser.email);
    });

    // 8. Intelligence: shared skills endpoint is accessible to authenticated users
    await test('GET /api/intelligence/skills returns skills array', async () => {
        const { status, data } = await request('/intelligence/skills', {
            headers: { Authorization: `Bearer ${studentToken}` }
        });
        assert.equal(status, 200);
        assert.ok(Array.isArray(data?.skills || data));
    });

    // 9. Student Copilot must use authenticated student context and preserve RBAC
    await test('POST /api/ai/student-copilot returns grounded student context summary', async () => {
        const { status, data } = await request('/ai/student-copilot', {
            method: 'POST',
            headers: { Authorization: `Bearer ${studentToken}` },
            body: JSON.stringify({ message: 'What should I learn next?' })
        });
        if (status === 503) {
            assert.equal(data?.code, 'COPILOT_UNAVAILABLE');
        } else {
            assert.equal(status, 200);
            assert.equal(data?.success, true);
            assert.ok(data?.answer);
            assert.equal(data?.contextSummary?.targetRole, 'Backend Developer');
            assert.ok(Number(data?.contextSummary?.skillCount) > 0);
            assert.ok(Number(data?.contextSummary?.gapCount) > 0);
            assert.ok(Number(data?.contextSummary?.roadmapItems) > 0);
        }
    });

    await test('POST /api/ai/student-copilot rejects non-student roles', async () => {
        assert.ok(collegeToken, 'collegeToken is required');
        const { status, data } = await request('/ai/student-copilot', {
            method: 'POST',
            headers: { Authorization: `Bearer ${collegeToken}` },
            body: JSON.stringify({ message: 'What should I learn next?' })
        });
        assert.equal(status, 403);
        assert.equal(data?.code, 'STUDENT_REQUIRED');
    });

    await test('POST /api/ai/student-copilot validates empty messages', async () => {
        const { status, data } = await request('/ai/student-copilot', {
            method: 'POST',
            headers: { Authorization: `Bearer ${studentToken}` },
            body: JSON.stringify({ message: '   ' })
        });
        assert.equal(status, 400);
        assert.equal(data?.code, 'MESSAGE_REQUIRED');
    });

    await test('Student Copilot supports grounded Phase 1-4 intents', async () => {
        const questions = [
            ['skill gaps', 'What are my biggest skill gaps?', 'skill_gaps'],
            ['next learning', 'What should I learn next?', 'next_learning'],
            ['job match', 'Why is this job a match?', 'job_match'],
            ['readiness', 'Why is my readiness low?', 'readiness'],
            ['roadmap', 'Explain my roadmap.', 'roadmap'],
            ['job preparation', 'Prepare me for a job.', 'job_preparation'],
            ['interview', 'What should I practice for interview?', 'interview'],
            ['progress', 'How am I progressing?', 'progress'],
            ['unsupported', 'Tell me a joke.', 'general']
        ];

        for (const [label, message, intent] of questions) {
            const { status, data } = await request('/ai/student-copilot', {
                method: 'POST',
                headers: { Authorization: `Bearer ${studentToken}` },
                body: JSON.stringify({ message })
            });
            assert.equal(status, 200, label);
            assert.equal(data?.success, true, label);
            assert.ok(data?.answer, label);
            assert.equal(data?.contextSummary?.intent, intent, label);
            assert.equal(data?.contextSummary?.targetRole, 'Backend Developer', label);
        }
    });

    await test('Student Copilot does not accept an injected student identifier', async () => {
        const { status, data } = await request('/ai/student-copilot', {
            method: 'POST',
            headers: { Authorization: `Bearer ${studentToken}` },
            body: JSON.stringify({
                message: 'What should I learn next?',
                studentId: 'ec1e03ce-fd8c-44e9-91cc-512831997829'
            })
        });
        assert.equal(status, 200);
        assert.equal(data?.contextSummary?.targetRole, 'Backend Developer');
        assert.equal(data?.contextSummary?.studentId, undefined);
    });

    await test('Student Copilot rejects unauthenticated requests', async () => {
        const { status, data } = await request('/ai/student-copilot', {
            method: 'POST',
            body: JSON.stringify({ message: 'What should I learn next?' })
        });
        assert.equal(status, 401);
        assert.ok(data?.error);
    });

    // 10. AI Chat endpoint resilience
    await test('POST /api/ai/chat returns valid AI answer without crashing', async () => {
        const { status, data } = await request('/ai/chat', {
            method: 'POST',
            headers: { Authorization: `Bearer ${studentToken}` },
            body: JSON.stringify({
                message: 'What skills should I learn for software development?',
                context: {}
            })
        });
        assert.equal(status, 200);
        assert.ok(data?.answer);
        assert.ok(data?.success);
    });

    await test('POST /api/ai/chat carries mock interview weakness context into the existing Mentor', async () => {
        const { status, data } = await request('/ai/chat', {
            method: 'POST',
            headers: { Authorization: `Bearer ${studentToken}` },
            body: JSON.stringify({
                message: 'I struggled with REST API error handling during my Backend Developer mock interview. Can you explain REST API error handling with a practical example and give me one realistic interview practice problem?',
                context: {
                    targetRole: 'Backend Developer',
                    interviewContext: {
                        targetRole: 'Backend Developer',
                        interviewType: 'Technical',
                        difficulty: 'Medium',
                        weakArea: 'REST API error handling',
                        feedback: 'Needs a stronger practical debugging approach.',
                        recommendedPractice: ['Practice API failure scenarios.'],
                        score: 62,
                        status: 'completed'
                    }
                }
            })
        });
        assert.equal(status, 200);
        assert.ok(data?.answer);
        assert.equal(data.success, true);
        assert.equal(data.role, 'student');
        // Providers may paraphrase technical terms; validate topic relevance, not a fixed sentence.
        assert.match(data.answer, /REST|API|HTTP|status codes|exception|error handling/i);
    });

    // 10. Live-server integration: provider configuration belongs to the API process.
    await test('POST /api/ai/mock-interview/start creates a real session with the configured provider', async () => {
        {
            const { status, data } = await request('/ai/mock-interview/start', {
                method: 'POST',
                headers: { Authorization: `Bearer ${studentToken}` },
                body: JSON.stringify({
                    targetRole: 'Full Stack Developer',
                    interviewType: 'Technical'
                })
            });

            assert.equal(status, 200);
            assert.ok(data?.sessionId);
            assert.ok(data?.startedAt);
            assert.ok(data?.question?.question);
               assert.match(data.question.question, /introduce yourself|tell us .* yourself|projects?|background|working on recently/i);
            assert.equal(data?.status, 'in_progress');
        }
    });

    // 11. Verify persisted interview answers and follow-up questions.
    await test('POST /api/ai/mock-interview/answer creates a real follow-up question', async () => {
        {
            const startReq = await request('/ai/mock-interview/start', {
                method: 'POST',
                headers: { Authorization: `Bearer ${studentToken}` },
                body: JSON.stringify({
                    targetRole: 'Backend Developer',
                    interviewType: 'Technical'
                })
            });

            assert.equal(startReq.status, 200);
            const sessionId = startReq.data?.sessionId;
            assert.ok(sessionId);

            const answerReq = await request('/ai/mock-interview/answer', {
                method: 'POST',
                headers: { Authorization: `Bearer ${studentToken}` },
                body: JSON.stringify({
                    sessionId,
                    answerText: 'I would inspect the API logs, verify the failing dependency, and then patch the root cause with a targeted regression check.'
                })
            });

            assert.equal(answerReq.status, 200);
            assert.equal(answerReq.data?.sessionId, sessionId);
            assert.ok(answerReq.data?.question?.question || answerReq.data?.isComplete === true);
        }
    });

    // 12. Strict two-step tab-switch flow: first warning, then termination on the second switch
    await test('POST /api/ai/mock-interview/end warns once and terminates on the second tab switch', async () => {
        {
            const startReq = await request('/ai/mock-interview/start', {
                method: 'POST',
                headers: { Authorization: `Bearer ${studentToken}` },
                body: JSON.stringify({
                    targetRole: 'Frontend Developer',
                    interviewType: 'Technical'
                })
            });

            assert.equal(startReq.status, 200);
            const sessionId = startReq.data?.sessionId;
            assert.ok(sessionId);

            const warnReq = await request('/ai/mock-interview/end', {
                method: 'POST',
                headers: { Authorization: `Bearer ${studentToken}` },
                body: JSON.stringify({ sessionId, action: 'tab_warning' })
            });

            assert.equal(warnReq.status, 200);
            assert.equal(warnReq.data?.warningShown, true);
            assert.equal(warnReq.data?.status, 'in_progress');
            assert.equal(warnReq.data?.tabSwitchCount, 1);

            const restoreReq = await request(`/ai/mock-interview/session/${sessionId}`, {
                headers: { Authorization: `Bearer ${studentToken}` }
            });

            assert.equal(restoreReq.status, 200);
            assert.equal(restoreReq.data?.status, 'in_progress');
            assert.equal(restoreReq.data?.tabSwitchCount, 1);
            assert.ok(restoreReq.data?.startedAt);
            assert.ok(restoreReq.data?.question?.question);

            const terminateReq = await request('/ai/mock-interview/end', {
                method: 'POST',
                headers: { Authorization: `Bearer ${studentToken}` },
                body: JSON.stringify({ sessionId, action: 'tab_warning' })
            });

            assert.equal(terminateReq.status, 200);
            assert.equal(terminateReq.data?.status, 'terminated');
            assert.equal(terminateReq.data?.terminated, true);
            assert.equal(terminateReq.data?.terminationReason, 'TAB_SWITCH_SECOND_OCCURRENCE');
            assert.match(terminateReq.data?.reason || '', /tab was left again/i);
            assert.equal(terminateReq.data?.tabSwitchCount, 2);
            assert.ok(terminateReq.data?.questionsAttempted >= 0);

            const repeatReq = await request('/ai/mock-interview/end', {
                method: 'POST',
                headers: { Authorization: `Bearer ${studentToken}` },
                body: JSON.stringify({ sessionId, action: 'terminate', reason: 'TAB_SWITCH' })
            });

            assert.equal(repeatReq.status, 200);
            assert.equal(repeatReq.data?.status, 'terminated');
            assert.equal(repeatReq.data?.terminationReason, 'TAB_SWITCH_SECOND_OCCURRENCE');
        }
    });

    console.log(`\nResults: ${passed} passed, ${failed} failed`);
    if (failed > 0) {
        process.exitCode = 1;
    }
    } finally {
        await fixtures.cleanup();
        await closeDatabase();
    }
}

runTests().catch((err) => {
    console.error('Fatal test error:', err);
    process.exit(1);
});
