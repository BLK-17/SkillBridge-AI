import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';

// Load before modules construct pools, token signers or provider clients.
<<<<<<< HEAD
=======
dotenv.config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)) });
dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)) });
>>>>>>> e6c1b2c (Complete full-stack audit fixes and interview kit flow)
dotenv.config({ path: fileURLToPath(new URL('../../../../.env', import.meta.url)) });

export function resolveJwtSecret(env = process.env) {
    const secret = env.JWT_SECRET?.trim();
    if (env.NODE_ENV === 'production' && (!secret || secret.length < 32 || /^(your_jwt_secret_here|replace_with_|skillbridge_super_secret_key_2026_change_this)/.test(secret))) {
        throw new Error('Production requires a unique JWT_SECRET of at least 32 characters');
    }
    return secret || randomBytes(32).toString('hex');
}

export const jwtSecret = resolveJwtSecret();
