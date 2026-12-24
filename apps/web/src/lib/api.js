import { createRequestCache } from './requestCache.js';
const DEFAULT_API_URL =
    typeof window !== 'undefined' && window.location
        ? '/api'
        : 'http://localhost:4000/api';

export function resolveApiUrl() {
    const configuredUrl =
        String(
            (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL) ||
            ''
        ).trim();

    if (configuredUrl) {
        const normalizedUrl = configuredUrl.replace(/\/+$/, '');
        return /\/api$/i.test(normalizedUrl) ? normalizedUrl : `${normalizedUrl}/api`;
    }

    return DEFAULT_API_URL;
}

const API =
    resolveApiUrl();


const AUTH_EVENT =
    'skillbridge-auth-changed';


const VALID_ROLES = new Set([
    'student',
    'college',
    'industry'
]);

const SESSION_ROLES = new Set([
    'student',
    'college',
    'industry',
    'admin',
    'faculty'
]);


/*
 * ============================================================
 * IN-MEMORY RESPONSE CACHE (QuizHub pattern transfer)
 * ============================================================
 *
 * Provides zero-layout-shift navigation by caching GET responses
 * in memory with route-specific TTLs.
 *
 * - cachedFetch(path): Returns cached data if within TTL, else fetches fresh
 * - getCacheSync(path): Synchronous read for useState initializers
 * - invalidateCache(pattern): Clears matching cache entries on writes
 * ============================================================
 */

const responseCache = createRequestCache();
let cacheSession;

function syncCacheSession() {
    const currentSession = getToken();
    if (currentSession !== cacheSession) {
        responseCache.invalidate();
        cacheSession = currentSession;
    }
}

const CACHE_TTLS = {
    '/intelligence/':     60000,   // 60s — market data changes slowly
    '/students/me':       30000,   // 30s — profile data
    '/college/me':        45000,   // 45s — college data
    '/industry/':         30000,   // 30s — industry data
    '/roadmap/me':        30000,   // 30s — roadmap data
};

function getCacheTTL(path) {
    for (const [prefix, ttl] of Object.entries(CACHE_TTLS)) {
        if (path.startsWith(prefix)) return ttl;
    }
    return 0; // No caching by default
}

/**
 * Synchronous cache read for useState initializers.
 * Usage: const [data, setData] = useState(() => getCacheSync('/students/me'))
 */
export function getCacheSync(path) {
    syncCacheSession();
    return responseCache.read(path)?.data ?? null;
}

export function cachedFetch(path, options = {}) {
    syncCacheSession();
    const ttl = getCacheTTL(path);
    const method = String(options.method || 'GET').toUpperCase();
    // Custom headers/signals may describe a distinct request or cancellation owner.
    if (!ttl || method !== 'GET' || options.headers || options.signal || options.cache === 'no-store') {
        return api(path, options);
    }
    return responseCache.fetch(path, ttl, () => api(path, options));
}

export function invalidateCache(prefix = '') {
    responseCache.invalidate(prefix);
}


/*
 * ============================================================
 * AUTH EVENT
 * ============================================================
 */

function notifyAuthChanged(
    type = 'updated'
) {

    try {

        window.dispatchEvent(
            new CustomEvent(
                AUTH_EVENT,
                {
                    detail: {
                        type
                    }
                }
            )
        );

    } catch (error) {

        console.warn(
            'Unable to dispatch auth event:',
            error
        );

    }

}


/*
 * ============================================================
 * ROLE HELPERS
 * ============================================================
 */

export function normalizeRole(role) {

    return String(
        role || ''
    )
        .trim()
        .toLowerCase();

}


export function isValidRole(role) {

    return VALID_ROLES.has(
        normalizeRole(role)
    );

}


function isSessionRole(role) {

    return SESSION_ROLES.has(
        normalizeRole(role)
    );

}


