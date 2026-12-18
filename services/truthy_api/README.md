# Truthy Enterprise API Microservice

Local learning preview with sample user/role records and Swagger UI. Authentication and persistence are not implemented: login returns 501 and never issues a token. Use the main SkillBridge API for real account authentication.

## Tech Stack
- Node.js (v18+ LTS)
- Native Node.js HTTP & URL Modules (Zero external runtime dependencies)
- Swagger UI (OpenAPI 3.0.0 specification)

## Setup
```bash
npm install
```

## Run
```bash
npm start
```

## API Endpoints
- `GET /` or `GET /docs` — Swagger UI API explorer
- `GET /swagger.json` — OpenAPI 3.0 schema definition
- `GET /api/v1/health` — System health check and uptime probe
- `GET /api/v1/users` — List registered users and roles
- `GET /api/v1/roles` — Fetch Role-Based Access Control (RBAC) hierarchy
- `POST /api/v1/auth/login` — Authenticate user and issue signed JWT access token
