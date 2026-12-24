import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

import { query, getClient } from '../services/db.js';
import { jwtSecret as JWT_SECRET } from '../config/env.js';
import { authenticateToken } from '../middleware/authMiddleware.js';
import { logAudit } from '../services/audit.js';
import { revokeAccessToken } from '../services/sessionSecurity.js';
import { randomUUID } from 'node:crypto';

const router = express.Router();


const REGISTER_ROLES = new Set([
    'student',
    'college',
    'industry'
]);

const ACCOUNT_ROLES = new Set([
    'student',
    'college',
    'industry',
    'admin',
    'faculty'
]);

const DEFAULT_TARGET_ROLE = 'Backend Developer';



/*
 * ============================================================
 * HELPERS
 * ============================================================
 */

function normalizeEmail(email) {
    return String(email || '')
        .trim()
        .toLowerCase();
}


function normalizeRole(role) {
    return String(role || '')
        .trim()
        .toLowerCase();
}


function createToken(user) {

    if (!JWT_SECRET) {
        throw new Error(
            'JWT_SECRET is not configured'
        );
    }

    return jwt.sign(
        {
            userId: user.id,
            email: user.email,
            role: user.role,
            name: user.name,
            jti: randomUUID()
        },
        JWT_SECRET,
        {
            expiresIn: '2h'
        }
    );
}


function publicUser(user) {

    return {
        id: user.id,
        userId: user.id,
        name: user.name,
        email: user.email,
        role: normalizeRole(user.role)
    };
}


function validateUserRole(role) {

    const normalizedRole =
        normalizeRole(role);

    return REGISTER_ROLES.has(
        normalizedRole
    );
}


function validateAccountRole(role) {

    const normalizedRole =
        normalizeRole(role);

    return ACCOUNT_ROLES.has(
        normalizedRole
    );
}


/*
 * ============================================================
 * REGISTER
 * ============================================================
 */

router.post(
    '/register',
    async (req, res) => {
        let client;
        try {

            const {
                name,
                email,
                password,
                role
            } = req.body || {};


            const normalizedName =
                String(name || '').trim();

            const normalizedEmail =
                normalizeEmail(email);

            const normalizedRole =
                normalizeRole(role);


            /*
             * ----------------------------------------
             * VALIDATION
             * ----------------------------------------
             */

            if (typeof name !== 'string' || !normalizedName || normalizedName.length > 200) {

                return res.status(400).json({
                    error: 'Name is required'
                });

            }


            if (typeof email !== 'string' || normalizedEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {

                return res.status(400).json({
                    error: 'Email is required'
                });

            }


            if (
                typeof password !== 'string' ||
                password.length < 8 ||
                Buffer.byteLength(password, 'utf8') > 72
            ) {

                return res.status(400).json({
                    error:
                        'Password must contain at least 8 characters and at most 72 UTF-8 bytes'
                });

            }


            if (
                !validateUserRole(
                    normalizedRole
                )
            ) {

                return res.status(400).json({
                    error:
                        'Invalid role. Choose student, college, or industry.'
                });

            }


            /*
             * ----------------------------------------
             * CHECK EXISTING USER
             * ----------------------------------------
             */

            client = await getClient();
            await client.query('BEGIN');
            // Serialize registration for the same normalized address, including mixed case.
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [normalizedEmail]);
            const existingUser =
                await client.query(
                    `
                    SELECT
                        id,
                        role
                    FROM users
                    WHERE LOWER(email) = $1
                    LIMIT 1
                    `,
                    [
                        normalizedEmail
                    ]
                );


            if (
                existingUser.rows.length > 0
            ) {
                await client.query('ROLLBACK');
                return res.status(409).json({
                    error:
                        'An account with this email already exists'
                });

            }


            /*
             * ----------------------------------------
             * PASSWORD HASH
             * ----------------------------------------
             */

            const passwordHash =
                await bcrypt.hash(
                    String(password),
                    12
                );


            /*
             * ----------------------------------------
             * CREATE USER
             * ----------------------------------------
             */

            const result =
                await client.query(
                    `
                    INSERT INTO users (
                        name,
                        email,
                        password_hash,
                        role
                    )
                    VALUES ($1, $2, $3, $4)
                    RETURNING
                        id,
                        name,
                        email,
                        role
                    `,
                    [
                        normalizedName,
                        normalizedEmail,
                        passwordHash,
                        normalizedRole
                    ]
                );


            const user =
                result.rows[0];


            /*
             * ----------------------------------------
             * CREATE ROLE PROFILE
             * ----------------------------------------
             */

            if (
                normalizedRole ===
                'student'
            ) {

                await client.query(
                    `
                    INSERT INTO student_profiles (
                        user_id,
                        target_role
                    )
                    VALUES ($1, $2)
                    `,
                    [
                        user.id,
                        DEFAULT_TARGET_ROLE
                    ]
                );

            }


            if (
                normalizedRole ===
                'college'
            ) {

                await client.query(
                    `
                    INSERT INTO college_profiles (
                        user_id
                    )
                    VALUES ($1)
                    `,
                    [
                        user.id
                    ]
                );

            }


            if (
                normalizedRole ===
                'industry'
            ) {

                await client.query(
                    `
                    INSERT INTO industry_profiles (
                        user_id
                    )
                    VALUES ($1)
                    `,
                    [
                        user.id
                    ]
                );

            }


            /*
             * ----------------------------------------
             * TOKEN
             * ----------------------------------------
             */

            const token =
                createToken(user);
            await client.query('COMMIT');

            return res.status(201).json({

                message:
                    'Registration successful',

                token,

                user:
                    publicUser(user)

            });

        } catch (error) {

            console.error(
                'Registration error:',
                error.code || error.name
            );


            if (client) await client.query('ROLLBACK').catch(() => {});
            if (
                error.code ===
                '23505'
            ) {

                return res.status(409).json({
                    error:
                        'An account with this email already exists'
                });

            }


            return res.status(500).json({
                error:
                    'Registration failed'
            });

        } finally {
            client?.release();
        }

    }
);


