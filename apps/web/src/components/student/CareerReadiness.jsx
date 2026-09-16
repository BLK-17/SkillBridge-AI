import {
    BrainCircuit,
    Target,
    TrendingUp,
    ShieldCheck,
    FileText
} from 'lucide-react';

const clamp = (value) =>
    Math.max(0, Math.min(100, Number(value) || 0));

export default function CareerReadiness({
    skills = [],
    assessments = [],
    atsScore = 0
}) {

    const technical = skills.length
        ? Math.round(
            skills.reduce(
                (sum, skill) =>
                    sum + clamp(skill.have),
                0
            ) / skills.length
        )
        : 0;

    const skillTarget = skills.length
        ? Math.round(
            skills.reduce(
                (sum, skill) => {
                    const have = clamp(skill.have);
                    const need = clamp(skill.need);

                    if (need === 0) {
                        return sum + have;
                    }

                    return sum +
                        Math.min(
                            100,
                            (have / need) * 100
                        );
                },
                0
            ) / skills.length
        )
        : 0;

    const project = skills.length
        ? Math.round(
            skills.reduce(
                (sum, skill) =>
                    sum +
                    Math.min(
                        clamp(skill.have) + 10,
                        100
                    ),
                0
            ) / skills.length
        )
        : 0;

    const interview = assessments.length
        ? Math.round(
            assessments.reduce(
                (sum, assessment) =>
                    sum +
                    (
                        Number(assessment.maxScore)
                            ? (
                                Number(assessment.score) /
                                Number(assessment.maxScore)
                            ) * 100
                            : 0
                    ),
                0
            ) / assessments.length
        )
        : 0;

    const resume = clamp(atsScore);

    const overall = Math.round(
        technical * 0.30 +
        skillTarget * 0.25 +
        project * 0.15 +
        interview * 0.15 +
        resume * 0.15
    );

    const dimensions = [
        {
            label: 'Technical skills',
            value: technical,
            icon: <BrainCircuit size={16} />
        },
        {
            label: 'Skill coverage',
            value: skillTarget,
            icon: <Target size={16} />
        },
        {
            label: 'Project readiness',
            value: project,
            icon: <TrendingUp size={16} />
        },
        {
            label: 'Interview readiness',
            value: interview,
            icon: <ShieldCheck size={16} />
        },
        {
            label: 'Resume strength',
            value: resume,
            icon: <FileText size={16} />
        }
    ];

    return (
        <section className="sb-panel">

            <div className="sb-section-kicker">
                <Target size={15} />
                CAREER READINESS
            </div>

            <div className="sb-panel-head">

                <div>
                    <h2>
                        Your readiness snapshot
                    </h2>

                    <p>
                        A practical view of how prepared
                        you are for your target career.
                    </p>
                </div>

                <div className="sb-panel-score">
                    <strong>
                        {overall}%
                    </strong>

                    <span>
                        ready
                    </span>
                </div>

            </div>

            <div className="sb-readiness-list">

                {dimensions.map((dimension) => (

                    <div
                        className="sb-readiness-row"
                        key={dimension.label}
                    >

                        <div className="sb-readiness-label">

                            <div className="sb-readiness-icon">
                                {dimension.icon}
                            </div>

                            <span>
                                {dimension.label}
                            </span>

                        </div>

                        <div className="sb-readiness-bar">

                            <div
                                className="sb-readiness-fill"
                                style={{
                                    width:
                                        `${dimension.value}%`
                                }}
                            />

                        </div>

                        <strong>
                            {dimension.value}%
                        </strong>

                    </div>

                ))}

            </div>

            <div className="sb-readiness-note">

                <strong>
                    What this means
                </strong>

                <p>
                    {overall >= 80
                        ? 'You are showing strong readiness. Focus on polishing your weakest signals and gaining real-world experience.'
                        : overall >= 60
                            ? 'You have a solid foundation. Strengthen your biggest skill gaps and add evidence through projects or assessments.'
                            : 'You are still building your foundation. Start with your largest skill gaps and build consistent evidence through learning and projects.'
                    }
                </p>

            </div>

        </section>
    );
}