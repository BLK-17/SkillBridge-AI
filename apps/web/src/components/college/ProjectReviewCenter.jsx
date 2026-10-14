import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
const criteria=['functionality','codeQuality','testing','explanation'];
const labels={functionality:'Functionality',codeQuality:'Code quality',testing:'Tests and reliability',explanation:'Student explanation'};
function ReviewForm({project,skills,onSaved}) {
 const [rubric,setRubric]=useState(Object.fromEntries(criteria.map(key=>[key,''])));
 const [skillId,setSkillId]=useState('');
 const [score,setScore]=useState('');
 const [assessed,setAssessed]=useState([]);
 const [feedback,setFeedback]=useState('');
 const [decision,setDecision]=useState('changes_requested');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const save=async(e)=>{
  e.preventDefault();setBusy(true);setError('');
  try {
   await api(`/college/project-reviews/${project.student_id}/${project.project_id}`,{method:'POST',body:{revision:project.revision,decision,feedback,rubric:Object.fromEntries(criteria.map(key=>[key,Number(rubric[key])])),skills:assessed}});
   onSaved();
  }catch(err){setError(err.message);}finally{setBusy(false);}
 };
 return <form onSubmit={save} className="space-y-4 border-t pt-4">
  <p className="text-sm text-slate-600">Review the repository and discuss the work with the student. Rubric project-v1 requires at least 60/100 in every criterion and approved skill. Record only skills you actually assessed. This is an attestation by your college account.</p>
  <div className="grid gap-3 sm:grid-cols-2">{criteria.map(key=><label key={key} className="text-sm">{labels[key]}<input className="block w-full border rounded p-2" type="number" min="0" max="100" step="1" required value={rubric[key]} onChange={e=>setRubric({...rubric,[key]:e.target.value})}/></label>)}</div>
  <div className="flex flex-wrap gap-2 items-end"><label className="text-sm">Assessed skill<select className="block border rounded p-2" value={skillId} onChange={e=>setSkillId(e.target.value)}><option value="">Choose skill</option>{skills.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label><label className="text-sm">Score<input type="number" min="0" max="100" step="1" className="block w-24 border rounded p-2" value={score} onChange={e=>setScore(e.target.value)}/></label><button type="button" className="border rounded p-2" disabled={!skillId || score==='' || !Number.isInteger(Number(score)) || Number(score)<0 || Number(score)>100 || assessed.length>=10 || assessed.some(s=>s.skillId===skillId)} onClick={()=>{setAssessed([...assessed,{skillId,score:Number(score)}]);setSkillId('');setScore('');}}>Add skill</button></div>
  {assessed.map(s=><div key={s.skillId} className="text-sm">{skills.find(x=>x.id===s.skillId)?.name}: {s.score}/100 <button type="button" className="underline" onClick={()=>setAssessed(assessed.filter(x=>x.skillId!==s.skillId))}>Remove</button></div>)}
  <label className="block text-sm">Evidence and feedback<textarea required minLength={20} maxLength={4000} className="block w-full rounded border p-2" rows={3} value={feedback} onChange={e=>setFeedback(e.target.value)} placeholder="Describe what you tested, evidence observed, and improvements needed."/></label>
  <label className="block text-sm">Decision<select className="block border rounded p-2" value={decision} onChange={e=>setDecision(e.target.value)}><option value="changes_requested">Request changes</option><option value="approved">Approve assessed skills</option></select></label>
  {error && <p role="alert" className="text-red-700">{error}</p>}
  <button disabled={busy} className="bg-teal text-white rounded px-4 py-2">{busy?'Saving…':'Record review'}</button>
  <p className="text-xs text-slate-500">Reviews are final for this submission version. Students can submit a new version for another review.</p>
 </form>;
}
export default function ProjectReviewCenter(){
 const [data,setData]=useState(null);const [report,setReport]=useState(null);const [error,setError]=useState('');const [busy,setBusy]=useState(false);
 const load=async()=>{setBusy(true);setError('');try{const [queue,pilot]=await Promise.all([api('/college/project-reviews'),api('/college/pilot-report')]);setData(queue);setReport(pilot);}catch(e){setError(e.message);}finally{setBusy(false);}};
 useEffect(()=>{load();},[]);
 const download=()=>{const blob=new Blob([JSON.stringify(report,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='skillbridge-pilot-report.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
 return <div className="max-w-6xl mx-auto p-6 space-y-6"><header><p className="text-teal text-sm">College • Evidence and outcomes</p><h1 className="text-3xl font-bold">Project reviews & pilot report</h1><p className="text-slate-600 mt-2">Only submissions explicitly assigned to your college account appear here.</p><button className="underline text-teal mt-2" disabled={busy} onClick={load}>{busy?'Loading…':'Refresh'}</button></header>
 {error&&<p role="alert" className="text-red-700">{error}</p>}
 {report&&<section className="border rounded-xl p-5 space-y-3"><h2 className="text-xl font-semibold">Observed pilot data</h2><p className="text-sm">Opted-in students: {report.cohortSize} · With paired follow-up: {report.participantsWithFollowup} · Missing paired follow-up: {report.missingPairedFollowup}</p><p className="text-sm">Submissions: {report.projects.submissions} · Reviewed: {report.projects.reviewed} · Approved: {report.projects.approved}</p><p className="font-semibold">Mean assessment change: {report.meanChange===null?'Not enough data':`${report.meanChange.toFixed(1)} percentage points`} ({report.pairedCount} pairs)</p>
 <div className="overflow-auto"><table className="text-sm w-full text-left"><thead><tr>{['Participant','Skill / assessment','Baseline','Follow-up','Change'].map(x=><th key={x} className="p-2">{x}</th>)}</tr></thead><tbody>{report.pairs.map((p,i)=><tr key={i}><td className="p-2">{p.participant}</td><td className="p-2">{p.skill} / {p.assessment}</td><td className="p-2">{p.baseline.toFixed(1)}%<br/>{new Date(p.baselineDate).toLocaleDateString()}</td><td className="p-2">{p.followup.toFixed(1)}%<br/>{new Date(p.followupDate).toLocaleDateString()}</td><td className="p-2">{p.change.toFixed(1)} pp</td></tr>)}</tbody></table></div>
 <p className="text-xs text-slate-500">{report.source}</p>{report.limitations.map(line=><p key={line} className="text-xs text-slate-500">{line}</p>)}<button className="border rounded px-3 py-2" onClick={download}>Download report</button></section>}
 {data?.projects.length===0&&<p>No assigned submissions yet. Ask students to choose your college account when submitting a project.</p>}
 {data?.projects.map(project=><article key={`${project.student_id}-${project.project_id}-${project.revision}`} className="border rounded-xl p-5 space-y-3"><h2 className="font-semibold text-lg">{project.student_name} · {project.project_id}</h2><p className="text-sm">Version {project.revision} · {project.decision?project.decision.replaceAll('_',' '):'Pending review'}</p><a href={project.repository_url} target="_blank" rel="noreferrer" className="text-teal underline break-all">Open submitted repository</a>{project.decision?<p className="text-sm whitespace-pre-wrap">{project.feedback}</p>:<ReviewForm project={project} skills={data.skills} onSaved={load}/>}</article>)}
 </div>;
}
