import './config/env.js';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';

import { studentRouter } from './routes/student.js';
import { studentDrivesRouter } from './routes/studentDrives.js';
import { collegeRouter } from './routes/college.js';
import { industryRouter } from './routes/industry.js';
import { aiRouter } from './routes/ai.js';
import { authRouter } from './routes/auth.js';
import { intelligenceRouter } from './routes/intelligence.js';
import { roadmapRouter } from './routes/roadmap.js';
import { enrollmentRouter } from './routes/enrollment.js';
import { aiEngineRouter } from './routes/aiEngine.js';
import { reportsRouter } from './routes/reports.js';
import { studentCareerRouter } from './routes/studentCareer.js';
import { resumeRouter } from './routes/resume.js';
import { interviewAnalyticsRouter } from './routes/interviewAnalytics.js';
import { interviewEngineRouter } from './routes/interviewEngine.js';
import { evidencePacketsRouter, publicEvidenceRouter } from './routes/evidencePackets.js';
import { industryTalentRouter } from './routes/industryTalent.js';
import { codingRouter } from './routes/coding.js';
import { jobsRouter } from './routes/jobs.js';
import { githubRouter } from './routes/github.js';
import { collegeDrivesRouter } from './routes/collegeDrives.js';
import { cohortReadinessRouter } from './routes/cohortReadiness.js';
import { workforceRouter } from './routes/workforce.js';
import { certificatesRouter } from './routes/certificates.js';
import { gamificationRouter } from './routes/gamification.js';
import { adminRouter } from './routes/admin.js';
import { facultyRouter } from './routes/faculty.js';
import { officeHoursRouter } from './routes/officeHours.js';
import { studentMentoringRouter } from './routes/studentMentoring.js';
import { webhooksRouter } from './routes/webhooks.js';
import { calendarFeedsRouter } from './routes/calendarFeeds.js';
import { notificationsRouter } from './routes/notifications.js';
import { supportRouter } from './routes/support.js';
import { jobsQueueRouter } from './routes/jobsQueue.js';
import { responseTimingMiddleware } from './middleware/performanceMiddleware.js';
import { cleanupSecurityState } from './services/sharedSecurityStore.js';
import {
    analyzeJobDescription,
    analyzeResumeText,
    analyzeSkillGap,
    buildNlpOutput,
    extractSkills,
    normalizeText,
    tokenize
} from './services/nlpService.js';

import {
    authenticateToken,
    requireRole
} from './middleware/authMiddleware.js';
import { closeDatabase, getPoolStats, pool } from './services/db.js';
import { readinessHandler, serverLifecycle } from './services/serverLifecycle.js';
import { initDatabase } from './initDb.js';
import { getProviderHealthSnapshot } from './services/ai/provider.js';
import { startJudgeDispatcher, stopJudgeDispatcher } from './services/coding/codingQueueService.js';
import { executeDurableSubmissionJob } from './services/coding/codingService.js';

/* ── Cross-project governance (QuizHub → SkillBridge transfer) ── */
import { requestId, errorHandler } from './middleware/errorHandler.js';
import { authLimiter, registerLimiter, aiLimiter, aiIpLimiter } from './middleware/rateLimiter.js';


const app = express();
let lifecycle;
const httpTiming = responseTimingMiddleware();
app.use(requestId);
app.use(httpTiming);
const requestMetrics = {
    total: 0,
    errors: 0,
    totalLatencyMs: 0,
    byStatus: {}
};


/*
- ============================================================
- APPLICATION CONFIGURATION
- ============================================================
 */

const port = Number(process.env.PORT) || 4000;


/*
- ============================================================
- GLOBAL MIDDLEWARE
- ============================================================
 */

app.use(
    helmet({
        crossOriginResourcePolicy: { policy: 'cross-origin' }
    })
);

const envOrigins = [
    process.env.CLIENT_ORIGIN,
    ...(process.env.CLIENT_ORIGINS || '').split(',')
]
    .filter((origin) => typeof origin === 'string' && origin.trim().length > 0)
    .map((origin) => origin.trim().replace(/\/+$/, ''));

