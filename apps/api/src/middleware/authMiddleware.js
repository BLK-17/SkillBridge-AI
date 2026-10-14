import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || (
    process.env.NODE_ENV === 'production'
        ? ''
        : 'skillbridge_super_secret_key_2026_change_this'
);

const ALLOWED_ROLES = new Set([
    'student',
    'college',
    'industry'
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

function authenticateToken(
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
                JWT_SECRET
            );


        /*
         * ------------------------------------
         * USER ID
         * ------------------------------------
         */

        if (
            !decoded?.userId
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