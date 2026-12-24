import { Router } from 'express';
import { authenticateToken, requireRole } from '../middleware/authMiddleware.js';
import { ValidationError } from '../middleware/errorHandler.js';
import { buildPdfReport } from '../services/reporting/pdfBuilder.js';
import { buildCsvBuffer, buildXlsxBuffer } from '../services/reporting/exportBuilders.js';
import {
    buildCollegeCurriculumReport,
    buildIndustryWorkforceReport,
    buildStudentCareerReport,
    getTemplatesForRole,
    normalizeLocale
} from '../services/reporting/reportTemplates.js';
import {
    buildCollegeNaacNbaReportData,
    buildCollegePlacementReportData,
    renderNaacNbaPdf,
    renderPlacementCsv,
    renderPlacementPdf
} from '../services/reporting/placementAndNaacReports.js';
import { logAudit } from '../services/audit.js';

const SUPPORTED_FORMATS = new Set(['pdf', 'csv', 'xlsx']);

function parseFormat(raw) {
    const format = String(raw || 'pdf').trim().toLowerCase();
    if (!SUPPORTED_FORMATS.has(format)) {
        throw new ValidationError(`Unsupported report format "${format}". Choose pdf, csv, or xlsx.`);
    }
    return format;
}

function sendExport(res, report, format) {
    const baseName = String(report.filenameBase || 'skillbridge-report').replace(/[^a-zA-Z0-9._-]/g, '-');
    let buffer;
    let contentType;
    let ext;

    if (format === 'pdf') {
        buffer = buildPdfReport({
            title: report.title,
            subtitle: report.subtitle,
            generatedAt: report.generatedAt,
            metadata: report.metadata,
            sections: report.sections
        });
        contentType = 'application/pdf';
        ext = 'pdf';
    } else if (format === 'csv') {
        buffer = buildCsvBuffer(report.table?.columns || [], report.table?.rows || []);
        contentType = 'text/csv; charset=utf-8';
        ext = 'csv';
    } else {
        buffer = buildXlsxBuffer(
            report.table?.sheetName || 'SkillBridge Report',
            report.table?.columns || [],
            report.table?.rows || []
        );
        contentType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
        ext = 'xlsx';
    }

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${baseName}.${ext}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(buffer);
}

