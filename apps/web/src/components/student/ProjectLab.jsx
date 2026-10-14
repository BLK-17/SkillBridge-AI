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
    CheckSquare2,
    ShoppingBag,
    ChevronsUpDown,
    ChevronsDownUp,
    Github,
    GitFork,
    Server
} from 'lucide-react';
import { useState, useEffect, useRef } from 'react';
import { api } from '../../lib/api';
import { useNavigate } from 'react-router-dom';
import { projectBriefs } from './projectBriefs';
import './practice-workspace.css';

export default function ProjectLab({
    skills = [],
    targetRole = 'Backend Developer'
}) {
    const navigate = useNavigate();
    const [selectedProject, setSelectedProject] = useState(null);
    const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'code' | 'submit'
    const [expandedSteps, setExpandedSteps] = useState({ 0: true });
    const [activeCategory, setActiveCategory] = useState('All');

    const toggleStep = (idx) => {
        setExpandedSteps((prev) => ({
            ...prev,
            [idx]: !prev[idx]
        }));
    };

    const allMilestonesExpanded = Boolean(
        selectedProject?.milestones?.length &&
        selectedProject.milestones.every((_, i) => Boolean(expandedSteps[i]))
    );

    const toggleExpandAll = () => {
        if (allMilestonesExpanded) {
            setExpandedSteps({});
        } else {
            const next = {};
            selectedProject?.milestones?.forEach((_, i) => {
                next[i] = true;
            });
            setExpandedSteps(next);
        }
    };
    const [completedTasks, setCompletedTasks] = useState({});
    const [copiedSnippet, setCopiedSnippet] = useState(null);
    const [repoUrl, setRepoUrl] = useState('');
    const [reviewers, setReviewers] = useState([]);
    const [reviewerId, setReviewerId] = useState('');
    const [pilotConsent, setPilotConsent] = useState(false);
    const [submittedProjects, setSubmittedProjects] = useState({});
    const [submitting, setSubmitting] = useState(false);
    const [submissionSuccess, setSubmissionSuccess] = useState(false);
    const [syncError, setSyncError] = useState('');
    const [loaded, setLoaded] = useState(false);
    const [lastSynced, setLastSynced] = useState(null);
    const [projectSearch, setProjectSearch] = useState('');
    const pending = useRef(new Set());
    const mutationVersion = useRef(0);
    useEffect(() => {
        let active = true;
        const refresh = () => {
        if (document.hidden || pending.current.size) return;
        const version = mutationVersion.current;
        api('/students/me/projects').then(({projects, reviewers: availableReviewers}) => {
            if (!active || version !== mutationVersion.current) return;
            setReviewers(availableReviewers || []);
            const tasks = {}, submissions = {};
            for (const project of projects) {
                for (const [index, done] of Object.entries(project.tasks || {})) tasks[project.project_id + '_' + index] = done;
                if (project.repository_url) submissions[project.project_id] = {url:project.repository_url,date:new Date(project.submitted_at).toLocaleDateString(),status:project.decision === 'approved' ? 'Faculty approved' : project.decision === 'changes_requested' ? 'Changes requested' : 'Pending review',feedback:project.feedback,reviewer:project.reviewer_name,reviewedAt:project.reviewed_at};
            }
            if (pending.current.size) return;
            setCompletedTasks(tasks); setSubmittedProjects(submissions); setLoaded(true); setLastSynced(new Date()); setSyncError('');
        }).catch(() => { if (active) setSyncError('Could not load saved projects. Refresh to retry.'); });
        };
        refresh();
        const timer = setInterval(refresh, 15000);
        window.addEventListener('focus', refresh);
        return () => { active = false; clearInterval(timer); window.removeEventListener('focus', refresh); };
    }, []);
    const toggleTask = async (projectId, taskIndex, e) => {
        if (e) e.stopPropagation();
        const key = projectId + '_' + taskIndex;
        if (!loaded || pending.current.has(key)) return;
        pending.current.add(key); setSyncError('');
        mutationVersion.current += 1;
        const completed = !completedTasks[key];
        try {
            await api('/students/me/projects/' + projectId, {method:'PUT',body:{taskIndex,completed}});
            setCompletedTasks(prev => ({...prev,[key]:completed}));
        } catch { setSyncError('Milestone was not saved. Please try again.'); }
        finally { pending.current.delete(key); }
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

    const handleSubmitRepo = async (e) => {
        e.preventDefault();
        if (!loaded || !repoUrl.trim() || submitting || !selectedProject) return;
        const projectId = selectedProject.id;
        mutationVersion.current += 1;
        pending.current.add('submission');
        setSubmitting(true); setSubmissionSuccess(false); setSyncError('');
        try {
            const {project} = await api('/students/me/projects/' + projectId, {method:'PUT',body:{repositoryUrl:repoUrl.trim(),reviewerId,pilotConsent}});
            setSubmittedProjects(prev => ({...prev,[projectId]:{url:project.repository_url,date:new Date(project.submitted_at).toLocaleDateString(),status:'Pending review'}}));
            setSubmissionSuccess(true);
        } catch (error) { setSyncError(error.message || 'Submission was not saved.'); }
        finally { pending.current.delete('submission'); setSubmitting(false); }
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
        liveUrl: null,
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
        ...projectBriefs.map(project => ({...project, icon: FolderGit2})),
        {
            id: 'proj_10kicks',
            title: '10 Kicks: Luxury Sneaker Archive & E-Commerce Platform',
            category: 'Full-Stack E-Commerce & Interactive Web Architecture',
            track: 'Full-Stack & E-Commerce',
            desc: 'Architect an ultra-luxury editorial sneaker marketplace with React 19, TypeScript, Tailwind CSS v4, GSAP motion choreography, Lenis smooth scrolling, product catalog, brand directory, cart, and checkout.',
            duration: '10–14 hours',
            level: 'Production-Grade',
            icon: ShoppingBag,
            liveUrl: null,
            githubUrl: 'https://github.com/IrfanCodesBTW/10kicks',
            githubRepo: 'IrfanCodesBTW/10kicks',
            cloneCmd: 'git clone https://github.com/IrfanCodesBTW/10kicks.git',
            localFolder: '10kicks-master',
            tags: ['React 19', 'TypeScript', 'Tailwind CSS v4', 'GSAP Motion', 'Lenis Scroll', 'E-Commerce', 'Cart & Checkout'],
            architecturePillars: [
                'Modern Frontend Engine: React 19 + Vite 6 with TypeScript strict typing and modular component trees',
                'Cinematic Motion Choreography: GSAP timeline choreographies combined with Lenis virtual smooth scrolling and 3D card tilt',
                'Complete E-Commerce Lifecycle: Live search, brand directories, shopping cart, wishlist, and multi-step checkout with payment validation',
                'Zero-Layout-Shift Overlays: Modal state management for Cart, Auth, Search, Size Guide, and Editorial Stories'
            ],
            milestones: [
                {
                    title: 'Initialize modern React 19 + TypeScript workspace with Vite 6 and Tailwind CSS v4',
                    targetFile: 'package.json & vite.config.ts',
                    summary: 'Scaffold project with Vite 6, React 19, TypeScript, and @tailwindcss/vite plugin with path alias mapping for ultra-fast compilation.',
                    steps: [
                        'Clone source repository: "git clone https://github.com/IrfanCodesBTW/10kicks.git" or initialize: "npm create vite@latest 10kicks -- --template react-ts".',
                        'Install dependencies: "npm install @tailwindcss/vite tailwindcss gsap @gsap/react lenis lucide-react react-router-dom".',
                        'Configure path aliases "@/*" pointing to root in "vite.config.ts" and "tsconfig.json".',
                        'Import "@tailwindcss/vite" plugin in "vite.config.ts" and test "npm run dev".'
                    ],
                    code: "// vite.config.ts - Modern Vite + React 19 + Tailwind CSS v4\nimport tailwindcss from '@tailwindcss/vite';\nimport react from '@vitejs/plugin-react';\nimport path from 'path';\nimport { defineConfig } from 'vite';\n\nexport default defineConfig({\n  plugins: [react(), tailwindcss()],\n  resolve: {\n    alias: {\n      '@': path.resolve(__dirname, '.'),\n    },\n  },\n  server: {\n    port: 3000,\n    host: '0.0.0.0'\n  }\n});",
                    verification: 'npm run build && npm run dev (Visit http://localhost:3000)'
                },
                {
                    title: 'Build editorial sneaker grid with 3D card tilt (useTilt3D) and brand filtering',
                    targetFile: 'components/products/ProductCard.tsx & app/page.tsx',
                    summary: 'Design high-end luxury editorial sneaker cards with interactive 3D perspective tilt, live price tags, brand pills, and wishlist toggling.',
                    steps: [
                        'Create "lib/data/products.ts" containing rich sneaker models (Nike, Jordan, Yeezy, Off-White, Travis Scott).',
                        'Implement "useTilt3D" hook calculating mouse coordinates and dynamic CSS transforms (rotateX, rotateY, perspective).',
                        'Render responsive ProductCard with hover zoom, quick-add button, and size selector.',
                        'Connect wishlist toggle with instant visual feedback and local persistence.'
                    ],
                    code: "// lib/animations/hooks/useTilt3D.ts - 3D Card Tilt Hook\nimport { useEffect, RefObject } from 'react';\n\nexport function useTilt3D(ref: RefObject<HTMLElement | null>, maxRotation = 12) {\n  useEffect(() => {\n    const element = ref.current;\n    if (!element) return;\n\n    const handleMouseMove = (e: MouseEvent) => {\n      const rect = element.getBoundingClientRect();\n      const x = e.clientX - rect.left;\n      const y = e.clientY - rect.top;\n      const centerX = rect.width / 2;\n      const centerY = rect.height / 2;\n      const rotateX = ((y - centerY) / centerY) * -maxRotation;\n      const rotateY = ((x - centerX) / centerX) * maxRotation;\n      element.style.transform = `perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) scale3d(1.02, 1.02, 1.02)`;\n    };\n\n    const handleMouseLeave = () => {\n      element.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg) scale3d(1, 1, 1)';\n    };\n\n    element.addEventListener('mousemove', handleMouseMove);\n    element.addEventListener('mouseleave', handleMouseLeave);\n    return () => {\n      element.removeEventListener('mousemove', handleMouseMove);\n      element.removeEventListener('mouseleave', handleMouseLeave);\n    };\n  }, [ref, maxRotation]);\n}",
                    verification: 'Open browser, hover over any Sneaker Card and verify 3D perspective response'
                },
                {
                    title: 'Integrate GSAP timeline choreographies, Lenis virtual scroll, and magnetic cursor buttons',
                    targetFile: 'components/animations/LenisProvider.tsx & GSAPProvider.tsx',
                    summary: 'Elevate UX to native app quality using Lenis momentum scrolling synchronized with GSAP ScrollTrigger timelines and magnetic hover buttons.',
                    steps: [
                        'Create "components/animations/LenisProvider.tsx" initializing Lenis with lerp: 0.1 for silky smooth momentum scrolling.',
                        'Create "components/ui/MagneticButton.tsx" pulling button centers towards mouse cursor on hover.',
                        'Synchronize Lenis scroll position with GSAP requestAnimationFrame loop.',
                        'Add prefers-reduced-motion fallback for accessibility.'
                    ],
                    code: "// components/animations/LenisProvider.tsx - Smooth Scroll Provider\nimport { useEffect } from 'react';\nimport Lenis from 'lenis';\n\nexport function LenisProvider({ children }: { children: React.ReactNode }) {\n  useEffect(() => {\n    const lenis = new Lenis({\n      duration: 1.2,\n      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),\n      smoothWheel: true,\n    });\n\n    function raf(time: number) {\n      lenis.raf(time);\n      requestAnimationFrame(raf);\n    }\n\n    const animFrame = requestAnimationFrame(raf);\n    return () => {\n      cancelAnimationFrame(animFrame);\n      lenis.destroy();\n    };\n  }, []);\n\n  return <>{children}</>;\n}",
                    verification: 'Scroll the page smoothly and test magnetic pull on navigation buttons'
                },
                {
                    title: 'Implement global AppContext for Shopping Cart, Wishlist, and Search State',
                    targetFile: 'lib/context/AppContext.tsx',
                    summary: 'Manage e-commerce state globally with custom hooks (useCart, useWishlist, useUI) with localStorage persistence and instant toast notifications.',
                    steps: [
                        'Define interfaces for CartItem, WishlistItem, User, and UIContextState.',
                        'Implement cart modifiers: addToCart, removeFromCart, updateQuantity, and subtotal calculation.',
                        'Persist cart items and wishlist state to browser localStorage.',
                        'Wire up modal overlays (Cart, Wishlist, Search, Size Guide, Auth) with zero layout shift.'
                    ],
                    code: "// lib/context/AppContext.tsx - Global Cart & UI Context\nimport { createContext, useContext, useState, useEffect } from 'react';\n\ninterface CartItem { id: string; name: string; price: number; size: number; quantity: number; image: string; }\n\nexport function CartProvider({ children }) {\n  const [items, setItems] = useState<CartItem[]>(() => {\n    try {\n      const saved = localStorage.getItem('10kicks_cart');\n      return saved ? JSON.parse(saved) : [];\n    } catch { return []; }\n  });\n\n  const subtotal = items.reduce((acc, item) => acc + item.price * item.quantity, 0);\n\n  const addItem = (item: CartItem) => {\n    setItems(prev => {\n      const exists = prev.find(i => i.id === item.id && i.size === item.size);\n      if (exists) return prev.map(i => i === exists ? { ...i, quantity: i.quantity + item.quantity } : i);\n      return [...prev, item];\n    });\n  };\n\n  return <CartContext.Provider value={{ items, addItem, subtotal }}>{children}</CartContext.Provider>;\n}",
                    verification: "Click 'Add to Cart' on any sneaker and verify cart drawer opens with updated subtotal"
                },
                {
                    title: 'Build multi-step Checkout and Payment flow with Card, UPI, and COD validation',
                    targetFile: 'components/overlays/Checkout.tsx & Success.tsx',
                    summary: 'Create an intuitive checkout modal with customer contact details, delivery address validation, and simulated payment gateways.',
                    steps: [
                        'Create "components/overlays/Checkout.tsx" with customer details, address, and payment method tabs.',
                        'Add validation for email, 10-digit phone, and postal code.',
                        'Support payment channels: UPI ID, Credit/Debit Card, and Cash on Delivery.',
                        'Display Order Confirmation Success modal with auto-generated order ID and order summary.'
                    ],
                    code: "// components/overlays/Checkout.tsx - Multi-Payment Checkout\nexport function CheckoutModal({ subtotal, onComplete, onClose }) {\n  const [tab, setTab] = useState<'upi' | 'card' | 'cod'>('upi');\n  const [loading, setLoading] = useState(false);\n\n  const handlePay = async () => {\n    setLoading(true);\n    setTimeout(() => {\n      setLoading(false);\n      onComplete({ orderId: 'ORD-' + Date.now().toString().slice(-6), total: subtotal + 50 });\n    }, 1500);\n  };\n\n  return (\n    <div className=\"checkout-flow\">\n      <h4>Payment Total: ₹{subtotal + 50}</h4>\n      <button onClick={handlePay} disabled={loading} className=\"btn-checkout\">\n        {loading ? 'Processing Transaction...' : `Complete Payment via ${tab.toUpperCase()}`}\n      </button>\n    </div>\n  );\n}",
                    verification: 'Proceed through checkout, select UPI, click Place Order, and verify Success Modal'
                },
                {
                    title: 'Production optimization, TypeScript validation, and multi-stage container deployment',
                    targetFile: 'package.json & Dockerfile',
                    summary: 'Verify production type check (tsc --noEmit), build optimized assets via Vite, and package into a lean Nginx web container.',
                    steps: [
                        'Run "npm run lint" (tsc --noEmit) to confirm zero TypeScript compile errors.',
                        'Execute "npm run build" to produce optimized static assets under "dist/".',
                        'Serve locally via "npm run preview" or deploy to Docker Nginx container on port 3000.'
                    ],
                    code: "# Dockerfile - 10 Kicks Production Nginx Container\nFROM node:20-alpine AS builder\nWORKDIR /app\nCOPY package*.json ./\nRUN npm ci\nCOPY . .\nRUN npm run build\n\nFROM nginx:alpine\nCOPY --from=builder /app/dist /usr/share/nginx/html\nEXPOSE 80\nCMD [\"nginx\", \"-g\", \"daemon off;\"]",
                    verification: 'npm run build && docker build -t 10kicks-web:latest .'
                }
            ],
            starterCode: "// App.tsx - 10 Kicks Luxury Sneaker Archive\nimport { BrowserRouter, Routes, Route } from 'react-router-dom';\nimport RootLayout from '@/app/layout';\nimport Page from '@/app/page';\nimport BrandsPage from '@/app/brands/page';\nimport BrandCatalogPage from '@/app/brand/[slug]/page';\nimport NotFound from '@/app/not-found';\nimport '@/app/globals.css';\n\nexport default function App() {\n  return (\n    <BrowserRouter>\n      <RootLayout>\n        <Routes>\n          <Route path=\"/\" element={<Page />} />\n          <Route path=\"/brands\" element={<BrandsPage />} />\n          <Route path=\"/brand/:slug\" element={<BrandCatalogPage />} />\n          <Route path=\"*\" element={<NotFound />} />\n        </Routes>\n      </RootLayout>\n    </BrowserRouter>\n  );\n}"
        }
    ];

    const allCategories = [
        { id: 'All', label: 'All Projects', count: complementaryProjects.length },
        { id: 'Full-Stack & E-Commerce', label: 'Full-Stack & E-Commerce', count: complementaryProjects.filter((p) => p.track === 'Full-Stack & E-Commerce').length },
        { id: 'Backend & Cloud', label: 'Backend & Cloud', count: complementaryProjects.filter((p) => p.track === 'Backend & Cloud').length },
        { id: 'AI & Machine Learning', label: 'AI & Machine Learning', count: complementaryProjects.filter((p) => p.track === 'AI & Machine Learning').length }
    ];
    const categories = [...allCategories.filter((cat) => cat.count > 0 || cat.id === 'All'), ...['Frontend & Accessibility', 'Data & Analytics'].map(track => ({id:track,label:track,count:complementaryProjects.filter(p=>p.track===track).length}))];

    const categoryProjects = activeCategory === 'All'
        ? complementaryProjects
        : complementaryProjects.filter((p) => p.track === activeCategory);
    const displayedProjects = categoryProjects.filter(p => [p.title,p.desc,...p.tags].join(' ').toLowerCase().includes(projectSearch.toLowerCase()));

    const openProject = (project) => {
        setSelectedProject(project);
        setRepoUrl(submittedProjects[project.id]?.url || '');
        setReviewerId(''); setSubmissionSuccess(false);
        setActiveTab('overview');
        setExpandedSteps({ 0: true });
    };

    return (
        <div className="space-y-6 practice-lab">
            <header className="practice-hero"><div><span className="practice-eyebrow">BUILD SOMETHING THAT MATTERS</span><h1>Project Lab</h1><p>Real-world briefs. Your implementation. Evidence a reviewer can inspect.</p></div><div className="practice-sync">{lastSynced ? 'Synced ' + lastSynced.toLocaleTimeString() : 'Connecting…'}<small>Review status refreshes every 15 seconds</small></div></header>
            <div className="practice-metrics"><div><strong>{Object.values(completedTasks).filter(Boolean).length}</strong><span>Milestones recorded</span></div><div><strong>{Object.values(submittedProjects).filter(p=>p.status==='Pending review').length}</strong><span>Awaiting review</span></div><div><strong>{Object.values(submittedProjects).filter(p=>p.status==='Faculty approved').length}</strong><span>Faculty approved</span></div></div>
            <p role="status" className="rounded-xl border p-4 text-sm">{syncError || (loaded ? 'Progress saved to your account. Submissions await review; submission alone does not verify a skill.' : 'Loading saved projects…')}</p>
            <button type="button" className="text-xs underline text-slate-500" onClick={async()=>{try{await api('/students/me/pilot-consent',{method:'DELETE'});setPilotConsent(false);setSyncError('Pilot consent withdrawn for all projects. Future reports will exclude your data.');}catch(error){setSyncError(error.message);}}}>Withdraw pilot consent for all projects</button>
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

                    <span className="text-xs text-slate-500">Build and run this blueprint in your own repository.</span>

                    {getProjectProgress(capstoneProject) > 0 && (
                        <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-tealLight text-teal border border-teal/20">
                            {getProjectProgress(capstoneProject)}% Completed
                        </span>
                    )}

                    {submittedProjects[capstoneProject.id] && (
                        <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 inline-flex items-center gap-1.5">
                            <CheckCircle2 size={13} />
                            {submittedProjects[capstoneProject.id].status}
                        </span>
                    )}
                </div>
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3" aria-label="Your learning journey">
                <h4 className="font-semibold text-ink">Turn practice into demonstrated progress</h4>
                <p className="text-sm text-slate-600">{gaps.length ? 'Your largest tracked gaps: ' + gaps.map(skill => skill.name + ' (' + skill.gap + ' points)').join(', ') + '. Prioritize milestones that practise these skills.' : 'Complete a baseline assessment to identify which skills need practice.'}</p>
                <p className="text-xs text-slate-500">Gap = target level minus current level. Milestone checkmarks record practice, not assessed proficiency. Reassess after practice and compare your results.</p>
                <div className="flex flex-wrap gap-3">
                    <button type="button" className="text-sm font-semibold text-teal underline" onClick={() => navigate('/student/assessments')}>Assess or reassess skills</button>
                    <button type="button" className="text-sm font-semibold text-teal underline" onClick={() => navigate('/student/learn')}>Continue learning roadmap</button>
                    <button type="button" className="text-sm font-semibold text-teal underline" onClick={() => navigate('/student')}>View career readiness</button>
                </div>
            </section>
            {/* Complementary Projects Grid */}
            <div>
                <div className="mb-4">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div>
                            <h4 className="display text-xl font-semibold text-ink">
                                Choose your next build
                            </h4>
                            <p className="text-xs text-slate-500 mt-1">
                                Choose a brief, build against its acceptance checks, and submit your own repository for review.
                            </p>
                        </div>
                    </div>

                    <label className="practice-search">Find a project<input value={projectSearch} onChange={e=>setProjectSearch(e.target.value)} placeholder="Search skills, projects or problems…" /></label>
                    {/* Track Filter Tabs */}
                    <div className="flex items-center gap-2 overflow-x-auto pb-1 mt-4 scrollbar-none">
                        {categories.map((cat) => (
                            <button
                                key={cat.id}
                                type="button"
                                onClick={() => setActiveCategory(cat.id)}
                                className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                                    activeCategory === cat.id
                                        ? 'bg-ink text-white shadow-sm'
                                        : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-50 hover:text-ink'
                                }`}
                            >
                                {cat.label} ({cat.count})
                            </button>
                        ))}
                    </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4.5">
                    {!displayedProjects.length && <p role="status">No matching projects. Try another search or category.</p>}
                    {displayedProjects.map((proj) => {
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
                                        <div className="flex items-center gap-2 flex-wrap justify-end">
                                            {proj.track && (
                                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                                                    {proj.track}
                                                </span>
                                            )}
                                            {proj.liveUrl && (
                                                <a
                                                    href={proj.liveUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-300 inline-flex items-center gap-1 hover:bg-emerald-100 transition shadow-xs"
                                                    onClick={(e) => e.stopPropagation()}
                                                    title={`Open live localhost output on ${proj.liveUrl}`}
                                                >
                                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                                    Live Output ({proj.liveUrl.replace('http://localhost:', ':')})
                                                    <ExternalLink size={10} />
                                                </a>
                                            )}
                                            {proj.githubUrl && (
                                                <a
                                                    href={proj.githubUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-300 inline-flex items-center gap-1 hover:bg-slate-200 transition"
                                                    onClick={(e) => e.stopPropagation()}
                                                    title="View repository on GitHub"
                                                >
                                                    <Github size={10} />
                                                    GitHub
                                                    <ExternalLink size={9} />
                                                </a>
                                            )}
                                            {isSubmitted ? (
                                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                                                    {submittedProjects[proj.id].status}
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

                            <div className="flex items-center gap-2">
                                {selectedProject.githubUrl && (
                                    <a
                                        href={selectedProject.githubUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white shadow-sm transition"
                                        title="View source repository on GitHub"
                                    >
                                        <Github size={13} />
                                        GitHub Repo
                                        <ExternalLink size={11} />
                                    </a>
                                )}
                                {selectedProject.liveUrl && (
                                    <a
                                        href={selectedProject.liveUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm transition"
                                        title={`Open live localhost output on ${selectedProject.liveUrl}`}
                                    >
                                        <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                                        Preview Live ({selectedProject.liveUrl.replace('http://localhost:', ':')})
                                        <ExternalLink size={12} />
                                    </a>
                                )}
                                <button
                                    type="button"
                                    onClick={() => setSelectedProject(null)}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-ink hover:bg-slate-200 transition-all cursor-pointer"
                                    aria-label="Close"
                                >
                                    <X size={20} />
                                </button>
                            </div>
                        </div>

                        {/* Modal Tabs */}
                        <div className="flex items-center gap-6 px-6 border-b border-slate-200 text-xs font-semibold bg-white overflow-x-auto scrollbar-none">
                            <button
                                type="button"
                                onClick={() => setActiveTab('overview')}
                                className={`py-3 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                                    activeTab === 'overview'
                                        ? 'border-teal text-teal'
                                        : 'border-transparent text-slate-500 hover:text-ink'
                                }`}
                            >
                                Step-by-Step Creation Guide
                            </button>
                            {selectedProject.liveUrl && (
                                <button
                                    type="button"
                                    onClick={() => setActiveTab('preview')}
                                    className={`py-3 border-b-2 transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap ${
                                        activeTab === 'preview'
                                            ? 'border-emerald-600 text-emerald-700 font-bold'
                                            : 'border-transparent text-slate-500 hover:text-ink'
                                    }`}
                                >
                                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                                    Live Localhost Output ({selectedProject.liveUrl.replace('http://localhost:', ':')})
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={() => setActiveTab('code')}
                                className={`py-3 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                                    activeTab === 'code'
                                        ? 'border-teal text-teal'
                                        : 'border-transparent text-slate-500 hover:text-ink'
                                }`}
                            >
                                Starter / README
                            </button>
                            <button
                                type="button"
                                onClick={() => setActiveTab('submit')}
                                className={`py-3 border-b-2 transition-all cursor-pointer whitespace-nowrap ${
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
                                    {selectedProject.liveUrl && (
                                        <div className="p-3.5 bg-emerald-50/80 border border-emerald-200 rounded-xl flex items-center justify-between gap-4">
                                            <div className="flex items-center gap-3">
                                                <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold shrink-0">
                                                    <Server size={16} />
                                                </div>
                                                <div>
                                                    <div className="text-xs font-bold text-emerald-950 flex items-center gap-2">
                                                        Live Localhost Output Available
                                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                                    </div>
                                                    <div className="text-[11px] text-emerald-800 font-mono mt-0.5">
                                                        {selectedProject.liveUrl}
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="flex items-center gap-2 shrink-0">
                                                <button
                                                    type="button"
                                                    onClick={() => setActiveTab('preview')}
                                                    className="px-3 py-1.5 bg-white hover:bg-emerald-50 text-emerald-800 border border-emerald-300 rounded-lg text-xs font-bold transition cursor-pointer shadow-2xs"
                                                >
                                                    View Live Output Tab
                                                </button>
                                                <a
                                                    href={selectedProject.liveUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-2xs"
                                                >
                                                    Open Port
                                                    <ExternalLink size={12} />
                                                </a>
                                            </div>
                                        </div>
                                    )}

                                    <div>
                                        <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                                            Project Objective
                                        </h4>
                                        <p className="text-sm text-slate-700 leading-relaxed">
                                            {selectedProject.desc}
                                        </p>
                                        <ul className="mt-4 space-y-2 text-sm text-slate-600">{selectedProject.architecturePillars?.map(item => <li key={item}>• {item}</li>)}</ul>
                                    </div>

                                    <div>
                                        <div className="flex items-center justify-between mb-2">
                                            <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                                                Step-by-Step Execution Milestones
                                            </h4>
                                            <button
                                                type="button"
                                                onClick={toggleExpandAll}
                                                className="text-xs text-teal hover:text-tealHover font-semibold inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-tealLight/60 hover:bg-tealLight border border-teal/30 hover:border-teal/50 transition cursor-pointer shadow-2xs group select-none"
                                                title="Click to toggle expanding all milestone guides"
                                            >
                                                {allMilestonesExpanded ? (
                                                    <>
                                                        <ChevronsDownUp size={14} className="text-teal group-hover:scale-110 transition-transform" />
                                                        <span>Collapse all guides</span>
                                                    </>
                                                ) : (
                                                    <>
                                                        <ChevronsUpDown size={14} className="text-teal group-hover:scale-110 transition-transform" />
                                                        <span>Click any step to expand full guide</span>
                                                    </>
                                                )}
                                            </button>
                                        </div>

                                        <div className="space-y-3">
                                            {selectedProject.milestones?.map((milestone, idx) => {
                                                const completed = isTaskCompleted(selectedProject.id, idx);
                                                const isExpanded = Boolean(expandedSteps[idx]);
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
                                                            role="button"
                                                            tabIndex={0}
                                                            onClick={() => toggleStep(idx)}
                                                            onKeyDown={(e) => {
                                                                if (e.key === 'Enter' || e.key === ' ') {
                                                                    e.preventDefault();
                                                                    toggleStep(idx);
                                                                }
                                                            }}
                                                            className="p-3.5 flex items-start gap-3 cursor-pointer select-none hover:bg-slate-50/70 transition-colors"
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

                                                            <button
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    toggleStep(idx);
                                                                }}
                                                                className="shrink-0 text-slate-500 hover:text-ink transition-colors mt-0.5 flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-tealLight/40 hover:bg-tealLight/80 border border-teal/20 text-teal cursor-pointer font-semibold text-xs"
                                                            >
                                                                <span>
                                                                    {isExpanded ? 'Hide Guide' : 'View Guide'}
                                                                </span>
                                                                {isExpanded ? <ChevronUp size={14} className="text-teal" /> : <ChevronDown size={14} className="text-teal" />}
                                                            </button>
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
                                                                            Acceptance check:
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
                                                                            onClick={() => {
                                                                                setExpandedSteps((prev) => ({
                                                                                    ...prev,
                                                                                    [idx + 1]: true
                                                                                }));
                                                                            }}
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

                            {activeTab === 'preview' && selectedProject.liveUrl && (
                                <div className="space-y-4 animate-fade-in">
                                    <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-emerald-50/80 border border-emerald-200 rounded-xl">
                                        <div className="flex items-center gap-2.5">
                                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                                            <span className="text-xs font-mono font-bold text-emerald-950">
                                                {selectedProject.liveUrl}
                                            </span>
                                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold border border-emerald-300">
                                                Active Localhost Process
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const frame = document.getElementById('preview-iframe');
                                                    if (frame?.contentWindow) frame.contentWindow.location.reload();
                                                }}
                                                className="px-3 py-1.5 bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 rounded-lg text-xs font-semibold transition cursor-pointer shadow-2xs"
                                                title="Reload iframe preview"
                                            >
                                                Reload Frame 🔄
                                            </button>
                                            <a
                                                href={selectedProject.liveUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-2xs"
                                            >
                                                Open in Full Window
                                                <ExternalLink size={12} />
                                            </a>
                                        </div>
                                    </div>

                                    {/* Responsive iframe */}
                                    <div className="w-full h-[540px] rounded-xl overflow-hidden border border-slate-200 bg-slate-900 shadow-inner">
                                        <iframe
                                            id="preview-iframe"
                                            src={selectedProject.liveUrl}
                                            title={`${selectedProject.title} Live Output Preview`}
                                            className="w-full h-full border-0 bg-white"
                                            allow="clipboard-write; camera; microphone"
                                        />
                                    </div>

                                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-500 flex items-center justify-between">
                                        <span>
                                            💡 You can interact with this live localhost server directly in this frame to test features and observe changes.
                                        </span>
                                        <span className="font-mono text-[11px] text-teal font-semibold">
                                            Port: {selectedProject.liveUrl.replace('http://localhost:', '')}
                                        </span>
                                    </div>
                                </div>
                            )}

                            {activeTab === 'code' && (
                                <div className="space-y-3">
                                    <div className="flex items-center justify-between">
                                        <span className="text-xs font-semibold text-slate-600">
                                            Illustrative starter code — implement and test before use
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
                                        Save a GitHub, GitLab or Bitbucket repository containing your project code. This records a submission only. Choose the college account that will review your work. Approved skill scores become faculty-reviewed passport evidence; the platform does not automatically inspect your repository.
                                    </div>

                                    {selectedProject.githubUrl && (
                                        <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center justify-between text-xs">
                                            <div className="flex items-center gap-2.5">
                                                <div className="w-8 h-8 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                                                    <Github size={16} />
                                                </div>
                                                <div>
                                                    <span className="font-semibold text-ink block">Source Repository</span>
                                                    <span className="text-slate-500 font-mono text-[11px]">{selectedProject.githubRepo || selectedProject.githubUrl}</span>
                                                </div>
                                            </div>
                                            <a
                                                href={selectedProject.githubUrl}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs transition"
                                            >
                                                <GitFork size={13} />
                                                Fork on GitHub ↗
                                            </a>
                                        </div>
                                    )}

                                    <form onSubmit={handleSubmitRepo} className="space-y-3">
                                        <label className="block text-sm">College reviewer
                                            <select required value={reviewerId} onChange={e=>setReviewerId(e.target.value)} className="block w-full border rounded-lg p-2 mt-1">
                                                <option value="">Choose your reviewer</option>
                                                {reviewers.map(person=><option key={person.id} value={person.id}>{person.institution_name || person.name} — {person.name}</option>)}
                                            </select>
                                        </label>
                                        {!reviewers.length && <p className="text-xs text-amber-700">No college accounts are available. A college reviewer must register before you can submit.</p>}
                                        <label className="flex items-start gap-2 text-xs text-slate-600"><input type="checkbox" checked={pilotConsent} onChange={e=>setPilotConsent(e.target.checked)}/>Optional: include my stored assessment history and project outcomes in this reviewer’s pilot report. Reports use participant codes. Use Withdraw pilot consent to stop inclusion in future reports. Already downloaded reports cannot be recalled.</label>
                                        <p className="text-xs text-slate-500">Submitting shares your name and repository with the selected reviewer. A new submission version requires a fresh review.</p>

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
                                            disabled={!loaded || submitting || !repoUrl.trim() || !reviewerId}
                                            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-teal text-white rounded-xl text-xs font-semibold hover:bg-tealHover transition-all disabled:opacity-50 cursor-pointer"
                                        >
                                            {submitting ? (
                                                'Saving submission...'
                                            ) : (
                                                <>
                                                    <Send size={14} />
                                                    Save Project Submission
                                                </>
                                            )}
                                        </button>
                                    </form>

                                    {syncError && <p role="alert" className="text-red-700">{syncError}</p>}
                                    {submissionSuccess && (
                                        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2">
                                            <CheckCircle2 size={16} className="text-emerald-600" />
                                            <span>
                                                Project saved. Pending review — no verified skill evidence has been awarded.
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
                                                Submitted on {submittedProjects[selectedProject.id].date} · Status: {submittedProjects[selectedProject.id].status}
                                                {submittedProjects[selectedProject.id].feedback && <p className="mt-2 text-slate-700">Reviewer: {submittedProjects[selectedProject.id].reviewer} · {submittedProjects[selectedProject.id].feedback}</p>}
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
