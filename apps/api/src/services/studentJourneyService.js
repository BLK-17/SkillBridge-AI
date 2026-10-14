import {getCareerOutcomeSummary} from './careerOutcomeService.js';
import {listProjects,pairedAssessmentReport} from './projectReviewService.js';

const destinations={profile:'/student/profile',assess:'/student/assessments',learn:'/student/learn',project:'/student/projects',interview:'/student/mock-interview',passport:'/student/dashboard'};
export function buildJourney(passport, projects, now=new Date()) {
 const assessments=(passport.assessments?.history || []).filter(a=>Number.isFinite(Date.parse(a.completedAt)) && a.maxScore>0 && Number.isFinite(a.percentage) && a.percentage>=0 && a.percentage<=100);
 const submitted=projects.filter(p=>p.repository_url);
 const approved=submitted.filter(p=>p.decision==='approved');
 const changes=submitted.filter(p=>p.decision==='changes_requested');
 const waiting=submitted.filter(p=>!p.decision);
 const roadmap=passport.roadmap?.current;
 const interviews=(passport.interviews?.history || []).filter(i=>i.status==='completed' && i.endedAt);
 const skills=passport.skills || [];
 const reviewedSkillDates=new Map();
 for(const skill of skills)for(const evidence of skill.evidence || [])if(evidence.source==='project_review'){
  const date=Date.parse(evidence.timestamp);
  if(Number.isFinite(date))reviewedSkillDates.set(skill.skillId,Math.max(reviewedSkillDates.get(skill.skillId)||0,date));
 }
 const reassessed=assessments.filter(a=>reviewedSkillDates.has(a.skillId) && Date.parse(a.completedAt)>reviewedSkillDates.get(a.skillId));
 const stages=[
  {id:'assess',title:'Establish your baseline',done:assessments.length>0,detail:`${assessments.length} completed assessments`,href:destinations.assess},
  {id:'learn',title:'Follow your learning roadmap',done:Boolean(roadmap && roadmap.nodeCount>0 && roadmap.averageProgress>=100),detail:roadmap?`${Math.round(roadmap.averageProgress)}% recorded roadmap progress`:'No learning roadmap yet',href:destinations.learn},
  {id:'project',title:'Prove skills through a project',done:approved.length>0,detail:`${approved.length} approved · ${waiting.length} awaiting review · ${changes.length} need changes`,href:destinations.project},
  {id:'reassess',title:'Reassess reviewed skills',done:reassessed.length>0,detail:`${reassessed.length} assessments after a review of the same skill`,href:destinations.assess},
  {id:'interview',title:'Practise an interview',done:interviews.length>0,detail:`${interviews.length} completed interviews`,href:destinations.interview}
 ];
 let next;
 if(!passport.student?.targetRole)next={title:'Choose your target role',reason:'A target role gives your learning journey a direction.',href:destinations.profile};
 else if(!assessments.length)next={title:'Take your baseline assessment',reason:'Your current skills need an assessment baseline before you can compare progress.',href:destinations.assess};
 else if(changes.length)next={title:'Address your reviewer’s feedback',reason:`${changes.length} project submission${changes.length===1?' needs':'s need'} changes. Revise the work and submit a new version.`,href:destinations.project};
 else if(!stages[1].done)next={title:roadmap?'Continue your learning roadmap':'Create your learning roadmap',reason:'Practise the skills below, then use a project to demonstrate what you learned.',href:destinations.learn};
 else if(!approved.length)next={title:waiting.length?'Continue practice while review is pending':'Submit a project for review',reason:waiting.length?'A submission is waiting for its assigned reviewer. It is not approved evidence yet.':'A reviewed project adds evidence beyond completion checkmarks.',href:waiting.length?destinations.learn:destinations.project};
 else if(!reassessed.length)next={title:'Measure progress after project feedback',reason:'Reassess a skill that your reviewer evaluated so your follow-up is linked to that evidence.',href:destinations.assess};
 else if(!interviews.length)next={title:'Practise explaining your skills',reason:'Complete a mock interview and use the feedback to identify your next practice areas.',href:destinations.interview};
 else next={title:'Review your passport and remaining gaps',reason:'You have evidence across the journey. Check its freshness and target-role fit before sharing.',href:destinations.passport};
 const skillNames=new Map(skills.map(s=>[s.skillId,s.name]));
 const paired=pairedAssessmentReport(assessments.filter(a=>a.skillId).map(a=>({user_id:passport.student.id,skill_id:a.skillId,skill_name:skillNames.get(a.skillId)||a.name,name:a.name,score:a.score,max_score:a.maxScore,completed_at:a.completedAt})));
 const activity=[
  ...assessments.map(a=>({id:'assessment-'+a.id,type:'assessment',title:a.name,detail:`${a.percentage}% recorded score`,date:a.completedAt,href:destinations.assess})),
  ...submitted.map(p=>({id:'submission-'+p.project_id,type:'project',title:p.project_id,detail:`Version ${p.revision} submitted`,date:p.submitted_at,href:destinations.project})),
  ...submitted.filter(p=>p.reviewed_at).map(p=>({id:'review-'+p.project_id,type:'review',title:p.decision==='approved'?'Project approved':'Changes requested',detail:p.feedback,date:p.reviewed_at,href:destinations.project})),
  ...interviews.map(i=>({id:'interview-'+i.id,type:'interview',title:i.targetRole||'Mock interview',detail:'Completed practice interview',date:i.endedAt,href:destinations.interview}))
 ].filter(a=>Number.isFinite(Date.parse(a.date))).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,15);
 return {generatedAt:now.toISOString(),student:passport.student,next,stages,
  completedStages:stages.filter(s=>s.done).length,
  metrics:{verifiedSkills:passport.verifiedSkills?.length||0,trackedSkills:skills.length,pendingReviews:waiting.length,changesRequested:changes.length,completedAssessments:assessments.length},
  gaps:[...(passport.skillGaps||[])].filter(g=>g.gap>0).sort((a,b)=>b.gap-a.gap).slice(0,5),
  comparisons:paired.pairs.map(({participant: _participant,...pair})=>pair),
  projects:submitted.map(p=>({id:p.project_id,revision:p.revision,status:p.decision||'pending_review',reviewer:p.reviewer_name,feedback:p.feedback,reviewedAt:p.reviewed_at})),
  activity,
  limitations:['Journey steps describe recorded activity, not employability or placement probability.','Assessment comparisons match skill, name and maximum score; test difficulty may differ.','Roadmap checkmarks record activity. Faculty approval is an attestation by the reviewer account.']};
}
export async function getStudentJourney(studentId){
 const [passport,projects]=await Promise.all([getCareerOutcomeSummary(studentId),listProjects(studentId)]);
 return buildJourney(passport,projects);
}
