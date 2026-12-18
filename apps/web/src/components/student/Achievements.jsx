import { Award, Check, Circle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getCareerMilestones } from './careerMilestones';
export default function Achievements({ skills = [], assessments = [] }) {
  const items = getCareerMilestones(skills, assessments);
  const earned = items.filter(item => item.done).length;
  return <section className="sb-panel">
    <div className="sb-panel-title"><div><span className="sb-icon-badge"><Award size={17}/></span><div><h3>Your recorded milestones</h3><p>{earned} of {items.length} milestones reached from saved profile and assessment activity.</p></div></div></div>
    <div className="sb-achievements">{items.map(item => <article className={'sb-achievement ' + (item.done ? 'done' : '')} key={item.title}>
      <span>{item.done ? <Check size={16}/> : <Circle size={16}/>}</span>
      <div><strong>{item.title}</strong><small>{item.done ? 'Reached' : 'In progress'}</small><p style={{fontSize:12,lineHeight:1.7,margin:'10px 0'}}>{item.detail}</p><Link to={item.path}>{item.action} →</Link></div>
    </article>)}</div>
  </section>;
}
