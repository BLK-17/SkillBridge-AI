export function isVideoCaptureSupported() {
    return typeof navigator !== 'undefined'
        && Boolean(navigator.mediaDevices?.getUserMedia);
}

export function stopMediaStream(stream) {
    if (!stream || typeof stream.getTracks !== 'function') return 0;
    let stopped = 0;
    for (const track of stream.getTracks()) {
        try {
            track.stop();
            stopped += 1;
        } catch {
            // Ignore already-stopped track errors
        }
    }
    return stopped;
}

export function formatPracticeDuration(seconds = 0) {
    const safe = Math.max(0, Math.floor(Number(seconds) || 0));
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
