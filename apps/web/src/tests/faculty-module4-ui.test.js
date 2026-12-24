import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const WEB_SRC = path.resolve(import.meta.dirname, '..');

function read(relPath) {
    return fs.readFileSync(path.join(WEB_SRC, relPath), 'utf8');
}

test('Module 4 UI — Design tokens, tab props, routing, and API wiring', () => {
    const faculty = read('pages/Faculty.jsx');
    const hub = read('components/student/FacultyMentoringHub.jsx');
    const today = read('components/student/TodayAction.jsx');
    const layout = read('components/Layout.jsx');
    const student = read('pages/Student.jsx');

    // Zero shadowed flat Tailwind teal shades or invalid rose badge variants
    for (const [name, content] of [['Faculty.jsx', faculty], ['FacultyMentoringHub.jsx', hub], ['TodayAction.jsx', today]]) {
        assert.doesNotMatch(content, /\b(?:bg|text|border)-teal-\d+\b/, `${name} must not use shadowed teal-<shade> classes`);
        assert.doesNotMatch(content, /variant=['"]rose['"]/, `${name} must use coral instead of rose badge variant`);
    }

    // Tabs component contract uses activeKey (never activeTab)
    assert.match(faculty, /<Tabs[^>]*activeKey=/, 'Faculty.jsx must pass activeKey to Tabs');
    assert.match(hub, /<Tabs[^>]*activeKey=/, 'FacultyMentoringHub.jsx must pass activeKey to Tabs');
    assert.doesNotMatch(faculty, /<Tabs[^>]*activeTab=/);
    assert.doesNotMatch(hub, /<Tabs[^>]*activeTab=/);

    // Real backend API wiring in Faculty portal
    for (const endpoint of ['/faculty/me', '/faculty/dashboard', '/faculty/students', '/faculty/annotations', '/faculty/remediation-tasks', '/office-hours/availability', '/office-hours/bookings']) {
        assert.ok(faculty.includes(endpoint), `Faculty.jsx should call ${endpoint}`);
    }
    assert.ok(faculty.includes('Proctored Verified') && faculty.includes('Server Verified') && faculty.includes('Self Reported'), 'Faculty.jsx must distinguish skill verification levels');
    assert.ok(faculty.includes('privateNotes'), 'Faculty.jsx should separate private faculty-only notes');

    // Student Faculty Mentoring Hub API wiring
    for (const endpoint of ['/students/me/faculty-feedback', '/students/me/remediation-tasks', '/office-hours/slots', '/office-hours/bookings']) {
        assert.ok(hub.includes(endpoint), `FacultyMentoringHub.jsx should call ${endpoint}`);
    }
    assert.ok(hub.includes('Reschedule') && hub.includes('Submit Evidence'), 'FacultyMentoringHub.jsx should expose evidence submission and rescheduling');

    // TodayAction combined queue wiring
    assert.ok(today.includes('/students/me/action-queue'), 'TodayAction.jsx should fetch combined action queue');
    assert.ok(today.includes('Faculty Assigned') && today.includes('AI Remediation'), 'TodayAction.jsx must distinguish faculty-assigned vs AI-generated tasks');

    // Shell navigation & lazy routing
    for (const key of ['overview', 'students', 'reviews', 'annotations', 'remediation', 'office-hours']) {
        assert.ok(layout.includes(`'${key}'`), `Layout.jsx must register faculty nav item '${key}'`);
    }
    assert.ok(layout.includes("'mentoring'"), "Layout.jsx must register student 'mentoring' nav item");
    assert.ok(student.includes('FacultyMentoringHub'), 'Student.jsx must lazy-load FacultyMentoringHub');
    assert.ok(student.includes("section === 'mentoring'"), 'Student.jsx must render FacultyMentoringHub for mentoring section');
    assert.ok(student.includes('<TodayAction'), 'Student.jsx overview must render upgraded TodayAction component');
});
