import { Router } from 'express';
import { query } from '../services/db.js';
import { requireRole } from '../middleware/role.js';
import { PROJECT_RUBRIC, reviewProject, pairedAssessmentReport } from '../services/projectReviewService.js';
export const projectReviewRouter=Router();
projectReviewRouter.use(requireRole('college'));
projectReviewRouter.get('/project-reviews',async(req,res,next)=>{
 try {
  const [projects,skills]=await Promise.all([
   query(`SELECT p.*, u.name AS student_name, r.decision, r.feedback, r.reviewed_at
      FROM student_project_progress p JOIN users u ON u.id=p.student_id
      LEFT JOIN project_reviews r ON r.student_id=p.student_id AND r.project_id=p.project_id AND r.revision=p.revision
      WHERE p.reviewer_id=$1 AND p.repository_url IS NOT NULL ORDER BY p.submitted_at DESC`,[req.user.userId]),
   query('SELECT id,name FROM skills ORDER BY name')
  ]);
  res.json({projects:projects.rows,skills:skills.rows,rubric:PROJECT_RUBRIC});
 } catch(error){next(error);}
});
projectReviewRouter.post('/project-reviews/:studentId/:projectId',async(req,res,next)=>{
 try {res.json({review:await reviewProject(req.user.userId,req.params.studentId,req.params.projectId,req.body)});}
 catch(error){next(error);}
});
projectReviewRouter.get('/pilot-report',async(req,res,next)=>{
 try {
  const cohort=await query(`SELECT DISTINCT student_id FROM student_project_progress WHERE reviewer_id=$1 AND pilot_consent=TRUE`,[req.user.userId]);
  const ids=cohort.rows.map(row=>row.student_id);
  const [assessments,projects]=await Promise.all([
   query(`SELECT a.user_id,a.skill_id,s.name AS skill_name,a.name,a.score,a.max_score,a.completed_at
    FROM assessments a JOIN skills s ON s.id=a.skill_id WHERE a.user_id=ANY($1::uuid[]) AND a.completed_at IS NOT NULL`,[ids]),
   query(`SELECT COUNT(*)::int AS submissions, COUNT(r.id)::int AS reviewed,
    COUNT(*) FILTER(WHERE r.decision='approved')::int AS approved
    FROM student_project_progress p LEFT JOIN project_reviews r ON r.student_id=p.student_id AND r.project_id=p.project_id AND r.revision=p.revision
    WHERE p.reviewer_id=$1 AND p.pilot_consent=TRUE AND p.repository_url IS NOT NULL`,[req.user.userId])
  ]);
  const report=pairedAssessmentReport(assessments.rows);
  const participants=new Set(report.pairs.map(p=>p.participant));
  const codes=new Map(ids.sort().map((id,index)=>[id,`P${String(index+1).padStart(3,'0')}`]));
  res.json({cohortSize:ids.length,participantsWithFollowup:participants.size,missingPairedFollowup:ids.length-participants.size,
   ...report,pairs:report.pairs.map(pair=>({...pair,participant:codes.get(pair.participant)})),projects:projects.rows[0],
   source:'Stored assessments and reviewed submissions from students who opted into this reviewer’s pilot.',
   limitations:['Matched by student, canonical skill, assessment name and maximum score; equal test difficulty is not established.','Mean change is per assessment pair, not per participant.','Stored data may include demonstration accounts. This report is not independently validated pilot evidence.','Readiness and assessment gains do not establish placement causation.']});
 }catch(error){next(error);}
});
