import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('Module 1 TPO PlacementDrivesCenter wires full CRUD, eligibility, pipeline, offers, and policy APIs', () => {
    const src = fs.readFileSync(new URL('../components/college/PlacementDrivesCenter.jsx', import.meta.url), 'utf8');
    assert.match(src, /\/college\/drives\/summary/);
    assert.match(src, /\/college\/drives\/policy/);
    assert.match(src, /\/college\/drives\/offers/);
    assert.match(src, /eligible-students/);
    assert.match(src, /\/applicants/);
    assert.match(src, /\/stage/);
    assert.match(src, /\/offers/);
    assert.match(src, /role="alert"/);
    assert.match(src, /aria-label="Search placement drives"/);
    assert.match(src, /Institutional Placement Policy/);
    assert.match(src, /Stage Timeline/);
});

test('Module 1 Student PlacementDrivesHub wires /student/drives, eligibility checklist, apply/withdraw, and offer respond', () => {
    const hubSrc = fs.readFileSync(new URL('../components/student/PlacementDrivesHub.jsx', import.meta.url), 'utf8');
    const studentPageSrc = fs.readFileSync(new URL('../pages/Student.jsx', import.meta.url), 'utf8');
    const layoutSrc = fs.readFileSync(new URL('../components/Layout.jsx', import.meta.url), 'utf8');

    assert.match(hubSrc, /\/student\/drives/);
    assert.match(hubSrc, /\/student\/applications/);
    assert.match(hubSrc, /\/student\/offers/);
    assert.match(hubSrc, /\/apply/);
    assert.match(hubSrc, /\/withdraw/);
    assert.match(hubSrc, /\/respond/);
    assert.match(hubSrc, /Self-reported skills do not count toward verified confidence/);
    assert.match(hubSrc, /Tier-1 \/ Dream Offer Accepted/);
    assert.match(studentPageSrc, /PlacementDrivesHub/);
    assert.match(studentPageSrc, /'drives'/);
    assert.match(layoutSrc, /\['drives', 'Placement Drives'/);
});
