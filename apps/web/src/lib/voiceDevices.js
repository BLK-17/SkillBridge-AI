// A browser permission prompt may remain unanswered indefinitely.
export function hasInterviewFeedback(data) {
  return typeof data?.feedbackSummary === 'string' && data.feedbackSummary.trim().length > 0;
}

export function requestVoiceDevices(mediaDevices, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    let expired = false;
    const timer = setTimeout(() => {
      expired = true;
      reject(new Error('Device access timed out. Allow microphone and camera access, retry, or use text interview instead.'));
    }, timeoutMs);
    Promise.resolve().then(() => mediaDevices.getUserMedia({ audio: true, video: true }))
      .then(stream => {
        clearTimeout(timer);
        if (expired) stream.getTracks().forEach(track => track.stop());
        else resolve(stream);
      }, error => {
        clearTimeout(timer);
        if (!expired) reject(error);
      });
  });
}
