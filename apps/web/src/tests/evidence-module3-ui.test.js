import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('Module 3 EvidencePacketView and App.jsx wire public /evidence/:token route safely', () => {
    const viewSrc = fs.readFileSync(new URL('../pages/EvidencePacketView.jsx', import.meta.url), 'utf8');
    const appSrc = fs.readFileSync(new URL('../App.jsx', import.meta.url), 'utf8');

    assert.match(appSrc, /path="\/evidence\/:token"/);
    assert.match(appSrc, /EvidencePacketView/);
    assert.match(viewSrc, /\/public\/evidence\//);
    assert.match(viewSrc, /\/verify/);
    assert.match(viewSrc, /PASSCODE_REQUIRED/);
    assert.match(viewSrc, /SHA-256/);
    assert.match(viewSrc, /Read-Only Verified Evidence Packet/);
    assert.match(viewSrc, /AI-Assisted \(Not Proctored\)/);
    assert.doesNotMatch(viewSrc, /\b(?:bg|text|border)-teal-\d{2,3}\b/);
});

test('Module 3 TalentDiscoveryPanel and RecruiterPipeline wire discovery, comparison, shortlists, packets, and access logs', () => {
    const talentSrc = fs.readFileSync(new URL('../components/industry/TalentDiscoveryPanel.jsx', import.meta.url), 'utf8');
    const pipeSrc = fs.readFileSync(new URL('../components/industry/RecruiterPipeline.jsx', import.meta.url), 'utf8');

    assert.match(talentSrc, /\/industry\/talent/);
    assert.match(talentSrc, /\/workforce\/talent/);
    assert.match(talentSrc, /\/industry\/shortlists/);
    assert.match(talentSrc, /\/evidence-packets/);
    assert.match(talentSrc, /Compare/);
    assert.doesNotMatch(talentSrc, /\b(?:bg|text|border)-teal-\d{2,3}\b/);

    assert.match(pipeSrc, /\/jobs\/recruiter\/applications/);
    assert.match(pipeSrc, /\/industry\/shortlists/);
    assert.match(pipeSrc, /\/evidence-packets/);
    assert.match(pipeSrc, /\/revoke/);
    assert.match(pipeSrc, /\/renew/);
    assert.match(pipeSrc, /\/access-logs/);
    assert.doesNotMatch(pipeSrc, /\b(?:bg|text|border)-teal-\d{2,3}\b/);
});
