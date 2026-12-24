import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const WEB_SRC = path.resolve(import.meta.dirname, '..');

function read(relPath) {
    return fs.readFileSync(path.join(WEB_SRC, relPath), 'utf8');
}

test('Module 6 UI — WebhooksIntegrationsPanel, College routing, Layout nav, and design tokens', () => {
    const panel = read('components/college/WebhooksIntegrationsPanel.jsx');
    const college = read('pages/College.jsx');
    const layout = read('components/Layout.jsx');

    assert.doesNotMatch(panel, /\b(?:bg|text|border)-teal-\d+\b/, 'Must not use shadowed teal-<shade> classes');
    assert.doesNotMatch(panel, /variant=['"]rose['"]/, 'Must use coral instead of rose badge variant');
    assert.match(panel, /<Tabs[^>]*activeKey=/, 'Must use activeKey on Tabs');
    assert.doesNotMatch(panel, /<Tabs[^>]*activeTab=/);

    for (const ep of ['/webhooks', '/webhooks/deliveries', '/calendar/feeds', '/reports/college/placements.pdf', '/reports/college/placements.csv', '/reports/college/naac-nba.pdf', '/reports/college/naac-nba.csv']) {
        assert.ok(panel.includes(ep), `WebhooksIntegrationsPanel should call ${ep}`);
    }
    assert.ok(panel.includes('One-Time Signing Secret'), 'Must disclose one-time secret display');
    assert.ok(panel.includes('One-Time Calendar Subscription URL'), 'Must disclose one-time calendar URL display');
    assert.ok(panel.includes('Supporting data only'), 'Must disclaim NAAC/NBA accreditation template review');

    assert.ok(college.includes('WebhooksIntegrationsPanel'), 'College.jsx must lazy-load WebhooksIntegrationsPanel');
    assert.ok(layout.includes("'integrations'"), "Layout.jsx must register college 'integrations' nav entry");
});
