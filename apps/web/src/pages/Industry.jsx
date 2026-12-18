import { compareRecordedSkills, numericRecord } from '../lib/institutionRecords';
import { useEffect, useMemo, useState, lazy, Suspense } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, cachedFetch, getCurrentUser } from '../lib/api';
import WorkspaceWorkflow from '../components/WorkspaceWorkflow';
import { recordedValue, accountStorageKey } from '../lib/workspaceRecords';
import {
    Card,
    Header,
    Bar,
    Stat,
    QuickAction
} from '../components/UI';

import MaharashtraSkillHeatmap from '../components/college/MaharashtraSkillHeatmap';
const ReportExportCenter = lazy(() => import('../components/ReportExportCenter'));
const RecruiterPipeline = lazy(() => import('../components/industry/RecruiterPipeline'));
const WorkforceAnalyticsPanel = lazy(() => import('../components/industry/WorkforceAnalyticsPanel'));
const TalentDiscoveryPanel = lazy(() => import('../components/industry/TalentDiscoveryPanel'));
const NotificationsCenter = lazy(() => import('../components/NotificationsCenter'));
const SupportTicketsPanel = lazy(() => import('../components/SupportTicketsPanel'));
import {
    Search,
    Bookmark,
    BookmarkCheck,
    Download,
    Plus,
    Eye,
    CheckCircle2,
    AlertTriangle,
    Sparkles,
    GraduationCap,
    Send,
    MapPin,
    Users,
    X,
    FileSpreadsheet
} from 'lucide-react';


/*
 * ============================================================
 * HELPERS
 * ============================================================
 */

const INITIAL_FORM = {
    title: '',
    companyName: '',
    jobRoleId: '',
    districtId: '',
    employmentType: 'Full-time',
    experienceMin: 0,
    experienceMax: 5,
    openings: 1,
    skills: []
};

const INITIAL_FEEDBACK_FORM = {
    skillId: '',
    skillName: '',
    jobRoleId: '',
    districtId: '',
    demandLevel: 85,
    shortageLevel: 80,
    futureRelevance: 90,
    notes: ''
};

function safeArray(value) {
    return Array.isArray(value) ? value : [];
}

function demandValue(item) {
    const value = Number(
        item?.marketDemand ??
        item?.demand ??
        item?.score ??
        0
    );

    return Math.max(
        0,
        Math.min(100, Math.round(value))
    );
}

function formatNumber(value) {
    return Number(value || 0).toLocaleString();
}

/**
 * Downloads data as a CSV file with UTF-8 BOM for Microsoft Excel compatibility.
 */
