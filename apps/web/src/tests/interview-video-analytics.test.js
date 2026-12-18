import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { formatPracticeDuration, stopMediaStream } from '../lib/interviewVideo.js';

test('interviewVideo helpers format timer and release all MediaStream tracks safely', () => {
    assert.equal(formatPracticeDuration(65), '01:05');
    let stops = 0;
    const stopped = stopMediaStream({
        getTracks: () => [{ stop: () => { stops += 1; } }, { stop: () => { stops += 1; } }]
    });
    assert.equal(stopped, 2);
    assert.equal(stops, 2);
});

test('VideoPracticePanel and InterviewAnalyticsPanel follow opt-in camera and PDF export patterns', () => {
    const videoSrc = fs.readFileSync(new URL('../components/student/VideoPracticePanel.jsx', import.meta.url), 'utf8');
    const analyticsSrc = fs.readFileSync(new URL('../components/student/InterviewAnalyticsPanel.jsx', import.meta.url), 'utf8');

    assert.match(videoSrc, /stopMediaStream/);
    assert.match(videoSrc, /Camera stays off until/);
    assert.match(analyticsSrc, /\/interview-analytics\/summary/);
    assert.match(analyticsSrc, /downloadWithAuth/);
});
