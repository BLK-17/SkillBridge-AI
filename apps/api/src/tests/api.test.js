import assert from 'node:assert/strict';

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

    // 3. Auth: college demo login returns valid token
    let collegeToken = null;
    await test('POST /api/auth/login with collegedemo succeeds with token', async () => {
        const { status, data } = await request('/auth/login', {
            method: 'POST',
            body: JSON.stringify({
                email: 'collegedemo@skillbridge.com',
                password: 'College@123'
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

    // 5. Auth: student demo login returns valid token
    let studentToken = null;
    await test('POST /api/auth/login with studentdemo succeeds with token', async () => {
        const { status, data } = await request('/auth/login', {
            method: 'POST',
            body: JSON.stringify({
                email: 'studentdemo@skillbridge.com',
                password: 'Student@123'
            })
        });
        assert.equal(status, 200);
        assert.ok(data?.token);
        assert.equal(data?.user?.role, 'student');
        studentToken = data.token;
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
        assert.equal(data?.user?.email, 'studentdemo@skillbridge.com');
    });

    // 8. Intelligence: shared skills endpoint is accessible to authenticated users
    await test('GET /api/intelligence/skills returns skills array', async () => {
        const { status, data } = await request('/intelligence/skills', {
            headers: { Authorization: `Bearer ${studentToken}` }
        });
        assert.equal(status, 200);
        assert.ok(Array.isArray(data?.skills || data));
    });

    // 9. AI Chat endpoint resilience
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

    console.log(`\nResults: ${passed} passed, ${failed} failed`);
    if (failed > 0) {
        process.exit(1);
    }
}

runTests().catch((err) => {
    console.error('Fatal test error:', err);
    process.exit(1);
});
