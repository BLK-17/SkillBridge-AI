import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('CodingArena implements 3-pane workspace, starter-only reset, async submissions progress, and zero hidden-test labels', () => {
    const arenaSrc = fs.readFileSync(new URL('../components/student/CodingArena.jsx', import.meta.url), 'utf8');
    const editorSrc = fs.readFileSync(new URL('../components/student/CodeEditorPane.jsx', import.meta.url), 'utf8');
    const adminCodingSrc = fs.readFileSync(new URL('../components/admin/AdminCodingManager.jsx', import.meta.url), 'utf8');
    const adminPageSrc = fs.readFileSync(new URL('../pages/Admin.jsx', import.meta.url), 'utf8');

    assert.match(arenaSrc, /\/coding\/problems/);
    assert.match(arenaSrc, /\/coding\/languages/);
    assert.match(arenaSrc, /\/coding\/submit/);
    assert.match(arenaSrc, /\/coding\/submissions\//);
    assert.match(arenaSrc, /\/coding\/submissions\/public/);
    assert.match(arenaSrc, /\/cancel/);
    assert.match(arenaSrc, /\/retry/);
    assert.match(arenaSrc, /Idempotency-Key/);
    assert.match(arenaSrc, /Unavailable/);
    assert.match(arenaSrc, /Compare Attempts/);
    assert.match(arenaSrc, /\/bookmark/);
    assert.match(arenaSrc, /\/helpful/);
    assert.match(arenaSrc, /\/feedback/);
    assert.match(arenaSrc, /\/draft/);
    assert.match(arenaSrc, /TESTCASES PASSED/);
    assert.match(arenaSrc, /Latest Attempt:/);
    assert.match(arenaSrc, /Latest Score:/);
    assert.match(arenaSrc, /Back to Questions/);
    assert.match(arenaSrc, /Testcases Passed:/);
    assert.match(arenaSrc, /Testcases Executed/);
    assert.match(arenaSrc, /setLeftTab\('submissions'\)/);
    assert.match(arenaSrc, /Description/);
    assert.match(arenaSrc, /Editorial/);
    assert.match(arenaSrc, /Testcase/);
    assert.match(arenaSrc, /Test Result/);

    // Verify strictly NO hidden-test labels, counts, or disclosure strings appear in student UI
    assert.equal(/(hidden\s*test|confidential\s*test|hiddenPassed|hiddenTotal|hiddenCount|hiddenTestsConfidential)/i.test(arenaSrc), false);

    for (const lang of ['python', 'c', 'cpp', 'java', 'javascript', 'typescript', 'sql']) {
        assert.ok(editorSrc.includes(`${lang}:`), `CodeEditorPane missing language ${lang}`);
    }
    assert.match(editorSrc, /Reset Code/);
    assert.match(editorSrc, /Next Problem/);
    assert.match(editorSrc, /Save/);
    assert.match(editorSrc, /Format/);
    assert.match(editorSrc, /Find/);
    assert.match(editorSrc, /Fullscreen/);
    assert.match(editorSrc, /localStorage\.setItem/);

    assert.match(adminCodingSrc, /\/coding\/admin\/problems/);
    assert.match(adminCodingSrc, /\/coding\/workers\/health/);
    assert.match(adminCodingSrc, /\/coding\/admin\/feedback/);
    assert.match(adminCodingSrc, /durableJobs/);
    assert.match(adminPageSrc, /AdminCodingManager/);
});
