import express from 'express';
import { query, getClient } from '../services/db.js';
import { assessmentBank, publicAssessment, gradeAssessment, selectAssessmentQuestions } from '../services/assessmentBank.js';
export const practiceAssessments = express.Router();
practiceAssessments.use((req,res,next)=>req.user.role==='student'?next():res.status(403).json({error:'Student account required.'}));
practiceAssessments.get('/',async(req,res,next)=>{
 try {
  const history=await query("SELECT id,name,score,max_score,completed_at FROM assessments WHERE user_id=$1 AND metadata->>'source'='server_practice_v1' ORDER BY completed_at DESC LIMIT 20",[req.user.userId]);
  res.json({tests:assessmentBank.map(publicAssessment),history:history.rows});
 }catch(error){next(error);}
});
practiceAssessments.post('/:testId/submit',async(req,res,next)=>{
 const test=assessmentBank.find(item=>item.id===req.params.testId);
 if(!test)return res.status(404).json({error:'Assessment not found.'});
 const {answers,submissionId,questionIds}=req.body || {};
 if(typeof submissionId!=='string'||!/^[0-9a-f-]{36}$/i.test(submissionId))return res.status(400).json({error:'Invalid submission identifier.'});
 let result;
 try{result=gradeAssessment(selectAssessmentQuestions(test,questionIds),answers);}catch(error){return res.status(400).json({error:error.message});}
 const client=await getClient();
 try{
  await client.query('BEGIN');
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',[`${req.user.userId}:${submissionId}`]);
  const existing=await client.query("SELECT id,metadata FROM assessments WHERE user_id=$1 AND metadata->>'submissionId'=$2 AND metadata->>'source'='server_practice_v1'",[req.user.userId,submissionId]);
  if(existing.rows.length){
   const saved=existing.rows[0];
   await client.query('COMMIT');
   return res.json({id:saved.id,...saved.metadata.result});
  }
  const metadata={source:'server_practice_v1',submissionId,testId:test.id,skill:test.skill,type:'Scenario practice',result};
  const saved=await client.query('INSERT INTO assessments(user_id,skill_id,name,score,max_score,metadata,completed_at) VALUES($1,(SELECT id FROM skills WHERE lower(name)=lower($2) LIMIT 1),$3,$4,100,$5,NOW()) RETURNING id',[req.user.userId,test.skill,test.name,result.score,metadata]);
  await client.query('COMMIT');
  res.status(201).json({id:saved.rows[0].id,...result});
 }catch(error){await client.query('ROLLBACK');next(error);}finally{client.release();}
});
