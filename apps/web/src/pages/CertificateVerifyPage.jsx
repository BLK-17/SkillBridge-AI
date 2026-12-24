import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, Search, ShieldAlert, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api';
import { ActionButton, Badge, Card, FormField } from '../components/UI';

export default function CertificateVerifyPage() {
    const { code: routeCode } = useParams();
    const navigate = useNavigate();
    const [codeInput, setCodeInput] = useState(routeCode || '');
    const [result, setResult] = useState(null);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(Boolean(routeCode));

    const verifyCode = useCallback(async (targetCode) => {
        const clean = String(targetCode || '').trim().toUpperCase();
        if (!clean) return;
        setLoading(true);
        setError('');
        setResult(null);
        try {
            const data = await api(`/certificates/verify/${encodeURIComponent(clean)}`);
            setResult(data);
        } catch (err) {
            setError(err?.message || 'Certificate verification code was not found.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        if (routeCode) {
            setCodeInput(routeCode);
            verifyCode(routeCode);
        }
    }, [routeCode, verifyCode]);

    const handleSubmit = (e) => {
        e.preventDefault();
        const clean = codeInput.trim().toUpperCase();
        if (!clean) return;
        navigate(`/verify/${encodeURIComponent(clean)}`);
        verifyCode(clean);
    };

    return (
        <main className="min-h-screen bg-paper px-4 py-12">
            <div className="max-w-2xl mx-auto space-y-6">
                <div className="flex items-center justify-between">
                    <Link to="/" className="inline-flex items-center gap-1.5 text-xs font-medium text-teal hover:underline">
                        <ArrowLeft size={14} /> Back to SkillBridge AI
                    </Link>
                    <Badge variant="slate">Public QR Verification</Badge>
                </div>

                <Card className="space-y-4">
                    <div className="flex items-center gap-3">
                        <span className="w-10 h-10 rounded-xl bg-tealLight text-teal flex items-center justify-center">
                            <ShieldCheck size={20} />
                        </span>
                        <div>
                            <h1 className="display text-xl font-bold text-ink">Verify SkillBridge Certificate</h1>
                            <p className="text-xs text-muted">Enter a verification ID (e.g. SB-CERT-XXXXXXXX) or scan a credential QR code.</p>
                        </div>
                    </div>

                    <form onSubmit={handleSubmit} className="flex flex-wrap gap-2.5 items-end">
                        <div className="flex-1 min-w-[220px]">
                            <FormField id="verify-code" label="Verification Code">
                                <input
                                    id="verify-code"
                                    name="code"
                                    type="text"
                                    required
                                    autoComplete="off"
                                    value={codeInput}
                                    onChange={(e) => setCodeInput(e.target.value)}
                                    placeholder="SB-CERT-..."
                                    className="w-full rounded-xl border border-border px-3.5 py-2 text-sm mono uppercase"
                                />
                            </FormField>
                        </div>
                        <ActionButton type="submit" variant="primary" icon={Search} loading={loading}>
                            Verify
                        </ActionButton>
                    </form>

                    {error && (
                        <div role="alert" className="rounded-xl border border-coral/30 bg-coralLight/50 p-4 flex items-center gap-3 text-sm text-coral">
                            <ShieldAlert size={18} />
                            <span>{error}</span>
                        </div>
                    )}

                    {result && (
                        <div className="rounded-xl border border-teal/30 bg-tealLight/40 p-5 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 text-sm font-bold text-teal">
                                    <CheckCircle2 size={17} /> {result.valid ? 'Verified Active Credential' : 'Credential Revoked'}
                                </span>
                                <Badge variant={result.valid ? 'default' : 'coral'}>{result.verificationCode}</Badge>
                            </div>
                            <h2 className="text-lg font-bold text-ink">{result.title}</h2>
                            <p className="text-xs text-ink-soft">
                                Recipient: <strong>{result.recipientName}</strong> · Issuer: {result.issuer}
                            </p>
                            <p className="text-xs text-muted">
                                Skill: {result.skillName || 'General Readiness'}
                                {result.score != null ? ` · Score: ${result.score}%` : ''}
                                {` · Issued ${String(result.issuedAt || '').slice(0, 10)}`}
                            </p>
                        </div>
                    )}
                </Card>
            </div>
        </main>
    );
}
