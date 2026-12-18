import { useCallback, useEffect, useState } from 'react';
import { Search, Users } from 'lucide-react';
import { api } from '../../lib/api';
import { ActionButton, Badge, Card, EmptyState, Header, ToastBanner } from '../UI';

export default function TalentDiscoveryPanel() {
    const [candidates, setCandidates] = useState([]);
    const [skill, setSkill] = useState('');
    const [role, setRole] = useState('');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');

    const loadTalent = useCallback(async (s = '', r = '') => {
        setLoading(true);
        try {
            const params = new URLSearchParams();
            if (s.trim()) params.set('skill', s.trim());
            if (r.trim()) params.set('role', r.trim());
            const res = await api(`/workforce/talent?${params.toString()}`);
            setCandidates(Array.isArray(res?.items) ? res.items : []);
        } catch (err) {
            setError(err?.message || 'Unable to load visible talent pool.');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadTalent('', '');
    }, [loadTalent]);

    return (
        <div className="p-6 lg:p-10 max-w-6xl space-y-6">
            <Header
                eyebrow="Verified Talent Discovery"
                title="Opted-In Candidate Discovery"
                description="Search candidates who have explicitly opted into industry talent visibility."
            />

            {error && <ToastBanner variant="error" message={error} onDismiss={() => setError('')} />}

            <Card>
                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        loadTalent(skill, role);
                    }}
                    className="flex flex-wrap gap-3 items-center"
                >
                    <input
                        value={skill}
                        onChange={(e) => setSkill(e.target.value)}
                        placeholder="Filter by skill (e.g. PostgreSQL)…"
                        className="flex-1 min-w-[200px] rounded-xl border border-border px-3 py-2 text-sm"
                    />
                    <input
                        value={role}
                        onChange={(e) => setRole(e.target.value)}
                        placeholder="Target role (e.g. Backend)…"
                        className="flex-1 min-w-[200px] rounded-xl border border-border px-3 py-2 text-sm"
                    />
                    <ActionButton type="submit" variant="primary" size="sm" icon={Search}>
                        Search Talent
                    </ActionButton>
                </form>
            </Card>

            {loading ? (
                <Card><p className="text-sm text-muted">Searching visible talent pool…</p></Card>
            ) : !candidates.length ? (
                <EmptyState
                    icon={Users}
                    title="No matching consented candidates"
                    description="Only students who enable talent visibility appear in industry discovery."
                />
            ) : (
                <div className="grid gap-4 md:grid-cols-2">
                    {candidates.map((c) => (
                        <Card key={c.id} className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                                <h3 className="text-base font-semibold text-ink">{c.name}</h3>
                                <Badge variant="default">Avg {c.avg_skill_level}%</Badge>
                            </div>
                            <p className="text-xs text-muted">{c.target_role || 'Engineering'} · {c.degree || ''} {c.branch || ''}</p>
                            <div className="flex flex-wrap gap-1.5 pt-1">
                                {(c.skills || []).slice(0, 6).map((s) => (
                                    <Badge key={s.name} variant="slate">{s.name} ({s.level}%)</Badge>
                                ))}
                            </div>
                        </Card>
                    ))}
                </div>
            )}
        </div>
    );
}
