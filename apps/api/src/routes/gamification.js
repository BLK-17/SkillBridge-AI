import { Router } from 'express';
import { query as defaultQuery } from '../services/db.js';
import { requireRole } from '../middleware/role.js';
import { ValidationError } from '../middleware/errorHandler.js';
import {
    CHALLENGES_CATALOG,
    awardXpAndStreak,
    getGamificationLeaderboard,
    getOrCreateGamificationProfile
} from '../services/gamificationService.js';

export function createGamificationRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;

    router.use((req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Authentication required' });
        return next();
    });

    router.get('/me', requireRole('student'), async (req, res, next) => {
        try {
            const state = await getOrCreateGamificationProfile(req.user.userId, dbQuery);
            res.json(state);
        } catch (error) {
            next(error);
        }
    });

    router.post('/check-in', requireRole('student'), async (req, res, next) => {
        try {
            const profile = await awardXpAndStreak({
                userId: req.user.userId,
                eventType: 'daily_checkin',
                xpAmount: 50,
                description: 'Daily learning streak check-in',
                dbQuery
            });
            res.json({ profile });
        } catch (error) {
            next(error);
        }
    });

    router.post('/challenges/:slug/progress', requireRole('student'), async (req, res, next) => {
        try {
            const challenge = CHALLENGES_CATALOG.find((c) => c.slug === req.params.slug);
            if (!challenge) throw new ValidationError('Unknown challenge.');

            const existing = await dbQuery(
                'SELECT * FROM gamification_challenge_progress WHERE user_id = $1 AND challenge_slug = $2 LIMIT 1',
                [req.user.userId, challenge.slug]
            );
            const curProg = Number(existing.rows[0]?.progress || 0);
            const wasCompleted = Boolean(existing.rows[0]?.completed);
            const nextProg = Math.min(challenge.target, curProg + 1);
            const nowCompleted = nextProg >= challenge.target;

            const saved = await dbQuery(
                `INSERT INTO gamification_challenge_progress (user_id, challenge_slug, progress, target, completed)
                 VALUES ($1, $2, $3, $4, $5)
                 ON CONFLICT (user_id, challenge_slug) DO UPDATE SET
                   progress = EXCLUDED.progress,
                   completed = EXCLUDED.completed,
                   updated_at = NOW()
                 RETURNING *`,
                [req.user.userId, challenge.slug, nextProg, challenge.target, nowCompleted]
            );

            if (nowCompleted && !wasCompleted) {
                await awardXpAndStreak({
                    userId: req.user.userId,
                    eventType: `challenge:${challenge.slug}`,
                    xpAmount: challenge.xpReward,
                    description: `Completed challenge: ${challenge.title}`,
                    dbQuery
                });
            }

            res.json({ challenge: saved.rows[0] });
        } catch (error) {
            next(error);
        }
    });

    router.get('/leaderboard', async (_req, res, next) => {
        try {
            const leaderboard = await getGamificationLeaderboard(dbQuery);
            res.json({ leaderboard });
        } catch (error) {
            next(error);
        }
    });

    return router;
}

export const gamificationRouter = createGamificationRouter();
export default gamificationRouter;
