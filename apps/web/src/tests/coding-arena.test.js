import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('CodingArena and child components support all 7 languages, hidden test verdicts, editor tools, and admin manager', () => {
    const arenaSrc = fs.readFileSync(new URL('../components/student/CodingArena.jsx', import.meta.url), 'utf8');
    const editorSrc = fs.readFileSync(new URL('../components/student/CodeEditorPane.jsx', import.meta.url), 'utf8');
    const adminCodingSrc = fs.readFileSync(new URL('../components/admin/AdminCodingManager.jsx', import.meta.url), 'utf8');
    const adminPageSrc = fs.readFileSync(new URL('../pages/Admin.jsx', import.meta.url), 'utf8');

    assert.match(arenaSrc, /\/coding\/problems/);
    assert.match(arenaSrc, /\/coding\/languages/);
    assert.match(arenaSrc, /\/coding\/submit/);
    assert.match(arenaSrc, /\/coding\/leaderboard/);
    assert.match(arenaSrc, /\/ai\/engine\/coding-explain/);
    assert.match(arenaSrc, /Confidential test/);
    assert.match(arenaSrc, /Custom Input Output/);

    for (const lang of ['python', 'c', 'cpp', 'java', 'javascript', 'typescript', 'sql']) {
        assert.ok(editorSrc.includes(`${lang}:`), `CodeEditorPane missing language ${lang}`);
    }
    assert.match(editorSrc, /onHint/);
    assert.match(editorSrc, /onExplain/);
    assert.match(editorSrc, /Custom Input Console/);
    assert.match(editorSrc, /Replace All/);
    assert.match(editorSrc, /Fullscreen/);
    assert.match(editorSrc, /localStorage\.setItem/);

    assert.match(adminCodingSrc, /\/coding\/admin\/problems/);
    assert.match(adminCodingSrc, /validate-reference/);
    assert.match(adminCodingSrc, /generate-tests/);
    assert.match(adminCodingSrc, /rejudge/);
    assert.match(adminPageSrc, /AdminCodingManager/);
});
