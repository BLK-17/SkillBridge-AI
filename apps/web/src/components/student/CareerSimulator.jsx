import { useMemo, useState } from 'react';
import { ArrowRight, GitBranch, Sparkles } from 'lucide-react';
import { api } from '../../lib/api';

const roles = ['Backend Developer', 'Full Stack Developer', 'Frontend Developer', 'Cloud Engineer', 'Data Engineer'];

export default function CareerSimulator({ skills = [], currentRole = 'Backend Developer' }) {
    const [role, setRole] = useState(currentRole);
    const [scenario, setScenario] = useState('skill_improvement');
    const [skillId, setSkillId] = useState(skills[0]?.skillId || skills[0]?.id || '');
    const [simulatedLevel, setSimulatedLevel] = useState(90);
    const [hoursPerWeek, setHoursPerWeek] = useState(20);
    const [simulation, setSimulation] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const availableSkills = useMemo(() => skills.filter(skill => skill.skillId || skill.id), [skills]);
    const resolvedSkillId = skillId || availableSkills[0]?.skillId || availableSkills[0]?.id || '';
    const selectedSkill = availableSkills.find(skill => String(skill.skillId || skill.id) === String(resolvedSkillId));
    const changeInput = setter => event => { setter(event.target.value); setSimulation(null); setError(''); };
    const timeScenario = simulation?.scenario === 'study_time_change';

    const runSimulation = async () => {
        setLoading(true);
        setError('');
        try {
            const body = { scenario };
            if (scenario === 'target_role_change') body.targetRole = role;
            if (scenario === 'study_time_change') body.hoursPerWeek = Number(hoursPerWeek);
            if (scenario === 'skill_improvement' || scenario === 'skill_addition') {
                body.skillId = resolvedSkillId;
                body.simulatedLevel = Number(simulatedLevel);
            }
            setSimulation(await api('/students/me/intelligence/simulation', {
                method: 'POST',
                body: JSON.stringify(body)
            }));
        } catch (requestError) {
            setSimulation(null);
            setError(requestError.message || 'Unable to run simulation.');
        } finally {
            setLoading(false);
        }
    };

    const currentValue = simulation?.current?.jobMatch ?? simulation?.current?.estimatedWeeks ?? simulation?.current?.alignment;
    const simulatedValue = simulation?.simulated?.jobMatch ?? simulation?.simulated?.estimatedWeeks ?? simulation?.simulated?.alignment;

    return (
        <section className="sb-panel sb-simulator">
            <div className="sb-panel-title">
                <div><span className="sb-icon-badge"><GitBranch size={17} /></span><div><h3>Career simulator</h3><p>Explore how a skill target, role or weekly study time changes your plan.</p></div></div>
            </div>
            <label className="sb-label">Simulation scenario</label>
            <select value={scenario} onChange={changeInput(setScenario)} disabled={loading} className="sb-select">
                <option value="skill_improvement">Improve a skill</option>
                <option value="target_role_change">Change target role</option>
                <option value="study_time_change">Change study time</option>
            </select>
            {(scenario === 'skill_improvement' || scenario === 'skill_addition') && <>
                <label className="sb-label">Recorded skill</label>{availableSkills.length === 0 && <p>Add a skill in My Skills to explore a skill scenario. You can still compare study time or roles.</p>}
                <select value={resolvedSkillId} onChange={changeInput(setSkillId)} disabled={loading} className="sb-select">
                    {availableSkills.map(skill => <option key={skill.skillId || skill.id} value={skill.skillId || skill.id}>{skill.name}</option>)}
                </select>
                <label className="sb-label">Simulated level: {simulatedLevel}</label>
                <input type="range" min="1" max="100" value={simulatedLevel} onChange={changeInput(setSimulatedLevel)} disabled={loading} className="w-full" />
            </>}
            {scenario === 'target_role_change' && <>
                <label className="sb-label">Target role</label>
                <select value={role} onChange={changeInput(setRole)} disabled={loading} className="sb-select">{[...new Set([currentRole, ...roles])].map(roleName => <option key={roleName}>{roleName}</option>)}</select>
            </>}
            {scenario === 'study_time_change' && <>
                <label className="sb-label">Study hours/week: {hoursPerWeek}</label>
                <input type="range" min="1" max="60" value={hoursPerWeek} onChange={changeInput(setHoursPerWeek)} disabled={loading} className="w-full" />
            </>}
            <button type="button" onClick={runSimulation} disabled={loading || (scenario !== 'target_role_change' && scenario !== 'study_time_change' && !resolvedSkillId)} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-teal px-4 py-2 text-sm font-bold text-white disabled:opacity-50"><Sparkles size={15} />{loading ? 'Calculating...' : 'Run Simulation'}</button>
            {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
            {simulation && <div className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4">
                <p className="text-sm mb-3">{timeScenario ? `Based on ${simulation.current?.remainingRoadmapHours ?? 0} remaining learning hours.` : `Compared with: ${simulation.simulated?.job?.title || simulation.current?.job?.title || 'the selected stored job'}.`}</p><div className="text-xs font-bold uppercase tracking-wide text-amber-800">{simulation.label}</div>
                <div className="mt-3 grid grid-cols-2 gap-3 text-sm"><div><span className="block text-xs text-slate-500">Current</span><strong>{currentValue == null ? 'Not available' : currentValue + (timeScenario ? ' weeks' : '% match')}</strong></div><div><span className="block text-xs text-slate-500">Simulated</span><strong>{simulatedValue == null ? 'Not available' : simulatedValue + (timeScenario ? ' weeks' : '% match')}</strong></div></div>
                <p className="mt-3 text-xs text-slate-700">{simulation.reasons?.join(' ')}</p>
                {simulation.changes?.jobMatch !== undefined && <p className="mt-2 text-sm font-semibold text-teal">Requirement match change (percentage points): {simulation.changes.jobMatch > 0 ? '+' : ''}{simulation.changes.jobMatch}</p>}
                {scenario === 'skill_addition' && <p className="mt-2 text-xs text-slate-600">Simulated skill: {selectedSkill?.name || 'selected skill'}. No user skill was saved.</p>}
            </div>}
            <small className="sb-muted"><ArrowRight size={13} /> What-if estimate only. Your profile is unchanged; match scores are not hiring probabilities.</small>
        </section>
    );
}
