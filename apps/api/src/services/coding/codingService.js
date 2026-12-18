import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { AppError } from '../../middleware/errorHandler.js';
import { query as defaultQuery } from '../db.js';
import { generateAI as defaultGenerateAI } from '../ai/provider.js';
import { getLanguageSpec } from './languageRegistry.js';
import { CANONICAL_CONTESTS, CANONICAL_PROBLEMS } from './problemSeed.js';
import { executeCodeInSandboxAsync, sanitizeResultForStudent } from './codeExecutor.js';
import {
    cancelDurableSubmissionJob,
    completeDurableJob,
    enqueueDurableJob,
    isJudgeDispatcherRunning
} from './codingQueueService.js';

export const submissionEvents = new EventEmitter();
submissionEvents.setMaxListeners(100);
const activeProgressMap = new Map();

function loadExternalPrivateSuite(slug) {
    const dir = String(process.env.SKILLBRIDGE_PRIVATE_EVAL_DIR || '').trim();
    if (!dir) return null;
    try {
        const filePath = path.join(dir, `${slug}.json`);
        if (!fs.existsSync(filePath)) return null;
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
        return null;
    }
}

export async function ensureCodingSeeded(dbQuery = defaultQuery) {
    const fastCheck = await dbQuery(
        `SELECT (SELECT COUNT(*)::int FROM coding_problems) AS p_cnt,
                (SELECT COUNT(*)::int FROM coding_private_evaluations) AS priv_cnt,
                (SELECT COUNT(*)::int FROM coding_contests) AS c_cnt`
    ).catch(() => ({ rows: [] }));
    const counts = fastCheck.rows?.[0];
    if (counts
        && Number(counts.p_cnt || 0) >= CANONICAL_PROBLEMS.length
        && Number(counts.priv_cnt || 0) >= CANONICAL_PROBLEMS.length
        && Number(counts.c_cnt || 0) >= CANONICAL_CONTESTS.length) {
        return;
    }

    for (const p of CANONICAL_PROBLEMS) {
        const publicCases = (p.testCases || []).filter((t) => !t.hidden);
        const privateCases = (p.testCases || []).filter((t) => t.hidden);
        const inserted = await dbQuery(
            `INSERT INTO coding_problems
             (slug, title, difficulty, category, description, constraints, languages, starter_code, test_cases, points,
              version, topic_tags, input_format, output_format, sample_explanation, time_limit_ms, memory_limit_mb,
              entry_function, checker_mode, reference_solution, published, sql_schema, hints, editorial, companies, driver_code, problem_order)
             VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10,
                     1, $11::jsonb, $12, $13, $14, $15, $16, $17, $18, $19::jsonb, TRUE, $20, $21::jsonb, $22::jsonb, $23::jsonb, $24::jsonb, $25)
             ON CONFLICT (slug) DO UPDATE SET
               title = EXCLUDED.title,
               difficulty = EXCLUDED.difficulty,
               category = EXCLUDED.category,
               description = EXCLUDED.description,
               constraints = EXCLUDED.constraints,
               languages = EXCLUDED.languages,
               starter_code = EXCLUDED.starter_code,
               test_cases = EXCLUDED.test_cases,
               topic_tags = EXCLUDED.topic_tags,
               input_format = EXCLUDED.input_format,
               output_format = EXCLUDED.output_format,
               sample_explanation = EXCLUDED.sample_explanation,
               time_limit_ms = EXCLUDED.time_limit_ms,
               memory_limit_mb = EXCLUDED.memory_limit_mb,
               entry_function = EXCLUDED.entry_function,
               checker_mode = EXCLUDED.checker_mode,
               reference_solution = EXCLUDED.reference_solution,
               sql_schema = EXCLUDED.sql_schema,
               hints = EXCLUDED.hints,
               editorial = EXCLUDED.editorial,
               companies = EXCLUDED.companies,
               driver_code = EXCLUDED.driver_code,
               problem_order = EXCLUDED.problem_order
             RETURNING id, version`,
            [
                p.slug,
                p.title,
                p.difficulty,
                p.category,
                p.description,
                p.constraints,
                JSON.stringify(p.languages),
                JSON.stringify(p.starterCode),
                JSON.stringify(publicCases),
                p.points,
                JSON.stringify(p.topicTags || []),
                p.inputFormat || null,
                p.outputFormat || null,
                p.sampleExplanation || null,
                p.timeLimitMs || 1500,
                p.memoryLimitMb || 64,
                p.entryFunction || 'solution',
                p.checkerMode || 'exact',
                JSON.stringify(p.referenceSolution || {}),
                p.sqlSchema || null,
                JSON.stringify(p.hints || []),
                JSON.stringify(p.editorial || {}),
                JSON.stringify(p.companies || []),
                JSON.stringify(p.driverCode || {}),
                p.order || 100
            ]
        );

        const probId = inserted?.rows?.[0]?.id;
        const probVersion = inserted?.rows?.[0]?.version || 1;
        if (probId) {
            const caseRecords = (p.testCases || []).map((tc, idx) => ({
                case_index: idx + 1,
                is_hidden: Boolean(tc.hidden),
                category: tc.category || (tc.hidden ? 'private' : 'sample'),
                is_mandatory: tc.mandatory !== false,
                weight: Number(tc.weight || 1),
                seed: tc.seed ?? null,
                input_data: tc.args || [],
                expected_output: tc.expected !== undefined ? tc.expected : null,
                sql_setup: tc.sqlSetup || null
            }));

            await dbQuery(
                `INSERT INTO coding_problem_test_cases
                 (problem_id, problem_version, case_index, is_hidden, category, is_mandatory, weight, seed, input_data, expected_output, sql_setup, published)
                 SELECT $1, $2, x.case_index, x.is_hidden, x.category, x.is_mandatory, x.weight, x.seed, x.input_data, x.expected_output, x.sql_setup, TRUE
                 FROM jsonb_to_recordset($3::jsonb) AS x(
                     case_index INTEGER,
                     is_hidden BOOLEAN,
                     category TEXT,
                     is_mandatory BOOLEAN,
                     weight INTEGER,
                     seed INTEGER,
                     input_data JSONB,
                     expected_output JSONB,
                     sql_setup TEXT
                 )
                 ON CONFLICT (problem_id, problem_version, case_index) DO UPDATE SET
                   is_hidden = EXCLUDED.is_hidden,
                   category = EXCLUDED.category,
                   is_mandatory = EXCLUDED.is_mandatory,
                   weight = EXCLUDED.weight,
                   seed = EXCLUDED.seed,
                   input_data = EXCLUDED.input_data,
                   expected_output = EXCLUDED.expected_output,
                   sql_setup = EXCLUDED.sql_setup,
                   published = TRUE`,
                [probId, probVersion, JSON.stringify(caseRecords)]
            ).catch(() => {});

            await dbQuery(
                `INSERT INTO coding_private_evaluations
                 (problem_id, problem_version, reference_solutions, private_cases, storage_source, updated_at)
                 VALUES ($1, $2, $3::jsonb, $4::jsonb, 'pg_private', NOW())
                 ON CONFLICT (problem_id, problem_version) DO UPDATE SET
                   reference_solutions = EXCLUDED.reference_solutions,
                   private_cases = EXCLUDED.private_cases,
                   updated_at = NOW()`,
                [probId, probVersion, JSON.stringify(p.referenceSolution || {}), JSON.stringify(privateCases)]
            ).catch(() => {});
        }
    }

    for (const c of CANONICAL_CONTESTS) {
        await dbQuery(
            `INSERT INTO coding_contests (slug, title, description, difficulty, duration_minutes, problem_slugs)
             VALUES ($1, $2, $3, $4, $5, $6::jsonb)
             ON CONFLICT (slug) DO NOTHING`,
            [c.slug, c.title, c.description, c.difficulty, c.durationMinutes, JSON.stringify(c.problemSlugs)]
        );
    }
}

export function findCanonicalProblem(slug) {
    return CANONICAL_PROBLEMS.find((p) => p.slug === slug) || null;
}

const DIFFICULTY_RANK = { easy: 1, medium: 2, hard: 3 };
const IN_PROGRESS_STATUSES = new Set(['queued', 'processing', 'compiling', 'running']);

