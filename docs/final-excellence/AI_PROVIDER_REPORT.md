# AI Provider Reliability & Architecture Report (V4.0)

## 1. Live Provider Health Probe (`node scripts/verify-provider-availability.mjs`)
Revalidated live on `swarm/v4-integration` with `PROVIDER_PROBE_EXIT=0` (**4 / 4 providers HTTP `200`**):

| Provider | Active Model | Status | HTTP | Measured Latency |
|---|---|---|---:|---:|
| **Groq** | `openai/gpt-oss-20b` | **OK** | `200` | `731 ms` |
| **Gemini** | `gemini-3.5-flash-lite` | **OK** | `200` | `1556 ms` |
| **NVIDIA NIM** | `nvidia/nemotron-3.5-lightning-30b-a3b` | **OK** | `200` | `1586 ms` |
| **OpenRouter** | `openrouter/free` -> `recursive/flint-v1.1:free` | **OK** | `200` | `3073 ms` |

## 2. Preserved V3/V4 Reliability Architecture
- `closed -> open -> half_open` circuit breaker recovery (`provider.js`, `modelRouter.js`), bounded jittered exponential backoff for `429`/`5xx`/timeouts, SSE streaming, quality scoring, and PostgreSQL telemetry (`020_ai_engine_telemetry.sql`).
- Learning-first `coding_hint` and `coding_explain` helpers never leak private evaluation cases or pre-solve solutions automatically.
- All `33/33` AI engine unit/integration tests pass inside the `220/220` API regression suite.
