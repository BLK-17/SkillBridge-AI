import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

import { query } from '../services/db.js';
import { authenticateToken } from '../middleware/authMiddleware.js';

const router = express.Router();

const JWT_SECRET = process.env.JWT_SECRET;

const ALLOWED_ROLES = new Set([
    'student',
    'college',
    'industry'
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
            name: user.name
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

    return ALLOWED_ROLES.has(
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

            if (!normalizedName) {

                return res.status(400).json({
                    error: 'Name is required'
                });

            }


            if (!normalizedEmail) {

                return res.status(400).json({
                    error: 'Email is required'
                });

            }


            if (
                !password ||
                String(password).length < 8
            ) {

                return res.status(400).json({
                    error:
                        'Password must contain at least 8 characters'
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

            const existingUser =
                await query(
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
                await query(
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

                await query(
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

                await query(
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

                await query(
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
                error
            );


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
                !normalizedEmail ||
                !password
            ) {

                return res.status(400).json({
                    error:
                        'Email and password are required'
                });

            }


            /*
             * ----------------------------------------
             * FIND USER
             * ----------------------------------------
             */

            const result =
                await query(
                    `
                    SELECT
                        id,
                        name,
                        email,
                        password_hash,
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
                result.rows.length === 0
            ) {

                return res.status(401).json({
                    error:
                        'Invalid email or password'
                });

            }


            const user =
                result.rows[0];


            /*
             * ----------------------------------------
             * VALIDATE ROLE
             * ----------------------------------------
             */

            const normalizedRole =
                normalizeRole(user.role);


            if (
                !validateUserRole(
                    normalizedRole
                )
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


            return res.status(500).json({
                error:
                    'Login failed'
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

            const result =
                await query(
                    `
                    SELECT
                        id,
                        name,
                        email,
                        role
                    FROM users
                    WHERE id = $1
                    LIMIT 1
                    `,
                    [
                        req.user.userId
                    ]
                );


            if (
                result.rows.length === 0
            ) {

                return res.status(404).json({
                    error:
                        'User not found'
                });

            }


            const user =
                result.rows[0];


            if (
                !validateUserRole(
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


            return res.status(500).json({
                error:
                    'Unable to retrieve current user'
            });

        }

    }
);


export {
    router as authRouter
};