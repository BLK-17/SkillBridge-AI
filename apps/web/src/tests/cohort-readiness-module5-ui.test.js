import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const WEB_SRC = path.resolve(import.meta.dirname, '..');

function read(relPath) {
    return fs.readFileSync(path.join(WEB_SRC, relPath), 'utf8');
}

test('Module 5 UI — CohortReadinessPanel, EarlyWarningSystem, Faculty drift, TodayAction, design tokens', () => {
    const panel = read('components/college/CohortReadinessPanel.jsx');
    const ews = read('components/college/EarlyWarningSystem.jsx');
    const faculty = read('pages/Faculty.jsx');
    const today = read('components/student/TodayAction.jsx');
    const layout = read('components/Layout.jsx');

    for (const [name, content] of [['CohortReadinessPanel.jsx', panel], ['EarlyWarningSystem.jsx', ews], ['Faculty.jsx', faculty], ['TodayAction.jsx', today]]) {
        assert.doesNotMatch(content, /\b(?:bg|text|border)-teal-\d+\b/, `${name} must not use shadowed teal-<shade> classes`);
        assert.doesNotMatch(content, /variant=['"]rose['"]/, `${name} must use coral instead of rose badge variant`);
    }

    assert.match(panel, /<Tabs[^>]*activeKey=/, 'CohortReadinessPanel must use activeKey on Tabs');
    assert.match(ews, /<Tabs[^>]*activeKey=/, 'EarlyWarningSystem must use activeKey on Tabs');
    assert.doesNotMatch(panel, /<Tabs[^>]*activeTab=/);

    // Real Module 5 API integrations
    for (const ep of ['/college/me/cohort-readiness', '/college/me/drift-alerts', '/college/me/interventions', '/college/me/cohort-audits', '/college/me/faculty-mentors']) {
        assert.ok(panel.includes(ep), `CohortReadinessPanel should call ${ep}`);
    }
    assert.ok(panel.includes('Self-reported skills are strictly excluded'), 'Must disclose self-reported exclusion');
    assert.ok(panel.includes('Market Source Status'), 'Must disclose market data freshness');

    // EarlyWarningSystem preserves legacy Market Warning Signals AND integrates CohortReadinessPanel
    assert.ok(ews.includes('CohortReadinessPanel'), 'EarlyWarningSystem must mount CohortReadinessPanel');
    assert.ok(ews.includes('/intelligence/early-warning'), 'EarlyWarningSystem must preserve legacy early-warning endpoint');

    // Faculty drift tab + nav
    assert.ok(faculty.includes('/faculty/drift-alerts') && faculty.includes('/faculty/interventions'), 'Faculty.jsx must integrate drift alerts & interventions');
    assert.ok(layout.includes("'drift'"), "Layout.jsx must include 'drift' nav entry for faculty");

    // Student TodayAction personal gap summary
    assert.ok(today.includes('/students/me/skill-gaps'), 'TodayAction.jsx should fetch student-isolated skill-gaps');
});
