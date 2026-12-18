import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, PauseCircle, Plus, Target, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import {
    ActionButton,
    Badge,
    Card,
    EmptyState,
    FormField,
    Header,
    Modal,
    ProgressRing,
    ToastBanner
} from '../UI';

const INITIAL_GOAL = {
    title: '',
    category: 'skill',
    targetSkill: '',
    targetDate: '',
    weeklyHours: 6,
    notes: ''
};

export default function LearningGoalsPanel() {
    const [goals, setGoals] = useState([]);
    const [loading, setLoading] = useState(true);
    const [modalOpen, setModalOpen] = useState(false);
    const [form, setForm] = useState(INITIAL_GOAL);
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState(null);

    const loadGoals = useCallback(async () => {
        setLoading(true);
        try {
            const res = await api('/students/me/career/goals');
            setGoals(Array.isArray(res?.goals) ? res.goals : []);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load learning goals.' });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadGoals();
    }, [loadGoals]);

    const handleCreate = async (e) => {
        e.preventDefault();
        if (!form.title.trim() || saving) return;
        setSaving(true);
        try {
            const res = await api('/students/me/career/goals', {
                method: 'POST',
                body: {
                    ...form,
                    weeklyHours: Number(form.weeklyHours || 5)
                }
            });
            if (res?.goal) {
                setGoals((prev) => [res.goal, ...prev]);
                setForm(INITIAL_GOAL);
                setModalOpen(false);
                setToast({ variant: 'success', message: 'Learning goal created.' });
            }
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Failed to create goal.' });
        } finally {
            setSaving(false);
        }
    };

    const handleUpdateGoal = async (goalId, patch) => {
        try {
            const res = await api(`/students/me/career/goals/${goalId}`, {
                method: 'PATCH',
                body: patch
            });
            if (res?.goal) {
                setGoals((prev) => prev.map((g) => (g.id === goalId ? res.goal : g)));
            }
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Could not update goal.' });
        }
    };

    const handleDeleteGoal = async (goalId) => {
        try {
            await api(`/students/me/career/goals/${goalId}`, { method: 'DELETE' });
            setGoals((prev) => prev.filter((g) => g.id !== goalId));
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Could not delete goal.' });
        }
    };

    return (
        <div className="p-6 lg:p-10 max-w-6xl space-y-6">
            <Header
                eyebrow="Student Career Planning"
                title="Learning Goals & Progress Tracking"
                description="Set measurable weekly skill, project, and interview milestones tied to your target role."
            >
                <ActionButton type="button" variant="primary" icon={Plus} onClick={() => setModalOpen(true)}>
                    Add Learning Goal
                </ActionButton>
            </Header>

            {toast && (
                <ToastBanner variant={toast.variant} message={toast.message} onDismiss={() => setToast(null)} />
            )}

            {loading ? (
                <Card>
                    <p className="text-sm text-muted">Loading your saved learning goals…</p>
                </Card>
            ) : !goals.length ? (
                <EmptyState
                    icon={Target}
                    title="No learning goals recorded yet"
                    description="Create a concrete learning goal with weekly study hours to track progress toward career readiness."
                    action={{ label: 'Create First Goal', onClick: () => setModalOpen(true), variant: 'primary' }}
                />
            ) : (
                <div className="grid gap-4 md:grid-cols-2">
                    {goals.map((goal) => (
                        <Card key={goal.id} className="flex flex-col justify-between gap-4">
                            <div className="flex items-start justify-between gap-4">
                                <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2 mb-1.5">
                                        <Badge variant={goal.status === 'completed' ? 'default' : goal.status === 'paused' ? 'amber' : 'slate'}>
                                            {goal.status}
                                        </Badge>
                                        <Badge variant="slate">{goal.category}</Badge>
                                        {goal.target_skill && <Badge variant="default">{goal.target_skill}</Badge>}
                                    </div>
                                    <h3 className="text-base font-semibold text-ink">{goal.title}</h3>
                                    <p className="text-xs text-muted mt-1">
                                        {goal.weekly_hours} hrs/week
                                        {goal.target_date ? ` · Target: ${String(goal.target_date).slice(0, 10)}` : ''}
                                    </p>
                                    {goal.notes && <p className="text-xs text-ink-soft mt-2 leading-relaxed">{goal.notes}</p>}
                                </div>
                                <ProgressRing
                                    value={Number(goal.progress_percent || 0)}
                                    size={64}
                                    strokeWidth={6}
                                    tone={goal.status === 'completed' ? 'teal' : 'amber'}
                                />
                            </div>

                            <div className="space-y-3 border-t border-border pt-3">
                                <label className="flex items-center justify-between text-xs text-muted">
                                    <span>Progress ({goal.progress_percent}%)</span>
                                    <input
                                        type="range"
                                        min="0"
                                        max="100"
                                        step="10"
                                        aria-label={`Progress for ${goal.title}`}
                                        value={Number(goal.progress_percent || 0)}
                                        onChange={(e) =>
                                            handleUpdateGoal(goal.id, {
                                                progressPercent: Number(e.target.value),
                                                status: Number(e.target.value) === 100 ? 'completed' : 'active'
                                            })
                                        }
                                        className="w-40 accent-teal"
                                    />
                                </label>
                                <div className="flex flex-wrap items-center gap-2">
                                    {goal.status !== 'completed' && (
                                        <ActionButton
                                            type="button"
                                            size="sm"
                                            variant="secondary"
                                            icon={CheckCircle2}
                                            onClick={() => handleUpdateGoal(goal.id, { status: 'completed', progressPercent: 100 })}
                                        >
                                            Mark Complete
                                        </ActionButton>
                                    )}
                                    {goal.status === 'active' && (
                                        <ActionButton
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            icon={PauseCircle}
                                            onClick={() => handleUpdateGoal(goal.id, { status: 'paused' })}
                                        >
                                            Pause
                                        </ActionButton>
                                    )}
                                    <ActionButton
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        icon={Trash2}
                                        onClick={() => handleDeleteGoal(goal.id)}
                                    >
                                        Delete
                                    </ActionButton>
                                </div>
                            </div>
                        </Card>
                    ))}
                </div>
            )}

            <Modal
                open={modalOpen}
                onClose={() => setModalOpen(false)}
                title="Add Learning Goal"
                description="Track a dedicated skill, course, project, or interview objective."
            >
                <form onSubmit={handleCreate} className="space-y-4">
                    <FormField id="goal-title" label="Goal Title" required>
                        <input
                            id="goal-title"
                            type="text"
                            required
                            value={form.title}
                            onChange={(e) => setForm({ ...form, title: e.target.value })}
                            placeholder="e.g. Master PostgreSQL Indexing & Query Plans"
                            className="w-full rounded-xl border border-border px-3 py-2 text-sm"
                        />
                    </FormField>

                    <div className="grid gap-3 sm:grid-cols-2">
                        <FormField id="goal-category" label="Category">
                            <select
                                id="goal-category"
                                value={form.category}
                                onChange={(e) => setForm({ ...form, category: e.target.value })}
                                className="w-full rounded-xl border border-border px-3 py-2 text-sm bg-white"
                            >
                                <option value="skill">Skill Mastery</option>
                                <option value="course">Course</option>
                                <option value="project">Project Build</option>
                                <option value="interview">Interview Prep</option>
                                <option value="career">Career Milestone</option>
                            </select>
                        </FormField>
                        <FormField id="goal-skill" label="Target Skill">
                            <input
                                id="goal-skill"
                                type="text"
                                value={form.targetSkill}
                                onChange={(e) => setForm({ ...form, targetSkill: e.target.value })}
                                placeholder="e.g. PostgreSQL"
                                className="w-full rounded-xl border border-border px-3 py-2 text-sm"
                            />
                        </FormField>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                        <FormField id="goal-hours" label="Weekly Study Hours">
                            <input
                                id="goal-hours"
                                type="number"
                                min="1"
                                max="80"
                                value={form.weeklyHours}
                                onChange={(e) => setForm({ ...form, weeklyHours: e.target.value })}
                                className="w-full rounded-xl border border-border px-3 py-2 text-sm"
                            />
                        </FormField>
                        <FormField id="goal-date" label="Target Date">
                            <input
                                id="goal-date"
                                type="date"
                                value={form.targetDate}
                                onChange={(e) => setForm({ ...form, targetDate: e.target.value })}
                                className="w-full rounded-xl border border-border px-3 py-2 text-sm"
                            />
                        </FormField>
                    </div>

                    <FormField id="goal-notes" label="Notes">
                        <textarea
                            id="goal-notes"
                            rows={2}
                            value={form.notes}
                            onChange={(e) => setForm({ ...form, notes: e.target.value })}
                            placeholder="Optional milestones or key deliverables"
                            className="w-full rounded-xl border border-border px-3 py-2 text-sm"
                        />
                    </FormField>

                    <div className="flex justify-end gap-2 pt-2">
                        <ActionButton type="button" variant="outline" onClick={() => setModalOpen(false)}>
                            Cancel
                        </ActionButton>
                        <ActionButton type="submit" variant="primary" loading={saving}>
                            Save Goal
                        </ActionButton>
                    </div>
                </form>
            </Modal>
        </div>
    );
}
