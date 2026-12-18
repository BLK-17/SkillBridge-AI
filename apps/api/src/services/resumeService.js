import { query as defaultQuery } from './db.js';
import {
    analyzeJobDescription,
    analyzeResumeText,
    analyzeSkillGap
} from './nlpService.js';
import { generateAI as defaultGenerateAI } from './ai/provider.js';
import { buildPdfReport } from './reporting/pdfBuilder.js';

const VALID_TEMPLATES = new Set(['classic-editorial', 'modern-teal', 'compact-technical']);

export function normalizeResumeData(input = {}) {
    const raw = input && typeof input === 'object' ? input : {};
    const contact = raw.contact && typeof raw.contact === 'object' ? raw.contact : {};
    const toList = (val, limit = 15) =>
        Array.isArray(val) ? val.slice(0, limit) : [];

    return {
        fullName: String(raw.fullName || '').trim().slice(0, 140),
        headline: String(raw.headline || '').trim().slice(0, 200),
        contact: {
            email: String(contact.email || raw.email || '').trim().slice(0, 160),
            phone: String(contact.phone || raw.phone || '').trim().slice(0, 40),
            location: String(contact.location || raw.location || '').trim().slice(0, 120),
            github: String(contact.github || raw.github || '').trim().slice(0, 240),
            linkedin: String(contact.linkedin || raw.linkedin || '').trim().slice(0, 240)
        },
        summary: String(raw.summary || '').trim().slice(0, 2000),
        skills: toList(raw.skills, 40)
            .map((s) => (typeof s === 'string' ? s.trim() : String(s?.name || '').trim()))
            .filter(Boolean),
        experience: toList(raw.experience, 15).map((item) => ({
            role: String(item?.role || '').trim().slice(0, 140),
            company: String(item?.company || '').trim().slice(0, 140),
            duration: String(item?.duration || '').trim().slice(0, 80),
            highlights: toList(item?.highlights, 10).map((h) => String(h || '').trim().slice(0, 400)).filter(Boolean)
        })).filter((item) => item.role || item.company),
        projects: toList(raw.projects, 15).map((item) => ({
            name: String(item?.name || '').trim().slice(0, 140),
            tech: String(item?.tech || '').trim().slice(0, 200),
            link: String(item?.link || '').trim().slice(0, 240),
            highlights: toList(item?.highlights, 8).map((h) => String(h || '').trim().slice(0, 400)).filter(Boolean)
        })).filter((item) => item.name),
        education: toList(raw.education, 10).map((item) => ({
            degree: String(item?.degree || '').trim().slice(0, 160),
            institution: String(item?.institution || '').trim().slice(0, 180),
            year: String(item?.year || '').trim().slice(0, 40),
            score: String(item?.score || '').trim().slice(0, 40)
        })).filter((item) => item.degree || item.institution)
    };
}

export function resumeDataToPlainText(data = {}) {
    const norm = normalizeResumeData(data);
    const lines = [];
    if (norm.fullName) lines.push(norm.fullName);
    if (norm.headline) lines.push(norm.headline);
    const contacts = Object.values(norm.contact).filter(Boolean);
    if (contacts.length) lines.push(contacts.join(' | '));
    if (norm.summary) lines.push('\nSUMMARY\n' + norm.summary);
    if (norm.skills.length) lines.push('\nSKILLS\n' + norm.skills.join(', '));
    if (norm.experience.length) {
        lines.push('\nEXPERIENCE');
        for (const exp of norm.experience) {
            lines.push(`${exp.role} at ${exp.company} (${exp.duration})`);
            for (const h of exp.highlights) lines.push(`- ${h}`);
        }
    }
    if (norm.projects.length) {
        lines.push('\nPROJECTS');
        for (const p of norm.projects) {
            lines.push(`${p.name} [${p.tech}]`);
            for (const h of p.highlights) lines.push(`- ${h}`);
        }
    }
    if (norm.education.length) {
        lines.push('\nEDUCATION');
        for (const edu of norm.education) {
            lines.push(`${edu.degree} — ${edu.institution} (${edu.year}) ${edu.score}`.trim());
        }
    }
    return lines.join('\n').trim();
}

