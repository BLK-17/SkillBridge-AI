import { useCallback, useEffect, useState } from 'react';
import { Flame, Medal, Sparkles, Trophy } from 'lucide-react';
import { api } from '../../lib/api';
import { ActionButton, Badge, Card, DataTable, Header, MetricGrid, ProgressRing, ToastBanner } from '../UI';

export default function GamificationCenter() {
    const [state, setState] = useState(null);
    const [leaderboard, setLeaderboard] = useState([]);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [toast, setToast] = useState(null);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const [meRes, lbRes] = await Promise.all([
                api('/gamification/me'),
                api('/gamification/leaderboard').catch(() => ({ leaderboard: [] }))
            ]);
            setState(meRes);
            setLeaderboard(Array.isArray(lbRes?.leaderboard) ? lbRes.leaderboard : []);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load gamification profile.' });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const handleCheckIn = async () => {
        if (busy) return;
        setBusy(true);
        try {
            await api('/gamification/check-in', { method: 'POST' });
            await load();
            setToast({ variant: 'success', message: 'Daily streak check-in recorded (+50 XP)!' });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Check-in failed.' });
        } finally {
            setBusy(false);
        }
    };

    const advanceChallenge = async (slug) => {
        if (busy) return;
        setBusy(true);
        try {
            await api(`/gamification/challenges/${slug}/progress`, { method: 'POST' });
            await load();
            setToast({ variant: 'success', message: 'Challenge progress recorded!' });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Could not update challenge.' });
        } finally {
            setBusy(false);
        }
    };

    const profile = state?.profile || { xp: 0, level: 1, current_streak: 0, longest_streak: 0, badges: [] };
    const levelPct = Math.round(((profile.xp % 250) / 250) * 100);

    return (
        <div className="p-6 lg:p-10 max-w-7xl space-y-6">
            <Header
                eyebrow="Gamification & Engagement"
                title="XP, Streaks, Badges & Challenges"
                description="Track experience points, daily learning streaks, unlocked badges, and peer standings."
            >
                <ActionButton type="button" variant="primary" icon={Flame} loading={busy} onClick={handleCheckIn}>
                    Daily Check-In (+50 XP)
                </ActionButton>
            </Header>

            {toast && <ToastBanner variant={toast.variant} message={toast.message} onDismiss={() => setToast(null)} />}

            <MetricGrid
                columns={4}
                items={[
                    { label: 'Experience Points', value: `${profile.xp} XP`, icon: Sparkles },
                    { label: 'Current Level', value: `Level ${profile.level}`, icon: Trophy },
                    { label: 'Current Streak', value: `${profile.current_streak} days`, icon: Flame },
                    { label: 'Longest Streak', value: `${profile.longest_streak} days`, icon: Medal }
                ]}
            />

            {loading ? (
                <Card><p className="text-sm text-muted">Loading badges and challenges…</p></Card>
            ) : (
                <div className="grid gap-6 lg:grid-cols-2">
                    <Card className="space-y-4">
                        <div className="flex items-center justify-between">
                            <div>
                                <h3 className="text-base font-semibold text-ink">Achievement Badges</h3>
                                <p className="text-xs text-muted">Progress to Level {profile.level + 1}: {profile.xp % 250}/250 XP</p>
                            </div>
                            <ProgressRing value={levelPct} size={64} strokeWidth={6} />
                        </div>
                        <div className="grid gap-3 sm:grid-cols-2">
                            {(profile.badges || []).map((b) => (
                                <div key={b.id} className={`rounded-xl border p-3 ${b.unlocked ? 'border-teal bg-tealLight/40' : 'border-border bg-paper/40 opacity-75'}`}>
                                    <div className="flex items-center justify-between mb-1">
                                        <span className="text-xs font-semibold text-ink">{b.name}</span>
                                        <Badge variant={b.unlocked ? 'default' : 'slate'}>{b.unlocked ? 'Unlocked' : 'Locked'}</Badge>
                                    </div>
                                    <p className="text-[11px] text-muted">{b.description}</p>
                                </div>
                            ))}
                        </div>
                    </Card>

                    <Card className="space-y-3">
                        <h3 className="text-base font-semibold text-ink">Active Challenges</h3>
                        {(state?.challenges || []).map((c) => (
                            <div key={c.slug} className="flex items-center justify-between gap-3 rounded-xl border border-border p-3 bg-paper/40">
                                <div>
                                    <p className="text-xs font-semibold text-ink">{c.title}</p>
                                    <p className="text-[11px] text-muted">{c.description} ({c.progress}/{c.target})</p>
                                </div>
                                <div className="flex items-center gap-2">
                                    <Badge variant="amber">+{c.xpReward} XP</Badge>
                                    <ActionButton
                                        type="button"
                                        size="sm"
                                        variant={c.completed ? 'secondary' : 'outline'}
                                        disabled={c.completed || busy}
                                        onClick={() => advanceChallenge(c.slug)}
                                    >
                                        {c.completed ? 'Done' : '+1 Step'}
                                    </ActionButton>
                                </div>
                            </div>
                        ))}
                    </Card>
                </div>
            )}

            <Card>
                <h3 className="text-base font-semibold text-ink mb-3">XP Leaderboard</h3>
                <DataTable
                    columns={[
                        { key: 'name', label: 'Learner', sortable: true },
                        { key: 'level', label: 'Level', sortable: true },
                        { key: 'xp', label: 'XP', sortable: true },
                        { key: 'current_streak', label: 'Streak (days)', sortable: true }
                    ]}
                    rows={leaderboard}
                    keyField="user_id"
                    emptyTitle="Leaderboard waiting for first XP events"
                />
            </Card>
        </div>
    );
}
