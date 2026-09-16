import { useState } from 'react';
import {
    ChevronDown,
    Target,
    TrendingUp
} from 'lucide-react';

import {
    getDefaultRoadmap,
    getRoadmapById
} from '../../data/roadmap';

import './roadmap-selector.css';

const ROADMAP_OPTIONS = [
    {
        id: 'backend-developer',
        label: 'Backend Developer',
        demand: 'High Demand'
    },
    {
        id: 'mern-stack-developer',
        label: 'MERN Stack Developer',
        demand: 'High Demand'
    },
    {
        id: 'data-analyst',
        label: 'Data Analyst',
        demand: 'High Demand'
    },
    {
        id: 'ai-ml-engineer',
        label: 'AI / ML Engineer',
        demand: 'High Demand'
    },
    {
        id: 'frontend-developer',
        label: 'Frontend Developer',
        demand: 'High Demand'
    }
];

export default function RoadmapSelector({
    value,
    onChange
}) {
    const [open, setOpen] = useState(false);

    const selected =
        ROADMAP_OPTIONS.find(
            (item) => item.id === value
        ) || ROADMAP_OPTIONS[0];

    function handleSelect(id) {
        const roadmap =
            getRoadmapById(id) ||
            getDefaultRoadmap();

        setOpen(false);

        if (onChange) {
            onChange(roadmap);
        }
    }

    return (
        <div className="roadmap-selector">

            <div className="roadmap-selector-label">
                <Target size={16} />

                <div>
                    <span>CAREER ROADMAP</span>
                    <strong>
                        Choose your career path
                    </strong>
                </div>
            </div>

            <button
                type="button"
                className="roadmap-selector-button"
                onClick={() =>
                    setOpen((current) => !current)
                }
            >
                <div className="roadmap-selector-value">
                    <strong>
                        {selected.label}
                    </strong>

                    <span>
                        <TrendingUp size={13} />
                        {selected.demand}
                    </span>
                </div>

                <ChevronDown
                    size={19}
                    className={
                        open
                            ? 'roadmap-selector-chevron open'
                            : 'roadmap-selector-chevron'
                    }
                />
            </button>

            {open && (
                <div className="roadmap-selector-menu">

                    {ROADMAP_OPTIONS.map((item) => (
                        <button
                            type="button"
                            key={item.id}
                            className={
                                item.id === value
                                    ? 'roadmap-option selected'
                                    : 'roadmap-option'
                            }
                            onClick={() =>
                                handleSelect(item.id)
                            }
                        >
                            <div>
                                <strong>
                                    {item.label}
                                </strong>

                                <span>
                                    Industry-aligned
                                    learning path
                                </span>
                            </div>

                            <em>
                                {item.demand}
                            </em>
                        </button>
                    ))}

                </div>
            )}
        </div>
    );
}
