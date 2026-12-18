import { getClient } from './db.js';

// Personal estimates may reference the shared catalog, but cannot edit its metadata.
export async function saveStudentSkill(userId, { name, category, description, currentLevel, targetLevel, confidence }) {
    const client = await getClient();
    try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`skill-catalog:${name.toLowerCase()}`]);
        const existing = await client.query(`SELECT id,name,category,description FROM skills WHERE LOWER(name)=LOWER($1)
            UNION SELECT s.id,s.name,s.category,s.description FROM skill_aliases a JOIN skills s ON s.id=a.skill_id
            WHERE LOWER(a.alias)=LOWER($1) LIMIT 1`, [name]);
        let skill = existing.rows[0];
        if (!skill) {
            skill = (await client.query(`INSERT INTO skills(name,category,description) VALUES($1,$2,$3)
                ON CONFLICT(name) DO UPDATE SET name=skills.name RETURNING id,name,category,description`,
            [name, category || null, description || null])).rows[0];
        }
        const saved = await client.query(`INSERT INTO user_skills(user_id,skill_id,current_level,target_level,confidence,source)
            VALUES($1,$2,$3,$4,$5,'self_reported') ON CONFLICT(user_id,skill_id) DO UPDATE SET
            current_level=EXCLUDED.current_level,target_level=EXCLUDED.target_level,confidence=EXCLUDED.confidence,
            source='self_reported',updated_at=NOW() RETURNING *`, [userId, skill.id, currentLevel, targetLevel, confidence]);
        await client.query('COMMIT');
        return { skill, userSkill: saved.rows[0] };
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally { client.release(); }
}