function downloadCSV(filename, rows) {
    if (!rows || !rows.length) return;
    const headers = Object.keys(rows[0]);
    const csvContent = [
        headers.join(','),
        ...rows.map(row =>
            headers
                .map(h => {
                    const val = row[h] ?? '';
                    const escaped = String(val).replace(/"/g, '""');
                    return `"${escaped}"`;
                })
                .join(',')
        )
    ].join('\r\n');

    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
}


/*
 * ============================================================
 * PAGE COMPONENT
 * ============================================================
 */

export default function Industry(props) {
    return <><WorkspaceWorkflow role="industry" section={props.section || 'talent'} /><IndustryPage {...props} /></>;
}

function IndustryPage({
    section = 'talent'
}) {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();

    /*
     * ========================================================
     * GLOBAL DATA
     * ========================================================
     */

    const [overview, setOverview] = useState({
        totalJobs: 0,
        totalOpenings: 0,
        totalSkills: 0,
        totalRoles: 0
    });

    const [demand, setDemand] = useState([]);
    const [emergingSkills, setEmergingSkills] = useState([]);
    const [postings, setPostings] = useState([]);
    const [roles, setRoles] = useState([]);
    const [districts, setDistricts] = useState([]);
    const [skills, setSkills] = useState([]);
    const [candidates, setCandidates] = useState([]);
    const [colleges, setColleges] = useState([]);
    const [surveys, setSurveys] = useState([]);
    const [institutionalSignals, setInstitutionalSignals] = useState([]);

    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [message, setMessage] = useState('');
    const [messageType, setMessageType] = useState('info'); // 'info' | 'success' | 'warning'

    /*
     * ========================================================
     * SAVED TALENT & PIPELINE STAGES (PERSISTENT)
     * ========================================================
     */

    const [savedCandidates, setSavedCandidates] = useState(() => {
        try {
            const raw = localStorage.getItem(accountStorageKey('skillbridge_saved_candidates', getCurrentUser()?.id));
            return raw ? JSON.parse(raw) : [];
        } catch {
            return [];
        }
    });

    const [pipelineStages, setPipelineStages] = useState(() => {
        try {
            const raw = localStorage.getItem(accountStorageKey('skillbridge_pipeline_stages', getCurrentUser()?.id));
            return raw ? JSON.parse(raw) : {};
        } catch {
            return {};
        }
    });

    const [showSavedOnly, setShowSavedOnly] = useState(false);

    function toggleSaveCandidate(id) {
        setSavedCandidates(prev => {
            const updated = prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id];
            try {
                localStorage.setItem(accountStorageKey('skillbridge_saved_candidates', getCurrentUser()?.id), JSON.stringify(updated));
            } catch (storageError) {
                void storageError;
            }
            return updated;
        });
    }

    function setCandidatePipelineStage(id, stage) {
        setPipelineStages(prev => {
            const updated = { ...prev, [id]: stage };
            try {
                localStorage.setItem(accountStorageKey('skillbridge_pipeline_stages', getCurrentUser()?.id), JSON.stringify(updated));
            } catch (storageError) {
                void storageError;
            }
            return updated;
        });
    }

    /*
     * ========================================================
     * JOB POSTING DRAFTS (PERSISTENT)
     * ========================================================
     */

    const [jobDrafts, setJobDrafts] = useState(() => {
        try {
            const raw = localStorage.getItem(accountStorageKey('skillbridge_job_drafts', getCurrentUser()?.id));
            return raw ? JSON.parse(raw) : [];
        } catch {
            return [];
        }
    });

    const [jobStatusTab, setJobStatusTab] = useState('all'); // 'all' | 'active' | 'drafts'
    const [previewPosting, setPreviewPosting] = useState(null);

    function saveDraft() {
        if (!form.title.trim()) {
            setMessage('Please enter a job title to save a draft.');
            setMessageType('warning');
            return;
        }

        const newDraft = {
            ...form,
            id: 'draft_' + Date.now(),
            savedAt: new Date().toISOString()
        };

        const updatedDrafts = [newDraft, ...jobDrafts.filter(d => d.title !== form.title)];
        setJobDrafts(updatedDrafts);
        try {
            localStorage.setItem(accountStorageKey('skillbridge_job_drafts', getCurrentUser()?.id), JSON.stringify(updatedDrafts));
        } catch (storageError) {
            void storageError;
        }

        setMessage(`Draft "${form.title}" saved successfully.`);
        setMessageType('success');
    }

    function loadDraft(draft) {
        setForm({
            title: draft.title || '',
            companyName: draft.companyName || '',
            jobRoleId: draft.jobRoleId || '',
            districtId: draft.districtId || '',
            employmentType: draft.employmentType || 'Full-time',
            experienceMin: draft.experienceMin || 0,
            experienceMax: draft.experienceMax ?? 5,
            openings: draft.openings || 1,
            skills: safeArray(draft.skills)
        });
        setJobStatusTab('all');
        setMessage(`Loaded draft "${draft.title}". You can now review and publish.`);
        setMessageType('info');
    }

    function deleteDraft(draftId) {
        const updated = jobDrafts.filter(d => d.id !== draftId);
        setJobDrafts(updated);
        try {
            localStorage.setItem(accountStorageKey('skillbridge_job_drafts', getCurrentUser()?.id), JSON.stringify(updated));
        } catch (storageError) {
            void storageError;
        }
    }

    /*
     * ========================================================
     * JOB FORM STATE
     * ========================================================
     */

    const [form, setForm] = useState({
        ...INITIAL_FORM
    });

    const [jobDescription, setJobDescription] = useState('');
    const [extractingSkills, setExtractingSkills] = useState(false);
    const [, setExtractedSkills] = useState([]);
    const [detectedRole, setDetectedRole] = useState('');
    const [roleConfidence, setRoleConfidence] = useState(0);

    /*
     * ========================================================
     * TALENT SEARCH & SMART MATCHING
     * ========================================================
     */

    const [candidateQuery, setCandidateQuery] = useState('');
    const [candidateMinScore, setCandidateMinScore] = useState(0);
    const [selectedJobForMatch, setSelectedJobForMatch] = useState('');

    // Pre-populate filters from URL search params if present
    useEffect(() => {
        const jobIdParam = searchParams.get('jobId');
        if (jobIdParam) {
            setSelectedJobForMatch(jobIdParam);
        }
        const skillParam = searchParams.get('skill') || searchParams.get('q');
        if (skillParam) {
            setCandidateQuery(skillParam);
        }
    }, [searchParams]);

    /*
     * ========================================================
     * EMPLOYER FEEDBACK SURVEY FORM
     * ========================================================
     */

    const [feedbackForm, setFeedbackForm] = useState({
        ...INITIAL_FEEDBACK_FORM
    });
    const [submittingFeedback, setSubmittingFeedback] = useState(false);

    /*
     * ========================================================
     * AI COPILOT
     * ========================================================
     */

    const [chat, setChat] = useState('');
    const [reply, setReply] = useState('');
    const [aiLoading, setAiLoading] = useState(false);

    /*
     * ========================================================
     * SEARCH / FILTERS
     * ========================================================
     */

    const [jobSearch, setJobSearch] = useState('');
    const [selectedRoleFilter, setSelectedRoleFilter] = useState('');
    const [selectedDistrictFilter, setSelectedDistrictFilter] = useState('');

    /*
     * ========================================================
     * LOAD DATA (RESILIENT VIA PROMISE.ALLSETTLED)
     * ========================================================
     */

    useEffect(() => {
        loadIndustryData();
    }, []);

    useEffect(() => {
        api('/industry/intelligence/skill-signals')
            .then(payload => setInstitutionalSignals(safeArray(payload?.signals).slice(0, 8)))
            .catch(() => setInstitutionalSignals([]));
    }, []);

    async function loadIndustryData({
        showRefresh = false
    } = {}) {
        try {
            if (showRefresh) {
                setRefreshing(true);
            } else {
                setLoading(true);
            }

            setMessage('');

            const results = await Promise.allSettled([
                api('/industry/overview').catch(() => api('/intelligence/overview')),
                api('/industry/demand').catch(() => api('/intelligence/demand/skills')),
                api('/industry/job-postings'),
                cachedFetch('/industry/job-roles'),
                cachedFetch('/industry/districts'),
                cachedFetch('/industry/skills'),
                api('/industry/emerging'),
                api('/industry/candidates'),
                api('/intelligence/colleges'),
                api('/industry/feedback/surveys')
            ]);

            const [
                overviewRes,
                demandRes,
                postingRes,
                roleRes,
                districtRes,
                skillRes,
                emergingRes,
                candidateRes,
                collegeRes,
                surveyRes
            ] = results;

            const names = ['Overview', 'Demand', 'Job postings', 'Roles', 'Districts', 'Skills', 'Emerging skills', 'Candidates', 'Colleges', 'Employer surveys'];
            const unavailable = results.flatMap((result, index) => result.status === 'rejected' ? [names[index]] : []);
            if (unavailable.length) {
                setMessage(`Some records could not be loaded: ${unavailable.join(', ')}. Missing results do not mean there are no records. Refresh to retry.`);
                setMessageType('warning');
            }

            const overviewData = overviewRes.status === 'fulfilled' ? overviewRes.value : null;
            const demandData = demandRes.status === 'fulfilled' ? demandRes.value : [];
            const livePostings = postingRes.status === 'fulfilled' ? safeArray(postingRes.value) : [];
            const liveRoles = roleRes.status === 'fulfilled' ? safeArray(roleRes.value) : [];
            const liveDistricts = districtRes.status === 'fulfilled' ? safeArray(districtRes.value) : [];
            const liveSkills = skillRes.status === 'fulfilled' ? safeArray(skillRes.value) : [];
            const liveEmerging = emergingRes.status === 'fulfilled' ? safeArray(emergingRes.value) : [];
            const liveCandidates = candidateRes.status === 'fulfilled' ? safeArray(candidateRes.value) : [];

            // Fix college unpacking bug: /intelligence/colleges returns { colleges: [...] }
            let liveColleges = [];
            if (collegeRes.status === 'fulfilled') {
                const rawCol = collegeRes.value;
                liveColleges = safeArray(rawCol?.colleges || rawCol);
            }

            const liveSurveys = surveyRes.status === 'fulfilled' ? safeArray(surveyRes.value) : [];

            setOverview({
                totalJobs: Number(
                    overviewData?.totalJobs ??
                    overviewData?.totalJobPostings ??
                    livePostings.length
                ),
                totalOpenings: Number(
                    overviewData?.totalOpenings ??
                    livePostings.reduce(
                        (total, posting) => total + Number(posting.openings || 0),
                        0
                    )
                ),
                totalSkills: Number(
                    overviewData?.totalSkills ??
                    liveSkills.length
                ),
                totalRoles: Number(
                    overviewData?.totalRoles ??
                    liveRoles.length
                )
            });

            setDemand(safeArray(demandData));
            setEmergingSkills(liveEmerging);
            setPostings(livePostings);
            setRoles(liveRoles);
            setDistricts(liveDistricts);
            setSkills(liveSkills);
            setCandidates(liveCandidates);
            setColleges(liveColleges);
            setSurveys(liveSurveys);

        } catch (error) {
            console.error('Industry data loading failed:', error);
            setMessage(error?.message || 'Unable to load live industry intelligence.');
            setMessageType('warning');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }

    /*
     * ============================================================
     * FORM ACTIONS
     * ============================================================
     */

    function updateForm(field, value) {
        setForm(prev => ({
            ...prev,
            [field]: value
        }));
    }

    function toggleSkill(skillId) {
        setForm(prev => {
            const exists = prev.skills.includes(skillId);
            return {
                ...prev,
                skills: exists
                    ? prev.skills.filter(id => id !== skillId)
                    : [...prev.skills, skillId]
            };
        });
    }

    async function extractSkillsFromJob() {
        if (!jobDescription.trim()) {
            setMessage('Please paste a job description first.');
            setMessageType('warning');
            return;
        }

        try {
            setExtractingSkills(true);
            setMessage('');

            const response = await api('/ai/extract-job-skills', {
                method: 'POST',
                body: { jobDescription }
            });

            const detected = safeArray(response?.skills);
            setExtractedSkills(detected);
            setDetectedRole(response?.role || '');
            setRoleConfidence(numericRecord(response?.roleConfidence) == null ? null : Math.round(Number(response.roleConfidence) * 100));

            // Auto-select detected skills that match existing skills list
            const matchedIds = detected
                .map(d => {
                    const skillName = typeof d === 'string' ? d : d.name;
                    const found = skills.find(s => s.name.toLowerCase() === skillName.toLowerCase());
                    return found?.id;
                })
                .filter(Boolean);

            if (matchedIds.length > 0) {
                setForm(prev => ({
                    ...prev,
                    skills: Array.from(new Set([...prev.skills, ...matchedIds]))
                }));
            }

            // Auto-match role if detected
            if (response?.role) {
                const foundRole = roles.find(r => r.name.toLowerCase() === response.role.toLowerCase());
                if (foundRole) {
                    setForm(prev => ({ ...prev, jobRoleId: foundRole.id }));
                }
            }

            setMessage(`AI extracted ${detected.length} skills and detected target role: ${response?.role || 'Engineer'}.`);
            setMessageType('success');
        } catch (error) {
            console.error('Skill extraction failed:', error);
            setMessage('AI skill extraction could not be completed. You can select skills manually.');
            setMessageType('warning');
        } finally {
            setExtractingSkills(false);
        }
    }

    function clearExtraction() {
        setJobDescription('');
        setExtractedSkills([]);
        setDetectedRole('');
        setRoleConfidence(0);
    }

    async function createPosting(event) {
        event?.preventDefault();

        if (!form.title.trim()) {
            setMessage('Please enter a job title.');
            setMessageType('warning');
            return;
        }

        if (!form.companyName.trim()) {
            setMessage('Please enter your company name.');
            setMessageType('warning');
            return;
        }

        if (!form.jobRoleId) {
            setMessage('Please select a target job role.');
            setMessageType('warning');
            return;
        }

        if (!form.districtId) {
            setMessage('Please select the hiring district.');
            setMessageType('warning');
            return;
        }

        if (form.skills.length === 0) {
            setMessage('Please select at least one required skill.');
            setMessageType('warning');
            return;
        }

        try {
            setMessage('');
            const response = await api('/industry/job-postings', {
                method: 'POST',
                body: form
            });

            setMessage(response.message || 'Job posting published successfully!');
            setMessageType('success');
            setForm({ ...INITIAL_FORM });
            clearExtraction();

            // Refresh live job list and demand scores
            await loadIndustryData({ showRefresh: true });
        } catch (error) {
            console.error('Create job posting failed:', error);
            setMessage(error.message || 'Failed to create job posting.');
            setMessageType('warning');
        }
    }

    async function deletePosting(id) {
        if (!window.confirm('Are you sure you want to delete this job posting? This will update live demand scores.')) {
            return;
        }

        try {
            setMessage('');
            await api(`/industry/job-postings/${id}`, {
                method: 'DELETE'
            });

            setMessage('Job posting deleted and live intelligence recalculated.');
            setMessageType('info');
            await loadIndustryData({ showRefresh: true });
        } catch (error) {
            console.error('Delete job posting failed:', error);
            setMessage(error.message || 'Failed to delete job posting.');
            setMessageType('warning');
        }
    }

    /*
     * ============================================================
     * SUBMIT EMPLOYER FEEDBACK SURVEY (POSTGRESQL PERSISTENCE)
     * ============================================================
     */

    async function submitFeedback(event) {
        event?.preventDefault();

        if (!feedbackForm.skillId && !feedbackForm.skillName) {
            setMessage('Please select or specify a skill for your feedback.');
            setMessageType('warning');
            return;
        }

        try {
            setSubmittingFeedback(true);
            setMessage('');

            const payload = {
                skillId: feedbackForm.skillId || null,
                skillName: feedbackForm.skillName || null,
                jobRoleId: feedbackForm.jobRoleId || null,
                districtId: feedbackForm.districtId || null,
                demandLevel: Number(feedbackForm.demandLevel),
                shortageLevel: Number(feedbackForm.shortageLevel),
                futureRelevance: Number(feedbackForm.futureRelevance),
                notes: feedbackForm.notes
            };

            const response = await api('/industry/feedback', {
                method: 'POST',
                body: payload
            });

            setMessage(response.message || 'Employer feedback recorded in PostgreSQL! Demand scores recalculated.');
            setMessageType('success');
            setFeedbackForm({ ...INITIAL_FEEDBACK_FORM });

            // Refresh surveys and live demand
            await loadIndustryData({ showRefresh: true });
        } catch (error) {
            console.error('Submit feedback failed:', error);
            setMessage(error.message || 'Failed to submit employer feedback.');
            setMessageType('warning');
        } finally {
            setSubmittingFeedback(false);
        }
    }

    /*
     * ============================================================
     * TALENT SEARCH & SMART CANDIDATE MATCHING ENGINE
     * ============================================================
     */

    async function searchCandidates() {
        try {
            setMessage('');
            const params = new URLSearchParams();
            if (candidateQuery.trim()) {
                params.set('q', candidateQuery.trim());
            }
            if (candidateMinScore > 0) {
                params.set('minScore', candidateMinScore);
            }

            const queryStr = params.toString() ? `?${params.toString()}` : '';
            const response = await api(`/industry/candidates${queryStr}`);
            setCandidates(safeArray(response));
        } catch (error) {
            console.error('Candidate search failed:', error);
            setMessage('Failed to execute talent search.');
            setMessageType('warning');
        }
    }

    /*
     * The target job selected for deep comparison
     */
    const activeTargetJob = useMemo(() => {
        if (!selectedJobForMatch) return null;
        return postings.find(p => p.id === selectedJobForMatch) || null;
    }, [selectedJobForMatch, postings]);

    /*
     * Processed candidate list with Smart Matching calculations
     */
    const processedCandidates = useMemo(() => {
        let list = safeArray(candidates);

        if (showSavedOnly) {
            list = list.filter(c => savedCandidates.includes(c.id));
        }

        // If a target job is selected, calculate matching skills, missing skills, and dynamic match %
        if (activeTargetJob) {
            const requiredSkills = safeArray(activeTargetJob.skills || activeTargetJob.requiredSkills);

            return list.map(cand => {
                return { ...cand, ...compareRecordedSkills(requiredSkills, cand.skills) };
            }).sort((a, b) => b.dynamicMatchScore - a.dynamicMatchScore);
        }

        return list;
    }, [candidates, activeTargetJob, showSavedOnly, savedCandidates]);

    /*
     * ============================================================
     * AI COPILOT QUERY
     * ============================================================
     */

    async function askAssistant() {
        if (!chat.trim()) return;

        try {
            setAiLoading(true);
            setReply('');

            const response = await api('/ai/chat', {
                method: 'POST',
                body: { message: chat, role: 'industry' }
            });

            setReply(response.answer || response.reply || 'No insight available from AI copilot.');
        } catch (error) {
            console.error('AI query failed:', error);
            setReply('Unable to contact AI copilot at this time.');
        } finally {
            setAiLoading(false);
        }
    }

    /*
     * ============================================================
     * MEMOIZED DERIVED DATA
     * ============================================================
     */

    const filteredPostings = useMemo(() => {
        const query = jobSearch.trim().toLowerCase();

        return postings.filter(posting => {
            const matchesSearch =
                !query ||
                String(posting.title || '').toLowerCase().includes(query) ||
                String(posting.company_name || posting.companyName || '').toLowerCase().includes(query);

            const matchesRole =
                !selectedRoleFilter ||
                posting.job_role_id === selectedRoleFilter ||
                posting.jobRoleId === selectedRoleFilter;

            const matchesDistrict =
                !selectedDistrictFilter ||
                posting.district_id === selectedDistrictFilter ||
                posting.districtId === selectedDistrictFilter;

            return matchesSearch && matchesRole && matchesDistrict;
        });
    }, [postings, jobSearch, selectedRoleFilter, selectedDistrictFilter]);

    const topDemand = useMemo(() => {
        return [...safeArray(demand)]
            .sort((a, b) => demandValue(b) - demandValue(a))
            .slice(0, 10);
    }, [demand]);

    /*
     * Critical Talent Shortage Alerts (Phase 8 & Phase 10)
     */
    const shortageAlerts = useMemo(() => {
        return [...safeArray(demand)]
            .filter(item => {
                const val = demandValue(item);
                const openings = Number(item.totalOpenings || item.openings || 0);
                return val >= 80 || openings >= 25;
            })
            .sort((a, b) => demandValue(b) - demandValue(a))
            .slice(0, 3);
    }, [demand]);

    /*
     * ============================================================
     * CSV EXPORT HANDLERS
     * ============================================================
     */

    function handleExportCandidates() {
        if (!processedCandidates.length) {
            setMessage('No candidate records available to export.');
            setMessageType('warning');
            return;
        }

        const exportData = processedCandidates.map(c => ({
            Name: c.name,
            TargetRole: c.role || 'Student',
            Degree: c.degree || 'B.Tech',
            Branch: c.branch || 'Engineering',
            AcademicYear: c.academicYear || 'Not recorded',
            Score: activeTargetJob ? `${c.dynamicMatchScore}% (Job Match)` : `${c.score}% (Proficiency)`,
            MatchingSkills: (c.matchingSkills || c.skills || []).join('; '),
            MissingSkills: (c.missingSkills || []).join('; '),
            PipelineStage: pipelineStages[c.id] || 'Sourced',
            IsBookmarked: savedCandidates.includes(c.id) ? 'Yes' : 'No'
        }));

        downloadCSV(`SkillBridge_Talent_Export_${new Date().toISOString().slice(0, 10)}.csv`, exportData);
        setMessage(`Exported ${exportData.length} candidate profiles to CSV.`);
        setMessageType('success');
    }

    function handleExportMarketDemand() {
        if (!demand.length) {
            setMessage('No demand records available to export.');
            setMessageType('warning');
            return;
        }

        const exportData = demand.map(d => ({
            Skill: d.skill || d.name,
            Category: d.category || 'General',
            DemandScore: demandValue(d),
            JobPostingsCount: d.postingCount || 0,
            TotalOpenings: d.totalOpenings || 0,
            Importance: d.averageImportance ? Number(d.averageImportance).toFixed(1) : '90.0'
        }));

        downloadCSV(`SkillBridge_Market_Demand_${new Date().toISOString().slice(0, 10)}.csv`, exportData);
        setMessage(`Exported ${exportData.length} skill demand records to CSV.`);
        setMessageType('success');
    }

    /*
     * ============================================================
     * LOADING STATE
     * ============================================================
     */

    if (loading) {
        return (
            <div className="p-6 lg:p-10 max-w-7xl">
                <Header
                    eyebrow="Industry Platform"
                    title="Workforce & talent intelligence"
                />
                <Card className="mt-4">
                    <div className="flex items-center gap-3 py-6">
                        <div className="w-5 h-5 border-2 border-teal border-t-transparent rounded-full animate-spin"></div>
                        <p className="text-sm text-slate-600">
                            Loading saved hiring records and market signals...
                        </p>
                    </div>
                </Card>
            </div>
        );
    }

    /*
     * ============================================================
     * GLOBAL MESSAGE BANNER
     * ============================================================
     */

    const MessageBanner = () => {
        if (!message) return null;

        const isSuccess = messageType === 'success';
        const isWarning = messageType === 'warning';

        return (
            <div
                className={`mb-5 rounded-xl border px-4 py-3 text-sm flex items-center justify-between gap-3 ${
                    isSuccess
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                        : isWarning
                        ? 'border-amber-300 bg-amber-50 text-amber-900'
                        : 'border-teal/20 bg-tealLight text-teal-900'
                }`}
            >
                <div className="flex items-center gap-2">
                    {isSuccess ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : isWarning ? (
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    ) : (
                        <Sparkles className="w-4 h-4 text-teal shrink-0" />
                    )}
                    <span>{message}</span>
                </div>
                <button
                    onClick={() => setMessage('')}
                    className="text-xs opacity-60 hover:opacity-100 px-1"
                >
                    ✕
                </button>
            </div>
        );
    };

    /*
     * ============================================================
     * SECTION 1: OVERVIEW / EXECUTIVE TALENT DASHBOARD
     * ============================================================
     */

    if (section === 'talent' || !section) {
        return (
            <div className="p-6 lg:p-10 max-w-7xl space-y-6">
                {/* Executive Header */}
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                    <Header
                        eyebrow="Industry · Executive Suite"
                        title="Workforce & talent intelligence"
                        description="Use live hiring demand to source talent, strengthen college connections, and act on workforce shortages."
                    />

                    <section className="quick-actions" aria-labelledby="industry-quick-actions">
                        <div className="quick-actions-heading">
                            <div>
                                <p className="workspace-eyebrow">Priority actions</p>
                                <h2 id="industry-quick-actions">Act on the market signal</h2>
                            </div>
                        </div>
                        <div className="quick-actions-grid">
                            <QuickAction
                                Icon={Plus}
                                label="Post a job"
                                description="Create a live opening"
                                onClick={() => navigate('/industry/jobs')}
                            />
                            <QuickAction
                                Icon={Search}
                                label="Search talent"
                                description="Find recorded candidates"
                                onClick={() => navigate('/industry/search')}
                            />
                            <QuickAction
                                Icon={Send}
                                label="Submit shortage survey"
                                description="Validate a demand signal"
                                onClick={() => navigate('/industry/feedback')}
                            />
                            <QuickAction
                                Icon={FileSpreadsheet}
                                label="Export demand"
                                description="Download live intelligence"
                                onClick={handleExportMarketDemand}
                            />
                        </div>
                    </section>
                </div>

                <Card>
                    <div className="flex flex-col gap-1.5 mb-4 sm:flex-row sm:items-end sm:justify-between">
                        <div>
                            <p className="workspace-eyebrow">Demand to curriculum</p>
                            <h2 className="text-lg font-semibold text-slate-900">Industry to college coverage</h2>
                            <p className="text-xs muted mt-1">Actual job demand compared with aggregate mapped college curriculum coverage.</p>
                        </div>
                        <span className="text-[11px] font-semibold uppercase tracking-wide text-teal">Shared skills</span>
                    </div>
                    {institutionalSignals.length === 0 ? (
                        <p className="text-xs muted">No combined industry and curriculum signals are available.</p>
                    ) : (
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                            {institutionalSignals.map(signal => (
                                <div key={signal.skillId} className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
                                    <div className="flex items-start justify-between gap-2">
                                        <span className="text-sm font-semibold text-slate-800">{signal.skillName}</span>
                                        <span className="text-[10px] font-bold uppercase text-slate-500">Skill</span>
                                    </div>
                                    <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                                        <div>
                                            <dt className="text-slate-500">Demand score</dt>
                                            <dd className="mono mt-0.5 font-semibold text-slate-900">{signal.demandScore}</dd>
                                        </div>
                                        <div>
                                            <dt className="text-slate-500">Job postings</dt>
                                            <dd className="mono mt-0.5 font-semibold text-slate-900">{signal.postingCount}</dd>
                                        </div>
                                        <div className="col-span-2 border-t border-slate-200 pt-2">
                                            <dt className="text-slate-500">College coverage</dt>
                                            <dd className="mt-0.5 font-semibold text-slate-800">{signal.collegeCoverage.status.replaceAll('_', ' ')}</dd>
                                        </div>
                                    </dl>
                                </div>
                            ))}
                        </div>
                    )}
                </Card>

                <MessageBanner />

                {/* KPI Pulse */}
                <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
                    <Stat
                        value={formatNumber(overview.totalJobs)}
                        label="Active Job Postings"
                    />
                    <Stat
                        value={formatNumber(overview.totalOpenings)}
                        label="Total Open Positions"
                    />
                    <Stat
                        value={formatNumber(overview.totalSkills)}
                        label="Tracked Industry Skills"
                    />
                    <Stat
                        value={formatNumber(overview.totalRoles)}
                        label="Recorded Job Roles"
                    />
                    <Stat
                        value={formatNumber(candidates.length)}
                        label="Recorded Student Pool"
                    />
                </div>

                {refreshing && (
                    <p className="text-xs muted flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-teal animate-ping"></span>
                        Synchronizing real-time PostgreSQL workforce intelligence...
                    </p>
                )}

                {/* CRITICAL TALENT SHORTAGE ALERTS (PHASE 8 & 10) */}
                {shortageAlerts.length > 0 && (
                    <Card className="border-l-4 border-l-amber-500 bg-gradient-to-r from-amber-50/50 to-white">
                        <div className="flex items-center justify-between gap-4 mb-3">
                            <div className="flex items-center gap-2">
                                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
                                <h3 className="font-semibold text-slate-900 text-sm tracking-wide uppercase">
                                    Critical Talent Shortage Alerts (Live Industry Signals)
                                </h3>
                            </div>
                            <span className="text-[11px] font-semibold bg-amber-100 text-amber-800 px-2.5 py-0.5 rounded-full">
                                Action Required
                            </span>
                        </div>

                        <p className="text-xs text-slate-600 mb-4">
                            The following competencies exhibit acute employer demand across regional tech clusters relative to graduate supply.
                        </p>

                        <div className="grid md:grid-cols-3 gap-4">
                            {shortageAlerts.map(alert => (
                                <div
                                    key={alert.id || alert.skill}
                                    className="bg-white border border-amber-200/80 rounded-xl p-4 shadow-sm flex flex-col justify-between"
                                >
                                    <div>
                                        <div className="flex justify-between items-start gap-2">
                                            <span className="font-semibold text-slate-800 text-sm">
                                                {alert.skill || alert.name}
                                            </span>
                                            <span className="mono text-xs font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                                                {demandValue(alert)}% Demand
                                            </span>
                                        </div>
                                        <p className="text-xs text-slate-500 mt-2">
                                            Signal: {recordedValue(alert.postingCount)} recorded postings - {recordedValue(alert.totalOpenings ?? alert.openings)} openings.
                                        </p>
                                    </div>

                                    <div className="flex items-center gap-2 mt-4 pt-3 border-t border-slate-100">
                                        <button
                                            onClick={() => navigate(`/industry/search?q=${encodeURIComponent(alert.skill || alert.name)}`)}
                                            className="text-xs font-medium text-teal hover:underline flex items-center gap-1"
                                        >
                                            <Search className="w-3 h-3" />
                                            Source Talent
                                        </button>
                                        <span className="text-slate-300">|</span>
                                        <button
                                            onClick={() => navigate('/industry/jobs')}
                                            className="text-xs font-medium text-slate-600 hover:text-slate-900"
                                        >
                                            Post Job
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </Card>
                )}

                {/* ACTIVE HIRING PIPELINE QUICK-PULSE */}
                <div className="grid md:grid-cols-4 gap-4">
                    <Card className="p-4 bg-slate-50/70 border border-slate-200">
                        <p className="text-xs text-slate-500 font-medium uppercase tracking-wider">Candidate Pool</p>
                        <p className="text-2xl font-bold text-slate-900 mt-1">{candidates.length}</p>
                        <p className="text-[11px] text-slate-500 mt-1">Recorded student profiles ready for outreach</p>
                    </Card>
                    <Card className="p-4 bg-slate-50/70 border border-slate-200">
                        <p className="text-xs text-slate-500 font-medium uppercase tracking-wider">Saved Talent</p>
                        <p className="text-2xl font-bold text-teal mt-1">{savedCandidates.length}</p>
                        <p className="text-[11px] text-slate-500 mt-1">Candidates bookmarked for interview</p>
                    </Card>
                    <Card className="p-4 bg-slate-50/70 border border-slate-200">
                        <p className="text-xs text-slate-500 font-medium uppercase tracking-wider">Draft Postings</p>
                        <p className="text-2xl font-bold text-slate-800 mt-1">{jobDrafts.length}</p>
                        <p className="text-[11px] text-slate-500 mt-1">Unpublished vacancy drafts</p>
                    </Card>
                    <Card className="p-4 bg-slate-50/70 border border-slate-200">
                        <p className="text-xs text-slate-500 font-medium uppercase tracking-wider">Survey Signals</p>
                        <p className="text-2xl font-bold text-slate-800 mt-1">{surveys.length}</p>
                        <p className="text-[11px] text-slate-500 mt-1">Employer feedback submissions</p>
                    </Card>
                </div>

                {/* CURRENT SKILL DEMAND (PRESERVED) */}
                <Card>
                    <div className="flex justify-between items-start gap-4 mb-5">
                        <div>
                            <h3 className="font-semibold text-slate-900">
                                Current Market Skill Demand
                            </h3>
                            <p className="text-xs muted mt-1">
                                Calculated from active job postings and employer requirement weights.
                            </p>
                        </div>
                        <div className="flex items-center gap-2">
                            <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                                Live PostgreSQL
                            </span>
                        </div>
                    </div>

                    {topDemand.length === 0 ? (
                        <p className="text-sm muted">No demand data available yet.</p>
                    ) : (
                        <div className="space-y-4">
                            {topDemand.map(item => {
                                const value = demandValue(item);
                                return (
                                    <div
                                        key={item.id || item.skill || item.name}
                                        className="hover:bg-slate-50 p-2 rounded-lg transition-colors"
                                    >
                                        <div className="flex justify-between text-sm mb-1.5 items-center">
                                            <div className="flex items-center gap-2">
                                                <span className="font-medium text-slate-800">
                                                    {item.skill || item.name || 'Skill'}
                                                </span>
                                                <span className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded">
                                                    {item.postingCount || 0} postings · {item.totalOpenings || 0} openings
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-3">
                                                <button
                                                    onClick={() => navigate(`/industry/search?q=${encodeURIComponent(item.skill || item.name)}`)}
                                                    className="text-xs text-teal hover:underline flex items-center gap-0.5"
                                                >
                                                    <Search className="w-3 h-3" />
                                                    Match Candidates
                                                </button>
                                                <span className="mono text-sm font-semibold text-slate-700">
                                                    {value}%
                                                </span>
                                            </div>
                                        </div>
                                        <Bar value={value} />
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </Card>

                {/* HIRING ROLES (PRESERVED) */}
                <Card>
                    <div className="flex justify-between items-center mb-4">
                        <h3 className="font-semibold text-slate-900">
                            Demand by Job Role
                        </h3>
                        <span className="text-xs muted">{roles.length} roles tracked</span>
                    </div>

                    <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-3">
                        {roles.slice(0, 8).map(role => {
                            const roleOpenings = postings
                                .filter(p => p.job_role === role.name || p.job_role_id === role.id)
                                .reduce((total, p) => total + Number(p.openings || 0), 0);

                            return (
                                <div
                                    key={role.id}
                                    className="border border-slate-200 rounded-xl p-4 flex flex-col justify-between hover:border-teal/50 transition-colors"
                                >
                                    <span className="font-medium text-slate-800 text-sm">
                                        {role.name}
                                    </span>
                                    <div className="flex justify-between items-center mt-3 pt-2 border-t border-slate-100 text-xs">
                                        <span className="text-slate-500">Openings</span>
                                        <span className="mono font-semibold text-teal">
                                            {roleOpenings}
                                        </span>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </Card>

                {/* DISTRICT HIRING CLUSTERS (PRESERVED) */}
                <Card>
                    <div className="flex justify-between items-center mb-4">
                        <h3 className="font-semibold text-slate-900">
                            Geographic Hiring Clusters
                        </h3>
                        <button
                            onClick={() => navigate('/industry/hiring-map')}
                            className="text-xs text-teal hover:underline flex items-center gap-1"
                        >
                            <MapPin className="w-3 h-3" />
                            View Maharashtra Heatmap
                        </button>
                    </div>

                    <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        {districts.slice(0, 8).map(district => {
                            const districtJobs = postings.filter(
                                p => p.district === district.name || p.district_id === district.id
                            );
                            const openings = districtJobs.reduce(
                                (total, p) => total + Number(p.openings || 0),
                                0
                            );

                            return (
                                <div
                                    key={district.id}
                                    className="border border-slate-200 rounded-xl p-4 bg-slate-50/50 hover:bg-white transition-colors"
                                >
                                    <p className="font-semibold text-slate-800 text-sm">{district.name}</p>
                                    <p className="text-xs muted mt-1">{districtJobs.length} active postings</p>
                                    <p className="mono font-bold text-teal mt-2 text-sm">{openings} openings</p>
                                </div>
                            );
                        })}
                    </div>
                </Card>
            </div>
        );
    }

    /*
     * ============================================================
     * SECTION 2: JOB POSTINGS & LIFECYCLE MANAGEMENT
     * ============================================================
     */

    if (section === 'jobs') {
        return (
            <div className="p-6 lg:p-10 max-w-7xl space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <Header
                        eyebrow="Industry · Recruitment"
                        title="Job postings lifecycle"
                    />

                    <div className="flex items-center gap-2">
                        <button
                            onClick={() => setJobStatusTab('all')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                                jobStatusTab === 'all'
                                    ? 'bg-teal text-white'
                                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                        >
                            Active Postings ({postings.length})
                        </button>
                        <button
                            onClick={() => setJobStatusTab('drafts')}
                            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                                jobStatusTab === 'drafts'
                                    ? 'bg-teal text-white'
                                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                            }`}
                        >
                            Drafts ({jobDrafts.length})
                        </button>
                    </div>
                </div>

                <MessageBanner />

                {/* CREATE JOB / DRAFT FORM */}
                <Card>
                    <div className="flex justify-between items-start mb-5">
                        <div>
                            <h3 className="font-semibold text-slate-900">
                                Post New Job Requirement
                            </h3>
                            <p className="text-xs muted mt-1">
                                Publishes your requirement in SkillBridge and updates its demand calculations.
                            </p>
                        </div>
                        <span className="text-xs px-3 py-1 rounded-full bg-tealLight text-teal font-medium flex items-center gap-1">
                            <Sparkles className="w-3 h-3" />
                            AI Assistant Enabled
                        </span>
                    </div>

                    {/* AI JD EXTRACTOR */}
                    <div className="mb-6 p-4 rounded-xl bg-slate-50 border border-slate-200">
                        <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-2">
                            Quick Import: AI Job Description Extractor
                        </label>
                        <div className="flex flex-col sm:flex-row gap-3">
                            <textarea
                                value={jobDescription}
                                onChange={e => setJobDescription(e.target.value)}
                                placeholder="Paste job description or requirements text here to automatically detect required skills and role..."
                                rows={3}
                                className="border border-slate-300 rounded-lg p-2.5 text-xs flex-1 bg-white focus:outline-none focus:ring-1 focus:ring-teal"
                            />
                            <div className="flex sm:flex-col gap-2 justify-end">
                                <button
                                    type="button"
                                    onClick={extractSkillsFromJob}
                                    disabled={extractingSkills}
                                    className="btn btn-primary text-xs py-2 px-3 flex items-center justify-center gap-1.5 whitespace-nowrap"
                                >
                                    {extractingSkills ? (
                                        <>
                                            <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                                            Extracting...
                                        </>
                                    ) : (
                                        <>
                                            <Sparkles className="w-3.5 h-3.5" />
                                            Extract Skills
                                        </>
                                    )}
                                </button>
                                {jobDescription && (
                                    <button
                                        type="button"
                                        onClick={clearExtraction}
                                        className="btn btn-secondary text-xs py-2 px-3"
                                    >
                                        Clear
                                    </button>
                                )}
                            </div>
                        </div>

                        {detectedRole && (
                            <div className="mt-3 flex items-center gap-3 text-xs text-slate-600">
                                <span>Detected Role: <strong className="text-slate-900">{detectedRole}</strong></span>
                                <span>Confidence: <strong className="text-teal">{recordedValue(roleConfidence, '%')}</strong></span>
                            </div>
                        )}
                    </div>

                    {/* POSTING FORM */}
                    <form onSubmit={createPosting} className="space-y-4">
                        <div className="grid sm:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">
                                    Job Title *
                                </label>
                                <input
                                    type="text"
                                    value={form.title}
                                    onChange={e => updateForm('title', e.target.value)}
                                    placeholder="e.g. Senior Backend Engineer"
                                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-teal"
                                    required
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">
                                    Company Name *
                                </label>
                                <input
                                    type="text"
                                    value={form.companyName}
                                    onChange={e => updateForm('companyName', e.target.value)}
                                    placeholder="e.g. Pune Cloud Systems"
                                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-teal"
                                    required
                                />
                            </div>
                        </div>

                        <div className="grid sm:grid-cols-3 gap-4">
                            <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">
                                    Target Job Role *
                                </label>
                                <select
                                    value={form.jobRoleId}
                                    onChange={e => updateForm('jobRoleId', e.target.value)}
                                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-teal"
                                    required
                                >
                                    <option value="">Select a role</option>
                                    {roles.map(role => (
                                        <option key={role.id} value={role.id}>
                                            {role.name}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">
                                    District / Location
                                </label>
                                <select
                                    value={form.districtId}
                                    onChange={e => updateForm('districtId', e.target.value)}
                                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-teal"
                                >
                                    <option value="">Select district</option>
                                    {districts.map(d => (
                                        <option key={d.id} value={d.id}>
                                            {d.name}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">
                                    Employment Type
                                </label>
                                <select
                                    value={form.employmentType}
                                    onChange={e => updateForm('employmentType', e.target.value)}
                                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-teal"
                                >
                                    <option value="Full-time">Full-time</option>
                                    <option value="Part-time">Part-time</option>
                                    <option value="Contract">Contract</option>
                                    <option value="Internship">Internship</option>
                                </select>
                            </div>
                        </div>

                        <div className="grid sm:grid-cols-3 gap-4">
                            <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">
                                    Min Experience (Years)
                                </label>
                                <input
                                    type="number"
                                    min="0"
                                    max="20"
                                    value={form.experienceMin}
                                    onChange={e => updateForm('experienceMin', Number(e.target.value) || 0)}
                                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">
                                    Max Experience (Years)
                                </label>
                                <input
                                    type="number"
                                    min="0"
                                    max="30"
                                    value={form.experienceMax}
                                    onChange={e => updateForm('experienceMax', Number(e.target.value))}
                                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">
                                    Openings
                                </label>
                                <input
                                    type="number"
                                    min="1"
                                    max="500"
                                    value={form.openings}
                                    onChange={e => updateForm('openings', Number(e.target.value) || 1)}
                                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                                />
                            </div>
                        </div>

                        {/* SKILL TAGS SELECTOR */}
                        <div>
                            <div className="flex justify-between items-center mb-2">
                                <label className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
                                    Required Skills ({form.skills.length} selected) *
                                </label>
                                {form.skills.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={() => updateForm('skills', [])}
                                        className="text-xs text-slate-500 hover:text-red-600"
                                    >
                                        Clear selected
                                    </button>
                                )}
                            </div>

                            <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto p-3 border border-slate-200 rounded-xl bg-slate-50/50">
                                {skills.map(skill => {
                                    const selected = form.skills.includes(skill.id);
                                    return (
                                        <button
                                            type="button"
                                            key={skill.id}
                                            onClick={() => toggleSkill(skill.id)}
                                            className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
                                                selected
                                                    ? 'bg-teal text-white shadow-sm ring-2 ring-teal/30'
                                                    : 'bg-white border border-slate-300 text-slate-700 hover:border-teal'
                                            }`}
                                        >
                                            {selected ? '✓ ' : '+ '}
                                            {skill.name}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>

                        {/* SUBMIT / DRAFT / PREVIEW BUTTONS */}
                        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
                            <div className="flex items-center gap-2">
                                <button
                                    type="button"
                                    onClick={saveDraft}
                                    className="btn btn-secondary text-xs py-2 px-3 flex items-center gap-1.5"
                                >
                                    <Bookmark className="w-3.5 h-3.5" />
                                    Save as Draft
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setPreviewPosting(form)}
                                    className="btn btn-secondary text-xs py-2 px-3 flex items-center gap-1.5"
                                >
                                    <Eye className="w-3.5 h-3.5" />
                                    Preview Posting
                                </button>
                            </div>

                            <button
                                type="submit"
                                className="btn btn-primary text-xs py-2.5 px-5 flex items-center gap-1.5 font-semibold"
                            >
                                <Plus className="w-4 h-4" />
                                Publish Live Job Opening
                            </button>
                        </div>
                    </form>
                </Card>

                {/* DRAFTS TAB VIEW */}
                {jobStatusTab === 'drafts' ? (
                    <Card>
                        <div className="flex justify-between items-center mb-4">
                            <h3 className="font-semibold text-slate-900">
                                Saved Job Drafts ({jobDrafts.length})
                            </h3>
                            <p className="text-xs muted">Stored securely in local session</p>
                        </div>

                        {jobDrafts.length === 0 ? (
                            <div className="text-center py-8 text-slate-500 text-sm">
                                No saved drafts. Compose a posting above and click "Save as Draft" to keep it for later review.
                            </div>
                        ) : (
                            <div className="space-y-3">
                                {jobDrafts.map(draft => (
                                    <div
                                        key={draft.id}
                                        className="border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row justify-between sm:items-center gap-3 bg-white"
                                    >
                                        <div>
                                            <p className="font-semibold text-slate-900">{draft.title}</p>
                                            <p className="text-xs muted mt-1">
                                                {draft.companyName || 'Company'} · {draft.openings} openings · {draft.skills?.length || 0} skills
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-2">
                                            <button
                                                onClick={() => loadDraft(draft)}
                                                className="btn btn-primary text-xs py-1.5 px-3"
                                            >
                                                Edit & Publish
                                            </button>
                                            <button
                                                onClick={() => deleteDraft(draft.id)}
                                                className="btn btn-secondary text-xs py-1.5 px-2.5 text-red-600 hover:text-red-700"
                                            >
                                                Delete
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </Card>
                ) : (
                    /* ACTIVE POSTINGS LIST */
                    <>
                        {/* FILTERS */}
                        <Card>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <input
                                    value={jobSearch}
                                    onChange={e => setJobSearch(e.target.value)}
                                    placeholder="Filter by title or company name..."
                                    className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
                                />

                                <select
                                    value={selectedRoleFilter}
                                    onChange={e => setSelectedRoleFilter(e.target.value)}
                                    className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
                                >
                                    <option value="">All Job Roles</option>
                                    {roles.map(role => (
                                        <option key={role.id} value={role.id}>
                                            {role.name}
                                        </option>
                                    ))}
                                </select>

                                <select
                                    value={selectedDistrictFilter}
                                    onChange={e => setSelectedDistrictFilter(e.target.value)}
                                    className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
                                >
                                    <option value="">All Districts</option>
                                    {districts.map(d => (
                                        <option key={d.id} value={d.id}>
                                            {d.name}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </Card>

                        {/* LIST */}
                        <div className="space-y-4">
                            {filteredPostings.length === 0 ? (
                                <Card>
                                    <p className="text-sm muted text-center py-6">
                                        No job postings match the active filters.
                                    </p>
                                </Card>
                            ) : (
                                filteredPostings.map(posting => (
                                    <Card
                                        key={posting.id}
                                        className="hover:border-teal/50 transition-all border border-slate-200"
                                    >
                                        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
                                            <div>
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <h4 className="font-semibold text-base text-slate-900">
                                                        {posting.title}
                                                    </h4>
                                                    <span className="text-xs bg-slate-100 text-slate-700 px-2.5 py-0.5 rounded-full font-medium">
                                                        {posting.employment_type || posting.employmentType || 'Full-time'}
                                                    </span>
                                                    <span className="text-xs bg-tealLight text-teal px-2.5 py-0.5 rounded-full font-medium">
                                                        {posting.openings || 1} Openings
                                                    </span>
                                                </div>

                                                <p className="text-xs text-slate-600 mt-1">
                                                    <strong>{posting.company_name || posting.companyName}</strong> · {posting.job_role || 'General Role'} · {posting.district || 'Maharashtra'}
                                                </p>
                                            </div>

                                            {/* ACTIONS */}
                                            <div className="flex items-center gap-2 shrink-0">
                                                {/* 1-CLICK CANDIDATE SOURCING LINK */}
                                                <button
                                                    onClick={() => navigate(`/industry/search?jobId=${posting.id}`)}
                                                    className="btn btn-primary text-xs py-1.5 px-3 flex items-center gap-1.5 font-medium"
                                                    title="Find matching candidates for this specific opening"
                                                >
                                                    <Users className="w-3.5 h-3.5" />
                                                    Match Candidates
                                                </button>

                                                <button
                                                    onClick={() => deletePosting(posting.id)}
                                                    className="btn btn-secondary text-xs py-1.5 px-2.5 text-red-600 hover:text-red-700 hover:border-red-300"
                                                    title="Archive / delete posting"
                                                >
                                                    Delete
                                                </button>
                                            </div>
                                        </div>

                                        {/* REQUIRED SKILLS PILLS */}
                                        <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap gap-1.5 items-center">
                                            <span className="text-[11px] text-slate-400 mr-1">Required Skills:</span>
                                            {safeArray(posting.skills).map((skill, idx) => {
                                                const sName = typeof skill === 'string' ? skill : skill.name;
                                                return (
                                                    <span
                                                        key={idx}
                                                        className="text-xs bg-slate-100 text-slate-800 px-2 py-0.5 rounded"
                                                    >
                                                        {sName}
                                                    </span>
                                                );
                                            })}
                                        </div>
                                    </Card>
                                ))
                            )}
                        </div>
                    </>
                )}

                {/* PREVIEW MODAL */}
                {previewPosting && (
                    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
                        <div className="bg-white rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-2xl animate-in fade-in">
                            <div className="flex justify-between items-start">
                                <div>
                                    <span className="text-xs font-semibold uppercase text-teal">Posting Preview</span>
                                    <h3 className="text-xl font-bold text-slate-900 mt-1">{previewPosting.title || 'Untitled Role'}</h3>
                                    <p className="text-xs text-slate-500 mt-0.5">{previewPosting.companyName || 'Your Company'}</p>
                                </div>
                                <button
                                    onClick={() => setPreviewPosting(null)}
                                    className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
                                >
                                    <X className="w-5 h-5" />
                                </button>
                            </div>

                            <div className="grid grid-cols-3 gap-3 p-3 bg-slate-50 rounded-xl text-xs">
                                <div>
                                    <p className="text-slate-400">Type</p>
                                    <p className="font-semibold text-slate-800 mt-0.5">{previewPosting.employmentType}</p>
                                </div>
                                <div>
                                    <p className="text-slate-400">Experience</p>
                                    <p className="font-semibold text-slate-800 mt-0.5">{previewPosting.experienceMin} - {previewPosting.experienceMax} Yrs</p>
                                </div>
                                <div>
                                    <p className="text-slate-400">Openings</p>
                                    <p className="font-semibold text-slate-800 mt-0.5">{previewPosting.openings} positions</p>
                                </div>
                            </div>

                            <div>
                                <p className="text-xs font-semibold text-slate-700 mb-2">Required Core Competencies</p>
                                <div className="flex flex-wrap gap-1.5">
                                    {previewPosting.skills.length === 0 ? (
                                        <p className="text-xs text-slate-400">No skills selected.</p>
                                    ) : (
                                        previewPosting.skills.map(id => {
                                            const sk = skills.find(s => s.id === id);
                                            return (
                                                <span key={id} className="text-xs bg-tealLight text-teal font-medium px-2.5 py-1 rounded-full">
                                                    {sk ? sk.name : id}
                                                </span>
                                            );
                                        })
                                    )}
                                </div>
                            </div>

                            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                                <button
                                    onClick={() => setPreviewPosting(null)}
                                    className="btn btn-secondary text-xs py-2 px-4"
                                >
                                    Close Preview
                                </button>
                                <button
                                    onClick={() => {
                                        setPreviewPosting(null);
                                        createPosting();
                                    }}
                                    className="btn btn-primary text-xs py-2 px-4"
                                >
                                    Publish Now
                                </button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        );
    }

    /*
     * ============================================================
     * SECTION 3: VERIFIED TALENT & SMART MATCHING ENGINE
     * ============================================================
     */

    if (section === 'search') {
        return (
            <div className="p-6 lg:p-10 max-w-7xl space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <Header
                        eyebrow="Industry · Talent Marketplace"
                        title="Recorded talent discovery & matching"
                    />

                    {/* Talent Export & Bookmarks Toolbar */}
                    <div className="flex items-center gap-2">
                        <button
                            onClick={() => setShowSavedOnly(!showSavedOnly)}
                            className={`btn text-xs py-2 px-3 flex items-center gap-1.5 transition-colors ${
                                showSavedOnly
                                    ? 'btn-primary'
                                    : 'btn-secondary'
                            }`}
                        >
                            <Bookmark className="w-3.5 h-3.5" />
                            {showSavedOnly ? 'Showing Shortlisted' : `Shortlisted (${savedCandidates.length})`}
                        </button>

                        <button
                            onClick={handleExportCandidates}
                            className="btn btn-secondary text-xs py-2 px-3 flex items-center gap-1.5"
                            title="Export candidates with match breakdown to CSV"
                        >
                            <Download className="w-3.5 h-3.5 text-emerald-600" />
                            Export Talent (CSV)
                        </button>
                    </div>
                </div>

                <MessageBanner />

                {/* ROLE / JOB MATCH CONTROL PANEL */}
                <Card className="border-teal/30 bg-gradient-to-r from-teal-50/20 via-white to-white">
                    <div className="flex flex-col md:flex-row gap-4 items-start md:items-center justify-between pb-4 border-b border-slate-100">
                        <div className="flex items-center gap-2">
                            <Sparkles className="w-4 h-4 text-teal" />
                            <div>
                                <h3 className="font-semibold text-slate-900 text-sm">
                                    Smart Role-to-Job Matching Engine
                                </h3>
                                <p className="text-xs text-slate-500">
                                    Select one of your active openings to calculate true skill match percentages and competency gaps.
                                </p>
                            </div>
                        </div>

                        {/* SELECT JOB TO MATCH AGAINST */}
                        <div className="flex items-center gap-2 w-full md:w-auto">
                            <span className="text-xs font-medium text-slate-600 whitespace-nowrap">Match With:</span>
                            <select
                                value={selectedJobForMatch}
                                onChange={e => setSelectedJobForMatch(e.target.value)}
                                className="border border-slate-300 rounded-lg px-3 py-1.5 text-xs bg-white focus:ring-1 focus:ring-teal w-full md:w-72"
                            >
                                <option value="">General Candidate Pool (Overall Score)</option>
                                {postings.map(p => (
                                    <option key={p.id} value={p.id}>
                                        {p.title} ({p.company_name || p.companyName})
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>

                    {/* KEYWORD SEARCH & SCORE FILTERS */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4">
                        <div className="relative">
                            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                            <input
                                value={candidateQuery}
                                onChange={e => setCandidateQuery(e.target.value)}
                                placeholder="Search by name, skill, or role..."
                                className="w-full border border-slate-300 rounded-lg pl-9 pr-3 py-2 text-xs"
                            />
                        </div>

                        <input
                            type="number"
                            min="0"
                            max="100"
                            value={candidateMinScore}
                            onChange={e => setCandidateMinScore(Number(e.target.value) || 0)}
                            placeholder="Minimum overall score (0-100)"
                            className="border border-slate-300 rounded-lg px-3 py-2 text-xs"
                        />

                        <button
                            className="btn btn-primary text-xs py-2 px-4"
                            onClick={searchCandidates}
                        >
                            Filter Talent Pool
                        </button>
                    </div>

                    {/* ACTIVE JOB REQUIREMENTS BANNER */}
                    {activeTargetJob && (
                        <div className="mt-4 p-3 bg-tealLight/40 rounded-xl border border-teal/20 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                    <span className="font-semibold text-teal-900">Comparing Against: </span>
                                    <span className="text-slate-800 font-medium">{activeTargetJob.title}</span>
                                    <span className="text-slate-500"> ({activeTargetJob.company_name || activeTargetJob.companyName})</span>
                                </div>
                                <span className="text-[11px] bg-white text-teal px-2 py-0.5 rounded border border-teal/20 font-medium">
                                    {(activeTargetJob.skills || []).length} Required Skills
                                </span>
                            </div>
                        </div>
                    )}
                </Card>

                {/* CANDIDATE LIST WITH ROLE-TO-SKILL MATCHING */}
                <div className="overflow-x-auto w-full pb-2">
                    {processedCandidates.length === 0 ? (
                        <Card>
                            <p className="text-sm muted text-center py-8">
                                No candidate profiles match your search criteria. Try adjusting the query or minimum score filter.
                            </p>
                        </Card>
                    ) : (
                        <div className="grid md:grid-cols-2 gap-4 min-w-[640px]">
                            {processedCandidates.map((candidate, index) => {
                                const isSaved = savedCandidates.includes(candidate.id);
                                const currentStage = pipelineStages[candidate.id] || 'Sourced';
                                const matchScore = activeTargetJob ? candidate.dynamicMatchScore : candidate.score;

                                return (
                                    <Card
                                        key={candidate.id || index}
                                        className="border border-slate-200 hover:border-teal/40 transition-all flex flex-col justify-between"
                                    >
                                        <div>
                                            {/* HEADER & SCORE */}
                                            <div className="flex justify-between items-start gap-3">
                                                <div>
                                                    <div className="flex items-center gap-2">
                                                        <p className="font-bold text-slate-900 text-base">
                                                            {candidate.name || 'Student Candidate'}
                                                        </p>
                                                        <span className="text-[10px] font-semibold uppercase px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                                                            {candidate.degree || 'Degree not recorded'}
                                                        </span>
                                                    </div>

                                                    <p className="text-xs text-slate-600 mt-0.5">
                                                        {candidate.role || 'Target Role'} · {candidate.branch || 'Branch not recorded'} ({candidate.academicYear || 'Year not recorded'})
                                                    </p>
                                                    <p className="text-[11px] text-slate-400 mt-0.5">
                                                        Contact is handled through SkillBridge
                                                    </p>
                                                </div>

                                                {/* MATCH / PROFICIENCY BADGE */}
                                                <div className="text-right shrink-0">
                                                    <div className="flex items-center gap-1.5 justify-end">
                                                        <button
                                                            onClick={() => toggleSaveCandidate(candidate.id)}
                                                            className={`p-1.5 rounded-lg border transition-colors ${
                                                                isSaved
                                                                    ? 'bg-amber-50 border-amber-300 text-amber-600'
                                                                    : 'bg-white border-slate-200 text-slate-400 hover:text-slate-600'
                                                            }`}
                                                            title={isSaved ? 'Remove from shortlist' : 'Shortlist candidate'}
                                                        >
                                                            {isSaved ? (
                                                                <BookmarkCheck className="w-4 h-4" />
                                                            ) : (
                                                                <Bookmark className="w-4 h-4" />
                                                            )}
                                                        </button>

                                                        <div className="bg-tealLight px-2.5 py-1 rounded-lg text-center">
                                                            <p className="mono font-bold text-base text-teal leading-none">
                                                                {recordedValue(matchScore, '%')}
                                                            </p>
                                                            <p className="text-[9px] text-teal-800 uppercase font-semibold mt-0.5">
                                                                {activeTargetJob ? 'Job Match' : 'Score'}
                                                            </p>
                                                        </div>
                                                    </div>
                                                </div>
                                            </div>

                                            {/* RECOMMENDATION RATIONALE */}
                                            {candidate.recommendationRationale && (
                                                <div className="mt-3 p-2 bg-slate-50 rounded-lg text-xs text-slate-700 border-l-2 border-teal">
                                                    {candidate.recommendationRationale}
                                                </div>
                                            )}

                                            {/* SKILLS BREAKDOWN */}
                                            {activeTargetJob ? (
                                                <div className="mt-4 space-y-2">
                                                    {/* MATCHING SKILLS */}
                                                    {candidate.matchingSkills && candidate.matchingSkills.length > 0 && (
                                                        <div>
                                                            <p className="text-[11px] font-semibold text-emerald-800 uppercase tracking-wider mb-1">
                                                                Matching Skills ({candidate.matchingSkills.length})
                                                            </p>
                                                            <div className="flex flex-wrap gap-1.5">
                                                                {candidate.matchingSkills.map(skill => {
                                                                    const lvl = candidate.skillLevels?.[skill];
                                                                    return (
                                                                        <span
                                                                            key={skill}
                                                                            className="text-xs bg-emerald-50 text-emerald-800 border border-emerald-200 px-2 py-0.5 rounded-full font-medium"
                                                                        >
                                                                            ✓ {skill} {lvl ? `(${lvl}%)` : ''}
                                                                        </span>
                                                                    );
                                                                })}
                                                            </div>
                                                        </div>
                                                    )}

                                                    {/* MISSING SKILLS */}
                                                    {candidate.missingSkills && candidate.missingSkills.length > 0 && (
                                                        <div>
                                                            <p className="text-[11px] font-semibold text-amber-800 uppercase tracking-wider mb-1">
                                                                Missing Skills ({candidate.missingSkills.length})
                                                            </p>
                                                            <div className="flex flex-wrap gap-1.5">
                                                                {candidate.missingSkills.map(skill => (
                                                                    <span
                                                                        key={skill}
                                                                        className="text-xs bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-full font-medium"
                                                                    >
                                                                        ✕ {skill}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                        </div>
                                                    )}
                                                </div>
                                            ) : (
                                                /* GENERAL SKILLS */
                                                <div className="flex flex-wrap gap-1.5 mt-4">
                                                    {safeArray(candidate.skills).map(skill => {
                                                        const lvl = candidate.skillLevels?.[skill];
                                                        return (
                                                            <span
                                                                key={skill}
                                                                className="text-xs bg-tealLight text-teal px-2 py-0.5 rounded-full font-medium"
                                                            >
                                                                {skill} {lvl ? `(${lvl}%)` : ''}
                                                            </span>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>

                                        {/* PIPELINE STAGE SELECTOR & OUTREACH */}
                                        <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                                            <div className="flex items-center gap-1.5">
                                                <span className="text-slate-400">Local note:</span>
                                                <select
                                                    value={currentStage}
                                                    onChange={e => setCandidatePipelineStage(candidate.id, e.target.value)}
                                                    className="border border-slate-200 rounded px-2 py-1 text-xs bg-white text-slate-800 font-medium"
                                                >
                                                    <option value="Sourced">Sourced</option>
                                                    <option value="Screening">Screening</option>
                                                    <option value="Interviewing">Interviewing</option>
                                                    <option value="Offered">Offered</option>
                                                    <option value="Hired">Hired</option>
                                                </select>
                                            </div>

                                            <span className="text-slate-500 font-medium flex items-center gap-1">
                                                <Send className="w-3 h-3" />
                                                Coordinate outreach separately
                                            </span>
                                        </div>
                                    </Card>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>
        );
    }

    /*
     * ============================================================
     * SECTION 4: EMPLOYER FEEDBACK SURVEY (POSTGRESQL RECORDING)
     * ============================================================
     */

    if (section === 'feedback') {
        return (
            <div className="p-6 lg:p-10 max-w-6xl space-y-6">
                <Header
                    eyebrow="Industry · Direct Signal"
                    title="Employer feedback & curriculum advisory"
                />

                <MessageBanner />

                {/* SURVEY SUBMISSION FORM (POSTGRESQL WIRED) */}
                <Card>
                    <div className="mb-5">
                        <h3 className="font-semibold text-slate-900">
                            Submit Labor Market Skill Shortage Advisory
                        </h3>
                        <p className="text-xs text-slate-500 mt-1">
                            Your feedback directly updates PostgreSQL demand weights and alerts academic curriculum designers across Maharashtra.
                        </p>
                    </div>

                    <form onSubmit={submitFeedback} className="space-y-4">
                        <div className="grid sm:grid-cols-3 gap-4">
                            <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">
                                    Target Skill *
                                </label>
                                <select
                                    value={feedbackForm.skillId}
                                    onChange={e => {
                                        const found = skills.find(s => s.id === e.target.value);
                                        setFeedbackForm(prev => ({
                                            ...prev,
                                            skillId: e.target.value,
                                            skillName: found?.name || ''
                                        }));
                                    }}
                                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs focus:ring-1 focus:ring-teal"
                                    required
                                >
                                    <option value="">Select skill</option>
                                    {skills.map(s => (
                                        <option key={s.id} value={s.id}>
                                            {s.name}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">
                                    Target Job Role
                                </label>
                                <select
                                    value={feedbackForm.jobRoleId}
                                    onChange={e => setFeedbackForm(prev => ({ ...prev, jobRoleId: e.target.value }))}
                                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs focus:ring-1 focus:ring-teal"
                                >
                                    <option value="">Select role (optional)</option>
                                    {roles.map(r => (
                                        <option key={r.id} value={r.id}>
                                            {r.name}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">
                                    Hiring District
                                </label>
                                <select
                                    value={feedbackForm.districtId}
                                    onChange={e => setFeedbackForm(prev => ({ ...prev, districtId: e.target.value }))}
                                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs focus:ring-1 focus:ring-teal"
                                >
                                    <option value="">Select district (optional)</option>
                                    {districts.map(d => (
                                        <option key={d.id} value={d.id}>
                                            {d.name}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        {/* SLIDERS */}
                        <div className="grid sm:grid-cols-3 gap-6 p-4 bg-slate-50 rounded-xl">
                            <div>
                                <div className="flex justify-between text-xs font-medium mb-1">
                                    <span className="text-slate-700">Immediate Demand Level:</span>
                                    <span className="mono font-bold text-teal">{feedbackForm.demandLevel}%</span>
                                </div>
                                <input
                                    type="range"
                                    min="0"
                                    max="100"
                                    value={feedbackForm.demandLevel}
                                    onChange={e => setFeedbackForm(prev => ({ ...prev, demandLevel: e.target.value }))}
                                    className="w-full accent-teal cursor-pointer"
                                />
                                <p className="text-[10px] text-slate-400 mt-1">Current hiring volume urgency</p>
                            </div>

                            <div>
                                <div className="flex justify-between text-xs font-medium mb-1">
                                    <span className="text-slate-700">Talent Shortage Severity:</span>
                                    <span className="mono font-bold text-amber-600">{feedbackForm.shortageLevel}%</span>
                                </div>
                                <input
                                    type="range"
                                    min="0"
                                    max="100"
                                    value={feedbackForm.shortageLevel}
                                    onChange={e => setFeedbackForm(prev => ({ ...prev, shortageLevel: e.target.value }))}
                                    className="w-full accent-amber-500 cursor-pointer"
                                />
                                <p className="text-[10px] text-slate-400 mt-1">Difficulty finding qualified candidates</p>
                            </div>

                            <div>
                                <div className="flex justify-between text-xs font-medium mb-1">
                                    <span className="text-slate-700">3-Year Future Relevance:</span>
                                    <span className="mono font-bold text-indigo-600">{feedbackForm.futureRelevance}%</span>
                                </div>
                                <input
                                    type="range"
                                    min="0"
                                    max="100"
                                    value={feedbackForm.futureRelevance}
                                    onChange={e => setFeedbackForm(prev => ({ ...prev, futureRelevance: e.target.value }))}
                                    className="w-full accent-indigo-500 cursor-pointer"
                                />
                                <p className="text-[10px] text-slate-400 mt-1">Expected strategic value in 2026-2029</p>
                            </div>
                        </div>

                        <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                                Industry Advisory Notes for Colleges & Universities
                            </label>
                            <textarea
                                value={feedbackForm.notes}
                                onChange={e => setFeedbackForm(prev => ({ ...prev, notes: e.target.value }))}
                                placeholder="Detail specific frameworks, hands-on lab requirements, or skill deficiencies observed in campus hiring..."
                                rows={3}
                                className="w-full border border-slate-300 rounded-lg p-2.5 text-xs focus:ring-1 focus:ring-teal"
                            />
                        </div>

                        <div className="flex justify-end pt-2">
                            <button
                                type="submit"
                                disabled={submittingFeedback}
                                className="btn btn-primary text-xs py-2.5 px-6 font-semibold flex items-center gap-1.5"
                            >
                                {submittingFeedback ? (
                                    <>
                                        <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                                        Recording Survey...
                                    </>
                                ) : (
                                    <>
                                        <Send className="w-3.5 h-3.5" />
                                        Submit Employer Advisory
                                    </>
                                )}
                            </button>
                        </div>
                    </form>
                </Card>

                {/* RECENT EMPLOYER SURVEYS (LIVE FROM POSTGRESQL) */}
                <Card>
                    <div className="flex justify-between items-center mb-4">
                        <div>
                            <h3 className="font-semibold text-slate-900">
                                Recorded Employer Advisory Signals ({surveys.length})
                            </h3>
                            <p className="text-xs muted mt-0.5">Historical signals recorded in PostgreSQL</p>
                        </div>
                        <span className="text-xs bg-emerald-100 text-emerald-800 px-2.5 py-0.5 rounded-full font-medium">
                            Live Database
                        </span>
                    </div>

                    {surveys.length === 0 ? (
                        <p className="text-sm muted py-6 text-center">No surveys recorded yet.</p>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-xs text-left">
                                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
                                    <tr>
                                        <th className="p-3">Skill / Focus</th>
                                        <th className="p-3">Role & District</th>
                                        <th className="p-3 text-center">Demand</th>
                                        <th className="p-3 text-center">Shortage</th>
                                        <th className="p-3 text-center">Relevance</th>
                                        <th className="p-3">Industry Advisory Note</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {surveys.map(item => (
                                        <tr key={item.id} className="hover:bg-slate-50">
                                            <td className="p-3 font-semibold text-slate-900">
                                                {item.skill_name || 'Skill'}
                                                {item.skill_category && (
                                                    <span className="block text-[10px] text-slate-400 font-normal">
                                                        {item.skill_category}
                                                    </span>
                                                )}
                                            </td>
                                            <td className="p-3 text-slate-600">
                                                {item.role_title || 'General'}
                                                <span className="block text-[10px] text-slate-400">
                                                    {item.district_name || 'All Maharashtra'}
                                                </span>
                                            </td>
                                            <td className="p-3 text-center mono font-bold text-teal">
                                                {Math.round(item.demand_level || 0)}%
                                            </td>
                                            <td className="p-3 text-center mono font-bold text-amber-600">
                                                {Math.round(item.shortage_level || 0)}%
                                            </td>
                                            <td className="p-3 text-center mono font-bold text-indigo-600">
                                                {Math.round(item.future_relevance || 0)}%
                                            </td>
                                            <td className="p-3 text-slate-600 max-w-xs truncate" title={item.response}>
                                                {item.response || 'Advisory submitted.'}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </Card>

                {/* PRESERVED TOP DEMAND REFERENCE BARS */}
                <Card>
                    <h3 className="font-semibold text-slate-900 mb-2">
                        Benchmark Market Demand
                    </h3>
                    <p className="text-xs muted mb-4">
                        Current posting frequencies serving as baseline for curriculum recommendations.
                    </p>

                    <div className="grid md:grid-cols-2 gap-4">
                        {topDemand.slice(0, 6).map(item => (
                            <div key={item.id || item.skill} className="border border-slate-200 rounded-xl p-4">
                                <div className="flex justify-between text-sm mb-1 font-medium">
                                    <span>{item.skill || item.name}</span>
                                    <span className="mono text-teal">{demandValue(item)}</span>
                                </div>
                                <Bar value={demandValue(item)} />
                                <p className="text-xs muted mt-2">
                                    {item.postingCount || 0} active postings currently signal demand.
                                </p>
                            </div>
                        ))}
                    </div>
                </Card>
            </div>
        );
    }

    /*
     * ============================================================
     * SECTION 5: COLLEGE CONNECTIONS & ECOSYSTEM
     * ============================================================
     */

    if (section === 'connect') {
        return (
            <div className="p-6 lg:p-10 max-w-7xl space-y-6">
                <Header
                    eyebrow="Industry · Academic Partnerships"
                    title="College connections & talent pipelines"
                />

                <MessageBanner />

                <Card>
                    <div className="mb-6 flex justify-between items-center">
                        <div>
                            <h3 className="font-semibold text-slate-900">
                                Institution directory
                            </h3>
                            <p className="text-sm muted mt-1">
                                Institution profiles available in SkillBridge. A listing does not establish a partnership.
                            </p>
                        </div>
                        <span className="text-xs bg-slate-100 text-slate-700 px-3 py-1 rounded-full font-medium">
                            {colleges.length} Institutions Listed
                        </span>
                    </div>

                    {colleges.length === 0 ? (
                        <div className="border border-dashed rounded-xl p-8 text-center">
                            <GraduationCap className="w-8 h-8 text-slate-400 mx-auto mb-2" />
                            <p className="font-medium text-slate-800">No college profiles currently active.</p>
                            <p className="text-xs muted mt-1">College partner records will appear here as institutions complete onboarding.</p>
                        </div>
                    ) : (
                        <div className="grid md:grid-cols-2 gap-4">
                            {colleges.map((college, idx) => (
                                <div
                                    key={college.id || idx}
                                    className="border border-slate-200 rounded-xl p-5 hover:border-teal/40 transition-colors bg-white flex flex-col justify-between"
                                >
                                    <div>
                                        <div className="flex justify-between items-start gap-2">
                                            <div>
                                                <p className="font-bold text-slate-900 text-base">
                                                    {college.institutionName || college.name || 'Institution name not recorded'}
                                                </p>
                                                <p className="text-xs text-slate-500 mt-1 flex items-center gap-1">
                                                    <MapPin className="w-3 h-3 text-slate-400" />
                                                    {college.district || college.city || 'Maharashtra'}
                                                </p>
                                            </div>
                                            <span className="text-xs bg-emerald-50 text-emerald-800 px-2.5 py-0.5 rounded-full font-medium">
                                                Recorded
                                            </span>
                                        </div>

                                        <div className="grid grid-cols-2 gap-3 mt-4">
                                            <div className="bg-slate-50 rounded-lg p-3">
                                                <p className="text-[11px] muted">Student Pool</p>
                                                <p className="mono font-bold text-slate-900 mt-0.5">
                                                    {recordedValue(college.studentCount)}
                                                </p>
                                            </div>
                                            <div className="bg-slate-50 rounded-lg p-3">
                                                <p className="text-[11px] muted">Curriculum Alignment</p>
                                                <p className="mono font-bold text-teal mt-0.5">
                                                    {recordedValue(college.alignmentScore, '%')}
                                                </p>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                                        <span className="text-xs text-slate-400">Contact details to be confirmed</span>
                                        <button
                                            onClick={() => {
                                                downloadCSV('partnership-inquiry-draft.csv', [{ Institution: college.institutionName || college.name || '', Purpose: 'Discuss placement collaboration', ProposedRole: '', ProposedDate: '', ContactEmail: '', Status: 'Draft only - not sent' }]);
                                                setMessage('Inquiry draft downloaded. Add your role, date and confirmed contact details, then send it using your own email. Nothing has been sent by SkillBridge.');
                                                setMessageType('info');
                                            }}
                                            className="btn btn-secondary text-xs py-1.5 px-3 flex items-center gap-1"
                                        >
                                            <Send className="w-3 h-3" />
                                            Download inquiry draft
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </Card>
            </div>
        );
    }

    /*
     * ============================================================
     * SECTION 6: SKILL DEMAND ANALYTICS (PRESERVED & ENHANCED)
     * ============================================================
     */

    if (section === 'demand') {
        return (
            <div className="p-6 lg:p-10 max-w-7xl space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                    <Header
                        eyebrow="Industry · Market Intelligence"
                        title="Skill demand analytics"
                    />

                    <button
                        onClick={handleExportMarketDemand}
                        className="btn btn-secondary text-xs py-2 px-3 flex items-center gap-1.5"
                    >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                        Export Skill Demand (CSV)
                    </button>
                </div>

                <MessageBanner />

                <Card>
                    <div className="mb-6">
                        <h3 className="font-semibold text-slate-900">
                            Live Labour-Market Skill Demand
                        </h3>
                        <p className="text-xs muted mt-1">
                            Calculated dynamically from real PostgreSQL job postings, openings count, and skill weights.
                        </p>
                    </div>

                    {topDemand.length === 0 ? (
                        <p className="text-sm muted">No skill demand records available.</p>
                    ) : (
                        <div className="space-y-6">
                            {topDemand.map(item => {
                                const value = demandValue(item);
                                return (
                                    <div
                                        key={item.id || item.skill}
                                        className="border-b border-slate-100 pb-5 last:border-0"
                                    >
                                        <div className="flex justify-between items-start">
                                            <div>
                                                <p className="font-bold text-slate-900 text-base">
                                                    {item.skill || item.name || 'Skill'}
                                                </p>
                                                <p className="text-xs text-slate-500 mt-0.5">
                                                    {item.postingCount || 0} job postings currently require this competency
                                                </p>
                                            </div>
                                            <div className="flex items-center gap-3">
                                                <button
                                                    onClick={() => navigate(`/industry/search?q=${encodeURIComponent(item.skill || item.name)}`)}
                                                    className="btn btn-secondary text-xs py-1 px-2.5 flex items-center gap-1"
                                                >
                                                    <Search className="w-3 h-3" />
                                                    Find Talent
                                                </button>
                                                <span className="mono text-2xl font-bold text-teal">
                                                    {value}%
                                                </span>
                                            </div>
                                        </div>

                                        <div className="mt-3">
                                            <Bar value={value} />
                                        </div>

                                        <div className="grid grid-cols-3 gap-3 mt-4">
                                            <div className="bg-slate-50 rounded-lg p-3">
                                                <p className="text-[11px] muted">Postings</p>
                                                <p className="mono font-semibold mt-0.5">{item.postingCount || 0}</p>
                                            </div>
                                            <div className="bg-slate-50 rounded-lg p-3">
                                                <p className="text-[11px] muted">Total Openings</p>
                                                <p className="mono font-semibold mt-0.5">{item.totalOpenings || 0}</p>
                                            </div>
                                            <div className="bg-slate-50 rounded-lg p-3">
                                                <p className="text-[11px] muted">Avg Importance</p>
                                                <p className="mono font-semibold mt-0.5">{recordedValue(item.averageImportance, '%')}</p>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </Card>
            </div>
        );
    }

    /*
     * ============================================================
     * SECTION 7: EMERGING SKILLS (PRESERVED & ENHANCED)
     * ============================================================
     */

    if (section === 'emerging') {
        return (
            <EmergingSkillsPage
                demand={demand}
                emergingData={emergingSkills}
                message={message}
                navigate={navigate}
            />
        );
    }

    /*
     * ============================================================
     * SECTION 8: DISTRICT INTELLIGENCE (PRESERVED & ENHANCED)
     * ============================================================
     */

    if (section === 'districts') {
        return (
            <DistrictIntelligencePage
                districts={districts}
                postings={postings}
                demand={demand}
                message={message}
            />
        );
    }

    /*
     * ============================================================
     * SECTION 9: HIRING MAP / HEATMAP (PRESERVED)
     * ============================================================
     */

    if (
        section === 'hiring-map' ||
        section === 'hiring-opportunity-map' ||
        section === 'heatmap'
    ) {
        return <MaharashtraSkillHeatmap mode="industry" />;
    }

    /*
     * ============================================================
     * SECTION 10: AI COPILOT (PRESERVED)
     * ============================================================
     */

    if (section === 'pipeline') {
        return <Suspense fallback={<div role="status" className="p-6">Loading recruiter pipeline…</div>}><RecruiterPipeline /></Suspense>;
    }
    if (section === 'workforce') {
        return <Suspense fallback={<div role="status" className="p-6">Loading workforce analytics…</div>}><WorkforceAnalyticsPanel /></Suspense>;
    }
    if (section === 'talent-discovery') {
        return <Suspense fallback={<div role="status" className="p-6">Loading talent discovery…</div>}><TalentDiscoveryPanel /></Suspense>;
    }
    if (section === 'notifications') {
        return <Suspense fallback={<div role="status" className="p-6">Loading notifications…</div>}><NotificationsCenter /></Suspense>;
    }
    if (section === 'support') {
        return <Suspense fallback={<div role="status" className="p-6">Loading support…</div>}><SupportTicketsPanel /></Suspense>;
    }
    if (section === 'reports') {
        return (
            <Suspense fallback={<div role="status" className="p-6">Loading reports…</div>}>
                <div className="p-6 lg:p-10 max-w-6xl">
                    <ReportExportCenter role="industry" />
                </div>
            </Suspense>
        );
    }

    if (section === 'assist') {
        return (
            <div className="p-6 lg:p-10 max-w-5xl space-y-6">
                <Header
                    eyebrow="Industry · Intelligence Copilot"
                    title="Workforce intelligence assistant"
                />

                <MessageBanner />

                <Card>
                    <h3 className="font-semibold text-slate-900 mb-1">
                        Query Market Demand & Talent Metrics
                    </h3>
                    <p className="text-xs text-slate-500 mb-4">
                        Ask questions about regional skill shortages, hiring trends, or candidate availability.
                    </p>

                    <div className="flex gap-3">
                        <input
                            value={chat}
                            onChange={e => setChat(e.target.value)}
                            onKeyDown={e => e.key === 'Enter' && askAssistant()}
                            placeholder="e.g. Which skills have the highest shortage in Pune district?"
                            className="flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm focus:ring-1 focus:ring-teal"
                        />
                        <button
                            onClick={askAssistant}
                            disabled={aiLoading}
                            className="btn btn-primary text-xs py-2 px-5 font-medium flex items-center gap-1.5"
                        >
                            {aiLoading ? (
                                <>
                                    <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                                    Analyzing...
                                </>
                            ) : (
                                <>
                                    <Sparkles className="w-3.5 h-3.5" />
                                    Query AI
                                </>
                            )}
                        </button>
                    </div>

                    {reply && (
                        <div className="mt-5 p-4 rounded-xl bg-tealLight/30 border border-teal/20 text-sm leading-relaxed text-slate-800">
                            <p className="text-xs font-semibold text-teal uppercase tracking-wider mb-2">AI Copilot Analysis</p>
                            <p className="whitespace-pre-wrap">{reply}</p>
                        </div>
                    )}
                </Card>
            </div>
        );
    }

    // Default fallback
    return (
        <div className="p-6 lg:p-10 max-w-7xl">
            <Header eyebrow="Industry" title="Industry platform" />
            <Card className="mt-4">
                <p className="text-sm muted">Section not found. Use the sidebar to navigate.</p>
            </Card>
        </div>
    );
}


/*
 * ============================================================
 * SUB-COMPONENT: EMERGING SKILLS PAGE
 * ============================================================
 */

function EmergingSkillsPage({
    demand,
    emergingData,
    message,
    navigate
}) {
    const list = safeArray(emergingData).length > 0
        ? safeArray(emergingData)
        : [...safeArray(demand)].sort((a, b) => demandValue(b) - demandValue(a)).slice(0, 10);

    return (
        <div className="p-6 lg:p-10 max-w-7xl space-y-6">
            <Header
                eyebrow="Industry · Trend Forecasting"
                title="Emerging industry skills"
            />

            {message && (
                <div className="rounded-xl bg-tealLight px-4 py-3 text-sm">
                    {message}
                </div>
            )}

            <Card>
                <div className="mb-6">
                    <h3 className="font-semibold text-slate-900">
                        Rapidly Growing Industry Competencies
                    </h3>
                    <p className="text-xs muted mt-1">
                        Recorded emerging signals, or current demand when trend history is unavailable.
                    </p>
                </div>

                {list.length === 0 ? (
                    <p className="text-sm muted">No emerging skill signals detected.</p>
                ) : (
                    <div className="grid md:grid-cols-2 gap-4">
                        {list.map(item => {
                            const value = demandValue(item);
                            const growth = numericRecord(item.growth);

                            return (
                                <div
                                    key={item.id || item.skill}
                                    className="border border-slate-200 rounded-xl p-5 hover:border-teal/40 transition-colors bg-white flex flex-col justify-between"
                                >
                                    <div>
                                        <div className="flex justify-between items-start">
                                            <div>
                                                <p className="font-bold text-slate-900 text-base">
                                                    {item.skill || item.name}
                                                </p>
                                                <p className="text-xs text-slate-500 mt-1">
                                                    Category: {item.category || 'Technology'} · {recordedValue(item.recentPostings ?? item.postingCount)} postings
                                                </p>
                                            </div>
                                            <span className="mono font-bold text-sm bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded">
                                                {growth == null ? 'Growth not recorded' : `${growth > 0 ? '+' : ''}${growth}% growth`}
                                            </span>
                                        </div>

                                        <div className="mt-4">
                                            <Bar value={value} />
                                        </div>
                                    </div>

                                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-xs">
                                        <span className="text-slate-400">Market Score: {value}%</span>
                                        {navigate && (
                                            <button
                                                onClick={() => navigate(`/industry/search?q=${encodeURIComponent(item.skill || item.name)}`)}
                                                className="text-teal font-medium hover:underline flex items-center gap-1"
                                            >
                                                <Search className="w-3 h-3" />
                                                Source Candidates
                                            </button>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </Card>
        </div>
    );
}


/*
 * ============================================================
 * SUB-COMPONENT: DISTRICT INTELLIGENCE PAGE
 * ============================================================
 */

function DistrictIntelligencePage({
    districts,
    postings,
    message
}) {
    return (
        <div className="p-6 lg:p-10 max-w-7xl space-y-6">
            <Header
                eyebrow="Industry · Regional Intelligence"
                title="Maharashtra district breakdown"
            />

            {message && (
                <div className="rounded-xl bg-tealLight px-4 py-3 text-sm">
                    {message}
                </div>
            )}

            <Card>
                <div className="mb-6">
                    <h3 className="font-semibold text-slate-900">
                        District-Level Hiring Distribution
                    </h3>
                    <p className="text-xs muted mt-1">
                        Active openings and top required competencies across Maharashtra economic zones.
                    </p>
                </div>

                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {safeArray(districts).map(district => {
                        const districtPostings = postings.filter(
                            p => p.district === district.name || p.district_id === district.id
                        );
                        const openings = districtPostings.reduce(
                            (total, p) => total + Number(p.openings || 0),
                            0
                        );
                        const topPosting = districtPostings[0];

                        return (
                            <div
                                key={district.id}
                                className="border border-slate-200 rounded-xl p-5 bg-white hover:shadow-sm transition-all"
                            >
                                <div className="flex justify-between items-start">
                                    <p className="font-bold text-slate-900 text-base">{district.name}</p>
                                    <span className="mono font-bold text-teal text-sm bg-tealLight px-2 py-0.5 rounded">
                                        {openings} Openings
                                    </span>
                                </div>

                                <p className="text-xs text-slate-500 mt-2">
                                    {districtPostings.length} active employer postings
                                </p>

                                {topPosting ? (
                                    <div className="mt-4 pt-3 border-t border-slate-100 text-xs">
                                        <span className="text-[11px] text-slate-400">Featured Role:</span>
                                        <p className="font-medium text-slate-800 mt-0.5">{topPosting.title}</p>
                                        <p className="text-slate-500 text-[11px]">{topPosting.company_name || topPosting.companyName}</p>
                                    </div>
                                ) : (
                                    <p className="text-[11px] text-slate-400 mt-4 pt-3 border-t border-slate-100">
                                        No active openings recorded yet
                                    </p>
                                )}
                            </div>
                        );
                    })}
                </div>
            </Card>
        </div>
    );
}