const allowedOrigins = [
    'http://localhost:5173',
    'http://localhost:4000',
    'http://localhost:3000',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:4000',
    'https://skillbridgeai-web.onrender.com',
    ...envOrigins
];

const allowedOriginSet = new Set(allowedOrigins);

app.use(
    cors({
        origin: (origin, callback) => {
            const normalizedOrigin = origin ? origin.replace(/\/+$/, '') : '';
            if (
                !origin ||
                allowedOriginSet.has(normalizedOrigin) ||
                (process.env.ALLOW_NETLIFY_ORIGINS === 'true' && normalizedOrigin.endsWith('.netlify.app'))
            ) {
                return callback(null, true);
            }
            return callback(null, false);
        },
        credentials: true,
        methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-Request-ID']
    })
);

app.use(
    express.json({
        limit: '2mb'
    })
);


app.use((req, res, next) => {
    const startedAt = Date.now();
    res.on('finish', () => {
        const status = String(res.statusCode);
        requestMetrics.total += 1;
        requestMetrics.totalLatencyMs += Date.now() - startedAt;
        requestMetrics.byStatus[status] = (requestMetrics.byStatus[status] || 0) + 1;
        if (res.statusCode >= 500) requestMetrics.errors += 1;
    });
    next();
});

app.use(
    morgan(':method :status :response-time ms requestId=:req[x-request-id]')
);


/*
- ============================================================
- HEALTH CHECK
- ============================================================
 *
- Public endpoint.
 *
- Used by:
- - Docker
- - deployment systems
- - monitoring
- - load balancers
- - frontend diagnostics
 *
- No authentication required.
 *
- GET /api/health
- ============================================================
 */

app.get(
    '/api/health',
    (req, res) => {

        res.status(200).json({
            ok: true,
            service: 'skillbridge-api',
            timestamp: new Date().toISOString()
        });

    }
);

app.get('/api/ready', readinessHandler({ pool, isDraining: () => lifecycle?.isDraining() || false }));

app.get('/api/health/metrics', (_req, res) => {
    res.json({
        ok: true,
        uptimeSeconds: Math.round(process.uptime()),
        databasePool: getPoolStats(),
        memory: process.memoryUsage(),
        requests: {
            total: requestMetrics.total,
            errors: requestMetrics.errors,
            errorRate: requestMetrics.total
                ? Number((requestMetrics.errors / requestMetrics.total).toFixed(4))
                : 0,
            averageLatencyMs: requestMetrics.total
                ? Math.round(requestMetrics.totalLatencyMs / requestMetrics.total)
                : 0,
            byStatus: requestMetrics.byStatus,
            routes: httpTiming.getMetricsSnapshot()
        },
        ai: getProviderHealthSnapshot()
    });
});


/*
- ============================================================
- AUTHENTICATION
- ============================================================
 *
- Authentication routes remain public because users must be
- able to register and log in before receiving a JWT.
 *
- Available endpoints:
 *
- POST /api/auth/register
- POST /api/auth/login
- GET  /api/auth/me
 *
- The /me endpoint performs authentication internally.
- ============================================================
 */

app.use(
    '/api/auth/login',
    authLimiter
);

app.use(
    '/api/auth/register',
    registerLimiter
);

app.use(
    '/api/auth',
    authRouter
);
app.use('/api/enrollment', enrollmentRouter);


