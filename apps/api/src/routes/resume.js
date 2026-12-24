import { Router } from 'express';
import multer from 'multer';
import { query as defaultQuery, getClient } from '../services/db.js';
import { extractPdfText, validatePdfUpload } from '../services/pdfResume.js';
import { NotFoundError, ValidationError } from '../middleware/errorHandler.js';
import {
    analyzeResumeAtsCompatibility,
    buildResumePdfBuffer,
    listResumes,
    normalizeResumeData,
    parseResumeRawText,
    sanitizeTemplateId
} from '../services/resumeService.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

export function createResumeRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;
    const dbGetClient = deps.getClient || getClient;

    router.use((req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Authentication required' });
        if (req.user.role !== 'student') return res.status(403).json({ error: 'Student account required.' });
        return next();
    });

    router.get('/', async (req, res, next) => {
        try {
            const resumes = await listResumes(req.user.userId, dbQuery);
            res.json({ resumes });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/:id/sharing', async (req, res, next) => {
        try {
            if (!UUID_RE.test(req.params.id)) throw new ValidationError('Invalid resume identifier.');
            const shareWithRecruiters = Boolean(req.body?.shareWithRecruiters);
            const updated = await dbQuery(
                `UPDATE resumes
                 SET share_with_recruiters = $3, updated_at = NOW()
                 WHERE id = $1 AND user_id = $2
                 RETURNING id, title, target_role, share_with_recruiters, updated_at`,
                [req.params.id, req.user.userId, shareWithRecruiters]
            );
            if (!updated.rows.length) throw new NotFoundError('Resume');
            res.json({ resume: updated.rows[0] });
        } catch (error) {
            next(error);
        }
    });

    router.post('/parse', upload.single('file'), validatePdfUpload, async (req, res, next) => {
        try {
            let text = String(req.body?.text || req.body?.resumeText || '').trim();
            if (!text && req.file?.buffer) {
                text = await extractPdfText(req.file.buffer);
            }
            if (!text) {
                throw new ValidationError('Provide resume text or upload a valid PDF document.');
            }
            const parsed = await parseResumeRawText(text);
            res.json(parsed);
        } catch (error) {
            next(error);
        }
    });

    router.post('/', async (req, res, next) => {
        const client = await dbGetClient();
        try {
            const body = req.body || {};
            const title = String(body.title || 'My SkillBridge Resume').trim().slice(0, 160);
            const templateId = sanitizeTemplateId(body.templateId);
            const targetRole = String(body.targetRole || 'Backend Developer').trim().slice(0, 120);
            const normalizedData = normalizeResumeData(body.data || body.currentData || {});
            const changeSummary = String(body.changeSummary || 'Initial draft').trim().slice(0, 200);

            await client.query('BEGIN');
            const created = await client.query(
                `INSERT INTO resumes (user_id, title, template_id, target_role, active_version, current_data)
                 VALUES ($1, $2, $3, $4, 1, $5::jsonb)
                 RETURNING *`,
                [req.user.userId, title, templateId, targetRole, JSON.stringify(normalizedData)]
            );
            const resume = created.rows[0];
            await client.query(
                `INSERT INTO resume_versions (resume_id, version_number, template_id, data, change_summary)
                 VALUES ($1, 1, $2, $3::jsonb, $4)`,
                [resume.id, templateId, JSON.stringify(normalizedData), changeSummary]
            );
            await client.query('COMMIT');
            res.status(201).json({ resume });
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            next(error);
        } finally {
            client.release();
        }
    });

    router.get('/:id', async (req, res, next) => {
        try {
            if (!UUID_RE.test(req.params.id)) throw new ValidationError('Invalid resume identifier.');
            const result = await dbQuery(
                'SELECT * FROM resumes WHERE id = $1 AND user_id = $2 LIMIT 1',
                [req.params.id, req.user.userId]
            );
            if (!result.rows.length) throw new NotFoundError('Resume');
            res.json({ resume: result.rows[0] });
        } catch (error) {
            next(error);
        }
    });

    router.put('/:id', async (req, res, next) => {
        const client = await dbGetClient();
        try {
            if (!UUID_RE.test(req.params.id)) throw new ValidationError('Invalid resume identifier.');
            const body = req.body || {};

            await client.query('BEGIN');
            const existing = await client.query(
                'SELECT * FROM resumes WHERE id = $1 AND user_id = $2 FOR UPDATE',
                [req.params.id, req.user.userId]
            );
            if (!existing.rows.length) {
                await client.query('ROLLBACK');
                throw new NotFoundError('Resume');
            }
            const cur = existing.rows[0];
            const nextVersion = Number(cur.active_version || 1) + 1;
            const title = body.title !== undefined ? String(body.title).trim().slice(0, 160) : cur.title;
            const templateId = body.templateId !== undefined ? sanitizeTemplateId(body.templateId) : cur.template_id;
            const targetRole = body.targetRole !== undefined ? String(body.targetRole).trim().slice(0, 120) : cur.target_role;
            const nextData = body.data !== undefined ? normalizeResumeData(body.data) : cur.current_data;
            const changeSummary = String(body.changeSummary || `Updated v${nextVersion}`).trim().slice(0, 200);

            const updated = await client.query(
                `UPDATE resumes
                 SET title = $3,
                     template_id = $4,
                     target_role = $5,
                     active_version = $6,
                     current_data = $7::jsonb,
                     updated_at = NOW()
                 WHERE id = $1 AND user_id = $2
                 RETURNING *`,
                [req.params.id, req.user.userId, title, templateId, targetRole, nextVersion, JSON.stringify(nextData)]
            );
            await client.query(
                `INSERT INTO resume_versions (resume_id, version_number, template_id, data, change_summary)
                 VALUES ($1, $2, $3, $4::jsonb, $5)`,
                [req.params.id, nextVersion, templateId, JSON.stringify(nextData), changeSummary]
            );
            await client.query('COMMIT');
            res.json({ resume: updated.rows[0] });
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            next(error);
        } finally {
            client.release();
        }
    });

    router.delete('/:id', async (req, res, next) => {
        try {
            if (!UUID_RE.test(req.params.id)) throw new ValidationError('Invalid resume identifier.');
            const deleted = await dbQuery(
                'DELETE FROM resumes WHERE id = $1 AND user_id = $2 RETURNING id',
                [req.params.id, req.user.userId]
            );
            if (!deleted.rows.length) throw new NotFoundError('Resume');
            res.json({ deleted: true, id: req.params.id });
        } catch (error) {
            next(error);
        }
    });

    router.get('/:id/versions', async (req, res, next) => {
        try {
            if (!UUID_RE.test(req.params.id)) throw new ValidationError('Invalid resume identifier.');
            const owner = await dbQuery(
                'SELECT id FROM resumes WHERE id = $1 AND user_id = $2 LIMIT 1',
                [req.params.id, req.user.userId]
            );
            if (!owner.rows.length) throw new NotFoundError('Resume');
            const versions = await dbQuery(
                `SELECT id, resume_id, version_number, template_id, data, ats_score, change_summary, created_at
                 FROM resume_versions
                 WHERE resume_id = $1
                 ORDER BY version_number DESC`,
                [req.params.id]
            );
            res.json({ versions: versions.rows });
        } catch (error) {
            next(error);
        }
    });

    router.post('/:id/versions/:versionId/restore', async (req, res, next) => {
        const client = await dbGetClient();
        try {
            if (!UUID_RE.test(req.params.id) || !UUID_RE.test(req.params.versionId)) {
                throw new ValidationError('Invalid identifier.');
            }
            await client.query('BEGIN');
            const resumeRes = await client.query(
                'SELECT * FROM resumes WHERE id = $1 AND user_id = $2 FOR UPDATE',
                [req.params.id, req.user.userId]
            );
            if (!resumeRes.rows.length) {
                await client.query('ROLLBACK');
                throw new NotFoundError('Resume');
            }
            const verRes = await client.query(
                'SELECT * FROM resume_versions WHERE id = $1 AND resume_id = $2 LIMIT 1',
                [req.params.versionId, req.params.id]
            );
            if (!verRes.rows.length) {
                await client.query('ROLLBACK');
                throw new NotFoundError('Resume version');
            }
            const ver = verRes.rows[0];
            const nextVersion = Number(resumeRes.rows[0].active_version || 1) + 1;
            const updated = await client.query(
                `UPDATE resumes
                 SET active_version = $3,
                     template_id = $4,
                     current_data = $5::jsonb,
                     updated_at = NOW()
                 WHERE id = $1 AND user_id = $2
                 RETURNING *`,
                [req.params.id, req.user.userId, nextVersion, ver.template_id, JSON.stringify(ver.data)]
            );
            await client.query(
                `INSERT INTO resume_versions (resume_id, version_number, template_id, data, change_summary)
                 VALUES ($1, $2, $3, $4::jsonb, $5)`,
                [req.params.id, nextVersion, ver.template_id, JSON.stringify(ver.data), `Restored from v${ver.version_number}`]
            );
            await client.query('COMMIT');
            res.json({ resume: updated.rows[0] });
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            next(error);
        } finally {
            client.release();
        }
    });

    router.post('/:id/ats-analyze', async (req, res, next) => {
        try {
            if (!UUID_RE.test(req.params.id)) throw new ValidationError('Invalid resume identifier.');
            const existing = await dbQuery(
                'SELECT * FROM resumes WHERE id = $1 AND user_id = $2 LIMIT 1',
                [req.params.id, req.user.userId]
            );
            if (!existing.rows.length) throw new NotFoundError('Resume');
            const resume = existing.rows[0];
            const body = req.body || {};

            const analysis = await analyzeResumeAtsCompatibility({
                resumeData: body.data || resume.current_data,
                jobDescription: body.jobDescription || '',
                targetRole: body.targetRole || resume.target_role,
                deps: { enableAi: body.enableAi }
            });

            await dbQuery(
                `UPDATE resumes
                 SET last_ats_score = $3,
                     last_ats_report = $4::jsonb,
                     updated_at = NOW()
                 WHERE id = $1 AND user_id = $2`,
                [req.params.id, req.user.userId, analysis.estimatedAtsScore, JSON.stringify(analysis)]
            );

            res.json({ analysis });
        } catch (error) {
            next(error);
        }
    });

    router.get('/:id/export', async (req, res, next) => {
        try {
            if (!UUID_RE.test(req.params.id)) throw new ValidationError('Invalid resume identifier.');
            const existing = await dbQuery(
                'SELECT * FROM resumes WHERE id = $1 AND user_id = $2 LIMIT 1',
                [req.params.id, req.user.userId]
            );
            if (!existing.rows.length) throw new NotFoundError('Resume');
            const resume = existing.rows[0];
            const pdf = buildResumePdfBuffer(resume);
            const safeSlug = String(resume.title || 'resume').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60);
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `attachment; filename="${safeSlug}-v${resume.active_version}.pdf"`);
            res.setHeader('Cache-Control', 'no-store');
            res.status(200).send(pdf);
        } catch (error) {
            next(error);
        }
    });

    return router;
}

export const resumeRouter = createResumeRouter();
export default resumeRouter;
