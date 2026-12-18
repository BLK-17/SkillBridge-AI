// One bounded generation per provider. Persist only allowlisted diagnostics.
import '../apps/api/src/config/env.js';
import { writeFile } from 'node:fs/promises';
import { probeProvider, getProviderHealthSnapshot } from '../apps/api/src/services/ai/provider.js';

process.env.AI_PROVIDER_TIMEOUT_MS = '30000';
const results = [];
for (const provider of ['openrouter', 'gemini', 'groq', 'nvidia']) {
  const result = await probeProvider(provider);
  const health = getProviderHealthSnapshot().providers[provider];
  const row = { provider, model: result.model, status: result.status, http: result.http,
    latencyMs: result.latencyMs, errorType: result.errorType,
    diagnostics: result.diagnostics || null,
    successCount: health.successCount, failureCount: health.failureCount,
    cooldownActive: health.cooldownUntil > Date.now() };
  results.push(row);
  console.log(JSON.stringify(row));
}
await writeFile('docs/current-provider-availability.json', JSON.stringify({
  checkedAtUtc: new Date().toISOString(), callsPerProvider: 1, timeoutMs: 30000,
  results, status: results.every(row => row.status === 'OK') ? 'passed' : 'partial'
}, null, 2) + '\n');
process.exitCode = results.every(row => row.status === 'OK') ? 0 : 1;
