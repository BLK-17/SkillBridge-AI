# Ack Architecture Explorer API

Local learning preview with sample products. Prisma persistence and token refresh are not implemented; refresh returns 501 and never issues a token. Use the main SkillBridge API for real account authentication.

## Tech Stack
- Node.js (v18+ LTS)
- Native Node.js HTTP & URL Modules (Zero external runtime dependencies)
- Prisma ORM & PostgreSQL Schema Architecture

## Setup
```bash
npm install
```

## Run
```bash
npm start
```

## API Endpoints
- `GET /` — Interactive HTML/Tailwind architecture explorer dashboard
- `GET /api/v1/health` — Service health probe and Prisma status
- `GET /api/v1/products` — Query active product catalog records
- `POST /api/v1/auth/refresh` — Cryptographic dual-token JWT refresh and session rotation
