import { getToken, resolveApiUrl } from './api.js';

function extractFilename(dispositionHeader, fallbackFilename) {
    const raw = String(dispositionHeader || '');
    const utfMatch = raw.match(/filename\*=UTF-8''([^;\r\n]+)/i);
    if (utfMatch?.[1]) {
        try {
            return decodeURIComponent(utfMatch[1]).replace(/[/\\]/g, '-');
        } catch {
            // Fall through to plain filename match
        }
    }
    const plainMatch = raw.match(/filename="?([^";\r\n]+)"?/i);
    return plainMatch?.[1]?.replace(/[/\\]/g, '-') || fallbackFilename;
}

/**
 * Fetches a binary report/certificate file using the stored Bearer token
 * and triggers a browser file download safely.
 */
export async function downloadWithAuth(path, fallbackFilename = 'skillbridge-export.pdf') {
    const baseUrl = resolveApiUrl();
    const cleanPath = String(path || '').startsWith('/') ? path : `/${path}`;
    const token = getToken();

    const response = await fetch(`${baseUrl}${cleanPath}`, {
        method: 'GET',
        headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {})
        }
    });

    if (!response.ok) {
        let message = `Download failed (HTTP ${response.status})`;
        try {
            const data = await response.json();
            message = data?.error?.message || data?.error || message;
        } catch {
            // Keep HTTP status fallback
        }
        const error = new Error(message);
        error.status = response.status;
        throw error;
    }

    const blob = await response.blob();
    const filename = extractFilename(response.headers.get('content-disposition'), fallbackFilename);

    if (typeof document !== 'undefined' && typeof URL !== 'undefined') {
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = objectUrl;
        link.setAttribute('download', filename);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(objectUrl);
    }

    return { filename, size: blob.size, contentType: blob.type };
}
