import test from 'node:test';
import assert from 'node:assert/strict';
import {buildJourney} from '../services/studentJourneyService.js';
const baseline=()=>({student:{id:'s',targetRole:'Developer'},assessments:{history:[]},skills:[],verifiedSkills:[],roadmap:{current:null},interviews:{history:[]},skillGaps:[]});
const assessment=(id,skillId='sql',date='2026-01-01',score=40)=>({id,skillId,name:'SQL test',completedAt:date,score,maxScore:100,percentage:score});
test('empty profiles get a role action; assessed baseline takes priority over invented progress',()=>{
 const p=baseline();p.student.targetRole=null;assert.equal(buildJourney(p,[]).next.href,'/student/profile');
 p.student.targetRole='Developer';const j=buildJourney(p,[]);assert.equal(j.completedStages,0);assert.equal(j.comparisons.length,0);assert.match(j.next.title,/baseline/);
});
test('requested changes are prioritized and pending submissions never count as approved',()=>{
 const p=baseline();p.assessments.history=[assessment('a')];
 const project={project_id:'capstone',repository_url:'https://github.com/a/b',revision:1,decision:'changes_requested'};
 const j=buildJourney(p,[project]);assert.match(j.next.title,/reviewer/);assert.equal(j.stages.find(s=>s.id==='project').done,false);
 project.decision=null;const pending=buildJourney(p,[project]);assert.equal(pending.metrics.pendingReviews,1);assert.equal(pending.stages.find(s=>s.id==='project').done,false);
});
test('reassessment must be after a review of the same skill and interviews must be completed',()=>{
 const p=baseline();p.roadmap.current={averageProgress:100,nodeCount:4};p.assessments.history=[assessment('a','sql','2026-01-01'),assessment('b','python','2026-03-01')];
 p.skills=[{skillId:'sql',name:'SQL',evidence:[{source:'project_review',timestamp:'2026-02-01'}]}];p.interviews.history=[{id:'i',status:'in_progress',endedAt:null}];
 const project={project_id:'capstone',repository_url:'https://github.com/a/b',revision:1,decision:'approved'};
 let j=buildJourney(p,[project]);assert.equal(j.stages.find(s=>s.id==='reassess').done,false);assert.equal(j.stages.find(s=>s.id==='interview').done,false);
 p.assessments.history.push(assessment('c','sql','2026-03-01',75));j=buildJourney(p,[project]);assert.equal(j.stages.find(s=>s.id==='reassess').done,true);assert.equal(j.comparisons[0].change,35);assert.ok(!('participant' in j.comparisons[0]));assert.match(j.next.title,/explaining/);
});
test('gaps sort without mutating inputs; activity excludes invalid dates',()=>{
 const p=baseline();p.skillGaps=[{skillId:'a',gap:10},{skillId:'b',gap:40}];p.assessments.history=[assessment('a','sql','not-a-date')];
 const j=buildJourney(p,[]);assert.equal(j.gaps[0].skillId,'b');assert.equal(p.skillGaps[0].skillId,'a');assert.equal(j.activity.length,0);
});
