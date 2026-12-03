import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    getProviderRotationOrder,
    probeProvider
} from '../services/ai/provider.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });

const MODEL_ENV_KEYS = {
    groq: 'GROQ_MODEL',
    nvidia: 'NVIDIA_MODEL',
    openrouter: 'OPENROUTER_MODEL',
    gemini: 'GEMINI_MODEL'
};

const DISPLAY_NAMES = {
    groq: 'Groq',
    nvidia: 'NVIDIA',
    openrouter: 'OpenRouter',
    gemini: 'Gemini'
};

function modelFor(provider) {
    return String(process.env[MODEL_ENV_KEYS[provider]] || 'configured default');
}

function printRow(values) {
    console.log(values.map((value) => String(value ?? '-')).join(' | '));
}

console.log('Provider | Model | Status | HTTP | Latency | Error Type');
printRow(['--------', '-----', '------', '----', '-------', '----------']);

let failed = 0;
for (const provider of getProviderRotationOrder()) {
    const result = await probeProvider(provider);
    if (result.status !== 'OK') failed++;
    printRow([
        DISPLAY_NAMES[provider] || provider,
        result.model || modelFor(provider),
        result.status,
        result.http || '-',
        `${result.latencyMs}ms`,
        result.errorType || '-'
    ]);
    if (result.diagnostics) console.log('Diagnostics:', JSON.stringify({
        provider, ...result.diagnostics
    }));
}
process.exitCode = failed ? 1 : 0;
