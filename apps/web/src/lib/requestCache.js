export function createRequestCache({ maxEntries = 100, now = Date.now } = {}) {
  if (!Number.isInteger(maxEntries) || maxEntries < 1) throw new RangeError('maxEntries must be a positive integer');
  const entries = new Map();
  const pending = new Map();
  let revision = 0;

  function read(key) {
    const entry = entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= now()) {
      entries.delete(key);
      return undefined;
    }
    return entry;
  }

  function invalidate(prefix = '') {
    revision += 1;
    for (const key of entries.keys()) if (key.startsWith(prefix)) entries.delete(key);
    // Detach pending requests so subsequent reads cannot join stale work.
    pending.clear();
  }

  async function fetch(key, ttl, loader) {
    const cached = read(key);
    if (cached) return cached.data;
    if (pending.has(key)) return pending.get(key);
    const startedAtRevision = revision;
    const request = Promise.resolve().then(loader).then(data => {
      if (revision === startedAtRevision) {
        for (const existingKey of entries.keys()) read(existingKey);
        while (entries.size >= maxEntries) entries.delete(entries.keys().next().value);
        entries.set(key, { data, expiresAt: now() + ttl });
      }
      return data;
    }).finally(() => {
      if (pending.get(key) === request) pending.delete(key);
    });
    pending.set(key, request);
    return request;
  }

  return { read, fetch, invalidate };
}
