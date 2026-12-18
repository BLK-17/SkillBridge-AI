import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('Admin, NotificationBell, NotificationsCenter, and SupportTicketsPanel wire required endpoints', () => {
    const adminSrc = fs.readFileSync(new URL('../pages/Admin.jsx', import.meta.url), 'utf8');
    const bellSrc = fs.readFileSync(new URL('../components/NotificationBell.jsx', import.meta.url), 'utf8');
    const centerSrc = fs.readFileSync(new URL('../components/NotificationsCenter.jsx', import.meta.url), 'utf8');
    const supportSrc = fs.readFileSync(new URL('../components/SupportTicketsPanel.jsx', import.meta.url), 'utf8');

    assert.match(adminSrc, /\/admin\/overview/);
    assert.match(adminSrc, /\/admin\/ai-usage/);
    assert.match(bellSrc, /\/notifications/);
    assert.match(centerSrc, /\/notifications\/preferences/);
    assert.match(supportSrc, /\/support\/tickets/);
});
