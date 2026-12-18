import { createHash, randomUUID, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { query, getClient } from './db.js';
import { jwtSecret } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';

export function sharedSecurityEnabled() {
    if (process.env.NODE_ENV === 'production') return true;
    if (process.env.SHARED_COORDINATION_BACKEND) return process.env.SHARED_COORDINATION_BACKEND === 'postgres';
    return process.env.NODE_ENV !== 'test' && !process.env.NODE_TEST_CONTEXT;
}

export async function consumeSharedLimit(key, windowMs, max) {
    const bucket = createHash('sha256').update(key).digest('hex');
    const row = (await query(`INSERT INTO security_rate_windows(bucket,hits,expires_at)
        VALUES($1,1,NOW()+$2*INTERVAL '1 millisecond') ON CONFLICT(bucket) DO UPDATE SET
        hits=CASE WHEN security_rate_windows.expires_at<=NOW() THEN 1 ELSE LEAST(security_rate_windows.hits+1,$3+1) END,
        expires_at=CASE WHEN security_rate_windows.expires_at<=NOW() THEN EXCLUDED.expires_at ELSE security_rate_windows.expires_at END
        RETURNING hits,expires_at`, [bucket, windowMs, max])).rows[0];
    return { count: Number(row.hits), resetAt: new Date(row.expires_at).getTime() };
}

const encryptionKey = () => {
    if (process.env.AI_COORDINATION_SECRET && process.env.AI_COORDINATION_SECRET.length < 32) {
        throw new AppError('AI coordination encryption is not configured securely.', 503, 'AI_COORDINATION_CONFIGURATION');
    }
    return createHash('sha256').update(process.env.AI_COORDINATION_SECRET || jwtSecret).digest();
};
function encrypt(value) {
    const iv = randomBytes(12), cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
    const data = Buffer.concat([cipher.update(JSON.stringify(value), 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
}
function decrypt(value) {
    const data = Buffer.from(value, 'base64'), cipher = createDecipheriv('aes-256-gcm', encryptionKey(), data.subarray(0, 12));
    cipher.setAuthTag(data.subarray(12, 28));
    return JSON.parse(Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString('utf8'));
}

export async function runSharedGeneration(key, loader, { waitMs = 100000, leaseMs = 110000 } = {}) {
    const owner = randomUUID(), started = Date.now();
    while (Date.now() - started < waitMs) {
        const client = await getClient();
        let claimed = false, existing;
        try {
            await client.query('BEGIN');
            // Bound the pending set across instances, not merely within one process.
            await client.query('SELECT pg_advisory_xact_lock(834725112)');
            existing = (await client.query('SELECT * FROM ai_generation_leases WHERE request_hash=$1', [key])).rows[0];
            if (existing?.state === 'completed' && new Date(existing.expires_at).getTime() > Date.now()) {
                await client.query('COMMIT');
                return decrypt(existing.encrypted_result);
            }
            if (!existing || new Date(existing.expires_at).getTime() <= Date.now()) {
                const count = Number((await client.query("SELECT count(*)::int AS n FROM ai_generation_leases WHERE state='pending' AND expires_at>NOW()")).rows[0].n);
                if (count >= 256) throw new AppError('AI capacity is busy. Retry shortly.', 503, 'AI_BUSY');
                await client.query(`INSERT INTO ai_generation_leases(request_hash,owner_id,state,expires_at)
                    VALUES($1,$2,'pending',NOW()+$3*INTERVAL '1 millisecond') ON CONFLICT(request_hash) DO UPDATE SET
                    owner_id=EXCLUDED.owner_id,state='pending',encrypted_result=NULL,expires_at=EXCLUDED.expires_at`, [key, owner, leaseMs]);
                claimed = true;
            }
            await client.query('COMMIT');
        } catch (error) { await client.query('ROLLBACK'); throw error; }
        finally { client.release(); }
        if (claimed) {
            try {
                const result = await loader();
                await query(`UPDATE ai_generation_leases SET state='completed',encrypted_result=$3,expires_at=NOW()+INTERVAL '5 seconds'
                    WHERE request_hash=$1 AND owner_id=$2`, [key, owner, encrypt(result)]);
                return result;
            } catch (error) {
                await query('DELETE FROM ai_generation_leases WHERE request_hash=$1 AND owner_id=$2', [key, owner]).catch(() => {});
                throw error;
            }
        }
        await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new AppError('A matching AI request is still running. Retry shortly.', 503, 'AI_BUSY');
}

export async function cleanupSecurityState() {
    for (const table of ['security_rate_windows', 'ai_generation_leases', 'revoked_access_tokens']) {
        await query(`DELETE FROM ${table} WHERE ctid IN (SELECT ctid FROM ${table} WHERE expires_at<NOW() LIMIT 1000)`);
    }
}
