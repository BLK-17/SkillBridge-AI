import {
    BrainCircuit,
    Sparkles,
    Target,
    TrendingUp,
    ShieldCheck
} from 'lucide-react';

const clamp = (value) =>
    Math.max(0, Math.min(100, Number(value) || 0));

export default function CareerTwin({
    student = {},
    skills = [],
    assessments = []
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

    const project = skills.length
        ? Math.round(
            skills.reduce(
                (sum, skill) =>
                    sum + Math.min(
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

    const resume = student.atsScore
        ? clamp(student.atsScore)
        : 0;

    const readiness = Math.round(
        technical * 0.45 +
        project * 0.20 +
        interview * 0.20 +
        resume * 0.15
    );

    const weakest = [...skills].sort(
        (a, b) =>
            clamp(a.have) -
            clamp(b.have)
    )[0];

    const strongest = [...skills].sort(
        (a, b) =>
            clamp(b.have) -
            clamp(a.have)
    )[0];

    return (
        <section className="sb-twin">

            <div className="sb-section-kicker">
                <Sparkles size={15} />
                AI CAREER TWIN
            </div>

            <div className="sb-twin-head">

                <div>
                    <h2>
                        {student.name || 'Student'}
                    </h2>

                    <p>
                        {student.targetRole ||
                            'Career path not set'}
                    </p>
                </div>

                <div
                    className="sb-readiness-ring"
                    style={{
                        '--value':
                            `${readiness * 3.6}deg`
                    }}
                >

                    <span>
                        {readiness}%
                    </span>

                    <small>
                        ready
                    </small>

                </div>

            </div>

            <div className="sb-mini-grid">

                <Metric
                    icon={<Target size={16} />}
                    label="Technical"
                    value={technical}
                />

                <Metric
                    icon={<TrendingUp size={16} />}
                    label="Projects"
                    value={project}
                />

                <Metric
                    icon={<ShieldCheck size={16} />}
                    label="Interview"
                    value={interview}
                />

                <Metric
                    icon={<BrainCircuit size={16} />}
                    label="Resume"
                    value={resume}
                />

            </div>

            <div className="sb-insight">

                <div className="sb-insight-icon">
                    <BrainCircuit size={18} />
                </div>

                <div>

                    <strong>
                        AI insight
                    </strong>

                    <p>

                        {weakest
                            ? `Your biggest opportunity is ${weakest.name} at ${clamp(weakest.have)}%.`
                            : 'Add your first skill to generate a personalized career insight.'
                        }

                        {strongest
                            ? ` Your strongest signal is ${strongest.name}.`
                            : ''
                        }

                    </p>

                </div>

            </div>

        </section>
    );
}

function Metric({
    icon,
    label,
    value
}) {

    return (
        <div className="sb-mini-stat">

            <div className="sb-mini-icon">
                {icon}
            </div>

            <div>

                <strong>
                    {value}%
                </strong>

                <span>
                    {label}
                </span>

            </div>

        </div>
    );
}