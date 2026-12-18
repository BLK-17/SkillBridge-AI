import { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText, Globe } from 'lucide-react';
import { api } from '../lib/api';
import { downloadWithAuth } from '../lib/exportClient';
import { useI18n } from '../i18n/I18nProvider';
import { ActionButton, Card, Header, ToastBanner } from './UI';

const FORMAT_OPTIONS = [
    { id: 'pdf', label: 'PDF Document (.pdf)', icon: FileText },
    { id: 'csv', label: 'CSV Spreadsheet (.csv)', icon: FileSpreadsheet },
    { id: 'xlsx', label: 'Excel Workbook (.xlsx)', icon: FileSpreadsheet }
];

export default function ReportExportCenter({ role = 'student' }) {
    const { locale, locales, t } = useI18n();
    const [templates, setTemplates] = useState([]);
    const [selectedTemplate, setSelectedTemplate] = useState('');
    const [format, setFormat] = useState('pdf');
    const [reportLocale, setReportLocale] = useState(locale);
    const [loading, setLoading] = useState(true);
    const [downloading, setDownloading] = useState(false);
    const [status, setStatus] = useState(null);

    useEffect(() => {
        setReportLocale(locale);
    }, [locale]);

    useEffect(() => {
        let active = true;
        setLoading(true);
        api(`/reports/templates?locale=${encodeURIComponent(reportLocale)}`)
            .then((data) => {
                if (!active) return;
                const list = Array.isArray(data?.templates) ? data.templates : [];
                setTemplates(list);
                if (list.length && !list.some((item) => item.id === selectedTemplate)) {
                    setSelectedTemplate(list[0].id);
                }
            })
            .catch((err) => {
                if (!active) return;
                setStatus({ variant: 'error', message: err?.message || t('reports.error') });
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [reportLocale, role, selectedTemplate, t]);

    const currentTemplate = templates.find((item) => item.id === selectedTemplate) || templates[0] || null;

    const handleDownload = async () => {
        if (!currentTemplate || downloading) return;
        setDownloading(true);
        setStatus(null);
        try {
            const query = `?format=${encodeURIComponent(format)}&locale=${encodeURIComponent(reportLocale)}`;
            const result = await downloadWithAuth(
                `${currentTemplate.endpoint}${query}`,
                `${currentTemplate.filenameBase}-${reportLocale}.${format}`
            );
            setStatus({
                variant: 'success',
                message: `${t('reports.success')} (${result.filename})`
            });
        } catch (err) {
            setStatus({
                variant: 'error',
                message: err?.message || t('reports.error')
            });
        } finally {
            setDownloading(false);
        }
    };

    return (
        <div className="space-y-6">
            <Header
                eyebrow={t('nav.reports', 'Reports & Exports')}
                title={t('reports.title', 'Professional Reports & Exports')}
                description={t('reports.subtitle')}
            />

            {status && (
                <ToastBanner
                    variant={status.variant}
                    message={status.message}
                    onDismiss={() => setStatus(null)}
                />
            )}

            <Card>
                <div className="grid gap-5 md:grid-cols-3">
                    <div>
                        <label htmlFor="report-template-select" className="block text-xs font-semibold uppercase tracking-wide text-muted mb-2">
                            {t('reports.templateLabel', 'Report Template')}
                        </label>
                        <select
                            id="report-template-select"
                            value={selectedTemplate}
                            disabled={loading || !templates.length}
                            onChange={(e) => setSelectedTemplate(e.target.value)}
                            className="w-full rounded-xl border border-border bg-white px-3.5 py-2.5 text-sm text-ink"
                        >
                            {templates.map((tpl) => (
                                <option key={tpl.id} value={tpl.id}>
                                    {tpl.title}
                                </option>
                            ))}
                        </select>
                        {currentTemplate?.description && (
                            <p className="mt-2 text-xs text-muted leading-relaxed">{currentTemplate.description}</p>
                        )}
                    </div>

                    <div>
                        <label htmlFor="report-format-select" className="block text-xs font-semibold uppercase tracking-wide text-muted mb-2">
                            {t('reports.formatLabel', 'Export Format')}
                        </label>
                        <select
                            id="report-format-select"
                            value={format}
                            onChange={(e) => setFormat(e.target.value)}
                            className="w-full rounded-xl border border-border bg-white px-3.5 py-2.5 text-sm text-ink"
                        >
                            {FORMAT_OPTIONS.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                    {opt.label}
                                </option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label htmlFor="report-locale-select" className="block text-xs font-semibold uppercase tracking-wide text-muted mb-2">
                            <span className="inline-flex items-center gap-1.5">
                                <Globe size={13} aria-hidden="true" />
                                {t('reports.localeLabel', 'Report Language')}
                            </span>
                        </label>
                        <select
                            id="report-locale-select"
                            value={reportLocale}
                            onChange={(e) => setReportLocale(e.target.value)}
                            className="w-full rounded-xl border border-border bg-white px-3.5 py-2.5 text-sm text-ink"
                        >
                            {locales.map((loc) => (
                                <option key={loc.code} value={loc.code}>
                                    {loc.nativeName} ({loc.name})
                                </option>
                            ))}
                        </select>
                    </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4">
                    <p className="text-xs text-muted">
                        Authenticated role export · Formula-safe CSV/XLSX · Deterministic multi-page PDF 1.4
                    </p>
                    <ActionButton
                        type="button"
                        variant="primary"
                        icon={Download}
                        loading={downloading}
                        disabled={loading || !currentTemplate}
                        onClick={handleDownload}
                    >
                        {downloading ? t('reports.downloading', 'Generating report…') : t('reports.downloadBtn', 'Download Report')}
                    </ActionButton>
                </div>
            </Card>
        </div>
    );
}
