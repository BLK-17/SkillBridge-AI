const AI_PROVIDERS = new Map([
  ['groq', 'Groq'], ['nvidia', 'NVIDIA'], ['openrouter', 'OpenRouter'], ['gemini', 'Gemini']
]);
const GUIDED_SOURCES = new Set([
  'skillbridge grounded guidance (no ai generation)',
  'skillbridge platform engine',
  'skillbridge platform fallback engine',
  'fallback'
]);

export function copilotProvenance(result) {
  const source = typeof result?.source === 'string' ? result.source.trim().toLowerCase()
    : typeof result?.provider === 'string' ? result.provider.trim().toLowerCase() : '';
  if (result?.generationSource === 'fallback' || result?.aiGenerated === false || GUIDED_SOURCES.has(source)) {
    return { kind: 'guided', label: 'Guided platform response' };
  }
  const provider = AI_PROVIDERS.get(source);
  return provider ? { kind: 'ai', label: `AI-generated · ${provider}` }
    : { kind: 'unknown', label: 'Source not recorded' };
}

export function copilotResponseMessage(result, receivedAt = Date.now()) {
  const answer = typeof result?.answer === 'string' ? result.answer.trim() : '';
  return {
    role: 'assistant',
    text: answer || 'I do not have enough SkillBridge data to determine that yet.',
    provenance: answer ? copilotProvenance(result) : { kind: 'guided', label: 'Platform guidance' },
    receivedAt
  };
}

// This is the local receipt time, not the server's data freshness timestamp.
export function receivedTime(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return { dateTime: date.toISOString(), label: new Intl.DateTimeFormat(undefined, {
    hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short'
  }).format(date) };
}

export function formatEvidenceConfidence(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1
    ? `${Math.round(value * 100)}%` : 'Not available';
}

export function formatImpactValue(value, unit = '%') {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100
    ? `${Math.round(value)}${unit}` : 'Not available';
}
