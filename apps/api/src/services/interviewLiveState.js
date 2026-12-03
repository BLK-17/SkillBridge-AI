const durationMinutes = new Map([['15 min', 15], ['30 min', 30], ['45 min', 45]]);

function timestamp(value) {
    if (!(value instanceof Date) && typeof value !== 'string') return null;
    const milliseconds = new Date(value).getTime();
    return Number.isFinite(milliseconds) ? milliseconds : null;
}

// This read-only projection exposes timing and confirmed progress, never answer
// text, feedback, account details or provider state. Unknown legacy timing stays
// unknown rather than granting a new timebox on every heartbeat.
export function buildInterviewLiveState(row) {
    const server = timestamp(row.server_now);
    if (server === null) throw new TypeError('Live interview server time is unavailable.');
    const started = timestamp(row.created_at);
    const minutes = durationMinutes.get(row.duration);
    const confirmedAnswers = Number(row.responses_count);
    if (!Number.isInteger(confirmedAnswers) || confirmedAnswers < 0) throw new TypeError('Invalid confirmed interview progress.');
    return {
        sessionId: row.id,
        status: row.status,
        serverNow: new Date(server).toISOString(),
        startedAt: started === null ? null : new Date(started).toISOString(),
        expiresAt: started === null || !minutes ? null : new Date(started + minutes * 60000).toISOString(),
        confirmedAnswers,
        totalQuestions: 5,
        currentQuestionId: row.status === 'in_progress' && confirmedAnswers < 5 ? row.current_question_id || null : null,
        reportAvailable: row.report_available === true
    };
}