export async function parseResumeRawText(rawText = '') {
    const text = String(rawText || '').trim();
    if (!text) {
        const err = new Error('Resume text is empty.');
        err.statusCode = 400;
        throw err;
    }

    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const emailMatch = text.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    const phoneMatch = text.match(/(?:\+?\d[\d\s-]{8,14}\d)/);
    const githubMatch = text.match(/https?:\/\/(?:www\.)?github\.com\/[^\s)]+/i);
    const linkedinMatch = text.match(/https?:\/\/(?:www\.)?linkedin\.com\/in\/[^\s)]+/i);

    const nlp = await analyzeResumeText(text);
    const extractedSkills = (nlp?.skills || nlp?.extractedSkills || [])
        .map((s) => s?.name || s?.skillName || s)
        .filter((v) => typeof v === 'string' && v.trim());

    const summaryIdx = lines.findIndex((l) => /^(?:summary|profile|objective)\b/i.test(l));
    const summaryText = summaryIdx >= 0 ? lines.slice(summaryIdx + 1, summaryIdx + 4).join(' ') : lines.slice(1, 3).join(' ');

    return {
        parsedData: normalizeResumeData({
            fullName: lines[0] && !lines[0].includes('@') ? lines[0].slice(0, 80) : '',
            headline: lines[1] && !lines[1].includes('@') ? lines[1].slice(0, 120) : '',
            contact: {
                email: emailMatch?.[0] || '',
                phone: phoneMatch?.[0]?.trim() || '',
                github: githubMatch?.[0] || '',
                linkedin: linkedinMatch?.[0] || ''
            },
            summary: summaryText,
            skills: [...new Set(extractedSkills)]
        }),
        detectedSections: {
            hasSummary: /\b(summary|objective|profile)\b/i.test(text),
            hasExperience: /\b(experience|employment|internship|work history)\b/i.test(text),
            hasProjects: /\b(projects?|portfolio)\b/i.test(text),
            hasEducation: /\b(education|university|college|b\.?tech|bachelor|master)\b/i.test(text)
        },
        wordCount: text.split(/\s+/).filter(Boolean).length,
        extractedSkills
    };
}

export async function analyzeResumeAtsCompatibility({
    resumeData,
    jobDescription = '',
    targetRole = 'Backend Developer',
    deps = {}
}) {
    const aiCall = deps.generateAI || defaultGenerateAI;
    const norm = normalizeResumeData(resumeData);
    const text = resumeDataToPlainText(norm);
    const nlpResume = await analyzeResumeText(text || targetRole);
    const detectedSkillNames = [
        ...new Set([
            ...norm.skills,
            ...((nlpResume?.skills || []).map((s) => s?.name || s).filter(Boolean))
        ])
    ];

    const jdText = String(jobDescription || '').trim();
    const jdAnalysis = jdText ? await analyzeJobDescription(jdText) : null;
    const jdSkills = (jdAnalysis?.skills || []).map((s) => s?.name || s).filter(Boolean);

    const gapReport = analyzeSkillGap({
        resumeSkills: detectedSkillNames,
        targetRole,
        roleRequirements: jdSkills
    });

    const requiredSet = jdSkills.length
        ? jdSkills
        : ['PostgreSQL', 'Node.js', 'REST APIs', 'Git', 'Docker'];

    const lowerResumeSkills = new Set(detectedSkillNames.map((s) => s.toLowerCase()));
    const matchedKeywords = requiredSet.filter((k) => lowerResumeSkills.has(String(k).toLowerCase()) || text.toLowerCase().includes(String(k).toLowerCase()));
    const missingKeywords = requiredSet.filter((k) => !matchedKeywords.includes(k));

    const sectionChecks = {
        contactComplete: Boolean(norm.fullName && norm.contact.email),
        hasSummary: norm.summary.length >= 40,
        hasSkills: norm.skills.length >= 3,
        hasExperienceOrProjects: norm.experience.length > 0 || norm.projects.length > 0,
        hasEducation: norm.education.length > 0,
        hasQuantifiedImpact: /\d+\s*(?:%|ms|x|users|requests|tables|tests)/i.test(text)
    };

    const sectionPoints = Object.values(sectionChecks).filter(Boolean).length * 8; // max 48
    const keywordPoints = requiredSet.length > 0
        ? Math.round((matchedKeywords.length / requiredSet.length) * 52)
        : 35;

    const estimatedAtsScore = Math.max(0, Math.min(100, sectionPoints + keywordPoints));

    let aiSuggestions = null;
    if (deps.enableAi !== false) {
        try {
            const ai = await aiCall({
                system: 'You are an ATS resume reviewer. Give 3 concise bullet suggestions in plain text referencing only provided skills and missing keywords.',
                user: `Target Role: ${targetRole}\nEstimated ATS Compatibility: ${estimatedAtsScore}%\nMatched Keywords: ${matchedKeywords.join(', ') || 'None'}\nMissing Keywords: ${missingKeywords.join(', ') || 'None'}\nSummary: ${norm.summary.slice(0, 400)}`,
                temperature: 0.2,
                maxTokens: 350,
                taskType: 'resume'
            });
            aiSuggestions = { source: 'ai', provider: ai.provider, model: ai.model, text: ai.content };
        } catch {
            aiSuggestions = null;
        }
    }

    const suggestions = [];
    if (!sectionChecks.contactComplete) suggestions.push('Add your full name and professional email address.');
    if (!sectionChecks.hasSummary) suggestions.push('Expand your professional summary to 2–3 focused lines aligned with your target role.');
    if (!sectionChecks.hasQuantifiedImpact) suggestions.push('Include measurable engineering metrics (latency, test counts, throughput, or coverage %).');
    if (missingKeywords.length) suggestions.push(`Add demonstrated experience or projects covering: ${missingKeywords.slice(0, 5).join(', ')}.`);

    return {
        label: 'Estimated ATS Compatibility Score',
        estimatedAtsScore,
        targetRole,
        matchedKeywords,
        missingKeywords,
        detectedSkills: detectedSkillNames,
        sectionChecks,
        gapSummary: gapReport,
        suggestions,
        aiSuggestions
    };
}

