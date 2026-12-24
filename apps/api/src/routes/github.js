import { Router } from 'express';
import { query as defaultQuery } from '../services/db.js';
import { requireRole } from '../middleware/role.js';
import { analyzeImportedRepos, syncGitHubAccount } from '../services/githubService.js';
import { recordGitHubCommitTelemetry } from '../services/githubEvidenceService.js';

export function createGithubRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;
    const syncAccount = deps.syncGitHubAccount || syncGitHubAccount;

    router.use((req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Authentication required' });
        return next();
    });

    router.get('/me', requireRole('student'), async (req, res, next) => {
        try {
            const row = await dbQuery('SELECT * FROM github_connections WHERE user_id = $1 LIMIT 1', [req.user.userId]);
            res.json({ connection: row.rows[0] || null });
        } catch (error) {
            next(error);
        }
    });

    router.post('/sync', requireRole('student'), async (req, res, next) => {
        try {
            const username = req.body?.username || req.body?.githubUsername;
            const connection = await syncAccount({
                userId: req.user.userId,
                usernameInput: username,
                deps: { query: dbQuery, ...(deps.fetch ? { fetch: deps.fetch } : {}) }
            });
            res.json({ connection });
        } catch (error) {
            next(error);
        }
    });

    router.post('/commits/telemetry', requireRole('student'), async (req, res, next) => {
        try {
            const commits = Array.isArray(req.body?.commits) ? req.body.commits : [];
            const repoFullName = req.body?.repoFullName ? String(req.body.repoFullName).trim().slice(0, 200) : null;
            const telemetry = await recordGitHubCommitTelemetry({
                userId: req.user.userId,
                commits,
                repoFullName,
                source: 'public_github_api',
                webhookVerified: false,
                dbQuery
            });
            if (!telemetry) return res.status(404).json({ error: 'Connect a GitHub account before recording commit telemetry.' });
            res.json({ telemetry });
        } catch (error) {
            next(error);
        }
    });

    router.get('/portfolio', requireRole('student'), async (req, res, next) => {
        try {
            const [connRes, userRes, skillsRes] = await Promise.all([
                dbQuery('SELECT * FROM github_connections WHERE user_id = $1 LIMIT 1', [req.user.userId]),
                dbQuery(
                    `SELECT u.name, sp.target_role, sp.degree, sp.branch
                     FROM users u LEFT JOIN student_profiles sp ON sp.user_id = u.id
                     WHERE u.id = $1 LIMIT 1`,
                    [req.user.userId]
                ),
                dbQuery(
                    `SELECT s.name, us.current_level
                     FROM user_skills us INNER JOIN skills s ON s.id = us.skill_id
                     WHERE us.user_id = $1 ORDER BY us.current_level DESC LIMIT 12`,
                    [req.user.userId]
                )
            ]);

            const conn = connRes.rows[0] || null;
            const profile = userRes.rows[0] || {};
            const analysis = conn?.project_analysis || analyzeImportedRepos(conn?.imported_repos || []);
            res.json({
                portfolio: {
                    studentName: profile.name || 'Student',
                    targetRole: profile.target_role || 'Software Engineer',
                    education: [profile.degree, profile.branch].filter(Boolean).join(' · '),
                    skills: skillsRes.rows,
                    github: conn,
                    analysis
                }
            });
        } catch (error) {
            next(error);
        }
    });

    return router;
}

export const githubRouter = createGithubRouter();
export default githubRouter;
