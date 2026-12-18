import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { Badge, Card, DataTable, Header, MetricGrid, ToastBanner } from '../UI';

export default function WorkforceAnalyticsPanel() {
    const [analytics, setAnalytics] = useState(null);
    const [error, setError] = useState('');

    useEffect(() => {
        api('/workforce/analytics')
            .then((res) => setAnalytics(res?.analytics || null))
            .catch((err) => setError(err?.message || 'Unable to load workforce analytics.'));
    }, []);

    const topSkills = analytics?.topSkills || [];
    const regions = analytics?.regionalHeatmap || [];

    return (
        <div className="p-6 lg:p-10 max-w-7xl space-y-6">
            <Header
                eyebrow="Workforce Analytics"
                title="Skill Shortage, Demand & Regional Heatmaps"
                description="Analyze live hiring demand, shortage severity, and Maharashtra district hiring capacity."
            />

            {error && <ToastBanner variant="error" message={error} onDismiss={() => setError('')} />}

            <MetricGrid
                columns={3}
                items={[
                    { label: 'Tracked High-Demand Skills', value: topSkills.length },
                    { label: 'Districts Monitored', value: regions.length },
                    { label: 'Active Job Roles', value: analytics?.roleDemand?.length ?? 0 }
                ]}
            />

            <div className="grid gap-6 lg:grid-cols-2">
                <Card>
                    <h3 className="text-base font-semibold text-ink mb-3">Top Skill Demand & Shortages</h3>
                    <DataTable
                        columns={[
                            { key: 'skill_name', label: 'Skill', sortable: true },
                            { key: 'demand_score', label: 'Demand', sortable: true },
                            { key: 'shortage_score', label: 'Shortage', sortable: true },
                            { key: 'growth_score', label: 'Growth', sortable: true }
                        ]}
                        rows={topSkills}
                        keyField="skill_name"
                        emptyTitle="No skill demand scores available"
                    />
                </Card>

                <Card>
                    <h3 className="text-base font-semibold text-ink mb-3">Regional Skill Heatmap</h3>
                    <div className="grid gap-3 sm:grid-cols-2">
                        {regions.map((r) => (
                            <div key={r.district} className="rounded-xl border border-border p-3 bg-paper/50">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="text-sm font-semibold text-ink">{r.district}</span>
                                    <Badge variant={Number(r.avg_shortage) >= 70 ? 'coral' : 'default'}>
                                        {r.total_openings || 0} openings
                                    </Badge>
                                </div>
                                <p className="text-xs text-muted mt-1">
                                    {r.active_postings || 0} active postings · Avg shortage {r.avg_shortage}%
                                </p>
                            </div>
                        ))}
                    </div>
                </Card>
            </div>
        </div>
    );
}
