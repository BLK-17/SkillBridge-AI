import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('College drives and Industry workforce components enforce expected endpoints', () => {
    const drivesSrc = fs.readFileSync(new URL('../components/college/PlacementDrivesCenter.jsx', import.meta.url), 'utf8');
    const companiesSrc = fs.readFileSync(new URL('../components/college/CompanyPartnersCenter.jsx', import.meta.url), 'utf8');
    const wfSrc = fs.readFileSync(new URL('../components/industry/WorkforceAnalyticsPanel.jsx', import.meta.url), 'utf8');
    const talentSrc = fs.readFileSync(new URL('../components/industry/TalentDiscoveryPanel.jsx', import.meta.url), 'utf8');

    assert.match(drivesSrc, /\/college\/drives/);
    assert.match(companiesSrc, /\/college\/drives\/companies/);
    assert.match(wfSrc, /\/workforce\/analytics/);
    assert.match(talentSrc, /\/workforce\/talent/);
});