export function computeNormalizedAttemptScore(execution = {}, maxPoints = 100) {
    const maxPts = Math.max(1, Number(maxPoints || 100));
    if (execution.status === 'accepted') return maxPts;
    const totalW = Number(execution.weightedTotal || execution.totalCount || 0);
    const earnedW = Number(execution.weightedScore || execution.passedCount || 0);
    if (totalW <= 0 || earnedW <= 0) return 0;
    return Math.min(maxPts - 1, Math.max(0, Math.round((earnedW / totalW) * maxPts)));
}

function computeSubmissionRowScore(row, maxPoints = 100) {
    const maxPts = Math.max(1, Number(maxPoints || 100));
    if (row.status === 'accepted') return maxPts;
    const stored = Number(row.weighted_score);
    if (Number.isFinite(stored) && stored > 0 && stored <= maxPts) return stored;
    const passed = Number(row.passed_count || 0);
    const total = Number(row.total_count || 0);
    if (total <= 0 || passed <= 0) return 0;
    return Math.min(maxPts - 1, Math.max(0, Math.round((passed / total) * maxPts)));
}

function calculateStreakDays(isoTimestamps = []) {
    const days = Array.from(new Set(
        isoTimestamps
            .filter(Boolean)
            .map((ts) => new Date(ts).toISOString().slice(0, 10))
    )).sort().reverse();
    if (!days.length) return 0;
    let streak = 1;
    let cursor = new Date(`${days[0]}T00:00:00Z`).getTime();
    for (let i = 1; i < days.length; i += 1) {
        const prev = new Date(`${days[i]}T00:00:00Z`).getTime();
        if (Math.round((cursor - prev) / 86400000) === 1) {
            streak += 1;
            cursor = prev;
        } else {
            break;
        }
    }
    return streak;
}

export async function listProblems(userId, dbQuery = defaultQuery, filters = {}) {
    await ensureCodingSeeded(dbQuery).catch(() => {});
    const [problemsRes, userSubsRes, statsRes, tcCountRes, bookmarkRes, voteRes] = await Promise.all([
        dbQuery(
            `SELECT id, slug, title, difficulty, category, points, version, topic_tags, companies,
                    languages, time_limit_ms, memory_limit_mb, problem_order,
                    COALESCE(is_recommended, FALSE) AS is_recommended,
                    COALESCE(helpful_count, 0)::int AS helpful_count
             FROM coding_problems
             WHERE COALESCE(published, TRUE) = TRUE
             ORDER BY COALESCE(problem_order, 100) ASC, points ASC, title ASC`
        ).catch(() => ({ rows: [] })),
        userId
            ? dbQuery(
                `SELECT problem_id, status, verdict, passed_count, executed_count, total_count,
                        weighted_score, points_earned, problem_version, created_at
                 FROM coding_submissions
                 WHERE user_id = $1
                 ORDER BY created_at DESC`,
                [userId]
            ).catch(() => ({ rows: [] }))
            : Promise.resolve({ rows: [] }),
        dbQuery(
            `SELECT problem_id,
                    COUNT(*)::int AS total_attempts,
                    COUNT(*) FILTER (WHERE status = 'accepted')::int AS accepted_attempts
             FROM coding_submissions
             GROUP BY problem_id`
        ).catch(() => ({ rows: [] })),
        dbQuery(
            `SELECT problem_id, problem_version, COUNT(*)::int AS tc_count
             FROM coding_problem_test_cases
             WHERE published = TRUE AND is_mandatory = TRUE
             GROUP BY problem_id, problem_version`
        ).catch(() => ({ rows: [] })),
        userId
            ? dbQuery(`SELECT problem_id FROM coding_bookmarks WHERE user_id = $1`, [userId]).catch(() => ({ rows: [] }))
            : Promise.resolve({ rows: [] }),
        userId
            ? dbQuery(`SELECT problem_id FROM coding_problem_votes WHERE user_id = $1`, [userId]).catch(() => ({ rows: [] }))
            : Promise.resolve({ rows: [] })
    ]);

    const statsByProb = new Map(statsRes.rows.map((r) => [r.problem_id, r]));
    const tcCountMap = new Map(tcCountRes.rows.map((r) => [`${r.problem_id}:${r.problem_version}`, Number(r.tc_count || 0)]));
    const bookmarkSet = new Set(bookmarkRes.rows.map((r) => r.problem_id));
    const voteSet = new Set(voteRes.rows.map((r) => r.problem_id));

    const userSubsByProb = new Map();
    for (const sub of userSubsRes.rows) {
        if (!userSubsByProb.has(sub.problem_id)) userSubsByProb.set(sub.problem_id, []);
        userSubsByProb.get(sub.problem_id).push(sub);
    }

    let rows = problemsRes.rows.length
        ? problemsRes.rows.map((row) => {
            const st = statsByProb.get(row.id);
            const totalAttempts = Number(st?.total_attempts || 0);
            const acceptedAttempts = Number(st?.accepted_attempts || 0);
            const maxScore = Math.max(1, Number(row.points || 100));
            const totalTests = tcCountMap.get(`${row.id}:${row.version || 1}`)
                || (findCanonicalProblem(row.slug)?.testCases?.length || 15);
            const userSubs = userSubsByProb.get(row.id) || [];
            const latest = userSubs[0] || null;
            const acceptedSub = userSubs.find((s) => s.status === 'accepted');
            const isProcessing = latest && IN_PROGRESS_STATUSES.has(latest.status);
            const solved = Boolean(acceptedSub);
            const studentStatus = solved
                ? 'solved'
                : (isProcessing ? 'processing' : (userSubs.length > 0 ? 'attempted' : 'not_attempted'));

            let bestPassed = 0;
            let bestScore = 0;
            for (const sub of userSubs) {
                const subPassed = Math.min(totalTests, Math.max(0, Number(sub.passed_count || 0)));
                if (subPassed > bestPassed) bestPassed = subPassed;
                const sc = computeSubmissionRowScore(sub, maxScore);
                if (sc > bestScore) bestScore = sc;
            }
            if (solved) {
                bestPassed = totalTests;
                bestScore = maxScore;
            }
            const latestPassed = latest ? Math.min(totalTests, Math.max(0, Number(latest.passed_count || 0))) : 0;
            const latestTotal = latest ? Math.max(totalTests, Number(latest.total_count || totalTests)) : totalTests;
            const latestScore = latest ? computeSubmissionRowScore(latest, maxScore) : 0;

            return {
                id: row.id,
                slug: row.slug,
                title: row.title,
                difficulty: row.difficulty,
                category: row.category,
                points: maxScore,
                maxScore,
                version: row.version || 1,
                topicTags: Array.isArray(row.topic_tags) ? row.topic_tags : [],
                companies: Array.isArray(row.companies) ? row.companies : [],
                languages: row.languages || ['javascript', 'python'],
                timeLimitMs: row.time_limit_ms || 1500,
                memoryLimitMb: row.memory_limit_mb || 64,
                totalAttempts,
                acceptanceRate: totalAttempts > 0 ? Math.round((acceptedAttempts / totalAttempts) * 100) : null,
                solved,
                studentStatus,
                totalTests,
                bestPassed,
                latestPassed,
                latestTotal,
                bestScore,
                latestScore,
                bookmarked: bookmarkSet.has(row.id),
                helpfulCount: Number(row.helpful_count || 0),
                userVotedHelpful: voteSet.has(row.id),
                recommended: Boolean(row.is_recommended),
                lastSubmittedAt: latest?.created_at || null,
                problemOrder: Number(row.problem_order || 100)
            };
        })
        : CANONICAL_PROBLEMS.map((p) => ({
            id: p.slug,
            slug: p.slug,
            title: p.title,
            difficulty: p.difficulty,
            category: p.category,
            points: p.points,
            maxScore: p.points,
            version: 1,
            topicTags: p.topicTags || [],
            companies: p.companies || [],
            languages: p.languages,
            timeLimitMs: p.timeLimitMs || 1500,
            memoryLimitMb: p.memoryLimitMb || 64,
            totalAttempts: 0,
            acceptanceRate: null,
            solved: false,
            studentStatus: 'not_attempted',
            totalTests: (p.testCases || []).length,
            bestPassed: 0,
            latestPassed: 0,
            latestTotal: (p.testCases || []).length,
            bestScore: 0,
            latestScore: 0,
            bookmarked: false,
            helpfulCount: 0,
            userVotedHelpful: false,
            recommended: false,
            lastSubmittedAt: null,
            problemOrder: p.order || 100
        }));

    if (filters.difficulty && filters.difficulty !== 'all') {
        const diff = String(filters.difficulty).toLowerCase();
        rows = rows.filter((p) => String(p.difficulty).toLowerCase() === diff);
    }
    if (filters.language && filters.language !== 'all') {
        const lang = String(filters.language).toLowerCase();
        rows = rows.filter((p) => Array.isArray(p.languages) && p.languages.includes(lang));
    }
    if (filters.topic && filters.topic !== 'all') {
        const tq = String(filters.topic).toLowerCase();
        rows = rows.filter((p) =>
            String(p.category || '').toLowerCase() === tq
            || (p.topicTags || []).some((t) => String(t).toLowerCase() === tq)
        );
    }
    if (filters.status && filters.status !== 'all') {
        const stFilter = String(filters.status).toLowerCase();
        rows = rows.filter((p) => p.studentStatus === stFilter);
    }
    if (filters.company && filters.company !== 'all') {
        const cq = String(filters.company).toLowerCase();
        rows = rows.filter((p) => (p.companies || []).some((c) => String(c).toLowerCase() === cq));
    }
    if (filters.bookmarked === true || filters.bookmarked === 'true') {
        rows = rows.filter((p) => p.bookmarked);
    }
    if (filters.recommended === true || filters.recommended === 'true') {
        rows = rows.filter((p) => p.recommended || (!p.solved && p.studentStatus === 'not_attempted'));
    }
    if (filters.search) {
        const q = String(filters.search).toLowerCase();
        rows = rows.filter((p) =>
            p.title.toLowerCase().includes(q)
            || String(p.category || '').toLowerCase().includes(q)
            || (p.topicTags || []).some((t) => String(t).toLowerCase().includes(q))
        );
    }

    const sortKey = String(filters.sort || 'order').toLowerCase();
    if (sortKey === 'difficulty') {
        rows.sort((a, b) => (DIFFICULTY_RANK[a.difficulty] || 9) - (DIFFICULTY_RANK[b.difficulty] || 9) || a.problemOrder - b.problemOrder);
    } else if (sortKey === 'score') {
        rows.sort((a, b) => (b.bestScore - a.bestScore) || (b.maxScore - a.maxScore) || a.problemOrder - b.problemOrder);
    } else if (sortKey === 'recent') {
        rows.sort((a, b) => new Date(b.lastSubmittedAt || 0).getTime() - new Date(a.lastSubmittedAt || 0).getTime() || a.problemOrder - b.problemOrder);
    } else if (sortKey === 'completion') {
        rows.sort((a, b) => (b.bestPassed / Math.max(1, b.totalTests)) - (a.bestPassed / Math.max(1, a.totalTests)) || a.problemOrder - b.problemOrder);
    } else {
        rows.sort((a, b) => a.problemOrder - b.problemOrder || a.title.localeCompare(b.title));
    }

    return rows;
}

