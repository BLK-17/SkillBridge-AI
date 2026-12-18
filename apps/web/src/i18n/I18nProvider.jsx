/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { LOCALE_META, SUPPORTED_LOCALES } from './translations';
import {
    LOCALE_STORAGE_KEY,
    formatLocaleCurrency,
    formatLocaleDate,
    formatLocaleNumber,
    normalizeLocaleCode,
    readStoredLocale,
    translateKey
} from './i18nUtils';

const I18nContext = createContext({
    locale: 'en',
    setLocale: () => {},
    locales: SUPPORTED_LOCALES.map((code) => LOCALE_META[code]),
    t: (key, fallback, vars) => translateKey('en', key, fallback, vars),
    formatDate: (value, opts) => formatLocaleDate('en', value, opts),
    formatNumber: (value, opts) => formatLocaleNumber('en', value, opts),
    formatCurrency: (value, currency) => formatLocaleCurrency('en', value, currency)
});

export function I18nProvider({ children, initialLocale = null }) {
    const [locale, setLocaleState] = useState(() =>
        initialLocale ? normalizeLocaleCode(initialLocale) : readStoredLocale()
    );

    const setLocale = useCallback((nextLocale) => {
        const normalized = normalizeLocaleCode(nextLocale);
        setLocaleState(normalized);
        try {
            if (typeof localStorage !== 'undefined') {
                localStorage.setItem(LOCALE_STORAGE_KEY, normalized);
            }
        } catch {
            // Ignore storage write failures
        }
    }, []);

    useEffect(() => {
        if (typeof document !== 'undefined' && document.documentElement) {
            document.documentElement.lang = LOCALE_META[locale]?.intlLocale || 'en-IN';
        }
    }, [locale]);

    const value = useMemo(
        () => ({
            locale,
            setLocale,
            locales: SUPPORTED_LOCALES.map((code) => LOCALE_META[code]),
            t: (key, fallback = '', vars = null) => translateKey(locale, key, fallback, vars),
            formatDate: (val, opts) => formatLocaleDate(locale, val, opts),
            formatNumber: (val, opts) => formatLocaleNumber(locale, val, opts),
            formatCurrency: (val, currency) => formatLocaleCurrency(locale, val, currency)
        }),
        [locale, setLocale]
    );

    return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
    return useContext(I18nContext);
}
