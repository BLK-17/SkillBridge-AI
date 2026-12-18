# AI Provider Reliability & Architecture Report (`AGENT-01`)

## 1. Live Provider Health Probe (`apps/api/src/scripts/provider-health.js`)
Executed cleanly after V3 merge with `PROVIDER_HEALTH_EXIT=0` (**4 / 4 providers HTTP 200**):

| Provider | Active Model | Status | HTTP | Measured Latency |
|---|---|---|---:|---:|
| **Groq** | `openai/gpt-oss-20b` | **OK** | `200` | `867 ms` |
| **NVIDIA NIM** | `nvidia/nemotron-3.5-lightning-30b-a3b` | **OK** | `200` | `2503 ms` |
| **OpenRouter** | `openrouter/free` -> `nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free` | **OK** | `200` | `3140 ms` |
| **Gemini** | `gemini-3.5-flash-lite` | **OK** | `200` | `1367 ms` |

## 2. Implemented Reliability Upgrades (`swarm/v3-ai`, `ce1629f`)
- **Deprecated Model Remediation:** Replaced failing `gemini-2.5-flash` primary default with `gemini-3.5-flash-lite` (observed live `200 OK`) and replaced 404 OpenRouter free slug (`meta-llama/llama-3.3-70b-instruct:free`) with `openrouter/free` in `PROVIDER_DEFAULTS`, `PROVIDER_FALLBACK_MODELS`, `render.yaml`, and `docker-compose.yml`.
- **Circuit Breaker State Machine:** Implemented explicit `closed` -> `open` -> `half_open` transitions (`getCircuitBreakerState`), exposed directly in `GET /api/ai/engine/health`.
- **Bounded Exponential Retry Backoff:** Transient `RATE_LIMIT`, `SERVER_ERROR` (`502`/`503`/`504`), and `TIMEOUT` errors perform bounded exponential jitter backoff inside the active budget before failing over cleanly.
- **Coding AI Endpoints & Task Routes:** Added `coding_hint`, `coding_explain`, and `test_generation` routes plus `POST /api/ai/engine/coding-explain` (verified live in browser using Gemini `gemini-3.5-flash-lite`; returns honest `503` when all providers fail, never fabricating AI provenance).
