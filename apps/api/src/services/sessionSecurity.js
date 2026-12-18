import { createHash } from 'node:crypto';
import { query } from './db.js';

export const accessTokenHash = token => createHash('sha256').update(token).digest('hex');

export async function isTokenRevoked(token) {
    const result = await query('SELECT 1 FROM revoked_access_tokens WHERE token_hash=$1 AND expires_at>NOW()', [accessTokenHash(token)]);
    return result.rows.length > 0;
}

export async function revokeAccessToken(token, expiresAt) {
    // Old tokens without exp are retained indefinitely rather than becoming reusable after cleanup.
    await query(`INSERT INTO revoked_access_tokens(token_hash,expires_at) VALUES($1,$2)
        ON CONFLICT(token_hash) DO NOTHING`, [accessTokenHash(token), Number.isFinite(expiresAt) ? new Date(expiresAt * 1000) : 'infinity']);
}
