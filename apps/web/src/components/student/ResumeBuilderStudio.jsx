import { useCallback, useEffect, useState } from 'react';
import { Download, FileCheck2, FileText, Plus, Save, Sparkles, Upload } from 'lucide-react';
import { api } from '../../lib/api';
import { downloadWithAuth } from '../../lib/exportClient';
import {
    ActionButton,
    Badge,
    Card,
    FormField,
    Header,
    ProgressRing,
    Tabs,
    ToastBanner
} from '../UI';
import { RESUME_TEMPLATES } from './resumeTemplates';
import ResumeLivePreview from './ResumeLivePreview';
import ResumeVersionHistory from './ResumeVersionHistory';

const EMPTY_DATA = {
    fullName: '',
    headline: '',
    contact: { email: '', phone: '', location: '', github: '', linkedin: '' },
    summary: '',
    skills: [],
    experience: [],
    projects: [],
    education: []
};

export default function ResumeBuilderStudio() {
    const [resumes, setResumes] = useState([]);
    const [activeResume, setActiveResume] = useState(null);
    const [versions, setVersions] = useState([]);
    const [title, setTitle] = useState('Backend Engineering Resume');
    const [templateId, setTemplateId] = useState('modern-teal');
    const [targetRole, setTargetRole] = useState('Backend Developer');
    const [formData, setFormData] = useState(EMPTY_DATA);
    const [skillsInput, setSkillsInput] = useState('');
    const [rawParseText, setRawParseText] = useState('');
    const [jobDescription, setJobDescription] = useState('');
    const [atsAnalysis, setAtsAnalysis] = useState(null);
    const [tab, setTab] = useState('editor');
    const [busy, setBusy] = useState(false);
    const [toast, setToast] = useState(null);

    const hydrateEditor = useCallback((resume) => {
        if (!resume) return;
        setActiveResume(resume);
        setTitle(resume.title || 'My Resume');
        setTemplateId(resume.template_id || 'modern-teal');
        setTargetRole(resume.target_role || 'Backend Developer');
        const data = { ...EMPTY_DATA, ...(resume.current_data || {}) };
        setFormData(data);
        setSkillsInput(Array.isArray(data.skills) ? data.skills.join(', ') : '');
        setAtsAnalysis(resume.last_ats_report || null);
    }, []);

    const loadResumes = useCallback(async () => {
        try {
            const res = await api('/resumes');
            const list = Array.isArray(res?.resumes) ? res.resumes : [];
            setResumes(list);
            if (list.length) {
                hydrateEditor(list[0]);
            }
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to load saved resumes.' });
        }
    }, [hydrateEditor]);

    const loadVersions = useCallback(async (resumeId) => {
        if (!resumeId) return;
        try {
            const res = await api(`/resumes/${resumeId}/versions`);
            setVersions(Array.isArray(res?.versions) ? res.versions : []);
        } catch {
            setVersions([]);
        }
    }, []);

    useEffect(() => {
        loadResumes();
    }, [loadResumes]);

    useEffect(() => {
        if (activeResume?.id) {
            loadVersions(activeResume.id);
        }
    }, [activeResume?.id, loadVersions]);

    const buildPayloadData = () => ({
        ...formData,
        skills: skillsInput
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
    });

    const handleSave = async () => {
        if (busy) return;
        setBusy(true);
        const payloadData = buildPayloadData();
        try {
            if (!activeResume) {
                const res = await api('/resumes', {
                    method: 'POST',
                    body: { title, templateId, targetRole, data: payloadData, changeSummary: 'Initial draft' }
                });
                if (res?.resume) {
                    setResumes((prev) => [res.resume, ...prev]);
                    hydrateEditor(res.resume);
                    setToast({ variant: 'success', message: 'Resume created and version v1 saved.' });
                }
            } else {
                const res = await api(`/resumes/${activeResume.id}`, {
                    method: 'PUT',
                    body: { title, templateId, targetRole, data: payloadData, changeSummary: 'Saved studio edits' }
                });
                if (res?.resume) {
                    setResumes((prev) => prev.map((r) => (r.id === res.resume.id ? res.resume : r)));
                    hydrateEditor(res.resume);
                    await loadVersions(res.resume.id);
                    setToast({ variant: 'success', message: `Saved snapshot v${res.resume.active_version}.` });
                }
            }
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Unable to save resume.' });
        } finally {
            setBusy(false);
        }
    };

    const handleParseText = async () => {
        if (!rawParseText.trim() || busy) return;
        setBusy(true);
        try {
            const res = await api('/resumes/parse', {
                method: 'POST',
                body: { text: rawParseText }
            });
            if (res?.parsedData) {
                const merged = { ...formData, ...res.parsedData };
                setFormData(merged);
                setSkillsInput((merged.skills || []).join(', '));
                setToast({ variant: 'success', message: `Parsed ${res.extractedSkills?.length || 0} skills into the builder.` });
            }
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Failed to parse resume text.' });
        } finally {
            setBusy(false);
        }
    };

    const handleRunAts = async () => {
        if (!activeResume?.id || busy) {
            setToast({ variant: 'warning', message: 'Save your resume first before running ATS compatibility scoring.' });
            return;
        }
        setBusy(true);
        try {
            const res = await api(`/resumes/${activeResume.id}/ats-analyze`, {
                method: 'POST',
                body: { targetRole, jobDescription, data: buildPayloadData() }
            });
            setAtsAnalysis(res?.analysis || null);
            setTab('ats');
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'ATS analysis failed.' });
        } finally {
            setBusy(false);
        }
    };

    const handleExportPdf = async () => {
        if (!activeResume?.id) {
            setToast({ variant: 'warning', message: 'Save your resume first to export a PDF.' });
            return;
        }
        try {
            await downloadWithAuth(`/resumes/${activeResume.id}/export?format=pdf`, `${title || 'resume'}.pdf`);
            setToast({ variant: 'success', message: 'PDF resume downloaded.' });
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'PDF export failed.' });
        }
    };

    const handleRestore = async (versionId) => {
        if (!activeResume?.id) return;
        setBusy(true);
        try {
            const res = await api(`/resumes/${activeResume.id}/versions/${versionId}/restore`, { method: 'POST' });
            if (res?.resume) {
                hydrateEditor(res.resume);
                await loadVersions(res.resume.id);
                setToast({ variant: 'success', message: `Restored to v${res.resume.active_version}.` });
            }
        } catch (err) {
            setToast({ variant: 'error', message: err?.message || 'Failed to restore version.' });
        } finally {
            setBusy(false);
        }
    };

    const liveData = buildPayloadData();

    return (
        <div className="p-6 lg:p-10 max-w-7xl space-y-6">
            <Header
                eyebrow="Resume & ATS Platform"
                title="Resume Builder, ATS Match & Version Studio"
                description="Build structured resumes with live template previews, JD matching, estimated ATS compatibility scoring, version snapshots, and PDF exports."
            >
                <div className="flex flex-wrap gap-2">
                    <ActionButton
                        type="button"
                        variant="outline"
                        icon={Plus}
                        onClick={() => {
                            setActiveResume(null);
                            setVersions([]);
                            setFormData(EMPTY_DATA);
                            setSkillsInput('');
                        }}
                    >
                        New Draft
                    </ActionButton>
                    <ActionButton type="button" variant="secondary" icon={Sparkles} onClick={handleRunAts} loading={busy}>
                        Check ATS Match
                    </ActionButton>
                    <ActionButton type="button" variant="outline" icon={Download} onClick={handleExportPdf}>
                        Export PDF
                    </ActionButton>
                    <ActionButton type="button" variant="primary" icon={Save} onClick={handleSave} loading={busy}>
                        Save Version
                    </ActionButton>
                </div>
            </Header>

            {toast && <ToastBanner variant={toast.variant} message={toast.message} onDismiss={() => setToast(null)} />}

            {resumes.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-muted uppercase">Saved Resumes:</span>
                    {resumes.map((item) => (
                        <button
                            key={item.id}
                            type="button"
                            onClick={() => hydrateEditor(item)}
                            className={`rounded-full px-3 py-1 text-xs font-medium border ${
                                activeResume?.id === item.id
                                    ? 'bg-teal text-white border-teal'
                                    : 'bg-white text-ink border-border hover:border-teal'
                            }`}
                        >
                            {item.title} (v{item.active_version})
                        </button>
                    ))}
                </div>
            )}

            <Tabs
                activeKey={tab}
                onChange={setTab}
                items={[
                    { key: 'editor', label: 'Builder & Live Preview', icon: FileText },
                    { key: 'ats', label: 'Estimated ATS & JD Match', icon: FileCheck2 },
                    { key: 'versions', label: `Version History (${versions.length})`, icon: Upload }
                ]}
            />

            {tab === 'editor' && (
                <div className="grid gap-6 lg:grid-cols-2">
                    <Card className="space-y-4">
                        <div className="grid gap-3 sm:grid-cols-2">
                            <FormField id="res-title" label="Resume Title">
                                <input
                                    id="res-title"
                                    value={title}
                                    onChange={(e) => setTitle(e.target.value)}
                                    className="w-full rounded-xl border border-border px-3 py-2 text-sm"
                                />
                            </FormField>
                            <FormField id="res-template" label="Template">
                                <select
                                    id="res-template"
                                    value={templateId}
                                    onChange={(e) => setTemplateId(e.target.value)}
                                    className="w-full rounded-xl border border-border px-3 py-2 text-sm bg-white"
                                >
                                    {RESUME_TEMPLATES.map((t) => (
                                        <option key={t.id} value={t.id}>{t.name}</option>
                                    ))}
                                </select>
                            </FormField>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                            <FormField id="res-name" label="Full Name">
                                <input
                                    id="res-name"
                                    value={formData.fullName}
                                    onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                                    className="w-full rounded-xl border border-border px-3 py-2 text-sm"
                                />
                            </FormField>
                            <FormField id="res-role" label="Target Role">
                                <input
                                    id="res-role"
                                    value={targetRole}
                                    onChange={(e) => setTargetRole(e.target.value)}
                                    className="w-full rounded-xl border border-border px-3 py-2 text-sm"
                                />
                            </FormField>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2">
                            <FormField id="res-email" label="Email">
                                <input
                                    id="res-email"
                                    value={formData.contact?.email || ''}
                                    onChange={(e) =>
                                        setFormData({ ...formData, contact: { ...formData.contact, email: e.target.value } })
                                    }
                                    className="w-full rounded-xl border border-border px-3 py-2 text-sm"
                                />
                            </FormField>
                            <FormField id="res-github" label="GitHub URL">
                                <input
                                    id="res-github"
                                    value={formData.contact?.github || ''}
                                    onChange={(e) =>
                                        setFormData({ ...formData, contact: { ...formData.contact, github: e.target.value } })
                                    }
                                    className="w-full rounded-xl border border-border px-3 py-2 text-sm"
                                />
                            </FormField>
                        </div>

                        <FormField id="res-summary" label="Professional Summary">
                            <textarea
                                id="res-summary"
                                rows={3}
                                value={formData.summary}
                                onChange={(e) => setFormData({ ...formData, summary: e.target.value })}
                                className="w-full rounded-xl border border-border px-3 py-2 text-sm"
                            />
                        </FormField>

                        <FormField id="res-skills" label="Skills (comma separated)">
                            <input
                                id="res-skills"
                                value={skillsInput}
                                onChange={(e) => setSkillsInput(e.target.value)}
                                placeholder="Node.js, PostgreSQL, Docker, React, Git"
                                className="w-full rounded-xl border border-border px-3 py-2 text-sm"
                            />
                        </FormField>

                        <div className="border-t border-border pt-4 space-y-2">
                            <label htmlFor="res-parse" className="text-xs font-semibold text-muted uppercase">
                                Import / Parse Existing Resume Text
                            </label>
                            <textarea
                                id="res-parse"
                                rows={3}
                                value={rawParseText}
                                onChange={(e) => setRawParseText(e.target.value)}
                                placeholder="Paste existing resume text to auto-extract contact info and skills…"
                                className="w-full rounded-xl border border-border px-3 py-2 text-xs"
                            />
                            <ActionButton type="button" size="sm" variant="outline" onClick={handleParseText} loading={busy}>
                                Parse Into Form
                            </ActionButton>
                        </div>
                    </Card>

                    <div className="space-y-3">
                        <div className="flex items-center justify-between">
                            <span className="text-xs font-semibold uppercase tracking-wide text-muted">Live Template Preview</span>
                            <Badge variant="slate">{templateId}</Badge>
                        </div>
                        <ResumeLivePreview data={liveData} templateId={templateId} targetRole={targetRole} />
                    </div>
                </div>
            )}

            {tab === 'ats' && (
                <div className="grid gap-6 lg:grid-cols-2">
                    <Card className="space-y-4">
                        <h3 className="text-base font-semibold text-ink">Job Description Matcher</h3>
                        <FormField id="ats-jd" label="Target Job Description">
                            <textarea
                                id="ats-jd"
                                rows={7}
                                value={jobDescription}
                                onChange={(e) => setJobDescription(e.target.value)}
                                placeholder="Paste a target job description to compute keyword match and estimated ATS compatibility…"
                                className="w-full rounded-xl border border-border px-3 py-2 text-sm"
                            />
                        </FormField>
                        <ActionButton type="button" variant="primary" icon={Sparkles} onClick={handleRunAts} loading={busy}>
                            Run Estimated ATS Check
                        </ActionButton>
                    </Card>

                    <Card className="space-y-4">
                        {!atsAnalysis ? (
                            <p className="text-sm text-muted">
                                Save your resume and run an ATS check to inspect estimated keyword compatibility and improvement tips.
                            </p>
                        ) : (
                            <>
                                <div className="flex items-center justify-between gap-4">
                                    <div>
                                        <p className="text-xs uppercase font-semibold text-muted">{atsAnalysis.label}</p>
                                        <h3 className="text-lg font-bold text-ink mt-1">{atsAnalysis.targetRole}</h3>
                                    </div>
                                    <ProgressRing value={atsAnalysis.estimatedAtsScore || 0} size={82} strokeWidth={8} />
                                </div>
                                <div>
                                    <p className="text-xs font-semibold text-teal mb-1.5">Matched Keywords</p>
                                    <div className="flex flex-wrap gap-1.5">
                                        {(atsAnalysis.matchedKeywords || []).map((k) => <Badge key={k} variant="default">{k}</Badge>)}
                                    </div>
                                </div>
                                <div>
                                    <p className="text-xs font-semibold text-coral mb-1.5">Missing Keywords</p>
                                    <div className="flex flex-wrap gap-1.5">
                                        {(atsAnalysis.missingKeywords || []).map((k) => <Badge key={k} variant="coral">{k}</Badge>)}
                                    </div>
                                </div>
                                {(atsAnalysis.suggestions || []).length > 0 && (
                                    <ul className="list-disc list-inside text-xs text-ink-soft space-y-1">
                                        {atsAnalysis.suggestions.map((s) => <li key={s}>{s}</li>)}
                                    </ul>
                                )}
                            </>
                        )}
                    </Card>
                </div>
            )}

            {tab === 'versions' && (
                <ResumeVersionHistory
                    versions={versions}
                    activeVersion={activeResume?.active_version || 1}
                    onRestore={handleRestore}
                    restoring={busy}
                />
            )}
        </div>
    );
}
