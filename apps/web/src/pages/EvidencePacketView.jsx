import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
    AlertTriangle,
    ArrowLeft,
    Award,
    CheckCircle2,
    Code2,
    FileText,
    GitBranch,
    Lock,
    MessageSquare,
    ShieldAlert,
    ShieldCheck
} from 'lucide-react';
import { api } from '../lib/api';
import { ActionButton, Badge, Card, FormField, SkeletonBlock } from '../components/UI';

const LEVEL_BADGE = {
    proctored_verified: { variant: 'default', label: 'Proctored Verified' },
    server_verified: { variant: 'default', label: 'Server Verified' },
    ai_assisted: { variant: 'amber', label: 'AI-Assisted (Not Proctored)' },
    self_reported: { variant: 'slate', label: 'Self-Reported (Unverified)' }
};

export default function EvidencePacketView() {
    const { token } = useParams();
    const [loading, setLoading] = useState(true);
    const [packet, setPacket] = useState(null);
    const [passcodeRequired, setPasscodeRequired] = useState(false);
    const [meta, setMeta] = useState(null);
    const [passcode, setPasscode] = useState('');
    const [verifying, setVerifying] = useState(false);
    const [error, setError] = useState('');

    const fetchPacket = useCallback(async () => {
        if (!token) return;
        setLoading(true);
        setError('');
        try {
            const res = await api(`/public/evidence/${encodeURIComponent(token)}`);
            setPacket(res?.packet || null);
            setPasscodeRequired(false);
        } catch (err) {
            if (err?.code === 'PASSCODE_REQUIRED' || err?.status === 401) {
                setPasscodeRequired(true);
                setMeta(err?.data?.meta || null);
            } else {
                setError(err?.message || 'This evidence link is invalid, expired, or revoked.');
            }
        } finally {
            setLoading(false);
        }
    }, [token]);

    useEffect(() => {
        fetchPacket();
    }, [fetchPacket]);

    const handleVerifyPasscode = async (e) => {
        e.preventDefault();
        if (!passcode.trim() || verifying) return;
        setVerifying(true);
        setError('');
        try {
            const res = await api(`/public/evidence/${encodeURIComponent(token)}/verify`, {
                method: 'POST',
                body: { passcode: passcode.trim() }
            });
            setPacket(res?.packet || null);
            setPasscodeRequired(false);
            setPasscode('');
        } catch (err) {
            setError(err?.message || 'Invalid passcode.');
        } finally {
            setVerifying(false);
        }
    };

    const ev = packet?.evidence || {};
    const integrity = packet?.integrity || {};

    return (
        <main className="min-h-screen bg-paper px-4 py-10">
            <div className="max-w-4xl mx-auto space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-medium text-teal hover:underline">
                        <ArrowLeft size={14} /> Back to SkillBridge AI
                    </Link>
                    <Badge variant="slate">Read-Only Verified Evidence Packet</Badge>
                </div>

                {loading ? (
                    <Card><SkeletonBlock lines={6} /></Card>
                ) : passcodeRequired ? (
                    <Card className="max-w-md mx-auto space-y-4 py-8">
                        <div className="flex items-center gap-3">
                            <span className="w-10 h-10 rounded-xl bg-tealLight text-teal flex items-center justify-center">
                                <Lock size={20} />
                            </span>
                            <div>
                                <h1 className="text-lg font-bold text-ink">{meta?.title || 'Protected Evidence Packet'}</h1>
                                <p className="text-xs text-muted">Enter the shared passcode to unlock this read-only packet.</p>
                            </div>
                        </div>
                        {error && <p role="alert" className="rounded-xl border border-coral/30 bg-coralLight px-3 py-2 text-xs text-coral">{error}</p>}
                        <form onSubmit={handleVerifyPasscode} className="space-y-3">
                            <FormField id="pkt-passcode" label="Access Passcode" required>
                                <input
                                    id="pkt-passcode"
                                    type="password"
                                    required
                                    autoComplete="off"
                                    value={passcode}
                                    onChange={(e) => setPasscode(e.target.value)}
                                    className="w-full rounded-xl border border-border px-3 py-2 text-sm"
                                />
                            </FormField>
                            <ActionButton type="submit" variant="primary" loading={verifying} className="w-full">
                                Unlock Evidence Packet
                            </ActionButton>
                        </form>
                    </Card>
                ) : error || !packet ? (
                    <Card className="text-center py-10 space-y-3">
                        <ShieldAlert size={36} className="text-coral mx-auto" />
                        <h1 className="text-lg font-bold text-ink">Evidence Link Unavailable</h1>
                        <p className="text-sm text-muted max-w-md mx-auto">{error || 'This evidence packet could not be found.'}</p>
                    </Card>
                ) : (
                    <>
                        {/* Candidate Header & Integrity Status */}
                        <Card className="space-y-4">
                            <div className="flex flex-wrap items-start justify-between gap-4">
                                <div>
                                    <div className="flex flex-wrap items-center gap-2 mb-1">
                                        <Badge variant="slate">{ev.candidateRef}</Badge>
                                        <Badge variant={integrity.integrityStatus === 'verified' ? 'default' : integrity.integrityStatus === 'source_changed' ? 'amber' : 'coral'}>
                                            {integrity.integrityStatus === 'verified' ? 'Integrity Verified' : integrity.integrityStatus === 'source_changed' ? 'Source Changed' : 'Integrity Warning'}
                                        </Badge>
                                    </div>
                                    <h1 className="display text-2xl font-bold text-ink">{ev.displayName}</h1>
                                    <p className="text-sm text-muted">
                                        Target Role: <strong className="text-ink">{packet.targetRole}</strong>
                                        {ev.education?.branch ? ` · ${ev.education.branch}` : ''}
                                        {ev.education?.cohortYear ? ` · Cohort ${ev.education.cohortYear}` : ''}
                                    </p>
                                </div>
                                <div className="text-xs text-muted text-right space-y-1">
                                    <div>Expires: <strong className="text-ink">{String(packet.expiresAt || '').slice(0, 10)}</strong></div>
                                    {integrity.digestSha256 && (
                                        <div className="mono text-[11px]">SHA-256: {String(integrity.digestSha256).slice(0, 16)}…</div>
                                    )}
                                </div>
                            </div>
                            <p className="flex items-start gap-2 rounded-xl border border-border bg-paper/60 px-3 py-2 text-xs text-muted">
                                {integrity.integrityStatus === 'verified'
                                    ? <ShieldCheck size={15} className="text-teal shrink-0 mt-0.5" />
                                    : <AlertTriangle size={15} className="text-amber shrink-0 mt-0.5" />}
                                <span>{integrity.integrityNote} Private contact emails, phones, hidden tests, and internal credentials are intentionally redacted.</span>
                            </p>
                        </Card>

                        {/* Verified & Self-Reported Skills */}
                        {Array.isArray(ev.skills) && ev.skills.length > 0 && (
                            <Card className="space-y-3">
                                <h2 className="text-base font-semibold text-ink flex items-center gap-2"><CheckCircle2 size={16} className="text-teal" /> Skills &amp; Verification Status</h2>
                                <div className="grid gap-2 sm:grid-cols-2">
                                    {ev.skills.map((s) => {
                                        const lb = LEVEL_BADGE[s.verificationLevel] || LEVEL_BADGE.self_reported;
                                        return (
                                            <div key={s.skillName} className="rounded-xl border border-border p-3 text-xs space-y-1 bg-paper/30">
                                                <div className="flex items-center justify-between gap-2">
                                                    <strong className="text-sm text-ink">{s.skillName}</strong>
                                                    <Badge variant={lb.variant}>{lb.label}</Badge>
                                                </div>
                                                <div className="text-muted">
                                                    {s.confidenceScore != null ? `Verified confidence: ${s.confidenceScore}%` : `Self-reported level: ${s.selfReportedLevel ?? 0}% (not verified)`}
                                                    {s.relatedAssessment ? ` · ${s.relatedAssessment}` : ''}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </Card>
                        )}

                        {/* GitHub Project Evidence */}
                        {ev.github && (
                            <Card className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h2 className="text-base font-semibold text-ink flex items-center gap-2"><GitBranch size={16} className="text-teal" /> GitHub Project Evidence (@{ev.github.username})</h2>
                                    <Badge variant="slate">{ev.github.verificationSource}</Badge>
                                </div>
                                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                                    <div className="rounded-lg border border-border p-2.5"><span className="text-muted block">Public Repos</span><strong className="mono text-sm">{ev.github.publicRepos}</strong></div>
                                    <div className="rounded-lg border border-border p-2.5"><span className="text-muted block">Commits (90d)</span><strong className="mono text-sm">{ev.github.commits90d}</strong></div>
                                    <div className="rounded-lg border border-border p-2.5"><span className="text-muted block">Active Weeks</span><strong className="mono text-sm">{ev.github.activeWeeks90d}</strong></div>
                                    <div className="rounded-lg border border-border p-2.5"><span className="text-muted block">SHA Samples</span><strong className="mono text-sm">{ev.github.commitShaSampleCount}</strong></div>
                                </div>
                                <div className="grid gap-2 sm:grid-cols-2">
                                    {(ev.github.repositories || []).map((r) => (
                                        <a key={r.name} href={r.htmlUrl} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-border p-3 text-xs hover:border-teal/40 transition-colors block">
                                            <strong className="text-ink">{r.name}</strong>
                                            <p className="text-muted mt-0.5 line-clamp-2">{r.description || 'No description provided.'}</p>
                                            <div className="mt-1.5 flex gap-2 text-[11px] text-tealDark"><span>{r.language}</span><span>★ {r.stars}</span></div>
                                        </a>
                                    ))}
                                </div>
                                <p className="text-[11px] text-muted">{ev.github.integrityNote}</p>
                            </Card>
                        )}

                        {/* Coding Assessment Evidence */}
                        {Array.isArray(ev.codingAssessments) && ev.codingAssessments.length > 0 && (
                            <Card className="space-y-3">
                                <h2 className="text-base font-semibold text-ink flex items-center gap-2"><Code2 size={16} className="text-teal" /> Accepted Coding Assessments (Server Verified)</h2>
                                <div className="space-y-2 text-xs">
                                    {ev.codingAssessments.map((c, idx) => (
                                        <div key={`${c.problemTitle}-${idx}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3 bg-paper/30">
                                            <div>
                                                <strong className="text-sm text-ink">{c.problemTitle}</strong>
                                                <div className="text-muted">{c.difficulty} · {c.category} · {c.language}</div>
                                            </div>
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <Badge variant="default">Server Verified</Badge>
                                                <Badge variant="slate">{c.passedCount}/{c.totalCount} tests</Badge>
                                                {c.runtimeMs != null && <span className="mono text-muted">{c.runtimeMs}ms</span>}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </Card>
                        )}

                        {/* Mock Interview Evidence (Explicit AI-Assisted Label!) */}
                        {Array.isArray(ev.mockInterviews) && ev.mockInterviews.length > 0 && (
                            <Card className="space-y-3">
                                <h2 className="text-base font-semibold text-ink flex items-center gap-2"><MessageSquare size={16} className="text-teal" /> Mock Interview Evaluations</h2>
                                <div className="space-y-2.5 text-xs">
                                    {ev.mockInterviews.map((iv, idx) => (
                                        <div key={idx} className="rounded-xl border border-border p-3 space-y-2 bg-paper/30">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <strong className="text-sm text-ink">{iv.interviewType} — {iv.targetRole}</strong>
                                                <div className="flex items-center gap-1.5">
                                                    <Badge variant={iv.isProctored ? 'default' : 'amber'}>{iv.provenanceLabel}</Badge>
                                                    {iv.overallScore != null && <Badge variant="default">{Math.round(iv.overallScore)}%</Badge>}
                                                </div>
                                            </div>
                                            {iv.rubricScores?.length > 0 && (
                                                <div className="flex flex-wrap gap-1.5">
                                                    {iv.rubricScores.map((rc) => (
                                                        <Badge key={rc.label} variant="slate">{rc.label}: {Math.round(Number(rc.score || 0))}%</Badge>
                                                    ))}
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </Card>
                        )}

                        {/* Resume & ATS (Opt-in only) */}
                        {ev.resume && (
                            <Card className="space-y-2 text-xs">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h2 className="text-base font-semibold text-ink flex items-center gap-2"><FileText size={16} className="text-teal" /> Authorized Resume &amp; ATS Match</h2>
                                    {ev.resume.atsScore != null && <Badge variant="default">ATS {Math.round(ev.resume.atsScore)}%</Badge>}
                                </div>
                                <p className="text-muted">{ev.resume.title} · v{ev.resume.version} · Target: {ev.resume.targetRole} · Candidate-authorized self-submitted record</p>
                                {ev.resume.matchingSkills?.length > 0 && (
                                    <div className="flex flex-wrap gap-1.5">{ev.resume.matchingSkills.map((s) => <Badge key={s} variant="default">{s}</Badge>)}</div>
                                )}
                            </Card>
                        )}

                        {/* Certificates & Badges */}
                        {Array.isArray(ev.certificates) && ev.certificates.length > 0 && (
                            <Card className="space-y-3">
                                <h2 className="text-base font-semibold text-ink flex items-center gap-2"><Award size={16} className="text-teal" /> Digital Certificates</h2>
                                <div className="space-y-2 text-xs">
                                    {ev.certificates.map((cert) => (
                                        <div key={cert.verificationCode} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3 bg-paper/30">
                                            <div>
                                                <strong className="text-sm text-ink">{cert.title}</strong>
                                                <div className="text-muted">{cert.issuer} · {String(cert.issuedAt || '').slice(0, 10)}</div>
                                            </div>
                                            <Link to={cert.verificationPath} className="inline-flex items-center gap-1 font-semibold text-teal hover:underline">
                                                Verify ({cert.verificationCode})
                                            </Link>
                                        </div>
                                    ))}
                                </div>
                            </Card>
                        )}

                        {/* Placement Achievements */}
                        {ev.placementAchievements && (
                            <Card className="text-xs text-muted">
                                <strong className="text-sm text-ink block mb-1">Placement Achievements</strong>
                                Accepted campus offers: {ev.placementAchievements.acceptedOffersCount}
                                {ev.placementAchievements.tier1OrDreamPlaced ? ' · Tier-1 / Dream placement achieved' : ''}. {ev.placementAchievements.disclosureNote}
                            </Card>
                        )}
                    </>
                )}
            </div>
        </main>
    );
}
