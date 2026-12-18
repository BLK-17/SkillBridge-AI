/**
 * Input Validation Middleware
 * Pattern: QuizHub DTO @Valid annotations → adapted as Express middleware
 *
 * Usage:
 *   import { validate, schemas } from './validate.js';
 *   router.post('/endpoint', validate(schemas.createCourse), handler);
 */

import { ValidationError } from './errorHandler.js';

// ── Helpers ──────────────────────────────────────────────────

function isUUID(str) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
}

function isEmail(str) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str);
}

function nonEmpty(val) {
  return typeof val === 'string' && val.trim().length > 0;
}

function inRange(val, min, max) {
  const n = Number(val);
  return !isNaN(n) && n >= min && n <= max;
}

// ── Schema Validator Engine ──────────────────────────────────

/**
 * Validates req.body against a schema object.
 * Schema format: { fieldName: { required?, type?, min?, max?, validator?, message? } }
 */
function validateBody(body, schema) {
  const errors = [];

  for (const [field, rules] of Object.entries(schema)) {
    const value = body?.[field];

    // Required check
    if (rules.required && (value === undefined || value === null || value === '')) {
      errors.push({ field, message: rules.message || `${field} is required` });
      continue;
    }

    // Skip optional fields that are not present
    if (value === undefined || value === null) continue;

    // Type checks
    if (rules.type === 'string' && !nonEmpty(value)) {
      errors.push({ field, message: `${field} must be a non-empty string` });
    }
    if (rules.type === 'number' && isNaN(Number(value))) {
      errors.push({ field, message: `${field} must be a valid number` });
    }
    if (rules.type === 'uuid' && !isUUID(String(value))) {
      errors.push({ field, message: `${field} must be a valid UUID` });
    }
    if (rules.type === 'email' && !isEmail(String(value))) {
      errors.push({ field, message: `${field} must be a valid email address` });
    }
    if (rules.type === 'array' && !Array.isArray(value)) {
      errors.push({ field, message: `${field} must be an array` });
    }

    // Range checks
    if (rules.min !== undefined && rules.max !== undefined && rules.type === 'number') {
      if (!inRange(value, rules.min, rules.max)) {
        errors.push({ field, message: `${field} must be between ${rules.min} and ${rules.max}` });
      }
    }

    // Min length for strings
    if (rules.minLength !== undefined && typeof value === 'string' && value.length < rules.minLength) {
      errors.push({ field, message: `${field} must be at least ${rules.minLength} characters` });
    }

    // Max length for strings
    if (rules.maxLength !== undefined && typeof value === 'string' && value.length > rules.maxLength) {
      errors.push({ field, message: `${field} must be at most ${rules.maxLength} characters` });
    }

    // Custom validator function
    if (rules.validator && !rules.validator(value)) {
      errors.push({ field, message: rules.message || `${field} is invalid` });
    }
  }

  return errors;
}

// ── Middleware Factory ───────────────────────────────────────

export function validate(schema) {
  return (req, _res, next) => {
    const errors = validateBody(req.body, schema);
    if (errors.length > 0) {
      return next(new ValidationError('Validation failed', errors));
    }
    next();
  };
}

// ── Reusable Schemas ─────────────────────────────────────────

export const schemas = {
  register: {
    name: { required: true, type: 'string', minLength: 1 },
    email: { required: true, type: 'email' },
    password: { required: true, type: 'string', minLength: 8, message: 'Password must be at least 8 characters' },
    role: {
      required: true,
      validator: (v) => ['student', 'college', 'industry'].includes(v),
      message: 'Role must be student, college, or industry',
    },
  },

  login: {
    email: { required: true, type: 'string' },
    password: { required: true, type: 'string' },
  },

  addSkill: {
    name: { required: true, type: 'string', minLength: 1, message: 'Skill name is required' },
    have: { required: true, type: 'number', min: 0, max: 100, message: 'Current level (have) must be 0-100' },
    need: { required: true, type: 'number', min: 0, max: 100, message: 'Target level (need) must be 0-100' },
  },

  addAssessment: {
    name: { required: true, type: 'string' },
    score: { required: true, type: 'number', min: 0, max: 1000 },
    maxScore: { required: true, type: 'number', min: 1, max: 1000 },
  },

  createCourse: {
    name: { required: true, type: 'string', minLength: 2, maxLength: 200 },
    description: { required: true, type: 'string', minLength: 10, maxLength: 10000 },
  },

  createJobPosting: {
    title: { required: true, type: 'string', minLength: 2 },
    companyName: { required: true, type: 'string', minLength: 2 },
    skills: { required: true, type: 'array', message: 'At least one skill is required' },
  },

  submitFeedback: {
    skillId: { required: false, type: 'uuid' },
    skillName: { required: true, type: 'string' },
    demandLevel: { required: true, type: 'number', min: 0, max: 100 },
    shortageLevel: { required: true, type: 'number', min: 0, max: 100 },
    futureRelevance: { required: true, type: 'number', min: 0, max: 100 },
  },

  simulation: {
    skillId: { required: true, type: 'uuid' },
    coverageWeight: { required: true, type: 'number', min: 0.01, max: 1.0 },
  },

  aiChat: {
    message: { required: true, type: 'string', minLength: 1, maxLength: 4000 },
  },

  updateProfile: {
    degree: { required: false, type: 'string', maxLength: 200 },
    branch: { required: false, type: 'string', maxLength: 200 },
    academic_year: { required: false, type: 'number', min: 1, max: 6 },
    semester: { required: false, type: 'number', min: 1, max: 12 },
  },

  bulkCourses: {
    courses: { required: true, type: 'array', message: 'courses array is required' },
  },
};
