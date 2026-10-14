export function recordedValue(value, suffix = '') {
  if (value == null || value === '' || !Number.isFinite(Number(value))) return 'Not recorded';
  return `${Number(value).toLocaleString('en-IN')}${suffix}`;
}

export function accountStorageKey(name, userId) {
  return `${name}:${userId || 'anonymous'}`;
}
