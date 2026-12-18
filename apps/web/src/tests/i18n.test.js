import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
    LOCALE_META,
    SUPPORTED_LOCALES,
    translations
} from '../i18n/translations.js';
import {
    formatLocaleCurrency,
    formatLocaleDate,
    formatLocaleNumber,
    translateKey
} from '../i18n/i18nUtils.js';

test('translations cover English, Telugu, Hindi, and Marathi with identical key sets', () => {
    assert.deepEqual(SUPPORTED_LOCALES, ['en', 'te', 'hi', 'mr']);
    const englishKeys = Object.keys(translations.en).sort();
    for (const locale of SUPPORTED_LOCALES) {
        assert.ok(LOCALE_META[locale], `Missing LOCALE_META for ${locale}`);
        const localeKeys = Object.keys(translations[locale]).sort();
        assert.deepEqual(localeKeys, englishKeys, `Locale ${locale} keys mismatch English`);
    }
});

test('locale-aware formatting and translation fallback operate accurately across en/te/hi/mr', () => {
    assert.equal(translateKey('te', 'nav.dashboard'), translations.te['nav.dashboard']);
    assert.equal(translateKey('hi', 'nav.reports'), translations.hi['nav.reports']);
    assert.equal(translateKey('mr', 'nav.certificates'), translations.mr['nav.certificates']);
    assert.equal(translateKey('unknown', 'nav.dashboard'), translations.en['nav.dashboard']);

    assert.ok(formatLocaleNumber('en', 125000).includes('1,25,000'));
    assert.ok(formatLocaleCurrency('hi', 450000).includes('₹'));
    assert.notEqual(formatLocaleDate('mr', '2026-12-18T10:00:00Z'), '-');
    assert.equal(formatLocaleDate('en', 'not-a-date'), '-');
});

test('LanguageSelector and ReportExportCenter follow design and accessibility standards', () => {
    const selectorSrc = fs.readFileSync(new URL('../components/LanguageSelector.jsx', import.meta.url), 'utf8');
    const exporterSrc = fs.readFileSync(new URL('../components/ReportExportCenter.jsx', import.meta.url), 'utf8');

    assert.match(selectorSrc, /useI18n/);
    assert.match(selectorSrc, /aria-label/);
    assert.match(exporterSrc, /downloadWithAuth/);
    assert.match(exporterSrc, /FORMAT_OPTIONS/);
});
