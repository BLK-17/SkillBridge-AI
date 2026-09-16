import {
    useMemo,
    useState
} from 'react';

import {
    GitBranch,
    ArrowRight,
    Sparkles
} from 'lucide-react';

const roles = {

    'Backend Developer': [
        'REST APIs',
        'Node.js',
        'PostgreSQL',
        'Docker',
        'System Design'
    ],

    'Full Stack Developer': [
        'JavaScript',
        'React',
        'Node.js',
        'SQL',
        'Testing',
        'Docker'
    ],

    'Cloud Engineer': [
        'Linux',
        'Networking',
        'AWS',
        'Docker',
        'Kubernetes'
    ],

    'Data Engineer': [
        'Python',
        'SQL',
        'Data Modeling',
        'ETL',
        'Cloud'
    ]

};

export default function CareerSimulator({
    skills = [],
    currentRole = 'Backend Developer'
}) {

    const [role, setRole] =
        useState(currentRole);

    const requirements =
        roles[role] ||
        roles['Backend Developer'];

    const current = useMemo(() => {

        if (!skills.length) {
            return 0;
        }

        return Math.round(
            skills.reduce(
                (sum, skill) =>
                    sum +
                    Number(skill.have || 0),
                0
            ) / skills.length
        );

    }, [skills]);

    const projected = Math.min(
        100,
        Math.round(
            current * 0.55 +
            requirements.length * 7
        )
    );

    const known = new Set(
        skills.map(
            skill =>
                String(
                    skill.name || ''
                ).toLowerCase()
        )
    );

    const gaps = requirements.filter(
        requirement =>
            !known.has(
                requirement.toLowerCase()
            )
    );

    return (
        <section className="sb-panel sb-simulator">

            <div className="sb-panel-title">

                <div>

                    <span className="sb-icon-badge">
                        <GitBranch size={17} />
                    </span>

                    <div>

                        <h3>
                            Career simulator
                        </h3>

                        <p>
                            Explore how your current
                            skills fit another career path.
                        </p>

                    </div>

                </div>

            </div>

            <label className="sb-label">
                What if you choose...
            </label>

            <select
                value={role}
                onChange={e =>
                    setRole(e.target.value)
                }
                className="sb-select"
            >

                {Object.keys(roles).map(
                    roleName => (

                        <option
                            key={roleName}
                        >
                            {roleName}
                        </option>

                    )
                )}

            </select>

            <div className="sb-sim-score">

                <div>

                    <span>
                        Current signal
                    </span>

                    <strong>
                        {current}%
                    </strong>

                </div>

                <ArrowRight size={18} />

                <div>

                    <span>
                        Projected fit
                    </span>

                    <strong>
                        {projected}%
                    </strong>

                </div>

            </div>

            <div className="sb-chip-wrap">

                {gaps
                    .slice(0, 5)
                    .map(gap => (

                        <span
                            className="sb-chip"
                            key={gap}
                        >
                            + {gap}
                        </span>

                    ))
                }

                {!gaps.length && (

                    <span className="sb-chip success">
                        ✓ Strong skill coverage
                    </span>

                )}

            </div>

            <small className="sb-muted">

                <Sparkles size={13} />

                Illustrative projection based
                on your current profile.

            </small>

        </section>
    );
}