/*
- ============================================================
- SHARED INTELLIGENCE
- ============================================================
 *
- SkillBridge intentionally does NOT completely isolate the
- three major platform roles.
 *
- Students, colleges and industry users need controlled
- access to shared intelligence.
 *
- Examples:
 *
- STUDENT
- -------
- - college information
- - program information
- - curriculum intelligence
- - workshops
- - placement intelligence
- - industry skill demand
- - jobs
- - internships
 *
- COLLEGE
- -------
- - industry demand
- - skill trends
- - aggregated student intelligence
- - talent intelligence
 *
- INDUSTRY
- --------
- - college programs
- - curriculum information
- - aggregated talent intelligence
- - skill demand
 *
- IMPORTANT:
 *
- Authentication alone does NOT mean that all platform data
- is visible.
 *
- The intelligence router is responsible for exposing only
- safe, authorized, shared information.
 *
- Authentication:
 *
- JWT
-  ↓
- authenticateToken
-  ↓
- intelligenceRouter
-  ↓
- visibility rules
 *
- GET /api/intelligence/skills
- GET /api/intelligence/colleges
- GET /api/intelligence/industry
- GET /api/intelligence/summary
- ============================================================
 */

app.use(
    '/api/intelligence',
    authenticateToken,
    intelligenceRouter
);


/*
- ============================================================
- STUDENT ROUTES
- ============================================================
 *
- Student-specific private operations.
 *
- Only authenticated users with:
 *
- role = student
 *
- can access these endpoints.
 *
- Examples:
 *
- GET    /api/students/me
- PUT    /api/students/me/profile
- POST   /api/students/me/skills
- DELETE /api/students/me/skills/:skillId
- POST   /api/students/me/assessments
 *
- College and industry users receive 403 when attempting to
- access student-private operations.
- ============================================================
 */

app.use(
    '/api/students/me/career',
    authenticateToken,
    requireRole('student'),
    studentCareerRouter
);

app.use(
    '/api/students/me',
    authenticateToken,
    requireRole('student'),
    studentMentoringRouter
);

app.use(
    '/api/students',
    authenticateToken,
    requireRole('student'),
    studentRouter
);

app.use(
    '/api/student',
    authenticateToken,
    requireRole('student'),
    studentDrivesRouter,
    studentRouter
);


/*
- ============================================================
- ADAPTIVE ROADMAP
- ============================================================
 *
- The roadmap is a student-owned resource.
 *
- Only authenticated students can access the roadmap API.
 *
- The roadmap system will eventually combine:
 *
- 1. Student career profile
- 2. Current skills
- 3. Target skills
- 4. Assessments
- 5. Target role
- 6. Available weekly hours
- 7. Career deadline
- 8. Skill prerequisites
- 9. Industry demand
- 10. AI recommendations
 *
 *
- Architecture:
 *
- Student Profile
-       │
-       ├── Skills
-       ├── Assessments
-       ├── Target Role
-       ├── Weekly Hours
-       └── Deadline
-               │
-               ▼
-       Deterministic Roadmap Engine
-               │
-               ▼
-       AI Recommendation Layer
-               │
-               ▼
-       Versioned Roadmap
-               │
-               ▼
-          React Flow UI
 *
 *
- IMPORTANT:
 *
- AI does NOT control authorization.
 *
- AI may:
 *
- - recommend
- - explain
- - personalize
- - optimize
 *
- But the API remains responsible for:
 *
- - authentication
- - authorization
- - ownership
- - validation
- - persistence
 *
 *
- Available roadmap endpoints will include:
 *
- GET /api/roadmap/me
- GET /api/roadmap/me/versions
 *
- Future endpoints:
 *
- POST /api/roadmap/generate
- POST /api/roadmap/optimize
- POST /api/roadmap/:id/activate
- PATCH /api/roadmap/nodes/:id/progress
 *
- ============================================================
 */

app.use(
    '/api/roadmap',
    authenticateToken,
    requireRole('student'),
    roadmapRouter
);


/*
- ============================================================
- COLLEGE ROUTES
- ============================================================
 *
- College-specific private/administrative operations.
 *
- Only authenticated users with:
 *
- role = college
 *
- can access these routes.
 *
- College users can manage their authorized institutional
- information through this router.
 *
- Cross-role READ access should be implemented through
- /api/intelligence rather than bypassing authorization.
 *
- ============================================================
 */

app.use(
    '/api/college/drives',
    authenticateToken,
    collegeDrivesRouter
);

app.use(
    '/api/college/me',
    authenticateToken,
    cohortReadinessRouter
);