export function buildResumePdfBuffer(resumeRow) {
    const data = normalizeResumeData(resumeRow?.current_data || resumeRow?.data || {});
    const contactLine = Object.values(data.contact).filter(Boolean).join(' · ') || 'SkillBridge Portfolio';
    const sections = [
        {
            heading: 'Professional Summary',
            description: data.summary || `Target Role: ${resumeRow?.target_role || 'Software Engineer'}`
        },
        {
            heading: 'Technical Skills',
            description: data.skills.length ? data.skills.join(' · ') : 'No skills listed yet.'
        }
    ];

    if (data.experience.length) {
        sections.push({
            heading: 'Experience',
            table: {
                columns: [
                    { key: 'role', label: 'Role' },
                    { key: 'company', label: 'Organization' },
                    { key: 'duration', label: 'Duration' },
                    { key: 'highlights', label: 'Key Contributions' }
                ],
                rows: data.experience.map((e) => ({
                    role: e.role,
                    company: e.company,
                    duration: e.duration || '-',
                    highlights: e.highlights.join('; ')
                }))
            }
        });
    }

    if (data.projects.length) {
        sections.push({
            heading: 'Projects',
            table: {
                columns: [
                    { key: 'name', label: 'Project' },
                    { key: 'tech', label: 'Stack' },
                    { key: 'highlights', label: 'Impact & Scope' }
                ],
                rows: data.projects.map((p) => ({
                    name: p.name,
                    tech: p.tech || '-',
                    highlights: p.highlights.join('; ')
                }))
            }
        });
    }

    if (data.education.length) {
        sections.push({
            heading: 'Education',
            table: {
                columns: [
                    { key: 'degree', label: 'Degree' },
                    { key: 'institution', label: 'Institution' },
                    { key: 'year', label: 'Year' },
                    { key: 'score', label: 'Score' }
                ],
                rows: data.education
            }
        });
    }

    return buildPdfReport({
        title: data.fullName || resumeRow?.title || 'SkillBridge Resume',
        subtitle: `${data.headline || resumeRow?.target_role || 'Career Resume'} (${contactLine})`,
        metadata: {
            Template: resumeRow?.template_id || 'modern-teal',
            'Target Role': resumeRow?.target_role || '-',
            Version: `v${resumeRow?.active_version || 1}`,
            'Estimated ATS Score': resumeRow?.last_ats_score != null ? `${Math.round(Number(resumeRow.last_ats_score))}%` : 'Not scored yet'
        },
        sections
    });
}

export function sanitizeTemplateId(templateId) {
    const clean = String(templateId || 'modern-teal').trim().toLowerCase();
    return VALID_TEMPLATES.has(clean) ? clean : 'modern-teal';
}

export async function listResumes(userId, dbQuery = defaultQuery) {
    const res = await dbQuery(
        `SELECT id, user_id, title, template_id, target_role, active_version,
                current_data, last_ats_score, last_ats_report, created_at, updated_at
         FROM resumes
         WHERE user_id = $1
         ORDER BY updated_at DESC`,
        [userId]
    );
    return res.rows;
}
