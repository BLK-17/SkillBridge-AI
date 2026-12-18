import { Globe } from 'lucide-react';
import { useI18n } from '../i18n/I18nProvider';

export default function LanguageSelector({ compact = false, className = '' }) {
    const { locale, setLocale, locales, t } = useI18n();

    return (
        <div className={`inline-flex items-center gap-2 ${className}`}>
            <Globe size={15} className="text-teal shrink-0" aria-hidden="true" />
            <label htmlFor="sb-locale-select" className={compact ? 'sr-only' : 'text-xs font-medium text-muted'}>
                {t('i18n.language', 'Language')}
            </label>
            <select
                id="sb-locale-select"
                value={locale}
                onChange={(event) => setLocale(event.target.value)}
                aria-label={t('i18n.language', 'Language')}
                className="rounded-lg border border-border bg-white/90 px-2.5 py-1.5 text-xs font-medium text-ink shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal"
            >
                {locales.map((item) => (
                    <option key={item.code} value={item.code}>
                        {item.nativeName} ({item.name})
                    </option>
                ))}
            </select>
        </div>
    );
}
