import { useCallback, useEffect, useState } from 'react';
import { BookOpen, Bookmark, Check, ExternalLink, FolderGit2 } from 'lucide-react';
import { api } from '../../lib/api';
import { ActionButton, Badge, Card, Header, Tabs, ToastBanner } from '../UI';

export default function RecommendationsPanel() {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [tab, setTab] = useState('courses');
    const [toast, setToast] = useState(null);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const res = await api('/students/me/career/recommendations');
            setData(res);
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load recommendations.' });
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const saveItem = async (item, recType) => {
        try {
            await api('/students/me/career/recommendations/save', {
                method: 'POST',
                body: {
                    recType,
                    itemKey: item.key,
                    title: item.title,
                    skill: item.skill,
                    provider: item.provider || 'SkillBridge Project Lab',
                    estimatedHours: item.estimatedHours,
                    status: 'saved'
                }
            });
            setData((prev) => {
                if (!prev) return prev;
                const listKey = recType === 'course' ? 'courses' : 'projects';
                return {
                    ...prev,
                    [listKey]: prev[listKey].map((entry) =>
                        entry.key === item.key ? { ...entry, savedStatus: 'saved' } : entry
                    )
                };
            });
            setToast({ variant: 'success', message: `Saved "${item.title}" to your learning queue.` });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Could not save recommendation.' });
        }
    };

    const items = tab === 'courses' ? (data?.courses || []) : (data?.projects || []);

    return (
        <div className="p-6 lg:p-10 max-w-6xl space-y-6">
            <Header
                eyebrow="Personalized Recommendations"
                title="Courses & Portfolio Projects"
                description={
                    data
                        ? `Ranked for your target role (${data.targetRole}) using your recorded skill gaps and readiness score (${data.readinessScore}%).`
                        : 'Loading tailored learning recommendations…'
                }
            />

            {toast && (
                <ToastBanner variant={toast.variant} message={toast.message} onDismiss={() => setToast(null)} />
            )}

            <Tabs
                activeKey={tab}
                onChange={setTab}
                items={[
                    { key: 'courses', label: `Course Recommendations (${data?.courses?.length || 0})`, icon: BookOpen },
                    { key: 'projects', label: `Project Recommendations (${data?.projects?.length || 0})`, icon: FolderGit2 }
                ]}
            />

            {loading ? (
                <Card>
                    <p className="text-sm text-muted">Analyzing your skill gaps to rank recommendations…</p>
                </Card>
            ) : (
                <div className="grid gap-4 md:grid-cols-2">
                    {items.map((item) => (
                        <Card key={item.key} className="flex flex-col justify-between gap-4">
                            <div>
                                <div className="flex flex-wrap items-center gap-2 mb-2">
                                    <Badge variant="default">{item.skill}</Badge>
                                    <Badge variant="slate">{item.level || item.difficulty}</Badge>
                                    <Badge variant="amber">{item.estimatedHours} hrs</Badge>
                                </div>
                                <h3 className="text-base font-semibold text-ink">{item.title}</h3>
                                {item.provider && <p className="text-xs text-muted mt-1">{item.provider}</p>}
                                <p className="text-xs text-teal mt-2 font-medium">{item.priorityReason}</p>
                                <ul className="mt-3 space-y-1 text-xs text-ink-soft list-disc list-inside">
                                    {(item.outcomes || item.deliverables || []).map((line) => (
                                        <li key={line}>{line}</li>
                                    ))}
                                </ul>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                                <span className="mono text-xs text-muted">Match Score: {item.relevanceScore}/100</span>
                                <div className="flex items-center gap-2">
                                    {item.url && (
                                        <a
                                            href={item.url}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="inline-flex items-center gap-1 text-xs font-medium text-teal hover:underline"
                                        >
                                            Resource <ExternalLink size={13} />
                                        </a>
                                    )}
                                    <ActionButton
                                        type="button"
                                        size="sm"
                                        variant={item.savedStatus ? 'secondary' : 'outline'}
                                        icon={item.savedStatus ? Check : Bookmark}
                                        onClick={() => saveItem(item, tab === 'courses' ? 'course' : 'project')}
                                    >
                                        {item.savedStatus ? 'Saved' : 'Save'}
                                    </ActionButton>
                                </div>
                            </div>
                        </Card>
                    ))}
                </div>
            )}
        </div>
    );
}
