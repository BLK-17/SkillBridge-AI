import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, FolderGit2, GitFork, RefreshCw, Star } from 'lucide-react';
import { api } from '../../lib/api';
import { ActionButton, Badge, Card, FormField, Header, MetricGrid, ToastBanner } from '../UI';

export default function GitHubPortfolioHub() {
    const [username, setUsername] = useState('');
    const [portfolio, setPortfolio] = useState(null);
    const [syncing, setSyncing] = useState(false);
    const [toast, setToast] = useState(null);

    const loadPortfolio = useCallback(async () => {
        try {
            const res = await api('/github/portfolio');
            setPortfolio(res?.portfolio || null);
            if (res?.portfolio?.github?.github_username) {
                setUsername(res.portfolio.github.github_username);
            }
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load portfolio.' });
        }
    }, []);

    useEffect(() => {
        loadPortfolio();
    }, [loadPortfolio]);

    const handleSync = async (e) => {
        e.preventDefault();
        if (!username.trim() || syncing) return;
        setSyncing(true);
        try {
            await api('/github/sync', {
                method: 'POST',
                body: { username: username.trim() }
            });
            await loadPortfolio();
            setToast({ variant: 'success', message: 'GitHub repositories imported and analyzed.' });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'GitHub sync failed.' });
        } finally {
            setSyncing(false);
        }
    };

    const gh = portfolio?.github;
    const analysis = portfolio?.analysis || {};
    const repos = Array.isArray(gh?.imported_repos) ? gh.imported_repos : [];

    return (
        <div className="p-6 lg:p-10 max-w-7xl space-y-6">
            <Header
                eyebrow="GitHub & Developer Portfolio"
                title="GitHub Repository Import & Portfolio Analysis"
                description="Connect your public GitHub username to import repositories, evaluate engineering quality, and generate a structured portfolio."
            />

            {toast && <ToastBanner variant={toast.variant} message={toast.message} onDismiss={() => setToast(null)} />}

            <Card>
                <form onSubmit={handleSync} className="flex flex-wrap items-end gap-3">
                    <div className="flex-1 min-w-[240px]">
                        <FormField id="gh-username" label="GitHub Username or Profile URL">
                            <input
                                id="gh-username"
                                value={username}
                                onChange={(e) => setUsername(e.target.value)}
                                placeholder="e.g. BLK-17 or https://github.com/username"
                                className="w-full rounded-xl border border-border px-3.5 py-2 text-sm"
                            />
                        </FormField>
                    </div>
                    <ActionButton type="submit" variant="primary" icon={RefreshCw} loading={syncing}>
                        Sync Repositories
                    </ActionButton>
                </form>
            </Card>

            {gh && (
                <>
                    <MetricGrid
                        columns={4}
                        items={[
                            { label: 'Imported Repos', value: analysis.repoCount ?? repos.length },
                            { label: 'Engineering Score', value: `${analysis.engineeringScore ?? 0}/100` },
                            { label: 'Documentation Rate', value: `${analysis.documentationRate ?? 0}%` },
                            { label: 'Total Stars', value: analysis.totalStars ?? 0 }
                        ]}
                    />

                    {(analysis.recommendations || []).length > 0 && (
                        <Card>
                            <h3 className="text-sm font-semibold text-ink mb-2">Portfolio Improvement Insights</h3>
                            <ul className="list-disc list-inside text-xs text-ink-soft space-y-1">
                                {analysis.recommendations.map((rec) => <li key={rec}>{rec}</li>)}
                            </ul>
                        </Card>
                    )}

                    <div className="grid gap-4 md:grid-cols-2">
                        {repos.map((repo) => (
                            <Card key={repo.id || repo.name} className="space-y-2">
                                <div className="flex items-start justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                        <FolderGit2 size={16} className="text-teal" />
                                        <a
                                            href={repo.htmlUrl}
                                            target="_blank"
                                            rel="noreferrer"
                                            className="text-sm font-semibold text-ink hover:text-teal inline-flex items-center gap-1"
                                        >
                                            {repo.name} <ExternalLink size={12} />
                                        </a>
                                    </div>
                                    <Badge variant="slate">{repo.language}</Badge>
                                </div>
                                <p className="text-xs text-muted leading-relaxed">
                                    {repo.description || 'No repository description provided.'}
                                </p>
                                <div className="flex items-center gap-3 text-xs text-muted pt-1">
                                    <span className="inline-flex items-center gap-1"><Star size={12} /> {repo.stars || 0}</span>
                                    <span className="inline-flex items-center gap-1"><GitFork size={12} /> {repo.forks || 0}</span>
                                </div>
                            </Card>
                        ))}
                    </div>
                </>
            )}
        </div>
    );
}
