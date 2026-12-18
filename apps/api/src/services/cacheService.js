const DEFAULT_MAX_ENTRIES = 500;
const DEFAULT_TTL_MS = 60_000;

function normalizeTags(tags) {
    if (!tags) return [];
    const list = typeof tags === 'string' ? [tags] : Array.from(tags);
    const normalized = [];
    for (const tag of list) {
        if (typeof tag === 'string') {
            const trimmed = tag.trim();
            if (trimmed) normalized.push(trimmed);
        }
    }
    return normalized;
}

/**
 * Create a bounded LRU + TTL in-memory cache with tag-based invalidation,
 * telemetry, and single-flight request coalescing.
 */
export function createCache(options = {}) {
    const {
        maxEntries: rawMaxEntries = DEFAULT_MAX_ENTRIES,
        defaultTtlMs: rawDefaultTtlMs = DEFAULT_TTL_MS,
        now = () => Date.now()
    } = options || {};

    const maxEntries = Number.isInteger(rawMaxEntries) && rawMaxEntries >= 1
        ? rawMaxEntries
        : DEFAULT_MAX_ENTRIES;
    const defaultTtlMs = Number.isFinite(rawDefaultTtlMs) && rawDefaultTtlMs >= 0
        ? rawDefaultTtlMs
        : DEFAULT_TTL_MS;

    const entries = new Map();
    const tagIndex = new Map();
    const inFlight = new Map();
    const keyEpochs = new Map();
    const tagEpochs = new Map();
    let clearEpoch = 0;

    const stats = {
        hits: 0,
        misses: 0,
        coalesced: 0,
        sets: 0,
        evictions: 0,
        expirations: 0,
        invalidations: 0
    };

    function bumpKeyEpoch(key) {
        keyEpochs.set(key, (keyEpochs.get(key) || 0) + 1);
    }

    function bumpTagEpoch(tag) {
        tagEpochs.set(tag, (tagEpochs.get(tag) || 0) + 1);
    }

    function removeEntry(key) {
        const existing = entries.get(key);
        if (!existing) return false;
        entries.delete(key);
        for (const tag of existing.tags) {
            const bucket = tagIndex.get(tag);
            if (bucket) {
                bucket.delete(key);
                if (bucket.size === 0) tagIndex.delete(tag);
            }
        }
        return true;
    }

    function isExpired(entry, currentNow) {
        return entry.expiresAt !== null && currentNow >= entry.expiresAt;
    }

    function touchEntry(key, entry) {
        entries.delete(key);
        entries.set(key, entry);
    }

    function getValidEntry(key, { countMetrics = false } = {}) {
        const entry = entries.get(key);
        if (!entry) {
            if (countMetrics) stats.misses += 1;
            return undefined;
        }
        if (isExpired(entry, now())) {
            removeEntry(key);
            stats.expirations += 1;
            if (countMetrics) stats.misses += 1;
            return undefined;
        }
        if (countMetrics) {
            touchEntry(key, entry);
            stats.hits += 1;
        }
        return entry;
    }

    function has(key) {
        return getValidEntry(key, { countMetrics: false }) !== undefined;
    }

    function get(key) {
        const entry = getValidEntry(key, { countMetrics: true });
        return entry ? entry.value : undefined;
    }

    function set(key, value, ttlMs = defaultTtlMs, tags = []) {
        const resolvedTtl = ttlMs === undefined || ttlMs === null ? defaultTtlMs : Number(ttlMs);
        if (Number.isNaN(resolvedTtl) || resolvedTtl <= 0) {
            removeEntry(key);
            return false;
        }

        if (entries.has(key)) {
            removeEntry(key);
        } else if (entries.size >= maxEntries) {
            const oldestKey = entries.keys().next().value;
            if (oldestKey !== undefined) {
                removeEntry(oldestKey);
                stats.evictions += 1;
            }
        }

        const tagList = normalizeTags(tags);
        const expiresAt = Number.isFinite(resolvedTtl) ? now() + resolvedTtl : null;
        const entry = { value, expiresAt, tags: new Set(tagList) };
        entries.set(key, entry);

        for (const tag of entry.tags) {
            let bucket = tagIndex.get(tag);
            if (!bucket) {
                bucket = new Set();
                tagIndex.set(tag, bucket);
            }
            bucket.add(key);
        }

        stats.sets += 1;
        return true;
    }

    function del(key) {
        bumpKeyEpoch(key);
        const removed = removeEntry(key);
        if (removed) stats.invalidations += 1;
        return removed;
    }

    function invalidateTag(tag) {
        if (typeof tag !== 'string' || !tag.trim()) return 0;
        const normalizedTag = tag.trim();
        bumpTagEpoch(normalizedTag);

        const bucket = tagIndex.get(normalizedTag);
        if (!bucket || bucket.size === 0) return 0;

        const keys = Array.from(bucket);
        let removedCount = 0;
        for (const key of keys) {
            bumpKeyEpoch(key);
            if (removeEntry(key)) {
                removedCount += 1;
            }
        }
        tagIndex.delete(normalizedTag);
        stats.invalidations += removedCount;
        return removedCount;
    }

    function invalidatePrefix(prefix) {
        if (typeof prefix !== 'string' || !prefix) return 0;
        let removedCount = 0;
        for (const key of Array.from(entries.keys())) {
            if (String(key).startsWith(prefix)) {
                bumpKeyEpoch(key);
                if (removeEntry(key)) {
                    removedCount += 1;
                }
            }
        }
        stats.invalidations += removedCount;
        return removedCount;
    }

    function clear() {
        clearEpoch += 1;
        entries.clear();
        tagIndex.clear();
    }

    async function getOrSet(key, ttlMs, loader, tags = []) {
        let resolvedTtl = ttlMs;
        let resolvedLoader = loader;
        let resolvedTags = tags;

        if (typeof ttlMs === 'function') {
            resolvedTags = loader ?? [];
            resolvedLoader = ttlMs;
            resolvedTtl = defaultTtlMs;
        }
        if (typeof resolvedLoader !== 'function') {
            throw new TypeError('cacheService.getOrSet requires a loader function');
        }

        const cached = getValidEntry(key, { countMetrics: true });
        if (cached !== undefined) {
            return cached.value;
        }

        if (inFlight.has(key)) {
            stats.coalesced += 1;
            return inFlight.get(key);
        }

        const normalizedTags = normalizeTags(resolvedTags);
        const startClearEpoch = clearEpoch;
        const startKeyEpoch = keyEpochs.get(key) || 0;
        const startTagEpochs = new Map(normalizedTags.map((t) => [t, tagEpochs.get(t) || 0]));

        const loadPromise = (async () => {
            const value = await resolvedLoader();
            const invalidatedMidFlight =
                clearEpoch !== startClearEpoch ||
                (keyEpochs.get(key) || 0) !== startKeyEpoch ||
                normalizedTags.some((t) => (tagEpochs.get(t) || 0) !== startTagEpochs.get(t));

            if (!invalidatedMidFlight) {
                set(key, value, resolvedTtl, normalizedTags);
            }
            return value;
        })();

        inFlight.set(key, loadPromise);
        try {
            return await loadPromise;
        } finally {
            if (inFlight.get(key) === loadPromise) {
                inFlight.delete(key);
            }
        }
    }

    function getStats() {
        // Purge expired entries lazily on stats inspection so `size` reflects active items?
        // Keep O(1) read or inspect safely; purging expired keys is cheap for bounded cache.
        const currentNow = now();
        for (const [key, entry] of entries.entries()) {
            if (isExpired(entry, currentNow)) {
                removeEntry(key);
                stats.expirations += 1;
            }
        }
        const totalLookups = stats.hits + stats.misses;
        return {
            size: entries.size,
            maxEntries,
            defaultTtlMs,
            hits: stats.hits,
            misses: stats.misses,
            hitRate: totalLookups > 0 ? Number((stats.hits / totalLookups).toFixed(4)) : 0,
            coalesced: stats.coalesced,
            sets: stats.sets,
            evictions: stats.evictions,
            expirations: stats.expirations,
            invalidations: stats.invalidations,
            inFlightCount: inFlight.size
        };
    }

    return {
        get,
        set,
        has,
        del,
        delete: del,
        invalidateTag,
        invalidatePrefix,
        clear,
        getOrSet,
        getStats
    };
}

export const appCache = createCache();
