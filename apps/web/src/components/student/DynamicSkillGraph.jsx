import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, BookOpen, RefreshCw, Target, Layers, Code2, Database, Server, Trophy } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api';
import { buildSkillWorkflow, WORKFLOW_STAGES } from './skillWorkflow';
import './skill-workflow.css';
const icons = [Layers, Code2, Database, Server, Trophy];

export default function DynamicSkillGraph({ targetRole = '' }) {
    const [graph, setGraph] = useState(null);
    const [selectedId, setSelectedId] = useState('');
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [revision, setRevision] = useState(0);
    const [updatedAt, setUpdatedAt] = useState(null);
    useEffect(() => {
        let active = true;
        setLoading(true); setError('');
        api('/students/me/intelligence/graph').then(result => {
            if (!active) return;
            setGraph(result); setUpdatedAt(new Date());
        }).catch(() => { if (active) setError('Could not refresh your skills. Please try again.'); })
            .finally(() => { if (active) setLoading(false); });
        return () => { active = false; };
    }, [revision, targetRole]);
    const { skills, stages, dependencies, nextSkill } = useMemo(() => buildSkillWorkflow(graph || {}), [graph]);
    const selected = skills.find(skill => skill.id === selectedId) || nextSkill || skills[0];
    const role = targetRole || graph?.targetRole?.name || graph?.student?.targetRole || 'Your target role';
    const met = skills.filter(skill => skill.score >= skill.target).length;
    const relations = selected ? dependencies.filter(edge => edge.to === selected.id || edge.from === selected.id) : [];
    return <section className="sw-workflow" aria-label="Skill learning workflow">
        <header className="sw-heading"><div><span className="sw-eyebrow">YOUR LEARNING PATH</span><h2>One skill at a time.</h2><p>A clear route from foundations to practice, with your target role in view.</p></div><div className="sw-role"><Target size={20}/><div><small>TARGET ROLE</small><strong>{role}</strong></div></div></header>
        <div className="sw-summary"><div><strong>{met}<span> / {skills.length}</span></strong><p>Skills at their recorded target</p></div><div><strong>{skills.length - met}</strong><p>Skills to develop</p></div><button type="button" onClick={() => setRevision(value => value + 1)} disabled={loading}><RefreshCw size={15} className={loading ? 'animate-spin' : ''}/>{loading ? 'Refreshing…' : 'Refresh skills'}</button></div>
        {error && <p className="sw-error" role="alert">{error}</p>}
        {loading && !graph ? <p className="sw-message" role="status">Loading your saved skills…</p> : <>
            {nextSkill && <div className="sw-next"><span className="sw-next-icon"><BookOpen size={20}/></span><div><small>SUGGESTED NEXT FOCUS</small><strong>{nextSkill.name}</strong><p>Earliest unfinished skill in this suggested order. Review its prerequisites below.</p></div><button type="button" onClick={() => setSelectedId(nextSkill.id)}>View skill <ArrowRight size={16}/></button></div>}
            <div className="sw-key"><span><i className="sw-dot met"/> At target</span><span><i className="sw-dot developing"/> Developing</span><span><i className="sw-dot start"/> No recorded level</span></div>
            <div className="sw-board" aria-label="Suggested learning stages">
                {WORKFLOW_STAGES.map((stage, index) => {
                    const Icon = icons[index];
                    return <section className={'sw-stage sw-stage-' + index} key={stage.title} aria-label={stage.title}>
                        <header><span className="sw-stage-number">0{index + 1}</span><Icon size={18}/>{index < 4 && <ArrowRight className="sw-stage-arrow" size={21}/>}</header>
                        <h3>{stage.title}</h3><p className="sw-stage-subtitle">{stage.subtitle}</p>
                        <div className="sw-stage-cards">{index === 4 ? <div className="sw-destination"><Trophy size={25}/><strong>{role}</strong><p>Bring your skills together in a reviewed project.</p><Link to="/student/projects">Open Project Lab <ArrowRight size={14}/></Link></div> : stages[index].length ? stages[index].map(skill => <button key={skill.id} type="button" className={'sw-skill ' + (selected?.id === skill.id ? 'selected' : '')} onClick={() => setSelectedId(skill.id)} aria-pressed={selected?.id === skill.id}><span className="sw-skill-title">{skill.name}{skill.score >= skill.target && <CheckCircle2 size={15}/>}</span><span className="sw-skill-state">{skill.score >= skill.target ? 'At recorded target' : skill.score > 0 ? 'Developing' : 'Start learning'}</span><span className="sw-progress" aria-hidden="true"><i style={{width: `${skill.score}%`}}/></span><span className="sw-skill-level">{skill.score}/100 <span>Target {skill.target}</span></span></button>) : <p className="sw-empty-stage">No skills recorded in this stage.</p>}</div>
                    </section>;
                })}
            </div>
            <p className="sw-caption">Arrows show a suggested learning order, not recorded prerequisites. Profile levels may include self-reported skills; roadmap checkmarks do not increase these levels.</p>
            {!skills.length && <p className="sw-message">Add skills to your <Link to="/student/profile">career profile</Link> to build your learning path.</p>}
            {selected && <section className="sw-detail" aria-label="Selected skill details"><div className="sw-detail-intro"><span className="sw-eyebrow">SELECTED SKILL</span><h3>{selected.name}</h3><p>Recorded level <b>{selected.score}/100</b> · Target <b>{selected.target}/100</b></p><div className="sw-detail-actions"><Link to="/student/learn">Open learning roadmap <ArrowRight size={14}/></Link><Link to="/student/assessments">Assess your skills</Link></div></div><div className="sw-relations"><h4>Recorded relationships</h4>{relations.length ? <ul>{relations.map(edge => <li key={edge.key}><span>{edge.fromName}</span><ArrowRight size={14}/><span>{edge.toName}</span><small>{edge.type.replaceAll('_', ' ')}</small></li>)}</ul> : <p>No relationships are recorded for this skill. This does not mean it has no prerequisites.</p>}</div></section>}
        </>}
        <footer className="sw-footer">{updatedAt ? `Loaded from your account at ${updatedAt.toLocaleTimeString()}` : 'Your saved account records'} · Learning progress is not a placement or job-readiness score.</footer>
    </section>;
}