app.use(
    '/api/college',
    authenticateToken,
    requireRole('college'),
    collegeRouter
);


/*
- ============================================================
- INDUSTRY ROUTES
- ============================================================
 *
- Industry-specific private/administrative operations.
 *
- Only authenticated users with:
 *
- role = industry
 *
- can access these routes.
 *
- Private industry information remains protected.
 *
- Shared market intelligence should be exposed through:
 *
- /api/intelligence
 *
- rather than directly exposing private industry records.
 *
- ============================================================
 */

app.use(
    '/api/industry',
    authenticateToken,
    industryTalentRouter
);

app.use(
    '/api/industry',
    authenticateToken,
    requireRole('industry'),
    industryRouter
);


/*
- ============================================================
- AI ROUTES
- ============================================================
 *
- AI services are available to authenticated users.
 *
- IMPORTANT ARCHITECTURAL RULE:
 *
- The AI layer can:
 *
- - explain
- - recommend
- - personalize
- - summarize
- - generate
- - optimize
 *
- The AI layer MUST NOT determine authorization.
 *
- Authorization is always performed by the API layer.
 *
- Architecture:
 *
- Request
-   ↓
- JWT Authentication
-   ↓
- API Authorization
-   ↓
- Data Validation
-   ↓
- AI Service
-   ↓
- Result
 *
- ============================================================
 */

app.use(
    '/api/ai/engine',
    authenticateToken,
    aiLimiter,
    aiIpLimiter,
    aiEngineRouter
);

app.use(
    '/api/ai/stream',
    authenticateToken,
    aiLimiter,
    aiIpLimiter,
    aiEngineRouter
);

app.use(
    '/api/ai',
    authenticateToken,
    aiLimiter,
    aiIpLimiter,
    aiRouter
);

app.use(
    '/api/reports',
    authenticateToken,
    reportsRouter
);

app.use('/api/resumes', authenticateToken, resumeRouter);
app.use('/api/interview-analytics', authenticateToken, interviewAnalyticsRouter);
app.use('/api/interviews', authenticateToken, interviewEngineRouter);
app.use('/api/evidence-packets', authenticateToken, evidencePacketsRouter);
app.use('/api/public/evidence', publicEvidenceRouter);
app.use('/api/coding', authenticateToken, codingRouter);
app.use('/api/jobs', authenticateToken, jobsRouter);
app.use('/api/github', authenticateToken, githubRouter);
app.use('/api/workforce', authenticateToken, workforceRouter);
app.use('/api/certificates', certificatesRouter);
app.use('/api/gamification', authenticateToken, gamificationRouter);
app.use('/api/admin', authenticateToken, adminRouter);
app.use('/api/faculty', authenticateToken, facultyRouter);
app.use('/api/office-hours', authenticateToken, officeHoursRouter);
app.use('/api/webhooks', authenticateToken, webhooksRouter);
app.use('/api/calendar', calendarFeedsRouter);
app.use('/api/notifications', authenticateToken, notificationsRouter);
app.use('/api/support', authenticateToken, supportRouter);
app.use('/api/jobs-queue', authenticateToken, jobsQueueRouter);

app.post('/api/nlp/analyze-text', authenticateToken, async (req, res) => {
    try {
        const text = String(req.body?.text || '').trim();
        if (!text) {
            return res.status(400).json({ error: 'Text is required' });
        }

        const result = {
            text,
            normalized: normalizeText(text),
            tokens: tokenize(text),
            analysis: buildNlpOutput(text),
            extractedSkills: await extractSkills(text),
            confidence: { overall: 0 }
        };

        res.json({ success: true, ...result });
    } catch (error) {
        console.error('NLP text analysis error:', error);
        res.status(500).json({ error: 'Failed to analyze text' });
    }
});

app.post('/api/nlp/extract-skills', authenticateToken, async (req, res) => {
    try {
        const text = String(req.body?.text || req.body?.resumeText || req.body?.description || '').trim();
        if (!text) {
            return res.status(400).json({ error: 'Text is required' });
        }

        const result = await extractSkills(text, { minimumConfidence: 60 });
        res.json({ success: true, ...result });
    } catch (error) {
        console.error('NLP skill extraction error:', error);
        res.status(500).json({ error: 'Failed to extract skills' });
    }
});

