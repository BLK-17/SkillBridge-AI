import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { AppError, ValidationError } from '../../middleware/errorHandler.js';

const MAX_RESPONSE_BYTES = 4096;
const BLOCKED_INTERNAL_HOSTNAMES = new Set([
    'postgres',
    'redis',
    'mongodb',
    'mongo',
    'metadata',
    'metadata.google.internal',
    'metadata.internal',
    'kubernetes.default',
    'kubernetes.default.svc'
]);

/**
 * Resolves the 32-byte AES-256-GCM encryption key from WEBHOOK_ENCRYPTION_KEY.
 * Fails closed when absent — never falls back to a hardcoded secret.
 */
function resolveEncryptionKey(env = process.env) {
    const raw = String(env.WEBHOOK_ENCRYPTION_KEY || '').trim();
    if (!raw) {
        throw new AppError(
            'WEBHOOK_ENCRYPTION_KEY is not configured; webhook signing secrets cannot be stored securely.',
            500,
            'WEBHOOK_KEY_MISSING'
        );
    }
    if (/^[0-9a-f]{64}$/i.test(raw)) {
        return Buffer.from(raw, 'hex');
    }
    try {
        const b64 = Buffer.from(raw, 'base64');
        if (b64.length === 32) return b64;
    } catch {
        // fall through to SHA-256 derivation
    }
    return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

export function generateWebhookSecret() {
    return `sbwh_${crypto.randomBytes(32).toString('base64url')}`;
}

export function hashWebhookSecret(plainSecret) {
    return crypto.createHash('sha256').update(String(plainSecret || ''), 'utf8').digest('hex');
}

export function encryptWebhookSecret(plainSecret, env = process.env) {
    const key = resolveEncryptionKey(env);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const ciphertext = Buffer.concat([cipher.update(String(plainSecret), 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${ciphertext.toString('base64')}`;
}

export function decryptWebhookSecret(envelope, env = process.env) {
    const parts = String(envelope || '').split(':');
    if (parts.length !== 4 || parts[0] !== 'v1') {
        throw new AppError('Stored webhook secret envelope is invalid.', 500, 'WEBHOOK_SECRET_INVALID');
    }
    const key = resolveEncryptionKey(env);
    const iv = Buffer.from(parts[1], 'base64');
    const tag = Buffer.from(parts[2], 'base64');
    const ciphertext = Buffer.from(parts[3], 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

/**
 * Signs exact serialized rawBody using HMAC-SHA256 over `${timestamp}.${rawBody}`.
 */
export function signWebhookPayload({ secret, timestamp, rawBody }) {
    const signingInput = `${timestamp}.${rawBody}`;
    const mac = crypto.createHmac('sha256', String(secret)).update(signingInput, 'utf8').digest('hex');
    return `sha256=${mac}`;
}

/**
 * Constant-time HMAC-SHA256 signature verification with replay window validation.
 */
export function verifyWebhookSignature({ secret, timestamp, rawBody, signature, maxAgeSeconds = 300, nowSeconds = Math.floor(Date.now() / 1000) }) {
    const ts = Number(timestamp);
    if (!Number.isFinite(ts) || Math.abs(nowSeconds - ts) > maxAgeSeconds) {
        return { valid: false, reason: 'timestamp_out_of_window' };
    }
    if (typeof signature !== 'string' || !signature.startsWith('sha256=')) {
        return { valid: false, reason: 'malformed_signature' };
    }
    const expected = signWebhookPayload({ secret, timestamp: ts, rawBody });
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signature, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return { valid: false, reason: 'signature_mismatch' };
    }
    return { valid: true, reason: null };
}

function isBlockedIpv4(ip) {
    const parts = ip.split('.').map((p) => Number.parseInt(p, 10));
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8 private
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 private
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 private
    if (a === 192 && b === 0 && parts[2] === 0) return true;
    if (a === 198 && (b === 18 || b === 19)) return true; // benchmark
    if (a >= 224) return true; // multicast & reserved
    return false;
}

function isLoopbackIp(ip) {
    const lower = String(ip || '').toLowerCase();
    if (lower === '::1') return true;
    if (lower.startsWith('::ffff:')) {
        const mapped = lower.slice(7);
        return mapped.startsWith('127.');
    }
    return net.isIPv4(lower) && lower.startsWith('127.');
}

export function isBlockedIp(ip, { allowLoopback = false } = {}) {
    const clean = String(ip || '').trim().toLowerCase().split('%')[0];
    const family = net.isIP(clean);
    if (!family) return true; // Fail closed on unparseable address
    if (allowLoopback && isLoopbackIp(clean)) return false;

    if (family === 4) {
        return isBlockedIpv4(clean);
    }

    // IPv6 checks
    if (clean === '::' || clean === '::1') return true;
    if (clean.startsWith('::ffff:')) {
        const v4 = clean.slice(7);
        if (net.isIPv4(v4)) return isBlockedIpv4(v4);
        // Handle hex-encoded ::ffff:7f00:1
        const hexParts = v4.split(':');
        if (hexParts.length === 2) {
            const hi = Number.parseInt(hexParts[0], 16);
            const lo = Number.parseInt(hexParts[1], 16);
            if (Number.isInteger(hi) && Number.isInteger(lo)) {
                const decoded = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
                return isBlockedIpv4(decoded);
            }
        }
        return true;
    }
    if (/^(fc|fd)/i.test(clean)) return true; // Unique local address fc00::/7
    if (/^fe[89ab]/i.test(clean)) return true; // Link-local fe80::/10
    if (clean.startsWith('ff')) return true; // Multicast ff00::/8
    return false;
}

export function isLocalHttpPermitted(env = process.env) {
    return env.NODE_ENV !== 'production' && String(env.WEBHOOK_ALLOW_LOCAL_HTTP || '').toLowerCase() === 'true';
}

/**
 * Validates webhook URL syntax, scheme, internal hostnames, and ALL resolved DNS IPs.
 * Fails closed against SSRF, cloud metadata, loopback, private IPs, and Docker services.
 */
export async function validateWebhookUrl(rawUrl, options = {}) {
    const env = options.env || process.env;
    const allowLocalHttp = options.allowLocalHttp ?? isLocalHttpPermitted(env);
    const lookupFn = options.lookupFn || ((host) => dns.lookup(host, { all: true, verbatim: true }));

    let parsed;
    try {
        parsed = new URL(String(rawUrl || '').trim());
    } catch {
        throw new ValidationError('Invalid webhook URL.');
    }

    if (parsed.username || parsed.password) {
        throw new ValidationError('Webhook URLs must not contain embedded credentials.');
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        throw new ValidationError('Webhook URL must use HTTPS (or HTTP only when local testing is enabled).');
    }
    if (parsed.protocol === 'http:' && !allowLocalHttp) {
        throw new ValidationError('Webhook endpoints must use HTTPS.');
    }

    const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (!hostname) {
        throw new ValidationError('Webhook URL hostname is required.');
    }
    if (
        BLOCKED_INTERNAL_HOSTNAMES.has(hostname) ||
        hostname.endsWith('.internal') ||
        hostname.endsWith('.local') ||
        hostname.endsWith('.localhost')
    ) {
        if (!(allowLocalHttp && (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1'))) {
            throw new ValidationError('Webhook URL points to a blocked internal hostname.');
        }
    }

    // If literal IP, validate directly without DNS lookup
    const literalFamily = net.isIP(hostname);
    let addresses = [];
    if (literalFamily) {
        const allowLoop = allowLocalHttp && parsed.protocol === 'http:' && isLoopbackIp(hostname);
        if (isBlockedIp(hostname, { allowLoopback: allowLoop })) {
            throw new ValidationError('Webhook URL resolves to a blocked private, loopback, or metadata IP address.');
        }
        addresses = [{ address: hostname, family: literalFamily }];
    } else {
        if (hostname === 'localhost' && !(allowLocalHttp && parsed.protocol === 'http:')) {
            throw new ValidationError('Localhost webhook endpoints are blocked.');
        }
        try {
            const resolved = await lookupFn(hostname);
            if (!Array.isArray(resolved) || resolved.length === 0) {
                throw new ValidationError('Webhook hostname did not resolve to any IP address.');
            }
            for (const entry of resolved) {
                const allowLoop = allowLocalHttp && parsed.protocol === 'http:' && isLoopbackIp(entry.address);
                if (isBlockedIp(entry.address, { allowLoopback: allowLoop })) {
                    throw new ValidationError('Webhook hostname resolves to a blocked private, loopback, or metadata IP address.');
                }
            }
            addresses = resolved;
        } catch (err) {
            if (err instanceof ValidationError) throw err;
            throw new ValidationError('Unable to resolve webhook hostname safely (fail-closed).');
        }
    }

    return { parsedUrl: parsed, resolvedAddresses: addresses };
}

/**
 * Performs an SSRF-safe outbound HTTP(S) POST request:
 *  - Re-validates URL & DNS immediately before connecting.
 *  - Pins socket connection strictly to the validated IP (blocks TOCTOU DNS rebinding).
 *  - Disables redirects (3xx treated as delivery failure — never auto-followed).
 *  - Enforces strict timeout & caps response body read at 4 KB.
 */
export async function safeWebhookPost({ url, rawBody, headers, timeoutMs = 10000, allowLocalHttp, env = process.env, lookupFn }) {
    const { parsedUrl, resolvedAddresses } = await validateWebhookUrl(url, { allowLocalHttp, env, lookupFn });
    const pinned = resolvedAddresses[0];
    const transport = parsedUrl.protocol === 'https:' ? https : http;
    const bodyBuf = Buffer.from(String(rawBody || ''), 'utf8');
    const boundedTimeout = Math.max(1000, Math.min(30000, Number(timeoutMs) || 10000));

    return new Promise((resolve, reject) => {
        const startedAt = Date.now();
        const req = transport.request(
            {
                protocol: parsedUrl.protocol,
                hostname: parsedUrl.hostname,
                port: parsedUrl.port || (parsedUrl.protocol === 'https:' ? 443 : 80),
                path: `${parsedUrl.pathname}${parsedUrl.search}`,
                method: 'POST',
                timeout: boundedTimeout,
                lookup: (_host, opts, cb) => {
                    if (opts && opts.all) {
                        cb(null, [{ address: pinned.address, family: pinned.family }]);
                    } else {
                        cb(null, pinned.address, pinned.family);
                    }
                },
                headers: {
                    ...headers,
                    'Content-Length': bodyBuf.length,
                    'User-Agent': 'SkillBridge-Webhook/1.0'
                }
            },
            (res) => {
                const chunks = [];
                let totalBytes = 0;
                res.on('data', (chunk) => {
                    if (totalBytes < MAX_RESPONSE_BYTES) {
                        const slice = chunk.slice(0, MAX_RESPONSE_BYTES - totalBytes);
                        chunks.push(slice);
                        totalBytes += slice.length;
                    }
                });
                res.on('end', () => {
                    const durationMs = Date.now() - startedAt;
                    const statusCode = Number(res.statusCode || 0);
                    const excerpt = Buffer.concat(chunks).toString('utf8').replace(/\s+/g, ' ').slice(0, 400);
                    // Reject redirects strictly (never follow 3xx!)
                    if (statusCode >= 300 && statusCode < 400) {
                        resolve({
                            ok: false,
                            statusCode,
                            durationMs,
                            responseExcerpt: excerpt,
                            errorMessage: 'Redirects are blocked for outbound webhooks (SSRF protection).'
                        });
                        return;
                    }
                    resolve({
                        ok: statusCode >= 200 && statusCode < 300,
                        statusCode,
                        durationMs,
                        responseExcerpt: excerpt,
                        errorMessage: statusCode >= 200 && statusCode < 300 ? null : `HTTP ${statusCode}`
                    });
                });
            }
        );

        req.on('timeout', () => {
            req.destroy(new Error(`Webhook request timed out after ${boundedTimeout}ms`));
        });
        req.on('error', (err) => {
            reject(err);
        });
        req.write(bodyBuf);
        req.end();
    });
}
