import { getClient, closeDatabase } from '../apps/api/src/services/db.js';
const [collegeId, reference, actionFlag] = process.argv.slice(2);
let client;
try {
    const operator = process.env.COLLEGE_VERIFICATION_OPERATOR;
    if (!operator || operator.length > 200 || !reference || reference.length > 500 || !/^[0-9a-f-]{36}$/i.test(collegeId || '')) {
        throw new Error('An authorized deployment operator must set COLLEGE_VERIFICATION_OPERATOR and supply: node scripts/verify-college.mjs <college-user-id> <verification-reference>. Verify institution identity outside the application first.');
    }
    if (actionFlag && actionFlag !== '--revoke') throw new Error('Unknown verification action.');
    client = await getClient();
    await client.query('BEGIN');
    const result = actionFlag === '--revoke' ? await client.query('UPDATE college_verifications SET revoked_at=NOW() WHERE college_id=$1 RETURNING college_id', [collegeId]) : await client.query(`INSERT INTO college_verifications(college_id,verified_by,verification_reference)
        SELECT id,$2,$3 FROM users WHERE id=$1 AND role='college' ON CONFLICT(college_id) DO UPDATE SET
        verified_by=EXCLUDED.verified_by,verification_reference=EXCLUDED.verification_reference,verified_at=NOW(),revoked_at=NULL RETURNING college_id`, [collegeId, operator, reference]);
    if (!result.rows.length) throw new Error('College account not found.');
    await client.query('INSERT INTO college_verification_events(college_id,operator_name,action,reference) VALUES($1,$2,$3,$4)', [collegeId, operator, actionFlag ? 'revoked' : 'verified', reference]);
    await client.query('COMMIT');
    console.log('Operator attestation saved. No students were enrolled automatically.');
} catch (error) { if (client) await client.query('ROLLBACK'); throw error; }
finally { client?.release(); await closeDatabase(); }
