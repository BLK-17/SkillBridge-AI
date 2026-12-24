import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../');
const DRAWER_PATH = path.join(ROOT, 'apps/web/src/components/AsyncJobsDrawer.jsx');
const DASHBOARD_PATH = path.join(ROOT, 'apps/web/src/components/admin/WorkerQueueDashboard.jsx');
const LAYOUT_PATH = path.join(ROOT, 'apps/web/src/components/Layout.jsx');
const ADMIN_PATH = path.join(ROOT, 'apps/web/src/pages/Admin.jsx');

test('Module 8 UI — AsyncJobsDrawer and WorkerQueueDashboard follow SkillBridge design tokens and wiring', () => {
    const drawer = fs.readFileSync(DRAWER_PATH, 'utf8');
    const dashboard = fs.readFileSync(DASHBOARD_PATH, 'utf8');
    const layout = fs.readFileSync(LAYOUT_PATH, 'utf8');
    const admin = fs.readFileSync(ADMIN_PATH, 'utf8');

    // No invalid Tailwind teal-* numeric utilities or invalid Badge variants
    for (const [name, src] of [['AsyncJobsDrawer', drawer], ['WorkerQueueDashboard', dashboard]]) {
        assert.equal(/\b(?:bg|text|border)-teal-\d+\b/.test(src), false, `${name} must use flat teal tokens, not teal-* shades`);
        assert.equal(/variant="rose"/.test(src), false, `${name} must not use unsupported rose Badge variant`);
        assert.equal(/\bactiveTab=/.test(src), false, `${name} must use <Tabs activeKey=...>`);
    }

    // AsyncJobsDrawer accessibility, SSE header auth (no JWT in query string), polling fallback & retry
    assert.ok(drawer.includes('role="dialog"'));
    assert.ok(drawer.includes('role="progressbar"'));
    assert.ok(drawer.includes('/jobs-queue/events'));
    assert.ok(drawer.includes('Authorization: `Bearer ${token}`'));
    assert.equal(/\?token=/.test(drawer), false, 'JWT must never be placed in SSE URL query string');
    assert.ok(drawer.includes('Last-Event-ID'));
    assert.ok(drawer.includes('Polling'));
    assert.ok(drawer.includes('/retry'));
    assert.ok(drawer.includes('/cancel'));
    assert.ok(drawer.includes('/history'));

    // WorkerQueueDashboard tabs, dual queue visibility, DLQ actions & Header children usage
    assert.ok(dashboard.includes('activeKey={tab}'));
    assert.ok(dashboard.includes('/jobs-queue/admin/metrics'));
    assert.ok(dashboard.includes('/jobs-queue/admin/dead-letter'));
    assert.ok(dashboard.includes('coding_judge_pg'));
    assert.ok(dashboard.includes('/requeue'));
    assert.ok(dashboard.includes('/abandon'));
    assert.equal(/<Header[\s\S]*?actions=/.test(dashboard), false, 'Header component renders children, not actions prop');

    // Global layout and admin integration
    assert.ok(layout.includes('AsyncJobsDrawer'));
    assert.ok(layout.includes("['workers', 'Workers & Queues'"));
    assert.ok(admin.includes('WorkerQueueDashboard'));
    assert.ok(admin.includes("section === 'workers'"));
});
