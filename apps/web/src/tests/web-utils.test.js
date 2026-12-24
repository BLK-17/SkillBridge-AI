import assert from 'node:assert/strict';
import { normalizeRole, isValidRole, getRoleHome, resolveApiUrl } from '../lib/api.js';

console.log('--- Running SkillBridge Web Utils Test Suite ---\n');

let passed = 0;
let failed = 0;

function test(name, fn) {
    try {
        fn();
        console.log(`PASS: ${name}`);
        passed++;
    } catch (err) {
        console.error(`FAIL: ${name}`);
        console.error(`      ${err.message}`);
        failed++;
    }
}

// 1. Role normalization
test('normalizeRole trims and lowercases roles', () => {
    assert.equal(normalizeRole('  STUDENT  '), 'student');
    assert.equal(normalizeRole('College'), 'college');
    assert.equal(normalizeRole('INDUSTRY'), 'industry');
    assert.equal(normalizeRole(null), '');
});

// 2. Role validation
test('isValidRole validates permitted platform roles', () => {
    assert.equal(isValidRole('student'), true);
    assert.equal(isValidRole('college'), true);
    assert.equal(isValidRole('industry'), true);
    assert.equal(isValidRole('admin'), false);
    assert.equal(isValidRole('faculty'), false);
    assert.equal(isValidRole(''), false);
});

// 3. Role home paths
test('getRoleHome returns appropriate path for valid roles', () => {
    assert.equal(getRoleHome('student'), '/student');
    assert.equal(getRoleHome('college'), '/college');
    assert.equal(getRoleHome('industry'), '/industry');
    assert.equal(getRoleHome('faculty'), '/faculty');
    assert.equal(getRoleHome('unknown'), '/login');
});

// 4. API URL resolution
test('resolveApiUrl returns fallback without crashing', () => {
    const url = resolveApiUrl();
    assert.ok(typeof url === 'string');
    assert.ok(url.includes('/api'));
});

console.log(`\nResults: ${passed} passed, ${failed} failed`);
if (failed > 0) {
    process.exit(1);
}
