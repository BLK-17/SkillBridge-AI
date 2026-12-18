import { DataTable, Card } from '../UI';

export default function CodingLeaderboard({ entries = [] }) {
    const columns = [
        {
            key: 'rank',
            label: 'Rank',
            render: (_val, _row, idx) => <span className="mono font-bold text-teal">#{idx + 1}</span>
        },
        { key: 'name', label: 'Student', sortable: true },
        { key: 'solved_count', label: 'Solved', sortable: true },
        { key: 'total_points', label: 'Points', sortable: true },
        {
            key: 'avg_runtime_ms',
            label: 'Avg Runtime',
            render: (val) => <span className="mono text-xs">{val || 0} ms</span>
        }
    ];

    return (
        <Card>
            <DataTable
                columns={columns}
                rows={entries}
                keyField="user_id"
                emptyTitle="No leaderboard submissions yet"
                emptyDescription="Submit an accepted solution in the Coding Arena to appear on the leaderboard."
            />
        </Card>
    );
}
