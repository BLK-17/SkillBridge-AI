import {
    Award,
    Check,
    LockKeyhole
} from 'lucide-react';

export default function Achievements({
    skills = [],
    assessments = []
}) {

    const items = [

        [
            'First skill added',
            skills.length >= 1
        ],

        [
            'Skill profile started',
            skills.length >= 3
        ],

        [
            'First assessment',
            assessments.length >= 1
        ],

        [
            'Five skills verified',
            skills.filter(
                skill =>
                    Number(skill.have || 0) >=
                    Number(skill.need || 0)
            ).length >= 5
        ],

        [
            'Career profile complete',
            false
        ],

        [
            'Roadmap started',
            false
        ]

    ];

    return (
        <section className="sb-panel">

            <div className="sb-panel-title">

                <div>

                    <span className="sb-icon-badge">

                        <Award size={17} />

                    </span>

                    <div>

                        <h3>
                            Achievements
                        </h3>

                        <p>
                            Small milestones that show
                            your career momentum.
                        </p>

                    </div>

                </div>

            </div>

            <div className="sb-achievements">

                {items.map(
                    ([label, done]) => (

                        <div
                            className={
                                `sb-achievement ${
                                    done
                                        ? 'done'
                                        : ''
                                }`
                            }
                            key={label}
                        >

                            <span>

                                {done

                                    ? (
                                        <Check
                                            size={16}
                                        />
                                    )

                                    : (
                                        <LockKeyhole
                                            size={15}
                                        />
                                    )

                                }

                            </span>

                            <div>

                                <strong>
                                    {label}
                                </strong>

                                <small>

                                    {done
                                        ? 'Unlocked'
                                        : 'Keep building'
                                    }

                                </small>

                            </div>

                        </div>

                    )
                )}

            </div>

        </section>
    );
}