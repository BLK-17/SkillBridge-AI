import { LOCALE_META, SUPPORTED_LOCALES, translations } from './translations.js';

export const LOCALE_STORAGE_KEY = 'skillbridge_locale';

export function normalizeLocaleCode(raw) {
    const base = String(raw || 'en').trim().toLowerCase().split(/[-_]/)[0];
    return SUPPORTED_LOCALES.includes(base) ? base : 'en';
}

export function readStoredLocale() {
    try {
        if (typeof localStorage !== 'undefined') {
            return normalizeLocaleCode(localStorage.getItem(LOCALE_STORAGE_KEY) || 'en');
        }
    } catch {
        // Ignore storage restriction errors in sandboxed contexts
    }
    return 'en';
}

export function translateKey(locale, key, fallback = '', vars = null) {
    const code = normalizeLocaleCode(locale);
    const dict = translations[code] || translations.en;
    let template = dict[key] ?? translations.en[key] ?? (fallback || key);
    if (vars && typeof vars === 'object') {
        for (const [varName, val] of Object.entries(vars)) {
            template = template.replaceAll(`{{${varName}}}`, String(val ?? ''));
        }
    }
    return template;
}

export function formatLocaleNumber(locale, value, options = {}) {
    const code = normalizeLocaleCode(locale);
    const intlLocale = LOCALE_META[code]?.intlLocale || 'en-IN';
    const num = Number(value);
    if (!Number.isFinite(num)) return '0';
    return new Intl.NumberFormat(intlLocale, options).format(num);
}

export function formatLocaleCurrency(locale, value, currency = 'INR') {
    const code = normalizeLocaleCode(locale);
    const intlLocale = LOCALE_META[code]?.intlLocale || 'en-IN';
    const num = Number(value);
    if (!Number.isFinite(num)) return '₹0';
    return new Intl.NumberFormat(intlLocale, {
        style: 'currency',
        currency,
        maximumFractionDigits: 0
    }).format(num);
}

export function formatLocaleDate(locale, value, options = { dateStyle: 'medium' }) {
    if (!value) return '-';
    const date = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(date.getTime())) return '-';
    const code = normalizeLocaleCode(locale);
    const intlLocale = LOCALE_META[code]?.intlLocale || 'en-IN';
    return new Intl.DateTimeFormat(intlLocale, options).format(date);
}