app.post('/api/nlp/analyze-job-description', authenticateToken, async (req, res) => {
    try {
        const text = String(req.body?.text || req.body?.jobDescription || '').trim();
        if (!text) {
            return res.status(400).json({ error: 'Job description is required' });
        }

        const result = analyzeJobDescription(text);
        res.json({ success: true, ...result });
    } catch (error) {
        console.error('NLP job description analysis error:', error);
        res.status(500).json({ error: 'Failed to analyze job description' });
    }
});

app.post('/api/nlp/analyze-resume', authenticateToken, async (req, res) => {
    try {
        const text = String(req.body?.text || req.body?.resumeText || '').trim();
        if (!text) {
            return res.status(400).json({ error: 'Resume text is required' });
        }

        const result = await analyzeResumeText(text);
        res.json({ success: true, ...result });
    } catch (error) {
        console.error('NLP resume analysis error:', error);
        res.status(500).json({ error: 'Failed to analyze resume' });
    }
});

app.post('/api/nlp/analyze-skill-gap', authenticateToken, async (req, res) => {
    try {
        const payload = req.body || {};
        const result = analyzeSkillGap({
            resumeSkills: payload.resumeSkills || [],
            targetRole: payload.targetRole || '',
            roleRequirements: payload.roleRequirements || [],
            evidenceSource: payload.evidenceSource || ''
        });

        res.json({ success: true, ...result });
    } catch (error) {
        console.error('NLP skill gap analysis error:', error);
        res.status(500).json({ error: 'Failed to analyze skill gap' });
    }
});

/*
- ============================================================
- UNKNOWN API ROUTE
- ============================================================
 *
- If an API request reaches this point, no route matched it.
 *
- Return JSON instead of Express's default HTML response.
- ============================================================
 */

app.use(
    (req, res) => {

        res.status(404).json({
            error: 'API endpoint not found',
            path: req.originalUrl,
            method: req.method
        });

    }
);


/*
- ============================================================
- GLOBAL ERROR HANDLER (Structured — QuizHub pattern transfer)
- ============================================================
 *
- This must remain AFTER all routes and middleware.
 *
- Returns consistent JSON error envelope:
- {
-     "success": false,
-     "error": { "code": "...", "message": "...", "details": [...] },
-     "requestId": "abc123"
- }
 *
- Operational errors (ValidationError, NotFoundError, etc.)
- return appropriate HTTP status codes.
 *
- Unexpected errors return 500 with a unique errorId for
- log correlation.
- ============================================================
 */

app.use(errorHandler);


/*
- ============================================================
- SERVER STARTUP
- ============================================================
 */

if (process.env.AUTO_INIT_DB === 'true' || (process.env.NODE_ENV !== 'production' && process.env.AUTO_INIT_DB !== 'false')) {
    try {
        await initDatabase();
    } catch (error) {
        console.error('Database initialization failed; API startup aborted:', error.code || error.name);
        await closeDatabase();
        process.exit(1);
    }
}
const server = app.listen(port, () => {
    console.log(`SkillBridge API running on port ${port}`);
});
if (process.env.NODE_ENV !== 'test') {
    startJudgeDispatcher({
        executeJobFn: (job, workerId) => executeDurableSubmissionJob(job, workerId)
    });
}
const securityCleanup = setInterval(() => cleanupSecurityState().catch(error => console.error('Security retention cleanup failed:', error.code || error.name)), 60000);
securityCleanup.unref();

lifecycle = serverLifecycle({
    server,
    closeDatabase,
    onShutdown: () => {
        clearInterval(securityCleanup);
        stopJudgeDispatcher();
    }
});
process.on('SIGTERM', () => lifecycle.shutdown('SIGTERM'));
process.on('SIGINT', () => lifecycle.shutdown('SIGINT'));