/*
 * ============================================================
 * LOGIN
 * ============================================================
 */

router.post(
    '/login',
    async (req, res) => {

        try {

            const {
                email,
                password
            } = req.body || {};


            const normalizedEmail =
                normalizeEmail(email);


            if (
                typeof email !== 'string' || !normalizedEmail || normalizedEmail.length > 254 ||
                typeof password !== 'string' || !password || Buffer.byteLength(password, 'utf8') > 72
            ) {

                return res.status(400).json({
                    error:
                        'Email and password are required'
                });

            }


            /*
             * ----------------------------------------
             * FIND USER (with Demo User Fallback)
             * ----------------------------------------
             */

            let user;
            try {
                const result =
                    await query(
                        `
                        SELECT
                            id,
                            name,
                            email,
                            password_hash,
                            role,
                            COALESCE(is_active, TRUE) AS is_active
                        FROM users
                        WHERE LOWER(email) = $1
                        LIMIT 1
                        `,
                        [
                            normalizedEmail
                        ]
                    );

                if (result.rows.length > 0) {
                    user = result.rows[0];
                }
            } catch (dbErr) {
                throw dbErr;
            }

            if (!user) {
                logAudit({
                    action: 'LOGIN_FAILED',
                    entityType: 'session',
                    sourceModule: 'auth',
                    status: 'failure',
                    severity: 'warning',
                    requestId: req.requestId || req.headers?.['x-request-id'] || null,
                    ipAddress: req.ip || req.socket?.remoteAddress,
                    userAgent: req.headers?.['user-agent'] || null,
                    details: { reason: 'invalid_credentials' }
                });
                return res.status(401).json({
                    error: 'Invalid email or password'
                });
            }


            /*
             * ----------------------------------------
             * VALIDATE ROLE
             * ----------------------------------------
             */

            if (user.is_active === false) {
                logAudit({
                    userId: user.id,
                    userEmail: user.email,
                    userRole: normalizeRole(user.role),
                    action: 'LOGIN_SUSPENDED',
                    entityType: 'session',
                    sourceModule: 'auth',
                    status: 'denied',
                    severity: 'warning',
                    requestId: req.requestId || req.headers?.['x-request-id'] || null,
                    ipAddress: req.ip || req.socket?.remoteAddress,
                    userAgent: req.headers?.['user-agent'] || null,
                    details: { reason: 'account_suspended' }
                });
                return res.status(403).json({
                    error: 'This account is suspended. Please contact a SkillBridge administrator.'
                });
            }

            const normalizedRole =
                normalizeRole(user.role);


            if (
                !validateAccountRole(normalizedRole)
            ) {

                console.error(
                    'Invalid role stored for user:',
                    user.id,
                    user.role
                );

                return res.status(500).json({
                    error:
                        'This account has an invalid role configuration'
                });

            }


            /*
             * ----------------------------------------
             * PASSWORD
             * ----------------------------------------
             */

            const passwordValid =
                await bcrypt.compare(
                    String(password),
                    user.password_hash
                );


            if (!passwordValid) {
                logAudit({
                    userId: user.id,
                    userEmail: user.email,
                    userRole: normalizedRole,
                    action: 'LOGIN_FAILED',
                    entityType: 'session',
                    sourceModule: 'auth',
                    status: 'failure',
                    severity: 'warning',
                    requestId: req.requestId || req.headers?.['x-request-id'] || null,
                    ipAddress: req.ip || req.socket?.remoteAddress,
                    userAgent: req.headers?.['user-agent'] || null,
                    details: { reason: 'invalid_credentials' }
                });
                return res.status(401).json({
                    error:
                        'Invalid email or password'
                });

            }


            /*
             * ----------------------------------------
             * TOKEN
             * ----------------------------------------
             */

            const authenticatedUser = {
                ...user,
                role: normalizedRole
            };


            const token =
                createToken(
                    authenticatedUser
                );

            /* Audit: log successful login */
            logAudit({
                userId: authenticatedUser.id,
                userEmail: authenticatedUser.email,
                userRole: normalizedRole,
                action: 'LOGIN',
                entityType: 'session',
                sourceModule: 'auth',
                status: 'success',
                severity: 'info',
                requestId: req.requestId || req.headers?.['x-request-id'] || null,
                ipAddress: req.ip || req.socket?.remoteAddress,
                userAgent: req.headers?.['user-agent'] || null
            });

            return res.json({

                message:
                    'Login successful',

                token,

                user:
                    publicUser(
                        authenticatedUser
                    )

            });

        } catch (error) {

            console.error(
                'Login error:',
                error
            );


            return res.status(503).json({
                error: 'Authentication service is temporarily unavailable'
            });

        }

    }
);


