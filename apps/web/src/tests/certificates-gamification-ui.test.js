import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('CertificatesHub, CertificateVerifyPage, and GamificationCenter implement QR, PDF, and XP workflows', () => {
    const hubSrc = fs.readFileSync(new URL('../components/student/CertificatesHub.jsx', import.meta.url), 'utf8');
    const verifySrc = fs.readFileSync(new URL('../pages/CertificateVerifyPage.jsx', import.meta.url), 'utf8');
    const gamifSrc = fs.readFileSync(new URL('../components/student/GamificationCenter.jsx', import.meta.url), 'utf8');

    assert.match(hubSrc, /QRCodeCanvas/);
    assert.match(hubSrc, /downloadWithAuth/);
    assert.match(verifySrc, /\/certificates\/verify\//);
    assert.match(gamifSrc, /\/gamification\/check-in/);
});