export function getRoleHome(role) {

    const normalizedRole =
        normalizeRole(role);


    if (
        isSessionRole(
            normalizedRole
        )
    ) {

        return `/${normalizedRole}`;

    }


    return '/login';

}


/*
 * ============================================================
 * TOKEN HELPERS
 * ============================================================
 */

export function getToken() {

    return localStorage.getItem(
        'skillbridge_token'
    );

}


export function setToken(token) {
    invalidateCache();

    if (!token) {

        return;

    }


    localStorage.setItem(
        'skillbridge_token',
        token
    );

}


export function removeToken() {
    invalidateCache();

    localStorage.removeItem(
        'skillbridge_token'
    );

}


/*
 * ============================================================
 * USER HELPERS
 * ============================================================
 */

export function getCurrentUser() {

    const rawUser =
        localStorage.getItem(
            'skillbridge_user'
        );


    if (!rawUser) {

        return null;

    }


    try {

        const user =
            JSON.parse(
                rawUser
            );


        if (
            !user ||
            !user.id ||
            !isSessionRole(
                user.role
            )
        ) {

            localStorage.removeItem(
                'skillbridge_user'
            );

            return null;

        }


        return {
            ...user,

            role:
                normalizeRole(
                    user.role
                )
        };

    } catch {

        localStorage.removeItem(
            'skillbridge_user'
        );

        return null;

    }

}


export function setCurrentUser(user) {

    if (
        !user ||
        !user.id ||
        !isSessionRole(
            user.role
        )
    ) {

        return false;

    }


    const normalizedUser = {

        ...user,

        userId:
            user.userId ||
            user.id,

        role:
            normalizeRole(
                user.role
            )

    };


    localStorage.setItem(
        'skillbridge_user',
        JSON.stringify(
            normalizedUser
        )
    );


    return true;

}


export function removeCurrentUser() {

    localStorage.removeItem(
        'skillbridge_user'
    );

}


/*
 * ============================================================
 * AUTH STORAGE
 * ============================================================
 */

export function saveAuth(data) {

    if (
        !data?.token ||
        !data?.user
    ) {

        throw new Error(
            'Invalid authentication response'
        );

    }


    if (
        !isSessionRole(
            data.user.role
        )
    ) {

        throw new Error(
            'Authentication response contains an invalid role'
        );

    }


    /*
     * Always replace the previous session.
     */

    clearAuth(
        false
    );


    setToken(
        data.token
    );


    setCurrentUser(
        data.user
    );


    notifyAuthChanged(
        'login'
    );

}


export function clearAuth(
    notify = true
) {

    removeToken();

    removeCurrentUser();

    /* Flush response cache on session end */
    invalidateCache();

    if (notify) {

        notifyAuthChanged(
            'logout'
        );

    }

}


/*
 * ============================================================
 * API REQUEST
 * ============================================================
 */

