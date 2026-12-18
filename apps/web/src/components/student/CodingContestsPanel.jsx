import { Calendar, CheckCircle2, Trophy } from 'lucide-react';
import { ActionButton, Badge, Card, EmptyState } from '../UI';

export default function CodingContestsPanel({ contests = [], onJoin, joiningId = null }) {
    if (!contests.length) {
        return (
            <EmptyState
                icon={Trophy}
                title="No coding contests scheduled"
                description="Check back soon for regional and campus engineering sprints."
            />
        );
    }

    return (
        <div className="grid gap-4 md:grid-cols-2">
            {contests.map((contest) => (
                <Card key={contest.id} className="flex flex-col justify-between gap-4">
                    <div>
                        <div className="flex items-center gap-2 mb-2">
                            <Badge variant="amber">{contest.difficulty}</Badge>
                            <Badge variant="slate">{contest.duration_minutes} mins</Badge>
                            {contest.joined && <Badge variant="default">Joined</Badge>}
                        </div>
                        <h3 className="text-base font-semibold text-ink">{contest.title}</h3>
                        <p className="text-xs text-ink-soft mt-1 leading-relaxed">{contest.description}</p>
                        <p className="text-[11px] text-muted mt-2 inline-flex items-center gap-1">
                            <Calendar size={12} /> {(contest.problem_slugs || []).length} curated problems
                        </p>
                    </div>
                    <div className="border-t border-border pt-3 flex justify-end">
                        <ActionButton
                            type="button"
                            size="sm"
                            variant={contest.joined ? 'secondary' : 'primary'}
                            icon={contest.joined ? CheckCircle2 : Trophy}
                            loading={joiningId === contest.id}
                            disabled={contest.joined}
                            onClick={() => onJoin?.(contest.id)}
                        >
                            {contest.joined ? 'Enrolled' : 'Join Contest'}
                        </ActionButton>
                    </div>
                </Card>
            ))}
        </div>
    );
}
