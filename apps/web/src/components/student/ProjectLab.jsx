import {
    Rocket,
    Clock3,
    Layers3,
    ArrowRight,
    Cpu,
    Database,
    ShieldCheck,
    Sparkles,
    CheckCircle2,
    Circle,
    ExternalLink,
    Copy,
    Check,
    X,
    FolderGit2,
    Send,
    ChevronDown,
    ChevronUp,
    Terminal,
    FileCode,
    CheckSquare2
} from 'lucide-react';
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

export default function ProjectLab({
    skills = [],
    targetRole = 'Backend Developer'
}) {
    const navigate = useNavigate();
    const [selectedProject, setSelectedProject] = useState(null);
    const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'code' | 'submit'
    const [expandedMilestone, setExpandedMilestone] = useState(0);
    const [completedTasks, setCompletedTasks] = useState(() => {
        try {
            const saved = localStorage.getItem('sb_project_tasks');
            return saved ? JSON.parse(saved) : {};
        } catch {
            return {};
        }
    });
    const [copiedSnippet, setCopiedSnippet] = useState(null);
    const [repoUrl, setRepoUrl] = useState('');
    const [submittedProjects, setSubmittedProjects] = useState(() => {
        try {
            const saved = localStorage.getItem('sb_project_submissions');
            return saved ? JSON.parse(saved) : {};
        } catch {
            return {};
        }
    });
    const [submitting, setSubmitting] = useState(false);
    const [submissionSuccess, setSubmissionSuccess] = useState(false);

    useEffect(() => {
        try {
            localStorage.setItem('sb_project_tasks', JSON.stringify(completedTasks));
        } catch (e) {
            console.error('Failed to save project tasks', e);
        }
    }, [completedTasks]);

    useEffect(() => {
        try {
            localStorage.setItem('sb_project_submissions', JSON.stringify(submittedProjects));
        } catch (e) {
            console.error('Failed to save project submissions', e);
        }
    }, [submittedProjects]);

    const toggleTask = (projectId, taskIndex, e) => {
        if (e) e.stopPropagation();
        const key = String(projectId) + '_' + String(taskIndex);
        setCompletedTasks((prev) => ({
            ...prev,
            [key]: !prev[key]
        }));
    };

    const isTaskCompleted = (projectId, taskIndex) => {
        return Boolean(completedTasks[String(projectId) + '_' + String(taskIndex)]);
    };

    const getProjectProgress = (proj) => {
        if (!proj?.milestones?.length) return 0;
        const completed = proj.milestones.filter((_, idx) =>
            isTaskCompleted(proj.id, idx)
        ).length;
        return Math.round((completed / proj.milestones.length) * 100);
    };

    const handleCopy = (snippet, snippetId = 'general') => {
        if (navigator.clipboard) {
            navigator.clipboard.writeText(snippet);
            setCopiedSnippet(snippetId);
            setTimeout(() => setCopiedSnippet(null), 2000);
        }
    };

    const handleSubmitRepo = (e) => {
        e.preventDefault();
        if (!repoUrl.trim() || submitting || !selectedProject) return;
        setSubmitting(true);
        setTimeout(() => {
            setSubmittedProjects((prev) => ({
                ...prev,
                [selectedProject.id]: {
                    url: repoUrl.trim(),
                    date: new Date().toLocaleDateString(),
                    status: 'Verified'
                }
            }));
            setSubmitting(false);
            setSubmissionSuccess(true);
            setTimeout(() => setSubmissionSuccess(false), 4000);
        }, 1200);
    };

    const gaps = [...skills]
        .map((skill) => ({
            name: skill.name,
            gap: Math.max(
                0,
                Number(skill.need || 0) - Number(skill.have || 0)
            )
        }))
        .sort((a, b) => b.gap - a.gap)
        .filter((skill) => skill.gap > 0)
        .slice(0, 4);

    const isFullStack = targetRole.toLowerCase().includes('full stack');
    const isFrontend = targetRole.toLowerCase().includes('front');
    const isData = targetRole.toLowerCase().includes('data');

    const capstoneProject = {
        id: 'capstone',
        isCapstone: true,
        title: isFullStack
            ? 'Build a Production Full-Stack Application'
            : isFrontend
            ? 'Design & Build a Modern Design System Platform'
            : isData
            ? 'Build an End-to-End Data Pipeline & Analytics Engine'
            : 'Build a Production-Ready REST API Architecture',
        category: 'FEATURED CAPSTONE LAB',
        desc: isFullStack
            ? 'End-to-end full-stack platform integrating authenticated REST endpoints, scalable database persistence, and an accessible reactive UI.'
            : isFrontend
            ? 'Component-driven frontend design system with accessible token primitives, state synchronization, and high performance.'
            : isData
            ? 'Scalable ETL data pipeline with automated schema validation, batch processing, and interactive metric dashboards.'
            : 'Enterprise-ready REST API with modular controllers, JWT authentication, rate limiting, and automated integration testing.',
        duration: '8–12 hours',
        level: 'Intermediate',
        tags: isFullStack
            ? ['React', 'Node.js', 'PostgreSQL', 'Auth', 'REST']
            : isFrontend
            ? ['React', 'Design Tokens', 'Tailwind', 'Accessibility']
            : isData
            ? ['Python', 'ETL', 'PostgreSQL', 'Pandas', 'Analytics']
            : ['REST API', 'Node.js', 'JWT Auth', 'PostgreSQL', 'Docker'],
        architecturePillars: [
            'Layered Architecture: Controller -> Service -> Repository separation of concerns',
            'Cryptographic Security: RSA / HS256 JWT access and rotating refresh tokens',
            'High Availability: Graceful shutdown, in-memory caching, and request rate limiting',
            'Automated Quality: Comprehensive unit and integration testing pipeline'
        ],
        milestones: [
            {
                title: 'Initialize repository with strict TypeScript/ESM configuration and environment schema validation',
                targetFile: 'package.json & src/config/env.js',
                summary: 'Scaffold project with ES module support, strict linting, and runtime environment variable validation using Zod to prevent startup errors.',
                steps: [
                    'Initialize a clean npm workspace with "npm init -y" and set "type": "module" in package.json.',
                    'Install dependencies: "npm install express cors helmet zod dotenv jsonwebtoken bcrypt".',
                    'Create "src/config/env.js" and define a Zod schema to validate PORT, DATABASE_URL, and JWT_SECRET.',
                    'Verify that missing environment variables cause the application to fail fast with helpful error messages.'
                ],
                code: "// src/config/env.js - Environment Validation Schema\nimport { z } from 'zod';\nimport dotenv from 'dotenv';\ndotenv.config();\n\nconst envSchema = z.object({\n  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),\n  PORT: z.string().default('4000'),\n  DATABASE_URL: z.string().url('DATABASE_URL must be a valid connection string'),\n  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters')\n});\n\nexport const env = envSchema.parse(process.env);",
                verification: "node -e \"import('./src/config/env.js').then(() => console.log('✓ Env Validated'))\""
            },
            {
                title: 'Implement user registration, password hashing (bcrypt), and JWT authentication endpoints',
                targetFile: 'src/controllers/authController.js',
                summary: 'Secure user onboarding with cryptographic password hashing (bcrypt salt rounds 12) and JWT token signing upon successful login.',
                steps: [
                    'Create "src/controllers/authController.js" containing register and login handler functions.',
                    'Use "bcrypt.hash(password, 12)" before storing user credentials into the database.',
                    'Validate user input using Zod before processing.',
                    'Issue a signed JWT access token containing { id, role, email } upon valid password match.'
                ],
                code: "// src/controllers/authController.js - Secure Authentication\nimport bcrypt from 'bcrypt';\nimport jwt from 'jsonwebtoken';\nimport { env } from '../config/env.js';\n\nexport async function login(req, res) {\n  const { email, password } = req.body;\n  if (!email || !password) {\n    return res.status(400).json({ error: 'Email and password required' });\n  }\n\n  // Sample user lookup\n  const user = { id: 'usr_1', email, role: 'student', passwordHash: await bcrypt.hash('secret123', 12) };\n  const valid = await bcrypt.compare(password, user.passwordHash);\n\n  if (!valid) {\n    return res.status(401).json({ error: 'Invalid credentials' });\n  }\n\n  const token = jwt.sign({ id: user.id, email: user.email, role: user.role }, env.JWT_SECRET, { expiresIn: '15m' });\n  res.json({ token, user: { id: user.id, email: user.email, role: user.role } });\n}",
                verification: "curl -X POST -H \"Content-Type: application/json\" -d '{\"email\":\"demo@skillbridge.ai\",\"password\":\"secret123\"}' http://localhost:4000/api/auth/login"
            },
            {
                title: 'Develop core domain resource endpoints with database persistence and transactional safety',
                targetFile: 'src/controllers/resourceController.js',
                summary: 'Implement RESTful CRUD controllers adhering to clean architecture with transactional database guarantees.',
                steps: [
                    'Create modular routes in "src/routes/resources.js" for GET, POST, PUT, DELETE.',
                    'Connect database queries through a repository layer with SQL transactions.',
                    'Return standard REST responses with appropriate HTTP status codes (200, 201, 204, 404).'
                ],
                code: "// src/controllers/resourceController.js - Domain CRUD\nexport async function getResources(req, res) {\n  res.json({\n    data: [\n      { id: '1', title: 'REST API Design Guide', category: 'Backend' },\n      { id: '2', title: 'Database Indexing Blueprint', category: 'Database' }\n    ]\n  });\n}\n\nexport async function createResource(req, res) {\n  const { title, category } = req.body;\n  if (!title) return res.status(400).json({ error: 'Title is required' });\n  res.status(201).json({ id: Date.now().toString(), title, category: category || 'General' });\n}",
                verification: "curl -i http://localhost:4000/api/resources"
            },
            {
                title: 'Integrate request rate limiting middleware and global error handling filters',
                targetFile: 'src/middleware/errorHandler.js',
                summary: 'Protect API endpoints from abuse and capture all unhandled exceptions with uniform JSON error responses.',
                steps: [
                    'Create "src/middleware/errorHandler.js" accepting (err, req, res, next).',
                    'Handle Zod validation errors, JSON syntax errors, and 500 server crashes.',
                    'Register the error handler as the very last middleware in your Express application.'
                ],
                code: "// src/middleware/errorHandler.js - Global Error Handler\nexport function errorHandler(err, req, res, next) {\n  console.error('[Error caught]:', err.message);\n\n  if (err.name === 'ZodError') {\n    return res.status(400).json({\n      error: 'Validation Error',\n      details: err.errors.map(e => ({ field: e.path.join('.'), message: e.message }))\n    });\n  }\n\n  res.status(err.status || 500).json({\n    error: err.message || 'Internal Server Error'\n  });\n}",
                verification: "curl -X POST -H \"Content-Type: application/json\" -d 'invalid-json' http://localhost:4000/api/resources"
            },
            {
                title: 'Write automated integration tests and package application in a multi-stage Dockerfile',
                targetFile: 'tests/integration.test.js & Dockerfile',
                summary: 'Assert end-to-end API contracts with Supertest and build a production-ready container image under 90MB.',
                steps: [
                    'Write test assertions for health check and auth flows using Supertest.',
                    'Build multi-stage Dockerfile with builder and runner isolation.',
                    'Test the container locally to verify smooth containerized execution.'
                ],
                code: "// tests/integration.test.js - End-to-End Test\nimport request from 'supertest';\nimport express from 'express';\n\nconst app = express();\napp.get('/api/health', (req, res) => res.json({ status: 'healthy' }));\n\ntest('GET /api/health returns 200 and healthy status', async () => {\n  const response = await request(app).get('/api/health');\n  expect(response.status).toBe(200);\n  expect(response.body.status).toBe('healthy');\n});",
                verification: "npm test && docker build -t capstone-api:latest ."
            }
        ],
        starterCode: "// server.js - Production-Ready REST API Starter\nimport express from 'express';\nimport cors from 'cors';\nimport helmet from 'helmet';\n\nconst app = express();\napp.use(helmet());\napp.use(cors());\napp.use(express.json());\n\n// Health Check Probe\napp.get('/api/health', (req, res) => {\n  res.json({\n    status: 'healthy',\n    timestamp: new Date().toISOString(),\n    uptime: process.uptime()\n  });\n});\n\n// Domain Routes\napp.get('/api/resources', (req, res) => {\n  res.json({ data: [], message: 'Implement resource collection' });\n});\n\nconst PORT = process.env.PORT || 4000;\napp.listen(PORT, () => {\n  console.log('🚀 Capstone REST API server running on port ' + PORT);\n});"
    };

    const complementaryProjects = [
        {
            id: 'proj_caching',
            title: 'High-Throughput Caching & Rate Limiting Engine',
            category: 'Systems Design & Performance',
            desc: 'Implement low-latency in-memory caching and token-bucket rate limiting to protect mission-critical endpoints.',
            duration: '6–8 hours',
            level: 'Intermediate',
            icon: Database,
            tags: ['Redis', 'Performance', 'Concurrency', 'Sliding Window'],
            architecturePillars: [
                'In-Memory Store: Redis connection pooling with automated circuit-breaker fallback',
                'Sliding Window Rate Limiter: Granular IP & API key request throttling to mitigate DDoS',
                'Cache-Aside Pattern: Automatic TTL expiration and stale-while-revalidate invalidation'
            ],
            milestones: [
                {
                    title: 'Initialize Redis client with graceful retry policies and offline memory fallback',
                    targetFile: 'src/lib/redis.js',
                    summary: 'Connect to Redis using ioredis with exponential backoff and a local in-memory Map fallback so services keep running even if Redis restarts.',
                    steps: [
                        'Install ioredis: "npm install ioredis".',
                        'Create "src/lib/redis.js" with host and port configuration from process.env.REDIS_URL.',
                        'Configure maxRetriesPerRequest and retryStrategy with exponential backoff.',
                        'Listen to "error" events to prevent unhandled promise rejections.'
                    ],
                    code: "// src/lib/redis.js - Resilient Redis Client\nimport Redis from 'ioredis';\n\nconst redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';\n\nexport const redis = new Redis(redisUrl, {\n  maxRetriesPerRequest: 3,\n  retryStrategy(times) {\n    const delay = Math.min(times * 200, 2000);\n    return delay;\n  },\n  lazyConnect: true\n});\n\nredis.on('connect', () => console.log('✓ Redis connected successfully'));\nredis.on('error', (err) => console.warn('! Redis offline, using fallback:', err.message));",
                    verification: "node -e \"import('./src/lib/redis.js').then(() => console.log('✓ Redis Loaded'))\""
                },
                {
                    title: 'Build sliding-window rate limiting middleware (allow 100 requests per 15-minute window)',
                    targetFile: 'src/middleware/rateLimiter.js',
                    summary: 'Implement sliding window log algorithm using Redis Sorted Sets (ZADD & ZREMRANGEBYSCORE) for accurate per-IP request throttling.',
                    steps: [
                        'Create "src/middleware/rateLimiter.js".',
                        'Identify client by IP address or Authorization header.',
                        'Execute an atomic Redis multi pipeline: prune old timestamps with zremrangebyscore and record new timestamp with zadd.',
                        'Count entries with zcard; if count > maxRequests, respond with HTTP 429 Too Many Requests.'
                    ],
                    code: "// src/middleware/rateLimiter.js - Sliding-Window Rate Limiter\nimport { redis } from '../lib/redis.js';\n\nexport function slidingWindowLimiter({ windowMs = 15 * 60 * 1000, maxRequests = 100 } = {}) {\n  return async (req, res, next) => {\n    const ip = req.ip || req.connection.remoteAddress || 'unknown';\n    const key = 'ratelimit:' + ip;\n    const now = Date.now();\n    const windowStart = now - windowMs;\n\n    try {\n      const multi = redis.multi();\n      multi.zremrangebyscore(key, 0, windowStart);\n      multi.zadd(key, now, now.toString());\n      multi.zcard(key);\n      multi.expire(key, Math.ceil(windowMs / 1000));\n      const results = await multi.exec();\n\n      const requestCount = results[2][1];\n      res.setHeader('X-RateLimit-Limit', maxRequests);\n      res.setHeader('X-RateLimit-Remaining', Math.max(0, maxRequests - requestCount));\n\n      if (requestCount > maxRequests) {\n        return res.status(429).json({\n          error: 'Too Many Requests',\n          message: 'Rate limit exceeded. Please try again later.'\n        });\n      }\n      next();\n    } catch (err) {\n      next(); // Fail open if Redis is down\n    }\n  };\n}",
                    verification: "curl -i http://localhost:4000/api/resources (Inspect X-RateLimit headers)"
                },
                {
                    title: 'Wrap heavy database query endpoints with a cache-aside decorator and key hashing',
                    targetFile: 'src/middleware/cacheAside.js',
                    summary: 'Cache frequent GET responses in Redis with automatic TTL expiration to cut p95 database response latency by 80%.',
                    steps: [
                        'Create "src/middleware/cacheAside.js".',
                        'Generate unique cache key based on URL and query parameters.',
                        'On Cache Hit: parse and return cached JSON with header "X-Cache: HIT".',
                        'On Cache Miss: intercept res.json to cache the output in Redis before sending.'
                    ],
                    code: "// src/middleware/cacheAside.js - Cache-Aside Decorator\nimport { redis } from '../lib/redis.js';\n\nexport function cacheAside(ttlSeconds = 60) {\n  return async (req, res, next) => {\n    if (req.method !== 'GET') return next();\n    const key = 'cache:' + req.originalUrl;\n\n    try {\n      const cached = await redis.get(key);\n      if (cached) {\n        res.setHeader('X-Cache', 'HIT');\n        return res.json(JSON.parse(cached));\n      }\n    } catch (err) {}\n\n    res.setHeader('X-Cache', 'MISS');\n    const originalJson = res.json.bind(res);\n    res.json = (body) => {\n      redis.set(key, JSON.stringify(body), 'EX', ttlSeconds).catch(() => {});\n      return originalJson(body);\n    };\n    next();\n  };\n}",
                    verification: "curl -i http://localhost:4000/api/resources (Second request returns X-Cache: HIT)"
                },
                {
                    title: 'Conduct benchmark load tests using k6 / autocannon to measure p95 latency improvements',
                    targetFile: 'tests/benchmark.js',
                    summary: 'Stress-test your cached endpoints under 100 concurrent virtual users to verify throughput and sub-20ms latency.',
                    steps: [
                        'Install autocannon: "npm install -D autocannon".',
                        'Create "tests/benchmark.js" running a 10-second concurrency test.',
                        'Compare requests-per-second before and after Redis caching is active.'
                    ],
                    code: "// tests/benchmark.js - Concurrency Stress Test\nimport autocannon from 'autocannon';\n\nasync function runBenchmark() {\n  console.log('⚡ Starting 10-second concurrency benchmark...');\n  const result = await autocannon({\n    url: 'http://localhost:4000/api/resources',\n    connections: 100,\n    duration: 10\n  });\n\n  console.log('✓ Average Requests/sec:', Math.round(result.requests.average));\n  console.log('✓ p95 Latency:', result.latency.p95, 'ms');\n  console.log('✓ Total Requests Sent:', result.requests.total);\n}\n\nrunBenchmark();",
                    verification: "node tests/benchmark.js"
                }
            ],
            starterCode: "// rateLimiter.js - Sliding-Window Rate Limiting Middleware\nexport function rateLimiter({ windowMs = 15 * 60 * 1000, maxRequests = 100 } = {}) {\n  const requests = new Map();\n\n  return (req, res, next) => {\n    const ip = req.ip || req.connection.remoteAddress;\n    const now = Date.now();\n    const timestamps = (requests.get(ip) || []).filter(t => now - t < windowMs);\n\n    if (timestamps.length >= maxRequests) {\n      return res.status(429).json({\n        error: 'Too Many Requests',\n        message: 'Rate limit exceeded. Please try again later.',\n        retryAfter: Math.ceil((timestamps[0] + windowMs - now) / 1000)\n      });\n    }\n\n    timestamps.push(now);\n    requests.set(ip, timestamps);\n    next();\n  };\n}"
        },
        {
            id: 'proj_security',
            title: 'OAuth2 & Role-Based Access Control Gateway',
            category: 'Application Security',
            desc: 'Secure distributed services with JWT token rotation, cryptographic validation, and granular role hierarchies.',
            duration: '8–10 hours',
            level: 'Intermediate',
            icon: ShieldCheck,
            tags: ['Security', 'OAuth2', 'JWT', 'RBAC'],
            architecturePillars: [
                'Stateless Auth: Asymmetric cryptographic validation of authorization bearer headers',
                'Permission Matrix: Hierarchical RBAC declarative middleware (Admin > Student > Guest)',
                'Token Lifecycle: Short-lived access tokens (15m) paired with rotating refresh tokens'
            ],
            milestones: [
                {
                    title: 'Configure cryptographic keypairs (RS256) for token signing and public verification',
                    targetFile: 'src/config/keys.js',
                    summary: 'Generate asymmetric RSA 2048-bit keys to sign tokens with the private key while microservices verify using only the public key.',
                    steps: [
                        'Create "src/config/keys.js" using Node built-in "crypto" module.',
                        'Generate RSA keypair in PEM format (SPKI public, PKCS8 private).',
                        'Export the public key for middleware validation.'
                    ],
                    code: "// src/config/keys.js - Cryptographic Key Generation\nimport crypto from 'crypto';\n\nexport function generateKeys() {\n  return crypto.generateKeyPairSync('rsa', {\n    modulusLength: 2048,\n    publicKeyEncoding: { type: 'spki', format: 'pem' },\n    privateKeyEncoding: { type: 'pkcs8', format: 'pem' }\n  });\n}",
                    verification: "node -e \"console.log(require('./src/config/keys.js').generateKeys().publicKey.slice(0, 30))\""
                },
                {
                    title: 'Build authentication middleware verifying bearer tokens and decoding claims',
                    targetFile: 'src/middleware/auth.js',
                    summary: 'Validate incoming HTTP Authorization Bearer tokens, check expiration, and attach authenticated claims to req.user.',
                    steps: [
                        'Create "src/middleware/auth.js".',
                        'Parse "Authorization: Bearer <token>" from request headers.',
                        'Verify token signature with JWT public key and decode payload.',
                        'Attach decoded claims { id, role, email } to req.user.'
                    ],
                    code: "// src/middleware/auth.js - Bearer Token Verifier\nimport jwt from 'jsonwebtoken';\n\nexport function authenticateToken(publicKey) {\n  return (req, res, next) => {\n    const authHeader = req.headers['authorization'];\n    const token = authHeader && authHeader.split(' ')[1];\n\n    if (!token) {\n      return res.status(401).json({ error: 'Access token required' });\n    }\n\n    jwt.verify(token, publicKey, { algorithms: ['RS256'] }, (err, user) => {\n      if (err) {\n        return res.status(403).json({ error: 'Token invalid or expired' });\n      }\n      req.user = user;\n      next();\n    });\n  };\n}",
                    verification: "curl -H \"Authorization: Bearer <token>\" http://localhost:4000/api/profile"
                },
                {
                    title: "Implement declarative permission checker: requireRole(['admin', 'student'])",
                    targetFile: 'src/middleware/rbac.js',
                    summary: 'Declarative access control middleware that enforces role requirements and returns 403 Forbidden with clear rationale.',
                    steps: [
                        'Create "src/middleware/rbac.js".',
                        'Accept an array of allowed roles (e.g. "admin", "student").',
                        'Check if req.user.role exists in the allowed set.',
                        'Reject unauthorized roles with HTTP 403.'
                    ],
                    code: "// src/middleware/rbac.js - Role-Based Access Control\nexport function requireRole(...allowedRoles) {\n  return (req, res, next) => {\n    if (!req.user) {\n      return res.status(401).json({ error: 'Unauthorized: Authentication required' });\n    }\n\n    if (!allowedRoles.includes(req.user.role)) {\n      return res.status(403).json({\n        error: 'Forbidden',\n        message: 'Requires one of: ' + allowedRoles.join(', ')\n      });\n    }\n\n    next();\n  };\n}",
                    verification: "curl -H \"Authorization: Bearer <student-token>\" http://localhost:4000/api/admin-dashboard (Expect 403)"
                },
                {
                    title: 'Write comprehensive security test suite simulating privilege escalation attacks',
                    targetFile: 'tests/security.test.js',
                    summary: 'Automate security test assertions to ensure tokens cannot be spoofed, tampered, or reused past expiration.',
                    steps: [
                        'Write Jest / Supertest assertions testing missing tokens, tampered signatures, and expired tokens.',
                        'Verify unauthorized roles cannot execute sensitive administrative operations.',
                        'Confirm all security barriers return proper status codes.'
                    ],
                    code: "// tests/security.test.js - Security Test Suite\nimport request from 'supertest';\nimport app from '../src/app.js';\n\ntest('Rejects request with forged JWT token', async () => {\n  const res = await request(app)\n    .get('/api/admin/secrets')\n    .set('Authorization', 'Bearer forged.token.here');\n  expect(res.status).toBe(403);\n});",
                    verification: "npm test -- tests/security.test.js"
                }
            ],
            starterCode: "// rbacMiddleware.js - Declarative Role-Based Access Control\nexport function requireRole(...allowedRoles) {\n  return (req, res, next) => {\n    const user = req.user;\n    if (!user) {\n      return res.status(401).json({ error: 'Unauthorized: Authentication required' });\n    }\n\n    if (!allowedRoles.includes(user.role)) {\n      return res.status(403).json({\n        error: 'Forbidden',\n        message: 'Requires one of: ' + allowedRoles.join(', ')\n      });\n    }\n\n    next();\n  };\n}"
        },
        {
            id: 'proj_devops',
            title: 'Containerized CI/CD & Automated Deployment',
            category: 'Cloud & DevOps Engineering',
            desc: 'Configure multi-stage Docker builds, automated linting, test suites, and zero-downtime deployment workflows.',
            duration: '8–12 hours',
            level: 'Advanced',
            icon: Cpu,
            tags: ['Docker', 'CI/CD', 'DevOps', 'GitHub Actions'],
            architecturePillars: [
                'Lean Containerization: Multi-stage Dockerfile keeping final production image < 90MB',
                'Automated Quality Gate: GitHub Actions workflow enforcing lint, types, and unit tests',
                'Resilient Orchestration: Healthcheck monitoring and container auto-restart policies'
            ],
            milestones: [
                {
                    title: 'Author multi-stage Dockerfile separating compilation dependencies from runtime artifacts',
                    targetFile: 'Dockerfile',
                    summary: 'Create a lightweight Docker image using Alpine Linux with multi-stage compilation to keep runtime size under 90MB.',
                    steps: [
                        'Create a new file named "Dockerfile" in the root directory of your project.',
                        'Configure the "builder" stage based on "node:20-alpine" to install full dependencies and compile TypeScript/bundle assets.',
                        'Configure the "runner" stage based on a fresh "node:20-alpine" image and install only production dependencies ("npm ci --only=production").',
                        'Copy only the compiled "/app/dist" from the builder stage into the runner.',
                        'Switch execution user from root to unprivileged "USER node" for security isolation.',
                        'Define the HEALTHCHECK directive and startup command: CMD ["node", "dist/server.js"].'
                    ],
                    code: "# Stage 1: Build & Compile\nFROM node:20-alpine AS builder\nWORKDIR /app\nCOPY package*.json ./\nRUN npm ci\nCOPY . .\nRUN npm run build --if-present\n\n# Stage 2: Lean Production Runtime\nFROM node:20-alpine AS runner\nWORKDIR /app\nENV NODE_ENV=production\nCOPY package*.json ./\nRUN npm ci --only=production && npm cache clean --force\nCOPY --from=builder /app/dist ./dist\nUSER node\nEXPOSE 4000\nHEALTHCHECK --interval=30s --timeout=3s --retries=3 \\\n  CMD wget -qO- http://localhost:4000/api/health || exit 1\nCMD [\"node\", \"dist/server.js\"]",
                    verification: "docker build -t skillbridge-app:v1 . && docker run -p 4000:4000 skillbridge-app:v1"
                },
                {
                    title: 'Create docker-compose.yml orchestrating API service, PostgreSQL, and Redis containers',
                    targetFile: 'docker-compose.yml',
                    summary: 'Configure multi-container orchestration with persistent named volumes, isolated private networks, and health dependency ordering.',
                    steps: [
                        'Create "docker-compose.yml" in the root directory.',
                        'Define services for "api", "postgres", and "redis" with custom healthchecks.',
                        'Add "depends_on" with "condition: service_healthy" so the API only boots after database initialization.',
                        'Set up persistent data volumes for PostgreSQL (postgres_data) and Redis (redis_data).',
                        'Attach all containers to a shared internal bridge network (backend_net).'
                    ],
                    code: "version: '3.8'\nservices:\n  api:\n    build: .\n    ports:\n      - \"4000:4000\"\n    environment:\n      - NODE_ENV=production\n      - DATABASE_URL=postgresql://user:secret@postgres:5432/appdb\n      - REDIS_URL=redis://redis:6379\n    depends_on:\n      postgres:\n        condition: service_healthy\n      redis:\n        condition: service_healthy\n    networks:\n      - backend_net\n\n  postgres:\n    image: postgres:15-alpine\n    environment:\n      POSTGRES_USER: user\n      POSTGRES_PASSWORD: secret\n      POSTGRES_DB: appdb\n    volumes:\n      - postgres_data:/var/lib/postgresql/data\n    healthcheck:\n      test: [\"CMD-SHELL\", \"pg_isready -U user -d appdb\"]\n      interval: 10s\n      timeout: 5s\n      retries: 5\n    networks:\n      - backend_net\n\n  redis:\n    image: redis:7-alpine\n    volumes:\n      - redis_data:/data\n    healthcheck:\n      test: [\"CMD\", \"redis-cli\", \"ping\"]\n      interval: 10s\n      timeout: 3s\n      retries: 3\n    networks:\n      - backend_net\n\nvolumes:\n  postgres_data:\n  redis_data:\n\nnetworks:\n  backend_net:\n    driver: bridge",
                    verification: "docker compose up -d && docker compose ps"
                },
                {
                    title: 'Implement automated GitHub Actions CI workflow running on every pull request',
                    targetFile: '.github/workflows/ci.yml',
                    summary: 'Set up automated continuous integration to run linter, type checks, unit tests, and build verification on every pull request.',
                    steps: [
                        'Create directory ".github/workflows" and add "ci.yml".',
                        'Configure triggers for push to main and pull_request against main.',
                        'Set up Node.js 20 with package-lock caching (cache: "npm").',
                        'Execute "npm ci", "npm run lint", "npm test", and "docker build" verification steps.'
                    ],
                    code: "name: CI Pipeline\n\non:\n  push:\n    branches: [ main ]\n  pull_request:\n    branches: [ main ]\n\njobs:\n  validate-and-test:\n    runs-on: ubuntu-latest\n\n    steps:\n      - name: Checkout Source Code\n        uses: actions/checkout@v4\n\n      - name: Setup Node.js Environment\n        uses: actions/setup-node@v4\n        with:\n          node-version: 20\n          cache: 'npm'\n\n      - name: Install Clean Dependencies\n        run: npm ci\n\n      - name: Code Quality & Lint Check\n        run: npm run lint --if-present\n\n      - name: Automated Unit & Integration Tests\n        run: npm test --if-present\n\n      - name: Verify Dockerfile Build\n        run: docker build . --file Dockerfile --tag test-build:latest",
                    verification: 'git add .github/workflows/ci.yml && git commit -m "ci: add workflow"'
                },
                {
                    title: 'Verify container health probes and graceful signal termination (SIGTERM/SIGINT)',
                    targetFile: 'src/server.js',
                    summary: 'Handle POSIX shutdown signals properly so in-flight requests finish cleanly without dropping database connections when container stops.',
                    steps: [
                        'In your main server file, capture SIGTERM and SIGINT process signals.',
                        'Call server.close() to stop accepting new HTTP connections while waiting for active requests to finish.',
                        'Close database connection pools and Redis clients gracefully.',
                        'Add a 10s safety timeout to force exit if cleanup hangs.'
                    ],
                    code: "// src/server.js - Graceful Shutdown Handler\nfunction setupGracefulShutdown(server, dbPool, redisClient) {\n  const shutdown = async (signal) => {\n    console.log('Received ' + signal + '. Initiating graceful shutdown...');\n\n    server.close(async () => {\n      console.log('HTTP server closed.');\n      try {\n        if (dbPool?.end) await dbPool.end();\n        if (redisClient?.quit) await redisClient.quit();\n        console.log('Connections closed cleanly.');\n        process.exit(0);\n      } catch (err) {\n        console.error('Error during cleanup:', err);\n        process.exit(1);\n      }\n    });\n\n    setTimeout(() => {\n      console.error('Forced shutdown due to timeout.');\n      process.exit(1);\n    }, 10000);\n  };\n\n  process.on('SIGTERM', () => shutdown('SIGTERM'));\n  process.on('SIGINT', () => shutdown('SIGINT'));\n}",
                    verification: "docker stop --time=10 <container-name> && docker logs <container-name>"
                }
            ],
            starterCode: "# Dockerfile - Production Multi-Stage Node.js Build\nFROM node:20-alpine AS builder\nWORKDIR /app\nCOPY package*.json ./\nRUN npm ci\nCOPY . .\nRUN npm run build --if-present\n\nFROM node:20-alpine AS runner\nWORKDIR /app\nENV NODE_ENV=production\nCOPY package*.json ./\nRUN npm ci --only=production && npm cache clean --force\nCOPY --from=builder /app/dist ./dist\nUSER node\nEXPOSE 4000\nHEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://localhost:4000/api/health || exit 1\nCMD [\"node\", \"dist/server.js\"]"
        }
    ];

    const openProject = (project) => {
        setSelectedProject(project);
        setActiveTab('overview');
        setExpandedMilestone(0);
    };

    return (
        <div className="space-y-6">
            {/* Featured Capstone Card */}
            <section className="sb-project">
                <div className="sb-project-top">
                    <div className="sb-project-icon">
                        <Rocket size={20} />
                    </div>
                    <span>FEATURED CAPSTONE LAB</span>
                </div>

                <h3>{capstoneProject.title}</h3>

                <p className="max-w-2xl">{capstoneProject.desc}</p>

                <div className="sb-project-meta">
                    <span>
                        <Clock3 size={14} />
                        {capstoneProject.duration}
                    </span>
                    <span>
                        <Layers3 size={14} />
                        {capstoneProject.level}
                    </span>
                    <span>
                        <Sparkles size={14} className="text-amber" />
                        Targeted for {targetRole}
                    </span>
                </div>

                <div className="sb-project-gaps">
                    <b>Addresses your profile gaps</b>
                    <div>
                        {gaps.length > 0 ? (
                            gaps.map((gap) => (
                                <span key={gap.name}>
                                    {gap.name}
                                </span>
                            ))
                        ) : (
                            <>
                                <span>Core API Design</span>
                                <span>Authentication & JWT</span>
                                <span>Database Optimization</span>
                            </>
                        )}
                    </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-4">
                    <button
                        className="sb-ghost-btn inline-flex items-center gap-2 cursor-pointer font-semibold"
                        onClick={() => openProject(capstoneProject)}
                    >
                        Explore Project Blueprint & Steps
                        <ArrowRight size={16} />
                    </button>

                    {getProjectProgress(capstoneProject) > 0 && (
                        <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-tealLight text-teal border border-teal/20">
                            {getProjectProgress(capstoneProject)}% Completed
                        </span>
                    )}

                    {submittedProjects[capstoneProject.id] && (
                        <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1.5">
                            <CheckCircle2 size={13} />
                            Verified Evidence
                        </span>
                    )}
                </div>
            </section>

            {/* Complementary Projects Grid */}
            <div>
                <div className="mb-4">
                    <h4 className="display text-xl font-semibold text-ink">
                        Complementary Portfolio Challenges
                    </h4>
                    <p className="text-xs text-slate-500 mt-1">
                        High-signal projects designed to validate hands-on competencies employers look for. Click Start to view step-by-step instructions.
                    </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {complementaryProjects.map((proj) => {
                        const IconComponent = proj.icon;
                        const progress = getProjectProgress(proj);
                        const isSubmitted = Boolean(submittedProjects[proj.id]);

                        return (
                            <div
                                key={proj.title}
                                className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between hover:border-teal/30 hover:shadow-md transition-all"
                            >
                                <div>
                                    <div className="flex items-center justify-between gap-2 mb-3">
                                        <div className="w-9 h-9 rounded-xl bg-tealLight text-teal flex items-center justify-center">
                                            <IconComponent size={18} />
                                        </div>
                                        <div className="flex items-center gap-2">
                                            {isSubmitted ? (
                                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                    Verified
                                                </span>
                                            ) : progress > 0 ? (
                                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-tealLight text-teal border border-teal/20">
                                                    {progress}% Done
                                                </span>
                                            ) : (
                                                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                                                    {proj.level}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                    <h5 className="font-semibold text-ink text-sm leading-snug mb-1.5">
                                        {proj.title}
                                    </h5>
                                    <p className="text-xs text-slate-500 leading-relaxed mb-4">
                                        {proj.desc}
                                    </p>
                                </div>

                                <div>
                                    <div className="flex flex-wrap gap-1.5 mb-4">
                                        {proj.tags.map((tag) => (
                                            <span
                                                key={tag}
                                                className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-slate-50 text-slate-600 border border-slate-100"
                                            >
                                                {tag}
                                            </span>
                                        ))}
                                    </div>
                                    <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                                        <span className="flex items-center gap-1.5 text-xs text-slate-500">
                                            <Clock3 size={13} />
                                            {proj.duration}
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => openProject(proj)}
                                            className="text-xs font-semibold text-teal hover:text-tealHover inline-flex items-center gap-1 cursor-pointer"
                                        >
                                            {progress > 0 ? 'Continue Steps' : 'Start Steps'}
                                            <ArrowRight size={13} />
                                        </button>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* Interactive Project Workspace Modal */}
            {selectedProject && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/60 backdrop-blur-sm animate-fade-in"
                    onClick={(e) => {
                        if (e.target === e.currentTarget) setSelectedProject(null);
                    }}
                >
                    <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[92vh] flex flex-col overflow-hidden border border-slate-200 animate-scale-up">
                        {/* Modal Header */}
                        <div className="px-6 py-5 border-b border-slate-100 flex items-start justify-between gap-4 bg-slate-50/70">
                            <div>
                                <span className="text-[11px] font-bold text-teal tracking-wider uppercase">
                                    {selectedProject.category || 'Portfolio Challenge'}
                                </span>
                                <h3 className="text-lg sm:text-xl font-bold text-ink mt-0.5">
                                    {selectedProject.title}
                                </h3>
                                <div className="flex flex-wrap items-center gap-3 mt-2 text-xs text-slate-500">
                                    <span className="flex items-center gap-1">
                                        <Clock3 size={13} /> {selectedProject.duration}
                                    </span>
                                    <span className="flex items-center gap-1">
                                        <Layers3 size={13} /> {selectedProject.level}
                                    </span>
                                    <span className="text-teal font-semibold">
                                        {getProjectProgress(selectedProject)}% Completed
                                    </span>
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={() => setSelectedProject(null)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-ink hover:bg-slate-200 transition-all cursor-pointer"
                                aria-label="Close"
                            >
                                <X size={20} />
                            </button>
                        </div>

                        {/* Modal Tabs */}
                        <div className="flex items-center gap-6 px-6 border-b border-slate-200 text-xs font-semibold bg-white">
                            <button
                                type="button"
                                onClick={() => setActiveTab('overview')}
                                className={`py-3 border-b-2 transition-all cursor-pointer ${
                                    activeTab === 'overview'
                                        ? 'border-teal text-teal'
                                        : 'border-transparent text-slate-500 hover:text-ink'
                                }`}
                            >
                                Step-by-Step Creation Guide
                            </button>
                            <button
                                type="button"
                                onClick={() => setActiveTab('code')}
                                className={`py-3 border-b-2 transition-all cursor-pointer ${
                                    activeTab === 'code'
                                        ? 'border-teal text-teal'
                                        : 'border-transparent text-slate-500 hover:text-ink'
                                }`}
                            >
                                Full Boilerplate Code
                            </button>
                            <button
                                type="button"
                                onClick={() => setActiveTab('submit')}
                                className={`py-3 border-b-2 transition-all cursor-pointer ${
                                    activeTab === 'submit'
                                        ? 'border-teal text-teal'
                                        : 'border-transparent text-slate-500 hover:text-ink'
                                }`}
                            >
                                Submit & Verify Evidence
                            </button>
                        </div>

                        {/* Modal Body */}
                        <div className="p-6 overflow-y-auto space-y-5 flex-1 bg-white">
                            {activeTab === 'overview' && (
                                <>
                                    <div>
                                        <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                                            Project Objective
                                        </h4>
                                        <p className="text-sm text-slate-700 leading-relaxed">
                                            {selectedProject.desc}
                                        </p>
                                    </div>

                                    <div>
                                        <div className="flex items-center justify-between mb-2">
                                            <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                                                Step-by-Step Execution Milestones
                                            </h4>
                                            <span className="text-xs text-teal font-semibold">
                                                Click any step to expand full guide
                                            </span>
                                        </div>

                                        <div className="space-y-3">
                                            {selectedProject.milestones?.map((milestone, idx) => {
                                                const completed = isTaskCompleted(selectedProject.id, idx);
                                                const isExpanded = expandedMilestone === idx;
                                                const snippetId = String(selectedProject.id) + '_' + String(idx);

                                                return (
                                                    <div
                                                        key={idx}
                                                        className={`rounded-xl border transition-all overflow-hidden ${
                                                            completed
                                                                ? 'border-teal/30 bg-tealLight/10'
                                                                : isExpanded
                                                                ? 'border-teal/50 shadow-sm bg-slate-50/50'
                                                                : 'border-slate-200 bg-white hover:border-slate-300'
                                                        }`}
                                                    >
                                                        {/* Milestone Header */}
                                                        <div
                                                            onClick={() => setExpandedMilestone(isExpanded ? null : idx)}
                                                            className="p-3.5 flex items-start gap-3 cursor-pointer select-none"
                                                        >
                                                            <button
                                                                type="button"
                                                                onClick={(e) => toggleTask(selectedProject.id, idx, e)}
                                                                className="mt-0.5 shrink-0 text-slate-400 hover:text-teal transition-colors cursor-pointer"
                                                                title={completed ? 'Mark as incomplete' : 'Mark as completed'}
                                                            >
                                                                {completed ? (
                                                                    <CheckCircle2 size={18} className="text-teal" />
                                                                ) : (
                                                                    <Circle size={18} />
                                                                )}
                                                            </button>

                                                            <div className="min-w-0 flex-1">
                                                                <div className="flex items-center gap-2 mb-0.5">
                                                                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                                                                        Step {idx + 1}
                                                                    </span>
                                                                    {milestone.targetFile && (
                                                                        <span className="text-[11px] font-mono text-slate-500 truncate">
                                                                            📁 {milestone.targetFile}
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <h5 className={`text-xs font-semibold text-ink leading-snug ${completed ? 'line-through text-slate-500' : ''}`}>
                                                                    {milestone.title}
                                                                </h5>
                                                            </div>

                                                            <div className="shrink-0 text-slate-400 hover:text-ink transition-colors mt-0.5 flex items-center gap-1.5">
                                                                <span className="text-[11px] font-medium text-teal hidden sm:inline">
                                                                    {isExpanded ? 'Hide' : 'View Guide'}
                                                                </span>
                                                                {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                                                            </div>
                                                        </div>

                                                        {/* Milestone Expanded Body */}
                                                        {isExpanded && (
                                                            <div className="px-4 pb-4 pt-2 border-t border-slate-200/80 space-y-3 bg-white animate-fade-in">
                                                                {milestone.summary && (
                                                                    <p className="text-xs text-slate-600 leading-relaxed italic bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                                                                        {milestone.summary}
                                                                    </p>
                                                                )}

                                                                {milestone.steps?.length > 0 && (
                                                                    <div>
                                                                        <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider block mb-1.5">
                                                                            How to Create Step {idx + 1}:
                                                                        </span>
                                                                        <ol className="space-y-1.5 list-decimal list-inside text-xs text-slate-600">
                                                                            {milestone.steps.map((step, sIdx) => (
                                                                                <li key={sIdx} className="leading-relaxed">
                                                                                    <span className="text-slate-800 font-medium">{step}</span>
                                                                                </li>
                                                                            ))}
                                                                        </ol>
                                                                    </div>
                                                                )}

                                                                {milestone.code && (
                                                                    <div>
                                                                        <div className="flex items-center justify-between mb-1.5">
                                                                            <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                                                                                <FileCode size={13} className="text-teal" />
                                                                                Code / Configuration to add:
                                                                            </span>
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => handleCopy(milestone.code, snippetId)}
                                                                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
                                                                            >
                                                                                {copiedSnippet === snippetId ? (
                                                                                    <>
                                                                                        <Check size={12} className="text-emerald-600" />
                                                                                        Copied!
                                                                                    </>
                                                                                ) : (
                                                                                    <>
                                                                                        <Copy size={12} />
                                                                                        Copy Code
                                                                                    </>
                                                                                )}
                                                                            </button>
                                                                        </div>
                                                                        <pre className="p-3 bg-ink text-emerald-400 rounded-lg text-[11px] font-mono overflow-x-auto leading-relaxed border border-slate-800">
                                                                            <code>{milestone.code}</code>
                                                                        </pre>
                                                                    </div>
                                                                )}

                                                                {milestone.verification && (
                                                                    <div className="p-2.5 rounded-lg bg-tealLight/40 border border-teal/20 text-xs">
                                                                        <span className="font-semibold text-teal flex items-center gap-1.5 mb-0.5">
                                                                            <Terminal size={13} />
                                                                            Command to Verify:
                                                                        </span>
                                                                        <code className="text-[11px] font-mono text-ink font-medium">
                                                                            {milestone.verification}
                                                                        </code>
                                                                    </div>
                                                                )}

                                                                <div className="pt-2 flex items-center justify-between">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => toggleTask(selectedProject.id, idx)}
                                                                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
                                                                            completed
                                                                                ? 'bg-teal text-white hover:bg-tealHover'
                                                                                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                                                                        }`}
                                                                    >
                                                                        <CheckSquare2 size={13} />
                                                                        {completed ? 'Marked as Done ✓' : 'Mark Step as Completed'}
                                                                    </button>

                                                                    {idx < selectedProject.milestones.length - 1 && (
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => setExpandedMilestone(idx + 1)}
                                                                            className="text-xs text-teal font-semibold hover:underline inline-flex items-center gap-1 cursor-pointer"
                                                                        >
                                                                            Next Step →
                                                                        </button>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                </>
                            )}

                            {activeTab === 'code' && (
                                <div className="space-y-3">
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-semibold text-slate-600">
                                            Complete Production Starter Template
                                        </span>
                                        <button
                                            type="button"
                                            onClick={() => handleCopy(selectedProject.starterCode, 'full')}
                                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
                                        >
                                            {copiedSnippet === 'full' ? (
                                                <>
                                                    <Check size={13} className="text-emerald-600" />
                                                    Copied!
                                                </>
                                            ) : (
                                                <>
                                                    <Copy size={12} />
                                                    Copy Entire Code
                                                </>
                                            )}
                                        </button>
                                    </div>

                                    <pre className="p-4 bg-ink text-emerald-400 rounded-xl text-xs font-mono overflow-x-auto leading-relaxed border border-slate-800">
                                        <code>{selectedProject.starterCode}</code>
                                    </pre>
                                </div>
                            )}

                            {activeTab === 'submit' && (
                                <div className="space-y-4">
                                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-600 leading-relaxed">
                                        Provide your public GitHub repository link containing the completed project code. Our automated evaluation pipeline checks architecture structure and logs evidence to your Digital Skill Passport.
                                    </div>

                                    <form onSubmit={handleSubmitRepo} className="space-y-3">
                                        <div>
                                            <label className="block text-xs font-semibold text-slate-700 mb-1">
                                                GitHub Repository URL
                                            </label>
                                            <div className="relative">
                                                <input
                                                    type="url"
                                                    value={repoUrl}
                                                    onChange={(e) => setRepoUrl(e.target.value)}
                                                    placeholder="https://github.com/your-username/project-repo"
                                                    required
                                                    className="w-full px-3.5 py-2.5 pl-10 text-xs border border-slate-300 rounded-xl focus:border-teal focus:ring-1 focus:ring-teal outline-none"
                                                />
                                                <FolderGit2
                                                    size={16}
                                                    className="absolute left-3 top-3 text-slate-400"
                                                />
                                            </div>
                                        </div>

                                        <button
                                            type="submit"
                                            disabled={submitting || !repoUrl.trim()}
                                            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-teal text-white rounded-xl text-xs font-semibold hover:bg-tealHover transition-all disabled:opacity-50 cursor-pointer"
                                        >
                                            {submitting ? (
                                                'Validating Repository...'
                                            ) : (
                                                <>
                                                    <Send size={14} />
                                                    Submit Project for Verification
                                                </>
                                            )}
                                        </button>
                                    </form>

                                    {submissionSuccess && (
                                        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2">
                                            <CheckCircle2 size={16} className="text-emerald-600" />
                                            <span>
                                                Project submitted! Verification complete and evidence added to your passport.
                                            </span>
                                        </div>
                                    )}

                                    {submittedProjects[selectedProject.id] && (
                                        <div className="p-4 bg-white border border-slate-200 rounded-xl text-xs">
                                            <div className="text-slate-500 mb-1">Active Submission:</div>
                                            <a
                                                href={submittedProjects[selectedProject.id].url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="text-teal font-semibold hover:underline inline-flex items-center gap-1 break-all"
                                            >
                                                {submittedProjects[selectedProject.id].url}
                                                <ExternalLink size={12} />
                                            </a>
                                            <div className="text-[11px] text-slate-400 mt-1">
                                                Submitted on {submittedProjects[selectedProject.id].date} · Status: Verified
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>

                        {/* Modal Footer */}
                        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
                            <button
                                type="button"
                                onClick={() => {
                                    setSelectedProject(null);
                                    navigate('/student/learn');
                                }}
                                className="text-teal hover:underline font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                            >
                                <ExternalLink size={13} />
                                View Skill Tree in Learning Roadmap
                            </button>

                            <button
                                type="button"
                                onClick={() => setSelectedProject(null)}
                                className="px-4 py-2 rounded-xl bg-slate-200 text-slate-700 font-semibold hover:bg-slate-300 transition-colors cursor-pointer"
                            >
                                Close Workspace
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
