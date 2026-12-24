import { useEffect, useState } from 'react';
import {
    Clock3,
    Target,
    ArrowRight,
    Sparkles,
    GraduationCap,
    BriefcaseBusiness,
    BookOpen,
    AlertTriangle
} from 'lucide-react';
import { api } from '../../lib/api';
import { Badge } from '../UI';

const SOURCE_META = {
    faculty_review: { label: 'Faculty Assigned', variant: 'teal', icon: GraduationCap },
    mock_interview: { label: 'AI Remediation', variant: 'amber', icon: Sparkles },
    drift_alert: { label: 'Drift Alert', variant: 'coral', icon: AlertTriangle },
    roadmap: { label: 'Roadmap Rec', variant: 'slate', icon: BookOpen },
    placement_prep: { label: 'Placement Prep', variant: 'success', icon: BriefcaseBusiness },
    manual: { label: 'Action Item', variant: 'slate', icon: Target }
};

export default function TodayAction({
    skills = [],
    targetRole = 'your target role',
    onStart,
    onOpenMentoring,
    disableFetch = false,
    initialQueue = null
}) {
    const [queue, setQueue] = useState(initialQueue);
    const [skillGapSummary, setSkillGapSummary] = useState(null);

    useEffect(() => {
        if (disableFetch) return undefined;
        let cancelled = false;
        api('/students/me/action-queue')
            .then((res) => {
                if (!cancelled && res) setQueue(res);
            })
            .catch(() => {
                // Keep graceful skill-gap fallback when offline or unavailable
            });
        api('/students/me/skill-gaps')
            .then((res) => {
                if (!cancelled && res?.gaps) {
                    const missing = res.gaps.filter((g) => g.status !== 'verified_mastery');
                    setSkillGapSummary({ total: res.gaps.length, openGaps: missing.length, targetRole: res.targetRole });
                }
            })
            .catch(() => {});
        return () => {
            cancelled = true;
        };
    }, [disableFetch]);

    const gap = [...skills].sort(
        (a, b) =>
            (Number(b.need || 0) - Number(b.have || 0)) -
            (Number(a.need || 0) - Number(a.have || 0))
    )[0];

    const skillName = gap?.name || 'Add your first skill';
    const gapSize = gap
        ? Math.max(0, Number(gap.need || 0) - Number(gap.have || 0))
        : 0;

    const combinedItems = queue
        ? [
            ...(queue.tasks || []).filter((t) => t.status !== 'completed').slice(0, 4).map((t) => ({
                id: t.id,
                sourceType: t.source_type || 'manual',
                title: t.title,
                description: t.description || t.faculty_feedback || '',
                priority: t.priority || 'medium',
                estimatedMinutes: t.estimated_minutes || 45,
                dueAt: t.due_at,
                status: t.verification_status === 'pending_review' ? 'awaiting faculty review' : t.status
            })),
            ...(queue.roadmapRecommendations || []).slice(0, 2).map((r) => ({
                id: r.id,
                sourceType: 'roadmap',
                title: r.title,
                description: r.description,
                priority: r.priority || 'medium',
                estimatedMinutes: r.estimatedMinutes || 60,
                dueAt: r.dueAt,
                status: r.status
            })),
            ...(queue.placementPrepItems || []).slice(0, 1).map((p) => ({
                id: p.id,
                sourceType: 'placement_prep',
                title: p.title,
                description: p.description,
                priority: p.priority || 'medium',
                estimatedMinutes: p.estimatedMinutes || 45,
                dueAt: p.dueAt,
                status: p.status
            }))
        ]
        : [];

    const primaryItem = combinedItems[0] || null;
    const primaryMeta = primaryItem ? (SOURCE_META[primaryItem.sourceType] || SOURCE_META.manual) : null;

    return (
        <section className="sb-action-card space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="sb-section-kicker">
                    <Sparkles size={15} />
                    TODAY&apos;S BEST ACTION
                </div>
                {primaryMeta && (
                    <Badge variant={primaryMeta.variant}>{primaryMeta.label}</Badge>
                )}
            </div>

            <div>
                <h3>
                    {primaryItem
                        ? primaryItem.title
                        : gap
                            ? `Strengthen ${skillName}`
                            : 'Build your skill profile'}
                </h3>

                <p>
                    {primaryItem
                        ? (primaryItem.description || `Prioritized ${primaryMeta.label.toLowerCase()} item for ${targetRole}.`)
                        : gap
                            ? `${skillName} is currently your largest gap for ${targetRole}. A focused practice session can move the roadmap forward.`
                            : 'Add skills and assessments so SkillBridge can calculate your next best action.'}
                </p>
            </div>

            <div className="sb-action-meta">
                <span>
                    <Clock3 size={15} />
                    {primaryItem
                        ? `${primaryItem.estimatedMinutes} min`
                        : gap
                            ? '45 min'
                            : '5 min'}
                </span>

                <span>
                    <Target size={15} />
                    {primaryItem
                        ? `${primaryItem.priority} priority`
                        : gap
                            ? `Gap ${gapSize} pts`
                            : 'High value'}
                </span>
            </div>

            {skillGapSummary && skillGapSummary.total > 0 && (
                <p className="text-[11px] text-muted">
                    Personal readiness check: <strong className="text-ink">{skillGapSummary.openGaps}</strong> of {skillGapSummary.total} required role skill(s) need verified mastery{skillGapSummary.targetRole ? ` for ${skillGapSummary.targetRole}` : ''}.
                </p>
            )}

            {combinedItems.length > 1 && (
                <ul className="space-y-2 border-t border-border pt-3 text-xs">
                    {combinedItems.slice(1, 5).map((item) => {
                        const meta = SOURCE_META[item.sourceType] || SOURCE_META.manual;
                        const Icon = meta.icon;
                        return (
                            <li key={item.id} className="flex items-start justify-between gap-2 rounded-xl bg-paper px-3 py-2 border border-border">
                                <div className="flex items-start gap-2 min-w-0">
                                    <Icon size={14} className="text-teal mt-0.5 shrink-0" />
                                    <div className="min-w-0">
                                        <p className="font-semibold text-ink truncate">{item.title}</p>
                                        <p className="text-muted">
                                            {meta.label} · {item.estimatedMinutes} min{item.dueAt ? ` · Due ${new Date(item.dueAt).toLocaleDateString('en-IN')}` : ''}
                                        </p>
                                    </div>
                                </div>
                                <Badge variant={meta.variant}>{item.status}</Badge>
                            </li>
                        );
                    })}
                </ul>
            )}

            <div className="flex flex-wrap gap-2">
                <button
                    type="button"
                    className="sb-primary-btn"
                    onClick={onStart}
                >
                    {primaryItem
                        ? 'Open action'
                        : gap
                            ? 'Start learning'
                            : 'Add a skill'}
                    <ArrowRight size={16} />
                </button>
                {onOpenMentoring && (
                    <button
                        type="button"
                        onClick={onOpenMentoring}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-white px-3.5 py-2 text-xs font-semibold text-ink hover:bg-paper"
                    >
                        <GraduationCap size={15} className="text-teal" />
                        Faculty Mentoring
                    </button>
                )}
            </div>
        </section>
    );
}