export async function getCodingHubCatalog(userId, dbQuery = defaultQuery, filters = {}) {
    const allProblems = await listProblems(userId, dbQuery, {});
    const filteredProblems = await listProblems(userId, dbQuery, filters);

    const totalProblems = allProblems.length;
    let solvedCount = 0;
    let attemptedCount = 0;
    let notAttemptedCount = 0;
    let totalEarnedScore = 0;
    let maxAvailableScore = 0;
    const difficultyStats = {
        easy: { total: 0, solved: 0 },
        medium: { total: 0, solved: 0 },
        hard: { total: 0, solved: 0 }
    };
    const topicSet = new Set();
    const companySet = new Set();

    for (const p of allProblems) {
        maxAvailableScore += p.maxScore;
        totalEarnedScore += Math.min(p.maxScore, p.bestScore || 0);
        if (p.studentStatus === 'solved') solvedCount += 1;
        else if (p.studentStatus === 'attempted' || p.studentStatus === 'processing') attemptedCount += 1;
        else notAttemptedCount += 1;
        const dk = String(p.difficulty || 'easy').toLowerCase();
        if (difficultyStats[dk]) {
            difficultyStats[dk].total += 1;
            if (p.solved) difficultyStats[dk].solved += 1;
        }
        for (const t of p.topicTags || []) topicSet.add(t);
        for (const c of p.companies || []) companySet.add(c);
    }

    let totalStudentSubs = 0;
    let acceptedStudentSubs = 0;
    let streakDays = 0;
    if (userId) {
        const subAgg = await dbQuery(
            `SELECT status, created_at FROM coding_submissions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 200`,
            [userId]
        ).catch(() => ({ rows: [] }));
        totalStudentSubs = subAgg.rows.length;
        acceptedStudentSubs = subAgg.rows.filter((r) => r.status === 'accepted').length;
        streakDays = calculateStreakDays(subAgg.rows.map((r) => r.created_at));
    }

    const page = Math.max(1, Number.parseInt(String(filters.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(String(filters.limit || '20'), 10) || 20));
    const totalFiltered = filteredProblems.length;
    const totalPages = Math.max(1, Math.ceil(totalFiltered / limit));
    const safePage = Math.min(page, totalPages);
    const pagedProblems = filteredProblems.slice((safePage - 1) * limit, safePage * limit);

    return {
        problems: pagedProblems,
        overview: {
            totalProblems,
            solvedCount,
            attemptedCount,
            notAttemptedCount,
            completionPct: totalProblems > 0 ? Math.round((solvedCount / totalProblems) * 100) : 0,
            totalEarnedScore,
            maxAvailableScore,
            acceptanceRate: totalStudentSubs > 0 ? Math.round((acceptedStudentSubs / totalStudentSubs) * 100) : 0,
            streakDays,
            difficultyStats,
            availableTopics: Array.from(topicSet).sort(),
            availableCompanies: Array.from(companySet).sort()
        },
        pagination: {
            page: safePage,
            limit,
            total: totalFiltered,
            totalPages
        }
    };
}

export async function getProblemDetail(slug, dbQuery = defaultQuery, userId = null) {
    await ensureCodingSeeded(dbQuery).catch(() => {});
    const canonical = findCanonicalProblem(slug);
    const dbRes = await dbQuery(
        `SELECT id, slug, title, difficulty, category, description, constraints, languages, starter_code, test_cases,
                points, version, topic_tags, input_format, output_format, sample_explanation, time_limit_ms,
                memory_limit_mb, entry_function, checker_mode, published, sql_schema, hints, editorial, companies
         FROM coding_problems
         WHERE slug = $1 AND COALESCE(published, TRUE) = TRUE
         LIMIT 1`,
        [slug]
    ).catch(() => ({ rows: [] }));
    const row = dbRes.rows[0];
    if (!row && !canonical) return null;

    let sampleTests = [];
    let totalTestCount = 0;
    let solved = false;
    let bookmarked = false;
    let userVotedHelpful = false;
    let bestPassed = 0;
    let latestPassed = 0;
    let bestScore = 0;
    let latestScore = 0;
    const maxScore = Number(row?.points || canonical?.points || 100);
    if (row?.id) {
        const [tcRes, userSubsRes, bmRes, voteRes] = await Promise.all([
            dbQuery(
                `SELECT case_index, is_hidden, input_data, expected_output, sql_setup
                 FROM coding_problem_test_cases
                 WHERE problem_id = $1 AND problem_version = $2 AND published = TRUE
                 ORDER BY case_index ASC`,
                [row.id, row.version || 1]
            ).catch(() => ({ rows: [] })),
            userId
                ? dbQuery(
                    `SELECT status, passed_count, total_count, weighted_score
                     FROM coding_submissions
                     WHERE problem_id = $1 AND user_id = $2
                     ORDER BY created_at DESC`,
                    [row.id, userId]
                ).catch(() => ({ rows: [] }))
                : Promise.resolve({ rows: [] }),
            userId
                ? dbQuery(`SELECT 1 FROM coding_bookmarks WHERE problem_id = $1 AND user_id = $2 LIMIT 1`, [row.id, userId]).catch(() => ({ rows: [] }))
                : Promise.resolve({ rows: [] }),
            userId
                ? dbQuery(`SELECT 1 FROM coding_problem_votes WHERE problem_id = $1 AND user_id = $2 LIMIT 1`, [row.id, userId]).catch(() => ({ rows: [] }))
                : Promise.resolve({ rows: [] })
        ]);

        bookmarked = bmRes.rows.length > 0;
        userVotedHelpful = voteRes.rows.length > 0;
        solved = userSubsRes.rows.some((s) => s.status === 'accepted');
        if (tcRes.rows.length) {
            totalTestCount = tcRes.rows.length;
            sampleTests = tcRes.rows
                .filter((t) => !t.is_hidden)
                .map((t) => ({
                    index: t.case_index,
                    args: t.input_data || [],
                    expected: t.expected_output,
                    sqlSetup: t.sql_setup || undefined
                }));
        }
        const totalForRatio = totalTestCount || (canonical?.testCases?.length || 15);
        for (const sub of userSubsRes.rows) {
            const pCount = Math.min(totalForRatio, Math.max(0, Number(sub.passed_count || 0)));
            if (pCount > bestPassed) bestPassed = pCount;
            const sc = computeSubmissionRowScore(sub, maxScore);
            if (sc > bestScore) bestScore = sc;
        }
        if (solved) {
            bestPassed = totalForRatio;
            bestScore = maxScore;
        }
        if (userSubsRes.rows[0]) {
            latestPassed = Math.min(totalForRatio, Math.max(0, Number(userSubsRes.rows[0].passed_count || 0)));
            latestScore = computeSubmissionRowScore(userSubsRes.rows[0], maxScore);
        }
    }

    if (!sampleTests.length && canonical) {
        sampleTests = (canonical.testCases || []).filter((t) => !t.hidden).map((t, i) => ({
            index: i + 1,
            args: t.args,
            expected: t.expected,
            sqlSetup: t.sqlSetup
        }));
        totalTestCount = (canonical.testCases || []).length;
    }

    // Never return referenceSolution, private test counts, or hidden flags to students.
    const rawEditorial = row?.editorial && Object.keys(row.editorial).length ? row.editorial : (canonical?.editorial || {});
    const totalEval = totalTestCount || sampleTests.length;
    return {
        id: row?.id || canonical.slug,
        slug: row?.slug || canonical.slug,
        title: row?.title || canonical.title,
        difficulty: row?.difficulty || canonical.difficulty,
        category: row?.category || canonical.category,
        topicTags: row?.topic_tags || canonical?.topicTags || [],
        companies: row?.companies || canonical?.companies || [],
        description: row?.description || canonical.description,
        inputFormat: row?.input_format || canonical?.inputFormat || null,
        outputFormat: row?.output_format || canonical?.outputFormat || null,
        constraints: row?.constraints || canonical.constraints,
        sampleExplanation: row?.sample_explanation || canonical?.sampleExplanation || null,
        hints: Array.isArray(row?.hints) && row.hints.length ? row.hints : (canonical?.hints || []),
        editorial: solved ? rawEditorial : { locked: true, message: 'Complete an Accepted submission to unlock editorial complexity & walkthrough.' },
        solved,
        bookmarked,
        helpfulCount: Number(row?.helpful_count || 0),
        userVotedHelpful,
        bestPassed,
        latestPassed,
        bestScore,
        latestScore,
        maxScore,
        languages: row?.languages || canonical.languages,
        starterCode: row?.starter_code || canonical.starterCode,
        points: maxScore,
        version: row?.version || 1,
        timeLimitMs: row?.time_limit_ms || canonical?.timeLimitMs || 1500,
        memoryLimitMb: row?.memory_limit_mb || canonical?.memoryLimitMb || 64,
        checkerMode: row?.checker_mode || canonical?.checkerMode || 'exact',
        entryFunction: row?.entry_function || canonical?.entryFunction || 'solution',
        totalEvaluationCases: totalEval,
        sampleTests
    };
}

async function resolveExecutionProblemContext(slug, dbQuery) {
    const canonical = findCanonicalProblem(slug);
    const probRes = await dbQuery('SELECT * FROM coding_problems WHERE slug = $1 LIMIT 1', [slug]).catch(() => ({ rows: [] }));
    const row = probRes.rows[0];
    if (!row && !canonical) return null;

    let allCases = [];
    if (row?.id) {
        const [tcRes, privRes] = await Promise.all([
            dbQuery(
                `SELECT id, case_index, is_hidden, category, is_mandatory, weight, input_data, expected_output, sql_setup
                 FROM coding_problem_test_cases
                 WHERE problem_id = $1 AND problem_version = $2 AND published = TRUE
                 ORDER BY case_index ASC`,
                [row.id, row.version || 1]
            ).catch(() => ({ rows: [] })),
            dbQuery(
                `SELECT private_cases FROM coding_private_evaluations WHERE problem_id = $1 AND problem_version = $2 LIMIT 1`,
                [row.id, row.version || 1]
            ).catch(() => ({ rows: [] }))
        ]);

        const mappedDbCases = tcRes.rows.map((tc) => ({
            id: tc.id,
            index: tc.case_index,
            hidden: Boolean(tc.is_hidden),
            category: tc.category || 'edge',
            mandatory: tc.is_mandatory !== false,
            weight: Number(tc.weight || 1),
            args: tc.input_data || [],
            expected: tc.expected_output,
            sqlSetup: tc.sql_setup || null
        }));

        const externalSuite = loadExternalPrivateSuite(row.slug || slug);
        const publicCases = mappedDbCases.filter((tc) => !tc.hidden);
        const dbHiddenCases = mappedDbCases.filter((tc) => tc.hidden);
        const pgPrivateCases = Array.isArray(privRes.rows?.[0]?.private_cases) ? privRes.rows[0].private_cases : [];

        if (externalSuite && Array.isArray(externalSuite.privateCases) && externalSuite.privateCases.length) {
            allCases = [
                ...publicCases,
                ...externalSuite.privateCases.map((tc, i) => ({
                    id: `${row.slug}-ext-${i + 1}`,
                    index: publicCases.length + i + 1,
                    hidden: true,
                    category: tc.category || 'private',
                    mandatory: tc.mandatory !== false,
                    weight: Number(tc.weight || 1),
                    args: tc.args || [],
                    expected: tc.expected,
                    sqlSetup: tc.sqlSetup || null
                }))
            ];
        } else if (dbHiddenCases.length > 0) {
            allCases = mappedDbCases;
        } else if (pgPrivateCases.length > 0) {
            allCases = [
                ...publicCases,
                ...pgPrivateCases.map((tc, i) => ({
                    id: `${row.slug}-priv-${i + 1}`,
                    index: publicCases.length + i + 1,
                    hidden: true,
                    category: tc.category || 'private',
                    mandatory: tc.mandatory !== false,
                    weight: Number(tc.weight || 1),
                    args: tc.args || [],
                    expected: tc.expected,
                    sqlSetup: tc.sqlSetup || null
                }))
            ];
        } else {
            allCases = mappedDbCases;
        }
    }

    if (!allCases.length && canonical) {
        allCases = canonical.testCases.map((tc, idx) => ({
            id: `${canonical.slug}-v1-${idx + 1}`,
            index: idx + 1,
            hidden: Boolean(tc.hidden),
            category: tc.category || (tc.hidden ? 'private' : 'sample'),
            mandatory: tc.mandatory !== false,
            weight: Number(tc.weight || 1),
            args: tc.args || [],
            expected: tc.expected,
            sqlSetup: tc.sqlSetup || null
        }));
    }

    return {
        problemId: row?.id || null,
        slug: row?.slug || canonical.slug,
        version: row?.version || 1,
        points: row?.points || canonical?.points || 100,
        entryFunction: row?.entry_function || canonical?.entryFunction || 'solution',
        timeLimitMs: row?.time_limit_ms || canonical?.timeLimitMs || 1500,
        memoryLimitMb: row?.memory_limit_mb || canonical?.memoryLimitMb || 64,
        checkerMode: row?.checker_mode || canonical?.checkerMode || 'exact',
        sqlSchema: row?.sql_schema || canonical?.sqlSchema || '',
        driverCode: row?.driver_code || canonical?.driverCode || {},
        allCases
    };
}

function broadcastSubmissionProgress(submissionId, payload) {
    if (!submissionId) return;
    activeProgressMap.set(submissionId, { ...payload, submissionId, updatedAt: new Date().toISOString() });
    submissionEvents.emit(`sub:${submissionId}`, { ...payload, submissionId });
}

export function getSubmissionSnapshot(submissionId) {
    return activeProgressMap.get(submissionId) || null;
}

async function computeEarnedPoints(userId, problemId, defaultPoints, status, dbQuery) {
    if (status !== 'accepted') return 0;
    if (!problemId) return Number(defaultPoints || 100);
    const priorRes = await dbQuery(
        `SELECT COALESCE(MAX(points_earned), 0)::int AS max_points FROM coding_submissions WHERE user_id = $1 AND problem_id = $2`,
        [userId, problemId]
    ).catch(() => ({ rows: [{ max_points: 0 }] }));
    const prevMax = Number(priorRes.rows?.[0]?.max_points || 0);
    return Math.max(0, Number(defaultPoints) - prevMax);
}

async function executeAndPersistSubmission({
    submissionId,
    userId,
    ctx,
    language,
    code,
    workerId = null,
    dbQuery = defaultQuery,
    executor = (opts) => executeCodeInSandboxAsync(opts)
}) {
    const langSpec = getLanguageSpec(language);
    const activeCases = ctx.allCases.filter((tc) => tc.mandatory !== false);
    const totalCount = activeCases.length;
    let dbSyncChain = Promise.resolve();
    const enqueueDbUpdate = (fn) => {
        dbSyncChain = dbSyncChain.then(fn).catch(() => {});
        return dbSyncChain;
    };

    try {
        const curState = await dbQuery(`SELECT status FROM coding_submissions WHERE id = $1 LIMIT 1`, [submissionId]).catch(() => ({ rows: [] }));
        if (curState.rows?.[0]?.status === 'cancelled') return;

        const rawExec = await Promise.resolve(executor({
            slug: ctx.slug,
            language,
            code,
            entryFunction: ctx.entryFunction,
            testCases: activeCases,
            timeLimitMs: ctx.timeLimitMs,
            memoryLimitMb: ctx.memoryLimitMb,
            checkerMode: ctx.checkerMode,
            sqlSchema: ctx.sqlSchema,
            driverCode: ctx.driverCode,
            onStage: (stage) => {
                const stPayload = {
                    status: stage,
                    verdict: stage,
                    passedCount: 0,
                    executedCount: 0,
                    totalCount,
                    progressPct: stage === 'compiling' ? 5 : 10,
                    runtimeVersion: langSpec?.version || null,
                    slug: ctx.slug,
                    language
                };
                broadcastSubmissionProgress(submissionId, stPayload);
                enqueueDbUpdate(() => dbQuery(
                    `UPDATE coding_submissions
                     SET status = $1, verdict = $2, progress_pct = $3, updated_at = NOW()
                     WHERE id = $4 AND status IN ('queued', 'processing', 'compiling', 'running')`,
                    [stage, stage, stPayload.progressPct, submissionId]
                ));
            },
            onProgress: (prog) => {
                const pct = Math.min(99, Math.round((prog.executedCount / Math.max(1, totalCount)) * 100));
                broadcastSubmissionProgress(submissionId, {
                    status: 'running',
                    verdict: 'running',
                    passedCount: prog.passedCount,
                    executedCount: prog.executedCount,
                    totalCount,
                    progressPct: pct,
                    runtimeVersion: langSpec?.version || null,
                    slug: ctx.slug,
                    language
                });
                enqueueDbUpdate(() => dbQuery(
                    `UPDATE coding_submissions
                     SET status = 'running', verdict = 'running', passed_count = $1, executed_count = $2, progress_pct = $3, updated_at = NOW()
                     WHERE id = $4 AND status IN ('queued', 'processing', 'compiling', 'running')`,
                    [prog.passedCount, prog.executedCount, pct, submissionId]
                ));
            }
        }));

        await dbSyncChain;
        const afterCheck = await dbQuery(`SELECT status FROM coding_submissions WHERE id = $1 LIMIT 1`, [submissionId]).catch(() => ({ rows: [] }));
        if (afterCheck.rows?.[0]?.status === 'cancelled') return;

        const execution = sanitizeResultForStudent(rawExec, { mode: 'submit' });
        const normalizedScore = computeNormalizedAttemptScore(execution, ctx.points);
        execution.weightedScore = normalizedScore;
        const earned = await computeEarnedPoints(userId, ctx.problemId, ctx.points, execution.status, dbQuery);
        const persistedMemKb = execution.memoryMeasured ? Number(execution.memoryKb || 0) : 0;

        await dbQuery(
            `UPDATE coding_submissions
             SET status = $1, verdict = $2, passed_count = $3, executed_count = $4, total_count = $5,
                 progress_pct = 100, runtime_ms = $6, memory_kb = $7, weighted_score = $8,
                 compile_output = $9, points_earned = $10, updated_at = NOW()
             WHERE id = $11`,
            [
                execution.status,
                execution.verdict,
                execution.passedCount,
                execution.executedCount,
                execution.totalCount,
                execution.runtimeMs || 0,
                persistedMemKb,
                normalizedScore,
                execution.error || null,
                earned,
                submissionId
            ]
        );
        await dbQuery(
            `UPDATE coding_submissions SET memory_measured = $1, worker_id = COALESCE($2, worker_id) WHERE id = $3`,
            [Boolean(execution.memoryMeasured), workerId || null, submissionId]
        ).catch(() => {});

        broadcastSubmissionProgress(submissionId, {
            ...execution,
            memoryKb: execution.memoryMeasured ? execution.memoryKb : null,
            memoryMeasured: Boolean(execution.memoryMeasured),
            pointsEarned: earned,
            progressPct: 100,
            slug: ctx.slug,
            language,
            terminal: true
        });
        setTimeout(() => activeProgressMap.delete(submissionId), 120000).unref?.();
    } catch (err) {
        await dbQuery(
            `UPDATE coding_submissions SET status = 'internal_judge_error', verdict = 'internal_judge_error', progress_pct = 100, compile_output = $1, updated_at = NOW() WHERE id = $2 AND status <> 'cancelled'`,
            [String(err?.message || 'Judge failure').slice(0, 300), submissionId]
        ).catch(() => {});
        broadcastSubmissionProgress(submissionId, {
            status: 'internal_judge_error',
            verdict: 'internal_judge_error',
            passedCount: 0,
            executedCount: 0,
            totalCount,
            progressPct: 100,
            error: 'Internal judge error',
            terminal: true
        });
        throw err;
    }
}

export async function executeDurableSubmissionJob(job, workerId = null, dbQuery = defaultQuery, deps = {}) {
    const subRes = await dbQuery(
        `SELECT cs.id, cs.user_id, cs.language, cs.code, cs.status, cp.slug
         FROM coding_submissions cs
         INNER JOIN coding_problems cp ON cp.id = cs.problem_id
         WHERE cs.id = $1
         LIMIT 1`,
        [job.submission_id]
    );
    const sub = subRes.rows[0];
    if (!sub || sub.status === 'cancelled') return null;

    const ctx = await resolveExecutionProblemContext(sub.slug, dbQuery);
    if (!ctx) throw new Error(`Problem "${sub.slug}" missing during durable job execution.`);
    const executor = deps.executeCodeInSandbox || ((opts) => executeCodeInSandboxAsync(opts));

    await executeAndPersistSubmission({
        submissionId: sub.id,
        userId: sub.user_id,
        ctx,
        language: sub.language,
        code: sub.code,
        workerId,
        dbQuery,
        executor
    });
    return sub.id;
}

export async function runOrSubmitCode({
    userId,
    slug,
    language,
    code,
    submit = false,
    asyncMode = false,
    customInput = null,
    idempotencyKey = null,
    retryOf = null,
    deps = {}
}) {
    const dbQuery = deps.query || defaultQuery;
    const executor = deps.executeCodeInSandbox || ((opts) => executeCodeInSandboxAsync(opts));

    const ctx = await resolveExecutionProblemContext(slug, dbQuery);
    if (!ctx) {
        const err = new Error('Coding problem not found.');
        err.statusCode = 404;
        throw err;
    }

    const activeCases = submit
        ? ctx.allCases.filter((tc) => tc.mandatory !== false)
        : ctx.allCases.filter((tc) => !tc.hidden);
    const langSpec = getLanguageSpec(language);
    const totalCount = activeCases.length;

    if (!submit) {
        const rawExec = await Promise.resolve(executor({
            slug: ctx.slug,
            language,
            code,
            entryFunction: ctx.entryFunction,
            testCases: activeCases,
            timeLimitMs: ctx.timeLimitMs,
            memoryLimitMb: ctx.memoryLimitMb,
            checkerMode: ctx.checkerMode,
            sqlSchema: ctx.sqlSchema,
            driverCode: ctx.driverCode,
            customInput
        }));
        const execution = sanitizeResultForStudent(rawExec, { mode: 'run' });
        return {
            mode: 'run',
            slug: ctx.slug,
            language,
            runtimeVersion: rawExec.runtimeVersion || langSpec?.version || null,
            problemVersion: ctx.version,
            ...execution,
            memoryKb: execution.memoryMeasured ? execution.memoryKb : null,
            memoryMeasured: Boolean(execution.memoryMeasured)
        };
    }

    const normKey = idempotencyKey ? String(idempotencyKey).trim().slice(0, 128) : null;
    if (normKey && ctx.problemId) {
        const existingRes = await dbQuery(
            `SELECT id, status, verdict, passed_count, executed_count, total_count, progress_pct,
                    runtime_ms, memory_kb, COALESCE(memory_measured, memory_kb > 0) AS memory_measured,
                    weighted_score, problem_version, runtime_version, points_earned, created_at
             FROM coding_submissions
             WHERE user_id = $1 AND problem_id = $2 AND idempotency_key = $3
             LIMIT 1`,
            [userId, ctx.problemId, normKey]
        ).catch(() => ({ rows: [] }));
        const prev = existingRes.rows[0];
        if (prev) {
            return {
                mode: 'submit',
                async: Boolean(asyncMode),
                idempotentReplay: true,
                submissionId: prev.id,
                submission: { ...prev, slug: ctx.slug, language },
                status: prev.status,
                verdict: prev.verdict,
                passedCount: prev.passed_count,
                executedCount: prev.executed_count,
                totalCount: prev.total_count,
                progressPct: prev.progress_pct,
                runtimeMs: prev.runtime_ms,
                memoryKb: prev.memory_measured && prev.memory_kb > 0 ? prev.memory_kb : null,
                memoryMeasured: Boolean(prev.memory_measured),
                pointsEarned: prev.points_earned,
                runtimeVersion: prev.runtime_version
            };
        }
    }

    // Async background submission creation: persist queued submission + durable PostgreSQL judge job.
    if (asyncMode) {
        if (!ctx.problemId) {
            const err = new Error('Problem persistence record required for asynchronous queue submission.');
            err.statusCode = 500;
            throw err;
        }
        const queuedRes = await dbQuery(
            `INSERT INTO coding_submissions
             (user_id, problem_id, language, code, status, verdict, passed_count, executed_count, total_count,
              progress_pct, runtime_ms, memory_kb, weighted_score, problem_version, runtime_version, points_earned, test_results)
             VALUES ($1, $2, $3, $4, 'queued', 'queued', 0, 0, $5, 0, 0, 0, 0, $6, $7, 0, '[]'::jsonb)
             RETURNING id, status, verdict, passed_count, executed_count, total_count, progress_pct, runtime_ms, memory_kb, runtime_version, problem_version, points_earned, created_at`,
            [userId, ctx.problemId, language, code, totalCount, ctx.version, langSpec?.version || null]
        );
        const subRow = queuedRes.rows[0];
        const submissionId = subRow.id;
        if (normKey || retryOf) {
            await dbQuery(
                `UPDATE coding_submissions SET idempotency_key = COALESCE($1, idempotency_key), retry_of = COALESCE($2, retry_of) WHERE id = $3`,
                [normKey, retryOf || null, submissionId]
            ).catch(() => {});
        }
        const durableJob = await enqueueDurableJob({
            submissionId,
            userId,
            problemId: ctx.problemId,
            problemVersion: ctx.version,
            language
        }, dbQuery).catch(() => null);

        broadcastSubmissionProgress(submissionId, {
            status: 'queued',
            verdict: 'queued',
            passedCount: 0,
            executedCount: 0,
            totalCount,
            progressPct: 0,
            runtimeMs: 0,
            memoryKb: null,
            memoryMeasured: false,
            runtimeVersion: langSpec?.version || null,
            slug: ctx.slug,
            language
        });

        // If durable dispatcher daemon is active, it claims from PostgreSQL cleanly.
        // Otherwise (isolated router/mock tests or durableWorkerOnly=false fallback), execute inline without stalling.
        if (!deps.durableWorkerOnly && (!durableJob?.id || !isJudgeDispatcherRunning())) {
            setImmediate(async () => {
                try {
                    await executeAndPersistSubmission({
                        submissionId,
                        userId,
                        ctx,
                        language,
                        code,
                        workerId: durableJob?.id ? 'inline-fallback-worker' : 'mock-inline-worker',
                        dbQuery,
                        executor
                    });
                    if (durableJob?.id) {
                        await completeDurableJob(durableJob.id, { failed: false }, dbQuery).catch(() => {});
                    }
                } catch (err) {
                    if (durableJob?.id) {
                        await completeDurableJob(durableJob.id, { failed: true, error: err?.message }, dbQuery).catch(() => {});
                    }
                }
            });
        }

        return {
            mode: 'submit',
            async: true,
            jobId: durableJob?.id || null,
            submissionId,
            submission: { ...subRow, memory_kb: null, memory_measured: false, slug: ctx.slug, language },
            status: 'queued',
            verdict: 'queued',
            passedCount: 0,
            executedCount: 0,
            totalCount,
            progressPct: 0,
            memoryKb: null,
            memoryMeasured: false,
            runtimeVersion: langSpec?.version || null
        };
    }

    // Synchronous execution path (used by direct REST callers & existing integration checks).
    const rawExec = await Promise.resolve(executor({
        slug: ctx.slug,
        language,
        code,
        entryFunction: ctx.entryFunction,
        testCases: activeCases,
        timeLimitMs: ctx.timeLimitMs,
        memoryLimitMb: ctx.memoryLimitMb,
        checkerMode: ctx.checkerMode,
        sqlSchema: ctx.sqlSchema,
        driverCode: ctx.driverCode
    }));

    const execution = sanitizeResultForStudent(rawExec, { mode: 'submit' });
    const normalizedScore = computeNormalizedAttemptScore(execution, ctx.points);
    execution.weightedScore = normalizedScore;
    const pointsEarned = await computeEarnedPoints(userId, ctx.problemId, ctx.points, execution.status, dbQuery);
    const persistedMemKb = execution.memoryMeasured ? Number(execution.memoryKb || 0) : 0;

    let submission = {
        slug: ctx.slug,
        language,
        status: execution.status,
        verdict: execution.verdict,
        passed_count: execution.passedCount,
        executed_count: execution.executedCount,
        total_count: execution.totalCount,
        progress_pct: 100,
        runtime_ms: execution.runtimeMs,
        memory_kb: execution.memoryMeasured ? execution.memoryKb : null,
        memory_measured: Boolean(execution.memoryMeasured),
        weighted_score: normalizedScore,
        problem_version: ctx.version,
        runtime_version: execution.runtimeVersion || langSpec?.version || null,
        queue_wait_ms: execution.queueWaitMs || 0,
        points_earned: pointsEarned
    };

    if (ctx.problemId) {
        const saved = await dbQuery(
            `INSERT INTO coding_submissions
             (user_id, problem_id, language, code, status, verdict, passed_count, executed_count, total_count,
              progress_pct, runtime_ms, memory_kb, weighted_score, problem_version, queue_wait_ms, runtime_version,
              compile_output, points_earned, test_results)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 100, $10, $11, $12, $13, $14, $15, $16, $17, '[]'::jsonb)
             RETURNING id, status, verdict, passed_count, executed_count, total_count, progress_pct, runtime_ms, memory_kb,
                       weighted_score, problem_version, queue_wait_ms, runtime_version, points_earned, created_at`,
            [
                userId,
                ctx.problemId,
                language,
                code,
                execution.status,
                execution.verdict,
                execution.passedCount,
                execution.executedCount,
                execution.totalCount,
                execution.runtimeMs || 0,
                persistedMemKb,
                execution.weightedScore || 0,
                ctx.version,
                execution.queueWaitMs || 0,
                execution.runtimeVersion || langSpec?.version || null,
                execution.error || null,
                pointsEarned
            ]
        );
        const savedRow = saved.rows[0];
        if (savedRow?.id) {
            await dbQuery(
                `UPDATE coding_submissions SET memory_measured = $1, idempotency_key = COALESCE($2, idempotency_key), retry_of = COALESCE($3, retry_of) WHERE id = $4`,
                [Boolean(execution.memoryMeasured), normKey, retryOf || null, savedRow.id]
            ).catch(() => {});
        }
        submission = {
            ...submission,
            ...savedRow,
            memory_kb: execution.memoryMeasured ? execution.memoryKb : null,
            memory_measured: Boolean(execution.memoryMeasured)
        };
    }

    return {
        mode: 'submit',
        submissionId: submission.id || null,
        submission,
        problemVersion: ctx.version,
        pointsEarned,
        ...execution,
        memoryKb: execution.memoryMeasured ? execution.memoryKb : null,
        memoryMeasured: Boolean(execution.memoryMeasured)
    };
}

export async function cancelSubmissionForUser(submissionId, userId, dbQuery = defaultQuery) {
    const cancelled = await cancelDurableSubmissionJob(submissionId, userId, dbQuery);
    broadcastSubmissionProgress(submissionId, {
        status: 'cancelled',
        verdict: 'cancelled',
        progressPct: 100,
        error: 'Cancelled by student',
        terminal: true
    });
    return cancelled;
}

export async function retryCodingSubmission({ submissionId, userId, idempotencyKey = null, deps = {} }) {
    const dbQuery = deps.query || defaultQuery;
    const prevRes = await dbQuery(
        `SELECT cs.id, cs.language, cs.code, cp.slug
         FROM coding_submissions cs
         INNER JOIN coding_problems cp ON cp.id = cs.problem_id
         WHERE cs.id = $1 AND cs.user_id = $2
         LIMIT 1`,
        [submissionId, userId]
    );
    const prev = prevRes.rows[0];
    if (!prev) throw new AppError('Coding submission not found.', 404, 'NOT_FOUND');
    return runOrSubmitCode({
        userId,
        slug: prev.slug,
        language: prev.language,
        code: prev.code,
        submit: true,
        asyncMode: true,
        idempotencyKey,
        retryOf: submissionId,
        deps
    });
}

export async function getSubmissionStatusForUser(submissionId, userId, dbQuery = defaultQuery) {
    const res = await dbQuery(
        `SELECT cs.id, cs.user_id, cp.slug, cp.title, cs.language, cs.code, cs.status, cs.verdict,
                cs.passed_count, cs.executed_count, cs.total_count, cs.progress_pct, cs.runtime_ms,
                cs.memory_kb, COALESCE(cs.memory_measured, cs.memory_kb > 0) AS memory_measured,
                cs.weighted_score, cs.problem_version, cs.runtime_version,
                cs.compile_output AS error, cs.points_earned, cs.retry_of, cs.worker_id, cs.created_at, cs.updated_at
         FROM coding_submissions cs
         INNER JOIN coding_problems cp ON cp.id = cs.problem_id
         WHERE cs.id = $1 AND cs.user_id = $2
         LIMIT 1`,
        [submissionId, userId]
    ).catch(async () => dbQuery(
        `SELECT cs.id, cs.user_id, cp.slug, cp.title, cs.language, cs.code, cs.status, cs.verdict,
                cs.passed_count, cs.executed_count, cs.total_count, cs.progress_pct, cs.runtime_ms,
                cs.memory_kb, cs.weighted_score, cs.problem_version, cs.runtime_version,
                cs.compile_output AS error, cs.points_earned, cs.created_at, cs.updated_at
         FROM coding_submissions cs
         INNER JOIN coding_problems cp ON cp.id = cs.problem_id
         WHERE cs.id = $1 AND cs.user_id = $2
         LIMIT 1`,
        [submissionId, userId]
    ));
    const row = res.rows[0];
    if (!row) return null;

    const mem = getSubmissionSnapshot(submissionId);
    const dbTerminal = ['accepted', 'wrong_answer', 'compilation_error', 'runtime_error', 'time_limit_exceeded', 'memory_limit_exceeded', 'output_limit_exceeded', 'presentation_error', 'internal_judge_error', 'infrastructure_unavailable', 'cancelled'].includes(row.status);
    const dbMemMeasured = 'memory_measured' in row ? Boolean(row.memory_measured) : Number(row.memory_kb || 0) > 0;
    const dbMemKb = dbMemMeasured && Number(row.memory_kb || 0) > 0 ? Number(row.memory_kb) : null;

    if (mem && !dbTerminal) {
        const memMeasured = mem.memoryMeasured !== undefined ? Boolean(mem.memoryMeasured) : dbMemMeasured;
        return {
            submissionId: row.id,
            slug: row.slug,
            title: row.title,
            language: row.language,
            code: row.code,
            status: mem.status || row.status,
            verdict: mem.verdict || row.verdict,
            passedCount: mem.passedCount ?? row.passed_count,
            executedCount: mem.executedCount ?? row.executed_count,
            totalCount: mem.totalCount ?? row.total_count,
            progressPct: mem.progressPct ?? row.progress_pct,
            runtimeMs: mem.runtimeMs ?? row.runtime_ms,
            memoryKb: memMeasured ? (mem.memoryKb ?? dbMemKb) : null,
            memoryMeasured: memMeasured,
            runtimeVersion: mem.runtimeVersion ?? row.runtime_version,
            error: mem.error ?? row.error,
            pointsEarned: mem.pointsEarned ?? row.points_earned,
            retryOf: row.retry_of || null,
            createdAt: row.created_at
        };
    }

    return {
        submissionId: row.id,
        slug: row.slug,
        title: row.title,
        language: row.language,
        code: row.code,
        status: row.status,
        verdict: row.verdict,
        passedCount: row.passed_count,
        executedCount: row.executed_count || row.total_count,
        totalCount: row.total_count,
        progressPct: row.progress_pct ?? (dbTerminal ? 100 : 0),
        runtimeMs: row.runtime_ms,
        memoryKb: dbMemKb,
        memoryMeasured: dbMemMeasured,
        runtimeVersion: row.runtime_version,
        error: row.error,
        pointsEarned: row.points_earned,
        retryOf: row.retry_of || null,
        createdAt: row.created_at
    };
}

export async function generateCodingHint({ slug, language, code = '', uiLanguage = 'en', deps = {} }) {
    const aiCall = deps.generateAI || defaultGenerateAI;
    const canonical = findCanonicalProblem(slug);
    if (!canonical) {
        const err = new Error('Coding problem not found.');
        err.statusCode = 404;
        throw err;
    }

    const langLabel = { en: 'English', te: 'Telugu', hi: 'Hindi', mr: 'Marathi' }[String(uiLanguage || 'en').toLowerCase()] || 'English';
    try {
        const res = await aiCall({
            system: `You are a concise competitive programming mentor writing in ${langLabel}. Provide 2 progressive hints on algorithm choice and edge cases WITHOUT giving copy-paste code or leaking any private evaluation cases.`,
            user: `Problem: ${canonical.title}\nDescription: ${canonical.description}\nConstraints: ${canonical.constraints}\nLanguage: ${language}\nStudent code:\n${String(code).slice(0, 1500)}`,
            temperature: 0.2,
            maxTokens: 350,
            taskType: 'coding_hint'
        });
        return { source: 'ai', provider: res.provider, model: res.model || null, hint: res.content };
    } catch {
        return {
            source: 'fallback',
            provider: 'SkillBridge Hint Guidance (AI Unavailable)',
            hint: (canonical.hints && canonical.hints[0]) || 'Focus on the optimal data structure and edge inputs (empty, duplicates, boundaries).'
        };
    }
}

export async function toggleProblemBookmark(userId, slug, dbQuery = defaultQuery) {
    const probRes = await dbQuery(`SELECT id FROM coding_problems WHERE slug = $1 LIMIT 1`, [slug]);
    const probId = probRes.rows?.[0]?.id;
    if (!probId) throw new AppError('Coding problem not found.', 404, 'NOT_FOUND');
    const del = await dbQuery(
        `DELETE FROM coding_bookmarks WHERE user_id = $1 AND problem_id = $2 RETURNING problem_id`,
        [userId, probId]
    );
    if (del.rows.length > 0) return { slug, bookmarked: false };
    await dbQuery(
        `INSERT INTO coding_bookmarks (user_id, problem_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [userId, probId]
    );
    return { slug, bookmarked: true };
}

export async function toggleProblemHelpful(userId, slug, dbQuery = defaultQuery) {
    const probRes = await dbQuery(`SELECT id, COALESCE(helpful_count, 0)::int AS helpful_count FROM coding_problems WHERE slug = $1 LIMIT 1`, [slug]);
    const prob = probRes.rows?.[0];
    if (!prob?.id) throw new AppError('Coding problem not found.', 404, 'NOT_FOUND');
    const existing = await dbQuery(
        `DELETE FROM coding_problem_votes WHERE user_id = $1 AND problem_id = $2 RETURNING problem_id`,
        [userId, prob.id]
    );
    let userVotedHelpful = false;
    if (existing.rows.length === 0) {
        await dbQuery(
            `INSERT INTO coding_problem_votes (user_id, problem_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
            [userId, prob.id]
        );
        userVotedHelpful = true;
    }
    const cntRes = await dbQuery(
        `UPDATE coding_problems
         SET helpful_count = (SELECT COUNT(*)::int FROM coding_problem_votes WHERE problem_id = $1)
         WHERE id = $1
         RETURNING helpful_count`,
        [prob.id]
    );
    return {
        slug,
        userVotedHelpful,
        helpfulCount: Number(cntRes.rows?.[0]?.helpful_count || 0)
    };
}

const FEEDBACK_CATEGORIES = new Set(['incorrect_example', 'incorrect_constraint', 'unclear_description', 'starter_template', 'judge_issue', 'other']);

export async function submitProblemFeedback({ userId, slug, category = 'other', message = '' }, dbQuery = defaultQuery) {
    const probRes = await dbQuery(`SELECT id FROM coding_problems WHERE slug = $1 LIMIT 1`, [slug]);
    const probId = probRes.rows?.[0]?.id;
    if (!probId) throw new AppError('Coding problem not found.', 404, 'NOT_FOUND');
    const cleanMsg = String(message || '').trim();
    if (!cleanMsg || cleanMsg.length > 2000) {
        throw new AppError('Feedback message between 1 and 2000 characters is required.', 400, 'VALIDATION_ERROR');
    }
    const cleanCat = FEEDBACK_CATEGORIES.has(String(category).toLowerCase()) ? String(category).toLowerCase() : 'other';
    const saved = await dbQuery(
        `INSERT INTO coding_problem_feedback (problem_id, user_id, category, message)
         VALUES ($1, $2, $3, $4)
         RETURNING id, category, message, status, created_at`,
        [probId, userId, cleanCat, cleanMsg]
    );
    return { feedback: saved.rows[0] };
}

export async function listProblemFeedbackAdmin(dbQuery = defaultQuery) {
    const res = await dbQuery(
        `SELECT f.id, cp.slug, cp.title, f.category, f.message, f.status, f.created_at
         FROM coding_problem_feedback f
         INNER JOIN coding_problems cp ON cp.id = f.problem_id
         ORDER BY f.created_at DESC
         LIMIT 100`
    ).catch(() => ({ rows: [] }));
    return res.rows;
}

export async function getCodingDraft({ userId, slug, language }, dbQuery = defaultQuery) {
    const res = await dbQuery(
        `SELECT cd.code, cd.language, cd.updated_at
         FROM coding_drafts cd
         INNER JOIN coding_problems cp ON cp.id = cd.problem_id
         WHERE cd.user_id = $1 AND cp.slug = $2 AND cd.language = $3
         LIMIT 1`,
        [userId, slug, language]
    ).catch(() => ({ rows: [] }));
    return res.rows[0] || null;
}

export async function saveCodingDraft({ userId, slug, language, code }, dbQuery = defaultQuery) {
    const probRes = await dbQuery(`SELECT id FROM coding_problems WHERE slug = $1 LIMIT 1`, [slug]);
    const probId = probRes.rows?.[0]?.id;
    if (!probId) throw new AppError('Coding problem not found.', 404, 'NOT_FOUND');
    const saved = await dbQuery(
        `INSERT INTO coding_drafts (user_id, problem_id, language, code, updated_at)
         VALUES ($1, $2, $3, $4, NOW())
         ON CONFLICT (user_id, problem_id, language) DO UPDATE
           SET code = EXCLUDED.code, updated_at = NOW()
         RETURNING language, code, updated_at`,
        [userId, probId, language, String(code || '')]
    );
    return saved.rows[0];
}

export async function toggleSubmissionShare(submissionId, userId, dbQuery = defaultQuery) {
    const existing = await dbQuery(
        `SELECT id, status, COALESCE(is_shared, FALSE) AS is_shared
         FROM coding_submissions
         WHERE id = $1 AND user_id = $2
         LIMIT 1`,
        [submissionId, userId]
    );
    const sub = existing.rows[0];
    if (!sub) throw new AppError('Coding submission not found.', 404, 'NOT_FOUND');
    if (sub.status !== 'accepted') {
        throw new AppError('Only accepted submissions can be shared publicly.', 400, 'VALIDATION_ERROR');
    }
    const updated = await dbQuery(
        `UPDATE coding_submissions SET is_shared = NOT COALESCE(is_shared, FALSE) WHERE id = $1 RETURNING id, is_shared`,
        [submissionId]
    );
    return updated.rows[0];
}

export async function listPublicSubmissions({ slug = null, language = null } = {}, dbQuery = defaultQuery) {
    const params = [];
    const where = [`cs.status = 'accepted'`, `COALESCE(cs.is_shared, FALSE) = TRUE`];
    if (slug) {
        params.push(String(slug).trim());
        where.push(`cp.slug = $${params.length}`);
    }
    if (language && language !== 'all') {
        params.push(String(language).toLowerCase());
        where.push(`cs.language = $${params.length}`);
    }
    const res = await dbQuery(
        `SELECT cs.id, cp.slug, cp.title, cs.language, cs.runtime_version,
                cs.status, cs.verdict, cs.passed_count, cs.total_count,
                cs.runtime_ms, cs.memory_kb, COALESCE(cs.memory_measured, cs.memory_kb > 0) AS memory_measured,
                cs.code, cs.created_at,
                SPLIT_PART(u.name, ' ', 1) AS author_alias
         FROM coding_submissions cs
         INNER JOIN coding_problems cp ON cp.id = cs.problem_id
         INNER JOIN users u ON u.id = cs.user_id
         WHERE ${where.join(' AND ')}
         ORDER BY cs.created_at DESC
         LIMIT 40`,
        params
    ).catch(async () => dbQuery(
        `SELECT cs.id, cp.slug, cp.title, cs.language, cs.runtime_version,
                cs.status, cs.verdict, cs.passed_count, cs.total_count,
                cs.runtime_ms, cs.memory_kb, cs.code, cs.created_at,
                SPLIT_PART(u.name, ' ', 1) AS author_alias
         FROM coding_submissions cs
         INNER JOIN coding_problems cp ON cp.id = cs.problem_id
         INNER JOIN users u ON u.id = cs.user_id
         WHERE ${where.join(' AND ')}
         ORDER BY cs.created_at DESC
         LIMIT 40`,
        params
    )).catch(() => ({ rows: [] }));
    return res.rows.map((r) => {
        const measured = 'memory_measured' in r ? Boolean(r.memory_measured) : Number(r.memory_kb || 0) > 0;
        return {
            ...r,
            memory_measured: measured,
            memory_kb: measured && Number(r.memory_kb || 0) > 0 ? Number(r.memory_kb) : null
        };
    });
}

export async function getCodingLeaderboard(dbQuery = defaultQuery) {
    const res = await dbQuery(
        `WITH best_per_problem AS (
             SELECT user_id, problem_id, MAX(points_earned)::int AS best_points
             FROM coding_submissions
             GROUP BY user_id, problem_id
         ),
         user_points AS (
             SELECT user_id, COALESCE(SUM(best_points), 0)::int AS total_points
             FROM best_per_problem
             GROUP BY user_id
         )
         SELECT u.id AS user_id,
                u.name,
                COUNT(DISTINCT CASE WHEN cs.status = 'accepted' THEN cs.problem_id END)::int AS solved_count,
                COUNT(cs.id)::int AS total_submissions,
                COALESCE(up.total_points, 0)::int AS total_points,
                COALESCE(ROUND(AVG(NULLIF(cs.runtime_ms, 0)))::int, 0) AS avg_runtime_ms
         FROM users u
         INNER JOIN coding_submissions cs ON cs.user_id = u.id
         LEFT JOIN user_points up ON up.user_id = u.id
         WHERE u.role = 'student'
         GROUP BY u.id, u.name, up.total_points
         ORDER BY total_points DESC, solved_count DESC, avg_runtime_ms ASC
         LIMIT 25`
    ).catch(() => ({ rows: [] }));
    return res.rows;
}
