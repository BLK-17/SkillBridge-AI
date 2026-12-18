import dotenv from 'dotenv';dotenv.config({quiet:true});
const {query,closeDatabase}=await import('../apps/api/src/services/db.js');
try {
 await query(`INSERT INTO student_profiles(user_id,target_role,hours_per_week,target_timeline_weeks)
 SELECT id,'Backend Developer',6,12 FROM users WHERE email='studentdemo@skillbridge.com' AND name='Student Demo'
 ON CONFLICT(user_id) DO NOTHING`);
 await query(`INSERT INTO user_skills(user_id,skill_id,current_level,target_level,confidence,source)
 SELECT u.id,s.id,20,70,25,'demo_self_report' FROM users u CROSS JOIN skills s
 WHERE u.email='studentdemo@skillbridge.com' AND u.name='Student Demo' AND LOWER(s.name) IN ('python','sql','javascript')
 ON CONFLICT(user_id,skill_id) DO NOTHING`);
 await query(`INSERT INTO college_profiles(user_id,institution_name) SELECT id,'Demonstration College (sample account)' FROM users WHERE email='collegedemo@skillbridge.com' AND name='College Demo' ON CONFLICT(user_id) DO NOTHING`);
 console.log('Demonstration profile initialized. Sample skill levels are not real pilot results.');
} finally {await closeDatabase();}
