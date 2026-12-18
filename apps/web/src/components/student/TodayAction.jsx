import {
    Clock3,
    Target,
    ArrowRight,
    Sparkles
} from 'lucide-react';

export default function TodayAction({
    skills = [],
    targetRole = 'your target role',
    onStart
}) {

    const gap = [...skills].sort(
        (a, b) =>
            (
                Number(b.need || 0) -
                Number(b.have || 0)
            ) -
            (
                Number(a.need || 0) -
                Number(a.have || 0)
            )
    )[0];

    const skillName =
        gap?.name ||
        'Add your first skill';

    const gapSize = gap
        ? Math.max(
            0,
            Number(gap.need || 0) -
            Number(gap.have || 0)
        )
        : 0;

    return (
        <section className="sb-action-card">

            <div className="sb-section-kicker">

                <Sparkles size={15} />

                TODAY'S BEST ACTION

            </div>

            <h3>

                {gap
                    ? `Strengthen ${skillName}`
                    : 'Build your skill profile'
                }

            </h3>

            <p>

                {gap
                    ? `${skillName} is currently your largest gap for ${targetRole}. A focused practice session can move the roadmap forward.`
                    : 'Add skills and assessments so SkillBridge can calculate your next best action.'
                }

            </p>

            <div className="sb-action-meta">

                <span>

                    <Clock3 size={15} />

                    {gap
                        ? '45 min'
                        : '5 min'
                    }

                </span>

                <span>

                    <Target size={15} />

                    {gap
                        ? `Gap ${gapSize} pts`
                        : 'High value'
                    }

                </span>

            </div>

            <button
                className="sb-primary-btn"
                onClick={onStart}
            >

                {gap
                    ? 'Start learning'
                    : 'Add a skill'
                }

                <ArrowRight size={16} />

            </button>

        </section>
    );
}