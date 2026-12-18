import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('Student Career UI panels follow design system and API integration patterns', () => {
    const goalsSrc = fs.readFileSync(new URL('../components/student/LearningGoalsPanel.jsx', import.meta.url), 'utf8');
    const recsSrc = fs.readFileSync(new URL('../components/student/RecommendationsPanel.jsx', import.meta.url), 'utf8');
    const mentorSrc = fs.readFileSync(new URL('../components/student/CareerMentorPanel.jsx', import.meta.url), 'utf8');

    assert.match(goalsSrc, /\/students\/me\/career\/goals/);
    assert.match(goalsSrc, /ProgressRing/);
    assert.match(recsSrc, /\/students\/me\/career\/recommendations/);
    assert.match(mentorSrc, /\/students\/me\/career\/mentor\/ask/);
});
