export const DEFAULT_PROVIDER_MODELS: Record<'groq' | 'nvidia' | 'openrouter' | 'gemini', string>;
export type AiErrorCategory = 'AUTH_ERROR' | 'QUOTA_EXHAUSTED' | 'RATE_LIMIT' | 'MODEL_UNAVAILABLE' | 'TIMEOUT' | 'SERVER_ERROR' | 'UNKNOWN';
export type CircuitState = 'closed' | 'open' | 'half_open';

export function classifyAiError(error: unknown): AiErrorCategory;
export function computeBackoffDelayMs(attempt?: number, options?: { baseMs?: number; maxMs?: number; jitterRatio?: number }): number;

export class CircuitBreaker {
  constructor(options?: { cooldownMs?: number });
  getState(provider: string, now?: number): CircuitState;
  recordFailure(provider: string, now?: number): void;
  recordSuccess(provider: string): void;
}

export function parseSseEvents(chunkText: string): Array<Record<string, unknown>>;
