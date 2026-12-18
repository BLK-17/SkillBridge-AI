import { Router } from 'express';
import { query as defaultQuery } from '../services/db.js';
import { ValidationError, NotFoundError } from '../middleware/errorHandler.js';
import {
    askCareerMentor,
    buildPersonalizedRecommendations
} from '../services/careerRecommendationService.js';

const VALID_CATEGORIES = new Set(['skill', 'course', 'project', 'interview', 'career']);
const VALID_STATUSES = new Set(['active', 'completed', 'paused']);
const VALID_REC_STATUSES = new Set(['saved', 'in_progress', 'completed']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sanitizeMilestones(raw) {
    if (!Array.isArray(raw)) return [];
    return raw
        .slice(0, 20)
        .map((item) => {
            if (typeof item === 'string') {
                const label = item.trim().slice(0, 200);
                return label ? { label, done: false } : null;
            }
            if (item && typeof item === 'object') {
                const label = String(item.label || item.title || '').trim().slice(0, 200);
                return label ? { label, done: Boolean(item.done) } : null;
            }
            return null;
        })
        .filter(Boolean);
}

export function createStudentCareerRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;
    const getRecs = deps.buildPersonalizedRecommendations || buildPersonalizedRecommendations;
    const mentor = deps.askCareerMentor || askCareerMentor;

    router.use((req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Authentication required' });
        if (req.user.role !== 'student') return res.status(403).json({ error: 'Student account required.' });
        return next();
    });

    router.get('/goals', async (req, res, next) => {
        try {
            const result = await dbQuery(
                `SELECT id, title, category, target_skill, target_date, weekly_hours,
                        progress_percent, status, milestones, notes, created_at, updated_at
                 FROM learning_goals
                 WHERE user_id = $1
                 ORDER BY CASE status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END, updated_at DESC`,
                [req.user.userId]
            );
            res.json({ goals: result.rows });
        } catch (error) {
            next(error);
        }
    });

    router.post('/goals', async (req, res, next) => {
        try {
            const body = req.body || {};
            const title = String(body.title || '').trim();
            if (!title || title.length > 200) {
                throw new ValidationError('Goal title is required (max 200 characters).');
            }
            const category = VALID_CATEGORIES.has(String(body.category || 'skill').trim().toLowerCase())
                ? String(body.category || 'skill').trim().toLowerCase()
                : 'skill';
            const targetSkill = body.targetSkill ? String(body.targetSkill).trim().slice(0, 120) : null;
            const targetDate = body.targetDate && /^\d{4}-\d{2}-\d{2}$/.test(String(body.targetDate))
                ? String(body.targetDate)
                : null;
            const weeklyHours = Math.max(0, Math.min(100, Number(body.weeklyHours ?? 5) || 0));
            const progressPercent = Math.max(0, Math.min(100, Math.round(Number(body.progressPercent ?? 0) || 0)));
            const milestones = sanitizeMilestones(body.milestones);
            const notes = body.notes ? String(body.notes).trim().slice(0, 1000) : null;

            const saved = await dbQuery(
                `INSERT INTO learning_goals
                 (user_id, title, category, target_skill, target_date, weekly_hours, progress_percent, milestones, notes)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)
                 RETURNING *`,
                [
                    req.user.userId,
                    title,
                    category,
                    targetSkill,
                    targetDate,
                    weeklyHours,
                    progressPercent,
                    JSON.stringify(milestones),
                    notes
                ]
            );
            res.status(201).json({ goal: saved.rows[0] });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/goals/:goalId', async (req, res, next) => {
        try {
            const { goalId } = req.params;
            if (!UUID_RE.test(goalId)) throw new ValidationError('Invalid goal identifier.');
            const body = req.body || {};

            const existing = await dbQuery(
                'SELECT * FROM learning_goals WHERE id = $1 AND user_id = $2 LIMIT 1',
                [goalId, req.user.userId]
            );
            if (!existing.rows.length) throw new NotFoundError('Learning goal');
            const current = existing.rows[0];

            const nextTitle = body.title !== undefined ? String(body.title).trim().slice(0, 200) : current.title;
            if (!nextTitle) throw new ValidationError('Goal title cannot be empty.');
            const nextStatus = body.status !== undefined && VALID_STATUSES.has(String(body.status))
                ? String(body.status)
                : current.status;
            const nextProgress = body.progressPercent !== undefined
                ? Math.max(0, Math.min(100, Math.round(Number(body.progressPercent) || 0)))
                : (nextStatus === 'completed' ? 100 : current.progress_percent);
            const nextMilestones = body.milestones !== undefined
                ? sanitizeMilestones(body.milestones)
                : current.milestones;
            const nextNotes = body.notes !== undefined
                ? String(body.notes || '').trim().slice(0, 1000)
                : current.notes;

            const updated = await dbQuery(
                `UPDATE learning_goals
                 SET title = $3,
                     progress_percent = $4,
                     status = $5,
                     milestones = $6::jsonb,
                     notes = $7,
                     updated_at = NOW()
                 WHERE id = $1 AND user_id = $2
                 RETURNING *`,
                [
                    goalId,
                    req.user.userId,
                    nextTitle,
                    nextProgress,
                    nextStatus,
                    JSON.stringify(nextMilestones),
                    nextNotes
                ]
            );
            res.json({ goal: updated.rows[0] });
        } catch (error) {
            next(error);
        }
    });

    router.delete('/goals/:goalId', async (req, res, next) => {
        try {
            const { goalId } = req.params;
            if (!UUID_RE.test(goalId)) throw new ValidationError('Invalid goal identifier.');
            const removed = await dbQuery(
                'DELETE FROM learning_goals WHERE id = $1 AND user_id = $2 RETURNING id',
                [goalId, req.user.userId]
            );
            if (!removed.rows.length) throw new NotFoundError('Learning goal');
            res.json({ deleted: true, id: goalId });
        } catch (error) {
            next(error);
        }
    });

    router.get('/recommendations', async (req, res, next) => {
        try {
            const recommendations = await getRecs(req.user.userId, { query: dbQuery });
            res.json(recommendations);
        } catch (error) {
            next(error);
        }
    });

    router.post('/recommendations/save', async (req, res, next) => {
        try {
            const body = req.body || {};
            const recType = String(body.recType || '').trim().toLowerCase();
            const itemKey = String(body.itemKey || '').trim().slice(0, 120);
            const title = String(body.title || '').trim().slice(0, 240);
            const status = VALID_REC_STATUSES.has(String(body.status || 'saved'))
                ? String(body.status || 'saved')
                : 'saved';
            if (!['course', 'project'].includes(recType) || !itemKey || !title) {
                throw new ValidationError('recType (course|project), itemKey, and title are required.');
            }
            const hours = Math.max(1, Math.min(500, Math.round(Number(body.estimatedHours || 6))));
            const saved = await dbQuery(
                `INSERT INTO student_saved_recommendations
                 (user_id, rec_type, item_key, title, skill_name, provider, estimated_hours, status)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                 ON CONFLICT (user_id, rec_type, item_key) DO UPDATE SET
                   status = EXCLUDED.status,
                   updated_at = NOW()
                 RETURNING *`,
                [
                    req.user.userId,
                    recType,
                    itemKey,
                    title,
                    body.skill ? String(body.skill).trim().slice(0, 100) : null,
                    body.provider ? String(body.provider).trim().slice(0, 160) : null,
                    hours,
                    status
                ]
            );
            res.status(201).json({ recommendation: saved.rows[0] });
        } catch (error) {
            next(error);
        }
    });

    router.post('/mentor/ask', async (req, res, next) => {
        try {
            const body = req.body || {};
            const result = await mentor({
                userId: req.user.userId,
                question: body.question || body.message,
                conversation: Array.isArray(body.conversation) ? body.conversation : [],
                deps: { query: dbQuery }
            });
            res.json(result);
        } catch (error) {
            next(error);
        }
    });

    return router;
}

export const studentCareerRouter = createStudentCareerRouter();
export default studentCareerRouter;
