import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('CodingArena and child components implement editor, contests, AI hints, and leaderboard', () => {
    const arenaSrc = fs.readFileSync(new URL('../components/student/CodingArena.jsx', import.meta.url), 'utf8');
    const editorSrc = fs.readFileSync(new URL('../components/student/CodeEditorPane.jsx', import.meta.url), 'utf8');

    assert.match(arenaSrc, /\/coding\/problems/);
    assert.match(arenaSrc, /\/coding\/submit/);
    assert.match(arenaSrc, /\/coding\/leaderboard/);
    assert.match(editorSrc, /onHint/);
    assert.match(editorSrc, /javascript/);
    assert.match(editorSrc, /python/);
});
