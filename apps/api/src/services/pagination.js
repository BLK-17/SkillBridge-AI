const SAFE_SORT_FIELD_RE = /^[a-zA-Z_][a-zA-Z0-9_.]{0,63}$/;
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const MAX_CURSOR_LENGTH = 2048;

function parsePositiveInt(value) {
    if (value === undefined || value === null || value === '') return null;
    const num = Number(value);
    if (!Number.isFinite(num) || num < 1) return null;
    return Math.floor(num);
}

function parseNonNegativeInt(value) {
    if (value === undefined || value === null || value === '') return null;
    const num = Number(value);
    if (!Number.isFinite(num) || num < 0) return null;
    return Math.floor(num);
}

function sanitizeSortBy(rawSortBy, allowedSortFields, defaultSortBy) {
    if (typeof rawSortBy !== 'string') return defaultSortBy;
    const candidate = rawSortBy.trim();
    if (!candidate) return defaultSortBy;

    if (allowedSortFields) {
        const allowed = allowedSortFields instanceof Set
            ? allowedSortFields
            : new Set(Array.isArray(allowedSortFields) ? allowedSortFields : []);
        return allowed.has(candidate) ? candidate : defaultSortBy;
    }

    if (!SAFE_SORT_FIELD_RE.test(candidate) || candidate.includes('..') || candidate.endsWith('.')) {
        return defaultSortBy;
    }
    return candidate;
}

function sanitizeSortDir(rawSortDir, defaultSortDir = 'desc') {
    const fallback = String(defaultSortDir).toLowerCase() === 'asc' ? 'asc' : 'desc';
    if (typeof rawSortDir !== 'string') return fallback;
    const normalized = rawSortDir.trim().toLowerCase();
    if (normalized === 'asc' || normalized === 'desc') return normalized;
    return fallback;
}

/**
 * Parse and bound pagination and sorting query parameters safely.
 */
export function parsePagination(queryParams = {}, options = {}) {
    const {
        defaultLimit = 20,
        maxLimit = 100,
        allowedSortFields,
        defaultSortBy = null,
        defaultSortDir = 'desc'
    } = options || {};

    const safeMaxLimit = parsePositiveInt(maxLimit) ?? 100;
    const safeDefaultLimit = Math.min(safeMaxLimit, parsePositiveInt(defaultLimit) ?? 20);
    const params = queryParams && typeof queryParams === 'object' ? queryParams : {};

    const rawLimit = params.limit !== undefined ? params.limit : params.pageSize;
    const parsedLimit = parsePositiveInt(rawLimit);
    const limit = Math.min(safeMaxLimit, parsedLimit ?? safeDefaultLimit);

    let page = parsePositiveInt(params.page) ?? 1;
    let offset = (page - 1) * limit;

    if (params.page === undefined && params.offset !== undefined) {
        const parsedOffset = parseNonNegativeInt(params.offset);
        if (parsedOffset !== null) {
            offset = parsedOffset;
            page = Math.floor(offset / limit) + 1;
        }
    }

    const sortBy = sanitizeSortBy(
        params.sortBy !== undefined ? params.sortBy : params.sort,
        allowedSortFields,
        defaultSortBy
    );
    const sortDir = sanitizeSortDir(
        params.sortDir !== undefined ? params.sortDir : params.order,
        defaultSortDir
    );

    return { page, limit, offset, sortBy, sortDir };
}

/**
 * Format a paginated list envelope consistently across API endpoints.
 */
export function formatPaginated(items, total, { page = 1, limit = 20 } = {}) {
    const safeItems = Array.isArray(items) ? items : [];
    const safeLimit = parsePositiveInt(limit) ?? 20;
    const safePage = parsePositiveInt(page) ?? 1;
    const parsedTotal = parseNonNegativeInt(total);
    const safeTotal = parsedTotal !== null ? parsedTotal : safeItems.length;
    const totalPages = safeTotal === 0 ? 0 : Math.ceil(safeTotal / safeLimit);

    return {
        items: safeItems,
        pagination: {
            page: safePage,
            limit: safeLimit,
            total: safeTotal,
            totalPages,
            hasNext: safePage < totalPages,
            hasPrev: safePage > 1
        }
    };
}

/**
 * Encode a cursor payload into an opaque URL-safe token.
 */
export function encodeCursor(payload) {
    if (payload === null || payload === undefined) return null;
    return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

function hasUnsafeKeys(value) {
    if (!value || typeof value !== 'object') return false;
    if (Array.isArray(value)) return value.some(hasUnsafeKeys);
    for (const key of Object.keys(value)) {
        if (key === '__proto__' || key === 'constructor' || key === 'prototype') return true;
        if (hasUnsafeKeys(value[key])) return true;
    }
    return false;
}

/**
 * Decode an opaque cursor token back into its payload, returning null if invalid.
 */
export function decodeCursor(cursor) {
    if (typeof cursor !== 'string' || cursor.length === 0 || cursor.length > MAX_CURSOR_LENGTH) {
        return null;
    }
    if (!BASE64URL_RE.test(cursor)) {
        return null;
    }
    try {
        const json = Buffer.from(cursor, 'base64url').toString('utf8');
        const parsed = JSON.parse(json);
        if (parsed === undefined || hasUnsafeKeys(parsed)) return null;
        return parsed;
    } catch {
        return null;
    }
}
