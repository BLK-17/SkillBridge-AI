import pool, { withDatabaseClient } from './db.js';
import { AppError } from '../middleware/errorHandler.js';

// Keep the row lock until the complete report and its database effects commit.
// A retry either sees no report yet, or the same complete persisted report.
export async function finalizeInterviewReport(userId, sessionId, buildReport) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const session = (await client.query(
            'SELECT status,evaluation_report FROM interview_sessions WHERE id=$1 AND user_id=$2 FOR UPDATE',
            [sessionId, userId]
        )).rows[0];
        if (!session) throw new AppError('Interview session not found', 404, 'SESSION_NOT_FOUND');
        if (session.status === 'terminated') throw new AppError('The interview is no longer active.', 409, 'INTERVIEW_NOT_ACTIVE');
        if (session.evaluation_report) {
            await client.query('COMMIT');
            return session.evaluation_report;
        }
        const report = await withDatabaseClient(client, () => buildReport(client));
        await client.query(
            `UPDATE interview_sessions SET evaluation_report=$1,updated_at=NOW() WHERE id=$2 AND user_id=$3`,
            [JSON.stringify(report), sessionId, userId]
        );
        await client.query('COMMIT');
        return report;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

// Optional enrichment cannot abort the core report or leave partial roadmap
// writes behind. A failed query requires rollback to a savepoint in PostgreSQL.
export async function optionalInterviewEnrichment(client, name, work, fallback) {
    // Names are internal literals, never request input.
    if (!/^[a-z_]+$/.test(name)) throw new Error('Invalid interview enrichment savepoint');
    await client.query(`SAVEPOINT ${name}`);
    try {
        const value = await work();
        await client.query(`RELEASE SAVEPOINT ${name}`);
        return value;
    } catch (error) {
        await client.query(`ROLLBACK TO SAVEPOINT ${name}`);
        await client.query(`RELEASE SAVEPOINT ${name}`);
        console.warn(`[Mock Interview] ${name} unavailable; completed report retains recorded feedback.`);
        return fallback;
    }
}
