import { query, getClient } from './db.js';
import { AppError } from '../middleware/errorHandler.js';

export const PROJECT_RUBRIC = Object.freeze({version:'project-v1', criteria:['functionality','codeQuality','testing','explanation'], minimum:60});
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function fail(message, status=400) { throw new AppError(message, status, 'PROJECT_REVIEW_ERROR'); }
export function validateReview(body) {
    if (!body || !['approved','changes_requested'].includes(body.decision)) fail('Choose a review decision.');
    if (!Number.isInteger(body.revision) || body.revision < 1) fail('Invalid submission version.');
    if (typeof body.feedback !== 'string' || body.feedback.trim().length < 20 || body.feedback.length > 4000) fail('Feedback must contain 20–4000 characters.');
    const rubric = {};
    for (const key of PROJECT_RUBRIC.criteria) {
        const score=body.rubric?.[key];
        if (!Number.isInteger(score) || score < 0 || score > 100) fail('Each rubric score must be an integer from 0 to 100.');
        rubric[key]=score;
    }
    if (!Array.isArray(body.skills) || body.skills.length > 10 || (body.decision === 'approved' && !body.skills.length)) fail('Approval requires 1–10 assessed skills.');
    const seen=new Set();
    const skills=body.skills.map(skill => {
        if (!skill || typeof skill.skillId !== 'string' || !uuid.test(skill.skillId) || seen.has(skill.skillId) || !Number.isInteger(skill.score) || skill.score < 0 || skill.score > 100) fail('Invalid or duplicate assessed skill.');
        seen.add(skill.skillId);
        return {skillId:skill.skillId,score:skill.score};
    });
    if (body.decision === 'approved' && (Object.values(rubric).some(score=>score<60) || skills.some(skill=>skill.score<60))) fail('Approval requires at least 60 in every criterion and assessed skill.');
    return {revision:body.revision,decision:body.decision,feedback:body.feedback.trim(),rubric,skills};
}
export async function listProjects(studentId) {
    const result=await query(`SELECT p.*, r.decision, r.feedback, r.rubric, r.rubric_version, r.reviewed_at, u.name AS reviewer_name
        FROM student_project_progress p
        LEFT JOIN project_reviews r ON r.student_id=p.student_id AND r.project_id=p.project_id AND r.revision=p.revision
        LEFT JOIN users u ON u.id=p.reviewer_id WHERE p.student_id=$1 ORDER BY p.project_id`,[studentId]);
    return result.rows;
}
export async function reviewProject(reviewerId, studentId, projectId, body) {
    if (!uuid.test(studentId)) fail('Invalid student.');
    const review=validateReview(body);
    const client=await getClient();
    try {
        await client.query('BEGIN');
        const {rows}=await client.query('SELECT * FROM student_project_progress WHERE student_id=$1 AND project_id=$2 AND reviewer_id=$3 FOR UPDATE',[studentId,projectId,reviewerId]);
        const project=rows[0];
        if (!project || !project.repository_url) fail('Assigned submission not found.',404);
        if (project.revision !== review.revision) fail('Submission changed. Reload before reviewing.',409);
        const existing=await client.query('SELECT id FROM project_reviews WHERE student_id=$1 AND project_id=$2 AND revision=$3',[studentId,projectId,review.revision]);
        if (existing.rows.length) fail('This version has already been reviewed.',409);
        const skills=await client.query('SELECT id FROM skills WHERE id=ANY($1::uuid[])',[review.skills.map(s=>s.skillId)]);
        if (skills.rows.length !== review.skills.length) fail('An assessed skill no longer exists.');
        const result=await client.query(`INSERT INTO project_reviews(student_id,project_id,revision,reviewer_id,repository_url,decision,rubric,feedback)
            VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8) RETURNING *`,[studentId,projectId,review.revision,reviewerId,project.repository_url,review.decision,JSON.stringify(review.rubric),review.feedback]);
        for (const skill of review.skills) await client.query('INSERT INTO project_review_skills(review_id,skill_id,score) VALUES($1,$2,$3)',[result.rows[0].id,skill.skillId,skill.score]);
        await client.query('COMMIT');
        return result.rows[0];
    } catch(error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
}

export function pairedAssessmentReport(rows) {
    const groups=new Map();
    for (const row of rows) {
        if (!row.completed_at || !Number.isFinite(+new Date(row.completed_at)) || !(Number(row.max_score)>0) || row.score == null || Number(row.score)<0 || Number(row.score)>Number(row.max_score)) continue;
        const key=JSON.stringify([row.user_id,row.skill_id,row.name,Number(row.max_score)]);
        if (!groups.has(key)) groups.set(key,[]);
        groups.get(key).push(row);
    }
    const pairs=[];
    for (const values of groups.values()) {
        values.sort((a,b)=>new Date(a.completed_at)-new Date(b.completed_at));
        if (values.length<2) continue;
        const first=values[0], last=values.at(-1);
        if (+new Date(last.completed_at)<=+new Date(first.completed_at)) continue;
        const baseline=Number(first.score)/Number(first.max_score)*100;
        const followup=Number(last.score)/Number(last.max_score)*100;
        pairs.push({participant:first.user_id,skill:first.skill_name,assessment:first.name,baselineDate:first.completed_at,followupDate:last.completed_at,baseline,followup,change:followup-baseline});
    }
    return {pairs, pairedCount:pairs.length, meanChange:pairs.length?pairs.reduce((sum,p)=>sum+p.change,0)/pairs.length:null};
}
