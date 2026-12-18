import { History, RotateCcw } from 'lucide-react';
import { ActionButton, Badge, Card, EmptyState } from '../UI';

export default function ResumeVersionHistory({ versions = [], activeVersion = 1, onRestore, restoring = false }) {
    if (!versions.length) {
        return (
            <EmptyState
                icon={History}
                title="No saved snapshots yet"
                description="Saving changes automatically creates versioned snapshots you can inspect or restore."
            />
        );
    }

    return (
        <Card>
            <h3 className="text-base font-semibold text-ink mb-4">Version History</h3>
            <div className="space-y-3">
                {versions.map((ver) => (
                    <div
                        key={ver.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3.5 bg-paper/50"
                    >
                        <div>
                            <div className="flex items-center gap-2">
                                <span className="mono text-xs font-bold text-ink">v{ver.version_number}</span>
                                <Badge variant={ver.version_number === activeVersion ? 'default' : 'slate'}>
                                    {ver.version_number === activeVersion ? 'Active' : ver.template_id}
                                </Badge>
                                {ver.ats_score != null && (
                                    <Badge variant="amber">ATS ~{Math.round(Number(ver.ats_score))}%</Badge>
                                )}
                            </div>
                            <p className="text-xs text-muted mt-1">{ver.change_summary}</p>
                        </div>
                        {ver.version_number !== activeVersion && (
                            <ActionButton
                                type="button"
                                size="sm"
                                variant="outline"
                                icon={RotateCcw}
                                loading={restoring}
                                onClick={() => onRestore?.(ver.id)}
                            >
                                Restore v{ver.version_number}
                            </ActionButton>
                        )}
                    </div>
                ))}
            </div>
        </Card>
    );
}