/*
 * ============================================================
 * CURRENT USER
 * ============================================================
 */

router.get(
    '/me',
    authenticateToken,
    async (req, res) => {

        try {

            let user;
            try {
                const result =
                    await query(
                        `
                        SELECT
                            id,
                            name,
                            email,
                            role,
                            COALESCE(is_active, TRUE) AS is_active
                        FROM users
                        WHERE id = $1
                        LIMIT 1
                        `,
                        [
                            req.user.userId
                        ]
                    );

                if (result.rows.length > 0) {
                    user = result.rows[0];
                }
            } catch (dbErr) {
                throw dbErr;
            }

            if (!user) {
                return res.status(401).json({
                    error:
                        'User not found'
                });

            }




            if (user.is_active === false) {
                return res.status(403).json({
                    error: 'This account is suspended. Please contact a SkillBridge administrator.'
                });
            }

            if (
                !validateAccountRole(
                    user.role
                )
            ) {

                return res.status(500).json({
                    error:
                        'Invalid account role'
                });

            }


            return res.json({
                user:
                    publicUser(user)
            });

        } catch (error) {

            console.error(
                'Get current user error:',
                error
            );


            return res.status(503).json({
                error:
                    'Unable to retrieve current user'
            });

        }

    }
);


router.post('/logout', authenticateToken, async (req, res) => {
    try {
        await revokeAccessToken(req.authToken, req.authExpiresAt);
        return res.json({ signedOut: true });
    } catch {
        return res.status(503).json({ error: 'Unable to revoke this session. Please retry.', code: 'SESSION_STORE_UNAVAILABLE' });
    }
});

export {
    router as authRouter
};
