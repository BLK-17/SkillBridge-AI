import { useCallback, useEffect, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { Award, Download, ExternalLink, Plus, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { downloadWithAuth } from '../../lib/exportClient';
import { ActionButton, Badge, Card, EmptyState, FormField, Header, Modal, ToastBanner } from '../UI';

export default function CertificatesHub() {
    const [certificates, setCertificates] = useState([]);
    const [eligible, setEligible] = useState([]);
    const [selectedKey, setSelectedKey] = useState('');
    const [loading, setLoading] = useState(true);
    const [open, setOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState(null);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const [certRes, eligRes] = await Promise.all([
                api('/certificates'),
                api('/certificates/eligible').catch(() => ({ eligible: [] }))
            ]);
            setCertificates(Array.isArray(certRes?.certificates) ? certRes.certificates : []);
            const eligibleItems = Array.isArray(eligRes?.eligible) ? eligRes.eligible : [];
            setEligible(eligibleItems);
            if (eligibleItems.length) {
                setSelectedKey((prev) => prev || `${eligibleItems[0].evidenceType}:${eligibleItems[0].evidenceId}`);
            } else {
                setSelectedKey('');
            }
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load certificates.' });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const handleIssue = async (e) => {
        e.preventDefault();
        if (!selectedKey || saving) return;
        const [evidenceType, evidenceId] = selectedKey.split(':');
        if (!evidenceType || !evidenceId) return;
        setSaving(true);
        try {
            const res = await api('/certificates/issue', {
                method: 'POST',
                body: { evidenceType, evidenceId }
            });
            if (res?.certificate) {
                setCertificates((prev) => [res.certificate, ...prev]);
                setEligible((prev) => {
                    const next = prev.filter((item) => `${item.evidenceType}:${item.evidenceId}` !== selectedKey);
                    setSelectedKey(next.length ? `${next[0].evidenceType}:${next[0].evidenceId}` : '');
                    return next;
                });
                setOpen(false);
                setToast({ variant: 'success', message: `Issued verified certificate ${res.certificate.verification_code}.` });
            }
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Failed to issue certificate.' });
        } finally {
            setSaving(false);
        }
    };

    const selectedItem = eligible.find((item) => `${item.evidenceType}:${item.evidenceId}` === selectedKey) || null;

    const downloadPdf = async (cert) => {
        try {
            await downloadWithAuth(`/certificates/${cert.id}/pdf`, `skillbridge-certificate-${cert.verification_code}.pdf`);
            setToast({ variant: 'success', message: 'Certificate PDF downloaded.' });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Failed to download certificate PDF.' });
        }
    };

    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://skillbridge.local';

    return (
        <div className="p-6 lg:p-10 max-w-6xl space-y-6">
            <Header
                eyebrow="Verified Credentials"
                title="Digital Certificates & QR Verification"
                description="Generate QR-verifiable certificates for completed milestones and download formatted PDF copies."
            >
                <ActionButton type="button" variant="primary" icon={Plus} onClick={() => setOpen(true)}>
                    Issue Credential
                </ActionButton>
            </Header>

            {toast && <ToastBanner variant={toast.variant} message={toast.message} onDismiss={() => setToast(null)} />}

            {loading ? (
                <Card><p className="text-sm text-muted">Loading certificate history…</p></Card>
            ) : !certificates.length ? (
                <EmptyState
                    icon={Award}
                    title="No digital certificates issued yet"
                    description="Issue a verified SkillBridge certificate to generate a public QR verification link and PDF export."
                    action={{ label: 'Issue Certificate', onClick: () => setOpen(true), variant: 'primary' }}
                />
            ) : (
                <div className="grid gap-5 md:grid-cols-2">
                    {certificates.map((cert) => {
                        const verifyUrl = `${origin}/verify/${cert.verification_code}`;
                        return (
                            <Card key={cert.id} className="flex flex-col justify-between gap-4">
                                <div className="flex items-start justify-between gap-4">
                                    <div className="space-y-1.5 min-w-0">
                                        <div className="flex items-center gap-2">
                                            <Badge variant={cert.status === 'active' ? 'default' : 'coral'}>
                                                <ShieldCheck size={12} /> {cert.status}
                                            </Badge>
                                            {cert.skill_name && <Badge variant="slate">{cert.skill_name}</Badge>}
                                        </div>
                                        <h3 className="text-base font-semibold text-ink">{cert.title}</h3>
                                        <p className="mono text-xs text-teal">{cert.verification_code}</p>
                                        <p className="text-xs text-muted">
                                            Issued {String(cert.issued_at || '').slice(0, 10)}
                                            {cert.score != null ? ` · Score: ${Math.round(Number(cert.score))}%` : ''}
                                        </p>
                                    </div>
                                    <div className="p-2 rounded-xl border border-border bg-white shrink-0">
                                        <QRCodeCanvas value={verifyUrl} size={76} includeMargin={false} />
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                                    <Link
                                        to={`/verify/${cert.verification_code}`}
                                        className="inline-flex items-center gap-1 text-xs font-medium text-teal hover:underline"
                                    >
                                        Public Verify Page <ExternalLink size={12} />
                                    </Link>
                                    <ActionButton type="button" size="sm" variant="outline" icon={Download} onClick={() => downloadPdf(cert)}>
                                        Download PDF
                                    </ActionButton>
                                </div>
                            </Card>
                        );
                    })}
                </div>
            )}

            <Modal open={open} onClose={() => setOpen(false)} title="Claim Verified Certificate">
                {!eligible.length ? (
                    <div className="space-y-4">
                        <p className="text-sm text-muted leading-relaxed">
                            Certificates are issued strictly from server-verified milestones. Complete one of the following to unlock a credential:
                        </p>
                        <ul className="list-disc pl-5 text-xs text-ink-soft space-y-1.5">
                            <li>A server-graded practice assessment scoring at least 60%</li>
                            <li>An accepted coding challenge submission</li>
                            <li>A faculty-approved project review</li>
                            <li>A completed mock interview scoring at least 60%</li>
                        </ul>
                        <div className="flex justify-end">
                            <ActionButton type="button" variant="outline" onClick={() => setOpen(false)}>Close</ActionButton>
                        </div>
                    </div>
                ) : (
                    <form onSubmit={handleIssue} className="space-y-4">
                        <FormField id="cert-evidence" label="Verified Milestone" required>
                            <select
                                id="cert-evidence"
                                required
                                value={selectedKey}
                                onChange={(e) => setSelectedKey(e.target.value)}
                                className="w-full rounded-xl border border-border bg-white px-3 py-2 text-sm"
                            >
                                {eligible.map((item) => {
                                    const key = `${item.evidenceType}:${item.evidenceId}`;
                                    return (
                                        <option key={key} value={key}>
                                            {item.title}{item.score != null ? ` (${item.score}%)` : ''}
                                        </option>
                                    );
                                })}
                            </select>
                        </FormField>
                        {selectedItem && (
                            <div className="rounded-xl border border-border bg-paper/60 p-3 text-xs text-ink-soft space-y-1">
                                <p><strong>Source:</strong> {selectedItem.evidenceType.replace(/_/g, ' ')}</p>
                                {selectedItem.skillName && <p><strong>Skill:</strong> {selectedItem.skillName}</p>}
                                <p><strong>Recorded Score:</strong> {selectedItem.score != null ? `${selectedItem.score}% (server-verified)` : 'Faculty-approved'}</p>
                            </div>
                        )}
                        <div className="flex justify-end gap-2">
                            <ActionButton type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</ActionButton>
                            <ActionButton type="submit" variant="primary" loading={saving}>Claim Certificate</ActionButton>
                        </div>
                    </form>
                )}
            </Modal>
        </div>
    );
}
