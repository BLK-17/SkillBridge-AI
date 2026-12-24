import jwt from 'jsonwebtoken';
import { jwtSecret as JWT_SECRET } from '../config/env.js';
import { isTokenRevoked } from '../services/sessionSecurity.js';

const ALLOWED_ROLES = new Set([
    'student',
    'college',
    'industry',
    'admin',
    'faculty'
]);


/*
 * ============================================================
 * NORMALIZE ROLE
 * ============================================================
 */

function normalizeRole(role) {

    return String(
        role || ''
    )
        .trim()
        .toLowerCase();

}


/*
 * ============================================================
 * AUTHENTICATE JWT
 * ============================================================
 *
 * Supports both:
 *
 *   authenticateToken
 *   requireAuth
 *
 * This keeps compatibility with existing routes.
 *
 * ============================================================
 */

async function authenticateToken(
    req,
    res,
    next
) {

    /*
     * ----------------------------------------
     * JWT SECRET
     * ----------------------------------------
     */

    if (!JWT_SECRET) {

        console.error(
            'JWT_SECRET is not configured'
        );

        return res.status(500).json({
            error:
                'JWT_SECRET is not configured'
        });

    }


    /*
     * ----------------------------------------
     * AUTHORIZATION HEADER
     * ----------------------------------------
     */

    const authorization =
        req.headers.authorization;


    if (!authorization) {

        return res.status(401).json({
            error:
                'Authentication required'
        });

    }


    /*
     * ----------------------------------------
     * PARSE BEARER TOKEN
     * ----------------------------------------
     */

    const parts =
        authorization
            .trim()
            .split(/\s+/);


    if (
        parts.length !== 2
    ) {

        return res.status(401).json({
            error:
                'Invalid authorization header'
        });

    }


    const [
        scheme,
        token
    ] = parts;


    if (
        scheme.toLowerCase() !==
        'bearer'
    ) {

        return res.status(401).json({
            error:
                'Invalid authorization header'
        });

    }


    if (!token) {

        return res.status(401).json({
            error:
                'Authentication token is missing'
        });

    }


    /*
     * ----------------------------------------
     * VERIFY JWT
     * ----------------------------------------
     */

    try {

        const decoded =
            jwt.verify(
                token,
                JWT_SECRET,
                { algorithms: ['HS256'] }
            );
        if (!Number.isFinite(decoded?.exp)) return res.status(401).json({ error: 'Authentication token expiry is required.' });


        /*
         * ------------------------------------
         * USER ID
         * ------------------------------------
         */

        if (
            typeof decoded?.userId !== 'string' ||
            !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(decoded.userId)
        ) {

            return res.status(401).json({
                error:
                    'Invalid authentication token'
            });

        }


        /*
         * ------------------------------------
         * ROLE
         * ------------------------------------
         */

        const role =
            normalizeRole(
                decoded.role
            );


        if (
            !ALLOWED_ROLES.has(
                role
            )
        ) {

            console.error(
                'Invalid role in JWT:',
                decoded.role
            );

            return res.status(401).json({
                error:
                    'Invalid account role'
            });

        }


        /*
         * ------------------------------------
         * ATTACH AUTH USER
         * ------------------------------------
         *
         * Existing routes can use:
         *
         * req.user.userId
         * req.user.email
         * req.user.role
         *
         * ------------------------------------
         */

        try {
            if (await isTokenRevoked(token)) return res.status(401).json({ error: 'This session has been signed out.', code: 'SESSION_REVOKED' });
        } catch {
            return res.status(503).json({ error: 'Session verification is temporarily unavailable.', code: 'SESSION_STORE_UNAVAILABLE' });
        }
        req.authToken = token;
        req.authExpiresAt = decoded.exp;
        req.user = {

            userId:
                decoded.userId,

            id:
                decoded.userId,

            email:
                decoded.email || null,

            role

        };


        /*
         * ------------------------------------
         * CONTINUE
         * ------------------------------------
         */

        return next();

    } catch (error) {

        console.error(
            'JWT verification failed:',
            error.message
        );


        /*
         * Expired token
         */

        if (
            error.name ===
            'TokenExpiredError'
        ) {

            return res.status(401).json({
                error:
                    'Authentication token expired'
            });

        }


        /*
         * Invalid token
         */

        return res.status(401).json({
            error:
                'Invalid or expired token'
        });

    }

}


/*
 * ============================================================
 * REQUIRE AUTH
 * ============================================================
 *
 * Alias used by intelligence.js and other
 * existing routes.
 *
 * Example:
 *
 * import {
 *     requireAuth
 * } from '../middleware/authMiddleware.js';
 *
 * ============================================================
 */

const requireAuth =
    authenticateToken;


/*
 * ============================================================
 * REQUIRE ROLE
 * ============================================================
 *
 * Usage:
 *
 * router.get(
 *     '/admin',
 *     requireAuth,
 *     requireRole('industry'),
 *     handler
 * );
 *
 * ============================================================
 */

function requireRole(
    ...allowedRoles
) {

    const normalizedRoles =
        allowedRoles
            .map(
                role =>
                    normalizeRole(
                        role
                    )
            )
            .filter(Boolean);


    return (
        req,
        res,
        next
    ) => {

        /*
         * ------------------------------------
         * AUTH CHECK
         * ------------------------------------
         */

        if (!req.user) {

            return res.status(401).json({
                error:
                    'Authentication required'
            });

        }


        /*
         * ------------------------------------
         * ROLE CHECK
         * ------------------------------------
         */

        if (
            !normalizedRoles.includes(
                req.user.role
            )
        ) {

            return res.status(403).json({

                error:
                    'Access denied',

                message:
                    `This resource requires one of these roles: ${normalizedRoles.join(', ')}`

            });

        }


        return next();

    };

}


/*
 * ============================================================
 * EXPORTS
 * ============================================================
 *
 * IMPORTANT:
 *
 * Do NOT remove requireAuth.
 *
 * intelligence.js currently imports it.
 *
 * ============================================================
 */

export {
    authenticateToken,
    requireAuth,
    requireRole
};
