const labels = { checking: 'Checking saved session', connected: 'Session synced', reconnecting: 'Reconnecting to session', offline: 'Offline — draft stays in this browser' };

export default function InterviewLiveStatus({ connection = 'checking', snapshot, lastSyncedAt, onRetry,
  stage = 'Review your answer', generationSource, hasDraft = false, saving = false }) {
  const synced = typeof lastSyncedAt === 'number' && Number.isFinite(lastSyncedAt);
  const ended = snapshot && snapshot.status !== 'in_progress';
  return <section className="interview-live-status" aria-label="Live interview session">
    <header className="interview-live-header"><div><p className="interview-output-kicker">LIVE SESSION</p><h3>{ended ? 'Interview has ended' : stage}</h3></div>
      <span className={`interview-live-connection is-${connection}`} role="status">{labels[connection] || labels.checking}</span>
    </header>
    <div className="interview-live-details">
      <span>{snapshot ? `${snapshot.confirmedAnswers} of ${snapshot.totalQuestions} answers confirmed on server` : 'Saved answer count is being checked'}</span>
      <span>{saving ? 'Waiting for server confirmation' : hasDraft ? 'Answer draft — submit to confirm' : 'No unsubmitted answer draft'}</span>
      <span>{generationSource === 'ai' ? 'Current question: AI-generated' : generationSource === 'fallback' ? 'Current question: guided fallback' : 'Question source not recorded'}</span>
    </div>
    {synced && <p className="interview-live-note">Last synced <time dateTime={new Date(lastSyncedAt).toISOString()}>{new Date(lastSyncedAt).toLocaleTimeString()}</time> in this browser. Session sync does not verify AI provider availability.</p>}
    {connection !== 'connected' && <p className="interview-live-note">Your draft is not submitted automatically. {connection === 'offline' ? 'Reconnect to save answers and refresh saved progress.' : 'Keep your draft while the saved session reconnects.'}</p>}
    {connection !== 'connected' && <button type="button" onClick={onRetry} disabled={connection === 'offline'} className="voice-control">Retry session sync</button>}
  </section>;
}