export function createReportsRouter(deps = {}) {
    const router = Router();
    const buildStudent = deps.buildStudentCareerReport || buildStudentCareerReport;
    const buildCollege = deps.buildCollegeCurriculumReport || buildCollegeCurriculumReport;
    const buildIndustry = deps.buildIndustryWorkforceReport || buildIndustryWorkforceReport;

    router.use((req, res, next) => (req.user?.userId ? next() : authenticateToken(req, res, next)));

    router.get('/templates', (req, res) => {
        const locale = normalizeLocale(req.query?.locale);
        return res.json(getTemplatesForRole(req.user?.role, locale));
    });

    router.get('/student/career', requireRole('student'), async (req, res, next) => {
        try {
            const format = parseFormat(req.query?.format);
            const locale = normalizeLocale(req.query?.locale);
            const report = await buildStudent({
                userId: req.user.userId,
                locale,
                format,
                deps: deps.query ? { query: deps.query } : undefined
            });
            return sendExport(res, report, format);
        } catch (error) {
            return next(error);
        }
    });

    router.get('/college/curriculum', requireRole('college'), async (req, res, next) => {
        try {
            const format = parseFormat(req.query?.format);
            const locale = normalizeLocale(req.query?.locale);
            const report = await buildCollege({
                userId: req.user.userId,
                locale,
                format,
                deps: deps.query ? { query: deps.query } : undefined
            });
            return sendExport(res, report, format);
        } catch (error) {
            return next(error);
        }
    });

    const auditExport = (req, entityType, format) => logAudit({
        userId: req.user.userId,
        userEmail: req.user.email,
        userRole: req.user.role,
        action: 'EXPORT',
        entityType,
        details: { format, academicYear: req.query?.academicYear || null, branch: req.query?.branch || null },
        ipAddress: req.ip || req.socket?.remoteAddress
    });

    router.get('/college/placements', requireRole('college'), async (req, res, next) => {
        try {
            const data = await buildCollegePlacementReportData({
                collegeId: req.user.userId,
                academicYear: req.query?.academicYear || null,
                branch: req.query?.branch || null,
                fromDate: req.query?.fromDate || null,
                toDate: req.query?.toDate || null,
                dbQuery: deps.query
            });
            return res.json({ ok: true, ...data });
        } catch (error) {
            return next(error);
        }
    });

    router.get('/college/placements.csv', requireRole('college'), async (req, res, next) => {
        try {
            const data = await buildCollegePlacementReportData({
                collegeId: req.user.userId,
                academicYear: req.query?.academicYear || null,
                branch: req.query?.branch || null,
                fromDate: req.query?.fromDate || null,
                toDate: req.query?.toDate || null,
                dbQuery: deps.query
            });
            const buffer = renderPlacementCsv(data);
            await auditExport(req, 'placement_report', 'csv');
            res.setHeader('Content-Type', 'text/csv; charset=utf-8');
            res.setHeader('Content-Disposition', 'attachment; filename="skillbridge-placements.csv"');
            res.setHeader('Cache-Control', 'no-store');
            res.setHeader('X-Content-Type-Options', 'nosniff');
            return res.status(200).send(buffer);
        } catch (error) {
            return next(error);
        }
    });

    router.get('/college/placements.pdf', requireRole('college'), async (req, res, next) => {
        try {
            const data = await buildCollegePlacementReportData({
                collegeId: req.user.userId,
                academicYear: req.query?.academicYear || null,
                branch: req.query?.branch || null,
                fromDate: req.query?.fromDate || null,
                toDate: req.query?.toDate || null,
                dbQuery: deps.query
            });
            const buffer = renderPlacementPdf(data);
            await auditExport(req, 'placement_report', 'pdf');
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', 'attachment; filename="skillbridge-placements.pdf"');
            res.setHeader('Cache-Control', 'no-store');
            res.setHeader('X-Content-Type-Options', 'nosniff');
            return res.status(200).send(buffer);
        } catch (error) {
            return next(error);
        }
    });

    router.get('/college/naac-nba', requireRole('college'), async (req, res, next) => {
        try {
            const data = await buildCollegeNaacNbaReportData({
                collegeId: req.user.userId,
                academicYear: req.query?.academicYear || null,
                dbQuery: deps.query
            });
            return res.json({ ok: true, ...data });
        } catch (error) {
            return next(error);
        }
    });

    router.get('/college/naac-nba.csv', requireRole('college'), async (req, res, next) => {
        try {
            const data = await buildCollegeNaacNbaReportData({
                collegeId: req.user.userId,
                academicYear: req.query?.academicYear || null,
                dbQuery: deps.query
            });
            const buffer = renderPlacementCsv(data);
            await auditExport(req, 'naac_nba_report', 'csv');
            res.setHeader('Content-Type', 'text/csv; charset=utf-8');
            res.setHeader('Content-Disposition', 'attachment; filename="skillbridge-naac-nba.csv"');
            res.setHeader('Cache-Control', 'no-store');
            res.setHeader('X-Content-Type-Options', 'nosniff');
            return res.status(200).send(buffer);
        } catch (error) {
            return next(error);
        }
    });

    router.get('/college/naac-nba.pdf', requireRole('college'), async (req, res, next) => {
        try {
            const data = await buildCollegeNaacNbaReportData({
                collegeId: req.user.userId,
                academicYear: req.query?.academicYear || null,
                dbQuery: deps.query
            });
            const buffer = renderNaacNbaPdf(data);
            await auditExport(req, 'naac_nba_report', 'pdf');
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', 'attachment; filename="skillbridge-naac-nba.pdf"');
            res.setHeader('Cache-Control', 'no-store');
            res.setHeader('X-Content-Type-Options', 'nosniff');
            return res.status(200).send(buffer);
        } catch (error) {
            return next(error);
        }
    });

    router.get('/industry/workforce', requireRole('industry'), async (req, res, next) => {
        try {
            const format = parseFormat(req.query?.format);
            const locale = normalizeLocale(req.query?.locale);
            const report = await buildIndustry({
                userId: req.user.userId,
                locale,
                format,
                deps: deps.query ? { query: deps.query } : undefined
            });
            return sendExport(res, report, format);
        } catch (error) {
            return next(error);
        }
    });

    return router;
}

export const reportsRouter = createReportsRouter();
export default reportsRouter;
