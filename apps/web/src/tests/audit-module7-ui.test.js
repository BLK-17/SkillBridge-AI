import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const WEB_SRC = path.resolve(import.meta.dirname, '..');

function read(relPath) {
    return fs.readFileSync(path.join(WEB_SRC, relPath), 'utf8');
}

test('Module 7 UI — AuditComplianceViewer, Admin routing, Layout nav, and design tokens', () => {
    const viewer = read('components/admin/AuditComplianceViewer.jsx');
    const admin = read('pages/Admin.jsx');
    const layout = read('components/Layout.jsx');

    assert.doesNotMatch(viewer, /\b(?:bg|text|border)-teal-\d+\b/, 'Must not use shadowed teal-<shade> classes');
    assert.doesNotMatch(viewer, /variant=['"]rose['"]/, 'Must use coral instead of rose badge variant');
    assert.match(viewer, /<Tabs[^>]*activeKey=/, 'Must use activeKey on Tabs');
    assert.doesNotMatch(viewer, /<Tabs[^>]*activeTab=/);

    for (const ep of [
        '/admin/audit-logs/summary',
        '/admin/audit-logs',
        '/admin/audit-logs/export.csv',
        '/admin/security-alerts',
        '/admin/security-alerts/scan',
        '/admin/compliance/retention',
        '/admin/compliance/retention/preview',
        '/admin/compliance/retention/execute',
        '/admin/compliance/health',
        '/admin/maintenance/history'
    ]) {
        assert.ok(viewer.includes(ep), `AuditComplianceViewer should call ${ep}`);
    }
    assert.ok(viewer.includes('APPROVE_CLEANUP'), 'Must require explicit approval confirmation phrase');
    assert.ok(viewer.includes('Legal Hold'), 'Must expose legal-hold protection UI');
    assert.ok(viewer.includes('never deleted automatically'), 'Must clarify audit retention policy');

    assert.ok(admin.includes('AuditComplianceViewer'), 'Admin.jsx must mount AuditComplianceViewer');
    assert.ok(admin.includes("section === 'audit'"), 'Admin.jsx must route /admin/audit');
    assert.ok(layout.includes("'audit'"), "Layout.jsx must register admin 'audit' nav item");
});
