import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import {randomUUID} from 'node:crypto';
import {assessmentBank,publicAssessment,gradeAssessment,selectAssessmentQuestions} from '../services/assessmentBank.js';
import {practiceAssessments} from '../routes/practiceAssessments.js';
import {query,closeDatabase} from '../services/db.js';
test('public questions omit answer keys and grading rejects incomplete or invalid answers',()=>{
 for(const fullBank of assessmentBank){const bank=selectAssessmentQuestions(fullBank,fullBank.questions.slice(0,5).map(q=>q.id));
  assert.ok(publicAssessment(bank).questions.every(q=>!('answer' in q)&&!('explanation' in q)));
  assert.throws(()=>gradeAssessment(bank,{}));
  const answers=Object.fromEntries(bank.questions.map(q=>[q.id,q.answer]));
  assert.equal(gradeAssessment(bank,answers).score,100);
  answers[bank.questions[0].id]=(bank.questions[0].answer+1)%4;
  assert.equal(gradeAssessment(bank,answers).score,80);
  answers[bank.questions[0].id]='1';assert.throws(()=>gradeAssessment(bank,answers));
 }
});
test('server computes score, persists once across concurrent retries and scopes history',async()=>{
 const user=randomUUID(),other=randomUUID();
 const app=express();app.use(express.json());app.use((req,res,next)=>{req.user={userId:req.headers['x-user']||user,role:'student'};next();});app.use('/tests',practiceAssessments);
 const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.on('listening',r));
 const base=`http://127.0.0.1:${server.address().port}/tests`;
 try{
  for(const id of [user,other])await query('INSERT INTO users(id,name,email,password_hash,role) VALUES($1,$2,$3,$4,$5)',[id,'Assessment fixture',id+'@example.invalid','unused','student']);
  const bank=selectAssessmentQuestions(assessmentBank[0],assessmentBank[0].questions.slice(0,5).map(q=>q.id));const body={questionIds:bank.questions.map(q=>q.id),submissionId:randomUUID(),answers:Object.fromEntries(bank.questions.map(q=>[q.id,(q.answer+1)%4])),score:100};
  const responses=await Promise.all([1,2].map(()=>fetch(`${base}/${bank.id}/submit`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}).then(r=>r.json())));
  assert.equal(responses[0].score,0);assert.equal(responses[0].id,responses[1].id);
  assert.equal((await (await fetch(base)).json()).history.length,1);
  assert.equal((await (await fetch(base,{headers:{'x-user':other}})).json()).history.length,0);
 }finally{
  try {
   await query('DELETE FROM assessments WHERE user_id=ANY($1::uuid[])',[[user,other]]);
   await query('DELETE FROM users WHERE id=ANY($1::uuid[])',[[user,other]]);
  } finally {
   server.closeAllConnections();
   await new Promise(r=>server.close(r));await closeDatabase();
  }
 }
});
