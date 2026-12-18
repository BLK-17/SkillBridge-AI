# SkillBridge AI — Shared Architecture, API & UI Contracts

## 1. Authentication & Security Invariants (Non-Negotiable)
- All private API routes MUST require `authenticateToken` and `requireRole(...)`.
- Public routes strictly limited to: `/api/health`, `/api/ready`, `/api/auth/login`, `/api/auth/register`, `/api/auth/logout`, and `GET /api/certificates/verify/:code` (returns only sanitized public verification proof, never private emails/PII).
- `/api/auth/register` MUST remain restricted to `student | college | industry`. `admin` role accounts are created only via administrative/CLI bootstrap or SQL seeding, never public self-signup.
- Preserve existing `errorHandler`, `requestId`, `rateLimiter`, `helmet`, `cors`, and `pg` SSL verification rules.
- Never log or serialize API keys, JWT secrets, or DB credentials.

## 2. Database Migration Conventions
- Migrations live in `apps/api/src/sql/<NNN>_<name>.sql` and are numbered strictly sequentially (`020`–`028`).
- Every migration MUST be idempotent (`CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`, `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, `ON CONFLICT DO NOTHING`).
- Migrations MUST NOT seed demo/fake users (`006_demo_users.sql` remains separate and skipped in `NODE_ENV=production`).
- Agents write their assigned `.sql` file; **only Integration Agent** updates `SQL_FILES` in `apps/api/src/initDb.js` during integration.

## 3. Shared Backend Service Contracts
- **AI Engine (`apps/api/src/services/ai/provider.js`)**:
  - Preserve existing `generateAI({ system, user, temperature, maxTokens, jsonMode })`, `probeProvider`, `classifyAiError`, `getProviderRotationOrder`, `getProviderHealthSnapshot`, `resetProviderHealth`, `fetchWithTimeout`.
  - Add `routeModelForTask(taskType)` (`apps/api/src/services/ai/modelRouter.js`), `streamAI(options, onChunk)` (`apps/api/src/services/ai/streamClient.js`), `buildManagedContext(messages, context, budget)` (`contextManager.js`), `evaluateAiResponse(response, expected)` (`qualityEvaluator.js`), `recordAiUsage(entry)` / `getAiUsageSummary()` (`telemetry.js`).
- **Database & Performance (`apps/api/src/services/db.js`, `txHelper.js`, `cacheService.js`, `pagination.js`, `jobQueue.js`)**:
  - Preserve `pool`, `query`, `withDatabaseClient`, `getClient`, `closeDatabase`, `getDbConfig`.
  - Export `withTransaction(fn, opts)`, `getPoolStats()`, `parsePagination(query)` (`{ page, limit, offset }`), `formatPaginated(rows, total, { page, limit })`.
- **Reporting (`apps/api/src/services/reporting/`)**:
  - `buildPdfReport({ title, subtitle, metadata, sections }) => Buffer` (valid `%PDF-1.4` binary)
  - `buildCsvBuffer(columns, rows) => Buffer` (UTF-8 BOM + formula-injection escaped)
  - `buildXlsxBuffer(sheetName, columns, rows) => Buffer` (valid OOXML `.xlsx` ZIP binary)

## 4. Shared Frontend UI Design Contracts
- **Palette & Fonts**: Preserve warm paper light theme (`--sb-paper: #f5f6f3`, `--sb-ink: #16232e`, `--sb-teal: #2f6f62`, `--sb-coral: #e2643c`, `--sb-amber: #c7861a`, `--font-sans`, `--font-display`, `--font-mono`).
- **Glassmorphism Tokens**: `--sb-glass-bg: rgba(255, 255, 255, 0.78)`, `--sb-glass-blur: blur(14px)`, `--sb-glass-border: rgba(220, 230, 226, 0.85)`.
- **Reusable Exports (`UI.jsx` & `DesignSystem.jsx`)**:
  - Keep `Card`, `Header`, `Bar`, `Stat`, `QuickAction`, `Badge` intact.
  - Export `Tabs`, `Modal`, `EmptyState`, `SkeletonBlock`, `DataTable`, `MetricGrid`, `ToastBanner`, `FormField`, `ActionButton`.
- **API Client (`apps/web/src/lib/api.js`)**:
  - Use `api(path, options)` / `cachedFetch(path, options)` for all JSON endpoints.
  - For binary file downloads (`pdf | csv | xlsx`), use `downloadWithAuth(path, filename)` (`apps/web/src/lib/exportClient.js`).
- **Localization (`apps/web/src/i18n/I18nProvider.jsx`)**:
  - Supported locales: `en` (`en-IN`), `te` (`te-IN`), `hi` (`hi-IN`), `mr` (`mr-IN`).
  - `useI18n()` returns `{ locale, setLocale, t(key, fallback), formatDate(d), formatNumber(n), formatCurrency(n) }`.

## 5. Mounted API Route Prefixes (For Integration Agent)
- `/api/ai/engine` & `/api/ai/stream` -> `routes/aiEngine.js` (Agent 01)
- `/api/reports` -> `routes/reports.js` (Agent 12)
- `/api/students/me/career` -> `routes/studentCareer.js` (Agent 03)
- `/api/resumes` -> `routes/resume.js` (Agent 04)
- `/api/interview-analytics` -> `routes/interviewAnalytics.js` (Agent 05)
- `/api/coding` -> `routes/coding.js` (Agent 06)
- `/api/jobs` -> `routes/jobs.js` (Agent 07)
- `/api/github` -> `routes/github.js` (Agent 07)
- `/api/college/drives` -> `routes/collegeDrives.js` (Agent 08)
- `/api/workforce` -> `routes/workforce.js` (Agent 08)
- `/api/certificates` -> `routes/certificates.js` (Agent 09)
- `/api/gamification` -> `routes/gamification.js` (Agent 09)
- `/api/admin` -> `routes/admin.js` (Agent 10)
- `/api/notifications` -> `routes/notifications.js` (Agent 10)
- `/api/support` -> `routes/support.js` (Agent 10)

## 6. Code Quality & Lint Constraints
- ESLint runs with `--max-warnings 0` on `apps/web` (`no-unused-vars` with `_` prefix ignore, `react-hooks/rules-of-hooks`, `react-hooks/exhaustive-deps`, `react-refresh/only-export-components`).
- API syntax check runs `node --check` on all `.js`/`.mjs` files under `apps/api/src`.
- Every agent MUST pass `node --check` / ESLint / its unit tests inside its own worktree before committing.