export async function api(
    path,
    options = {}
) {

    const token =
        getToken();


    /*
     * Support both JSON and FormData.
     *
     * FormData must NOT receive a manually
     * assigned Content-Type.
     */

    const isFormData =
        typeof FormData !== 'undefined' &&
        options.body instanceof FormData;

    const isJsonBody =
        options.body != null &&
        typeof options.body === 'object' &&
        !isFormData &&
        !(typeof Blob !== 'undefined' && options.body instanceof Blob) &&
        !(typeof ArrayBuffer !== 'undefined' && options.body instanceof ArrayBuffer) &&
        !(typeof URLSearchParams !== 'undefined' && options.body instanceof URLSearchParams);

    const requestBody = isJsonBody
        ? JSON.stringify(options.body)
        : options.body;

    const headers = {

        ...(isFormData
            ? {}
            : {
                'Content-Type':
                    'application/json'
            }),

        ...(options.headers || {})

    };


    /*
     * ============================================================
     * AUTHORIZATION
     * ============================================================
     */

    if (token) {

        headers.Authorization =
            `Bearer ${token}`;

    }


    /*
     * ============================================================
     * CLEAN REQUEST PATH
     * ============================================================
     */

    const cleanPath =
        String(
            path || ''
        ).startsWith('/')
            ? String(path)
            : `/${String(path)}`;


    /*
     * ============================================================
     * FINAL URL
     *
     * Example:
     *
     * API:
     * http://192.168.10.31:4000/api
     *
     * Path:
     * /auth/login
     *
     * Result:
     * http://192.168.10.31:4000/api/auth/login
     * ============================================================
     */

    const requestUrl =
        `${API}${cleanPath}`;


    let response;


    try {

        response =
            await fetch(
                requestUrl,
                {
                    ...options,
                    headers,
                    ...(requestBody !== undefined ? { body: requestBody } : {})
                }
            );

    } catch (error) {

        console.error(
            'SkillBridge API connection error:',
            error
        );


        throw new Error(
            'We could not connect to SkillBridge. Check your connection and try again.',
            { cause: error }
        );

    }


    /*
     * ============================================================
     * READ RESPONSE
     * ============================================================
     */

    let data;

    try {

        data =
            await response.json();

    } catch {

        data = null;

    }


    /*
     * ============================================================
     * EXPIRED / INVALID SESSION
     * ============================================================
 */

    if (
        response.status === 401 && token === getToken()
    ) {

        clearAuth();

    }


    /*
     * ============================================================
     * API ERROR
     * ============================================================
 */

    if (
        !response.ok
    ) {

        const message =
            (typeof data?.error === 'string' ? data.error : data?.error?.message) ||
            data?.message ||
            `Request failed (${response.status})`;


        const error =
            new Error(
                message
            );


        error.status =
            response.status;
        error.code = data?.error?.code || data?.code;


        error.data =
            data;


        throw error;

    }


    if (!['GET', 'HEAD', 'OPTIONS'].includes(String(options.method || 'GET').toUpperCase())) invalidateCache();

    return data;

}


/*
 * ============================================================
 * AUTH API
 * ============================================================
 */

export async function register({
    name,
    email,
    password,
    role
}) {

    clearAuth(
        false
    );


    const data =
        await api(
            '/auth/register',
            {
                method: 'POST',

                body:
                    JSON.stringify({

                        name:
                            String(
                                name || ''
                            ).trim(),

                        email:
                            String(
                                email || ''
                            ).trim()
                            .toLowerCase(),

                        password,

                        role:
                            normalizeRole(
                                role
                            )

                    })

            }
        );


    saveAuth(
        data
    );


    return data;

}


export async function login({
    email,
    password
}) {

    clearAuth(
        false
    );


    const data =
        await api(
            '/auth/login',
            {
                method: 'POST',

                body:
                    JSON.stringify({

                        email:
                            String(
                                email || ''
                            ).trim()
                            .toLowerCase(),

                        password

                    })

            }
        );


    saveAuth(
        data
    );


    return data;

}


/*
 * ============================================================
 * CURRENT USER
 * ============================================================
 */

export async function getMe() {

    return api(
        '/auth/me'
    );

}


/*
 * ============================================================
 * LOGOUT
 * ============================================================
 */

export async function logout() {
    // Keep the current session available to retry if durable revocation fails.
    const session = getToken();
    await api('/auth/logout', { method: 'POST' });
    if (getToken() !== session) return false;
    clearAuth();
    return true;
}


/*
 * ============================================================
 * AUTH EVENT HELPERS
 * ============================================================
 */

export function onAuthChanged(
    callback
) {

    if (
        typeof window ===
        'undefined'
    ) {

        return () => {};

    }


    const handler =
        event => {

            callback(
                event?.detail ||
                {}
            );

        };


    window.addEventListener(
        AUTH_EVENT,
        handler
    );


    return () => {

        window.removeEventListener(
            AUTH_EVENT,
            handler
        );

    };

}
