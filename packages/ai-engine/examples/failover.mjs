import { CircuitBreaker, classifyAiError } from '../src/index.js';
const cb = new CircuitBreaker({ cooldownMs: 5000 });
console.log('Initial circuit state:', cb.getState('groq'), 'Class 429:', classifyAiError({ status: 429 }));
