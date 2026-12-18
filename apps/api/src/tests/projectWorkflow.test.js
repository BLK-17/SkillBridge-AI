import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import express from 'express';
import {studentRouter} from '../routes/student.js';
import {projectReviewRouter} from '../routes/projectReviews.js';
import {requireRole} from '../middleware/role.js';
import {query,closeDatabase} from '../services/db.js';
import {getStudentSkillEvidence} from '../services/skillEvidenceService.js';
import {pairedAssessmentReport,validateReview} from '../services/projectReviewService.js';

test('paired report excludes unpaired, invalid and incompatible assessment records',()=>{
 const row={user_id:'a',skill_id:'s',name:'test',max_score:100,skill_name:'Skill'};
 const report=pairedAssessmentReport([{...row,score:20,completed_at:'2026-01-01'},{...row,score:70,completed_at:'2026-02-01'},{...row,user_id:'b',score:50,completed_at:'2026-01-01'},{...row,score:900,completed_at:'2026-03-01'},{...row,max_score:50,score:40,completed_at:'2026-03-01'}]);
 assert.equal(report.pairedCount,1);assert.equal(report.meanChange,50);
 assert.equal(pairedAssessmentReport([]).meanChange,null);
 assert.throws(()=>validateReview({decision:'approved',revision:1,feedback:'A sufficiently long review.',rubric:{functionality:80,codeQuality:80,testing:20,explanation:90},skills:[{skillId:randomUUID(),score:80}]}),/at least 60/);
});

test('database-backed submission, scoped review, evidence, revision and pilot workflow',async()=>{
 const student=randomUUID(),other=randomUUID(),reviewer=randomUUID(),outsider=randomUUID(),skill=randomUUID();
 const users=[[student,'student'],[other,'student'],[reviewer,'college'],[outsider,'college']];
 const app=express();app.use(express.json());
 // Test-only identity harness; production authentication is mounted in server.js.
 app.use((req,res,next)=>{const id=req.headers['x-test-user'];const user=users.find(u=>u[0]===id);if(user)req.user={userId:user[0],role:user[1]};next();});
 app.use('/students',requireRole('student'),studentRouter);app.use('/college',projectReviewRouter);
 app.use((err,req,res,next)=>res.status(err.statusCode||500).json({error:err.message}));
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.on('listening',r));
 const base='http://127.0.0.1:'+server.address().port;
 const request=async(id,path,method='GET',body)=>{const r=await fetch(base+path,{method,headers:{'x-test-user':id||'','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json()};};
 const project='/students/me/projects/test-project';
 const reviewPath=`/college/project-reviews/${student}/test-project`;
 const submission={repositoryUrl:'https://github.com/example/project',reviewerId:reviewer,pilotConsent:true};
 const review={revision:1,decision:'approved',feedback:'Observed working tests and explained implementation.',rubric:{functionality:80,codeQuality:80,testing:80,explanation:80},skills:[{skillId:skill,score:85}]};
 try {
  for(const [id,role] of users)await query('INSERT INTO users(id,name,email,password_hash,role) VALUES($1,$2,$3,$4,$5)',[id,'Workflow test',id+'@example.invalid','unused-test-hash',role]);
  await query('INSERT INTO skills(id,name) VALUES($1,$2)',[skill,'Workflow test '+skill]);
  assert.equal((await request('',project,'PUT',{taskIndex:0,completed:true})).status,401);
  assert.equal((await request(reviewer,project,'PUT',{taskIndex:0,completed:true})).status,403);
  for(const repositoryUrl of ['javascript:alert(1)','http://github.com/a/b','https://github.com.evil.test/a/b','https://user:pass@github.com/a/b'])assert.equal((await request(student,project,'PUT',{...submission,repositoryUrl})).status,400);
  assert.equal((await request(student,project,'PUT',{taskIndex:-1,completed:true})).status,400);
  assert.equal((await request(student,project,'PUT',{...submission,reviewerId:other})).status,400);
  const writes=await Promise.all([0,1].map(taskIndex=>request(student,project,'PUT',{taskIndex,completed:true})));
  assert.ok(writes.every(w=>w.status===200));
  let saved=await request(student,'/students/me/projects');assert.deepEqual(saved.data.projects[0].tasks,{'0':true,'1':true});
  assert.equal((await request(other,'/students/me/projects')).data.projects.length,0);
  assert.equal((await request(student,project,'PUT',submission)).status,200);
  assert.equal((await request(outsider,'/college/project-reviews')).data.projects.length,0);
  assert.equal((await request(outsider,reviewPath,'POST',review)).status,404);
  assert.equal((await request(student,reviewPath,'POST',review)).status,403);
  const reviewed=await request(reviewer,reviewPath,'POST',review);assert.equal(reviewed.status,200,JSON.stringify(reviewed.data));
  assert.equal((await request(reviewer,reviewPath,'POST',review)).status,409);
  let evidence=await getStudentSkillEvidence(student);assert.equal(evidence.skills[0].status,'verified');assert.equal(evidence.skills[0].evidence[0].detail.reviewerId,reviewer);
  await query("INSERT INTO assessments(user_id,skill_id,name,score,max_score,completed_at) VALUES($1,$2,'Comparable test',30,100,'2026-01-01'),($1,$2,'Comparable test',70,100,'2026-02-01')",[student,skill]);
  const report=await request(reviewer,'/college/pilot-report');assert.equal(report.data.cohortSize,1);assert.equal(report.data.meanChange,40);assert.equal(report.data.projects.approved,1);assert.equal(report.data.pairs[0].participant,'P001');
  await request(student,project,'PUT',{...submission,pilotConsent:false});
  assert.equal((await request(reviewer,reviewPath,'POST',review)).status,409);
  evidence=await getStudentSkillEvidence(student);assert.ok(evidence.skills.every(s=>!s.evidenceSources.includes('project_review')));
  saved=await request(student,'/students/me/projects');assert.equal(saved.data.projects[0].revision,2);assert.equal(saved.data.projects[0].decision,null);
  assert.equal((await request(reviewer,'/college/pilot-report')).data.cohortSize,0);
  const changeRequest=await request(reviewer,reviewPath,'POST',{...review,revision:2,decision:'changes_requested'});assert.equal(changeRequest.status,200);
  assert.equal((await request(student,'/students/me/projects')).data.projects[0].decision,'changes_requested');
 }finally{
  try {
  await query('DELETE FROM users WHERE id=ANY($1::uuid[])',[[student,other]]);
  await query('DELETE FROM users WHERE id=ANY($1::uuid[])',[[reviewer,outsider]]);
  await query('DELETE FROM skills WHERE id=$1',[skill]);
  } finally {
  await new Promise(r=>server.close(r));
  }
 }
});
test.after(closeDatabase);
