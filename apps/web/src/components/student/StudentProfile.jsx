import { useEffect, useMemo, useState } from 'react';
import {
    UserRound,
    GraduationCap,
    BriefcaseBusiness,
    Clock3,
    CalendarDays,
    Target,
    CheckCircle2,
    Save,
    Sparkles
} from 'lucide-react';

import { api } from '../../lib/api';

const TARGET_ROLES = [
    'Frontend Developer',
    'Backend Developer',
    'Full Stack Developer',
    'Software Engineer',
    'Data Analyst',
    'Data Scientist',
    'AI / ML Engineer',
    'DevOps Engineer',
    'Cloud Engineer',
    'Cybersecurity Analyst',
    'Product Manager'
];

const CURRENT_SITUATIONS = [
    'College student',
    'Final-year student',
    'Recent graduate',
    'Working professional',
    'Career switcher',
    'Looking for internship',
    'Looking for placement',
    'Preparing for higher studies'
];



function normalizeForm(student) {
    return {
        degree: student?.degree || '',
        branch: student?.branch || '',
        academicYear: student?.academicYear || '',
        semester: student?.semester || '',
        graduationDate: student?.graduationDate
            ? String(student.graduationDate).slice(0, 10)
            : '',
        currentSituation: student?.currentSituation || '',
        talentVisible: student?.talentVisible === true,
        targetRole: student?.targetRole || '',
        hoursPerWeek:
            student?.hoursPerWeek !== null &&
            student?.hoursPerWeek !== undefined
                ? String(student.hoursPerWeek)
                : '',
        targetTimelineWeeks:
            student?.targetTimelineWeeks !== null &&
            student?.targetTimelineWeeks !== undefined
                ? String(student.targetTimelineWeeks)
                : '',
        deadline: student?.deadline
            ? String(student.deadline).slice(0, 10)
            : ''
    };
}

function Field({
    label,
    name,
    value,
    onChange,
    placeholder,
    type = 'text',
    min,
    max,
    required = false
}) {
    return (
        <div>
            <label
                htmlFor={name}
                className="block text-sm font-medium text-slate-700 mb-2"
            >
                {label}
                {required && (
                    <span className="text-red-500 ml-1">*</span>
                )}
            </label>

            <input
                id={name}
                name={name}
                type={type}
                value={value}
                onChange={onChange}
                onKeyDown={(e) => {
                    if (type === 'number' && (e.key === '-' || e.key === 'e' || e.key === 'E' || e.key === '+')) {
                        e.preventDefault();
                    }
                }}
                onPaste={(e) => {
                    if (type === 'number') {
                        const pasteData = e.clipboardData.getData('text');
                        if (!/^\d+$/.test(pasteData.trim())) {
                            e.preventDefault();
                        }
                    }
                }}
                placeholder={placeholder}
                min={min}
                max={max}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-900 outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
            />
        </div>
    );
}

function SelectField({
    label,
    name,
    value,
    onChange,
    options,
    placeholder,
    required = false
}) {
    return (
        <div>
            <label
                htmlFor={name}
                className="block text-sm font-medium text-slate-700 mb-2"
            >
                {label}
                {required && (
                    <span className="text-red-500 ml-1">*</span>
                )}
            </label>

            <select
                id={name}
                name={name}
                value={value}
                onChange={onChange}
                className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm text-slate-900 outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-50"
            >
                <option value="">
                    {placeholder}
                </option>

                {options.map((option) => (
                    <option key={option} value={option}>
                        {option}
                    </option>
                ))}
            </select>
        </div>
    );
}

export default function StudentProfile({
    student,
    onSaved
}) {
    const [form, setForm] = useState(
        () => normalizeForm(student)
    );

    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        setForm(normalizeForm(student));
    }, [student]);

    const completeness = useMemo(() => {
        const fields = [
            form.degree,
            form.branch,
            form.academicYear,
            form.semester,
            form.graduationDate,
            form.currentSituation,
            form.targetRole,
            form.hoursPerWeek,
            form.targetTimelineWeeks
        ];

        const completed = fields.filter(
            (value) =>
                value !== null &&
                value !== undefined &&
                String(value).trim() !== ''
        ).length;

        return Math.round(
            (completed / fields.length) * 100
        );
    }, [form]);

    const updateField = (event) => {
        const {
            name,
            value
        } = event.target;

        let sanitizedValue = value;
        if (name === 'hoursPerWeek') {
            if (value !== '') {
                const clean = String(value).replace(/[^0-9]/g, '');
                if (!clean) {
                    sanitizedValue = '';
                } else {
                    const num = parseInt(clean, 10);
                    if (num <= 0) sanitizedValue = '1';
                    else if (num > 168) sanitizedValue = '168';
                    else sanitizedValue = String(num);
                }
            }
        } else if (name === 'targetTimelineWeeks') {
            if (value !== '') {
                const clean = String(value).replace(/[^0-9]/g, '');
                if (!clean) {
                    sanitizedValue = '';
                } else {
                    const num = parseInt(clean, 10);
                    if (num <= 0) sanitizedValue = '1';
                    else if (num > 520) sanitizedValue = '520';
                    else sanitizedValue = String(num);
                }
            }
        }

        setForm((current) => ({
            ...current,
            [name]: sanitizedValue
        }));

        setSaved(false);
        setError('');
    };

    const saveProfile = async (event) => {
        event.preventDefault();

        if (saving) {
            return;
        }

        setError('');
        setSaved(false);

        const hoursPerWeek = Number(
            form.hoursPerWeek
        );

        const targetTimelineWeeks = Number(
            form.targetTimelineWeeks
        );

        if (
            !Number.isFinite(hoursPerWeek) ||
            hoursPerWeek < 1 ||
            hoursPerWeek > 168
        ) {
            setError(
                'Weekly learning hours must be between 1 and 168.'
            );
            return;
        }

        if (
            !Number.isFinite(targetTimelineWeeks) ||
            targetTimelineWeeks < 1 ||
            targetTimelineWeeks > 520
        ) {
            setError(
                'Target timeline must be between 1 and 520 weeks.'
            );
            return;
        }

        if (!form.targetRole.trim()) {
            setError(
                'Please select your target role.'
            );
            return;
        }

        try {
            setSaving(true);

            await api('/students/me/profile', {
                method: 'PUT',
                body: JSON.stringify({
                    degree:
                        form.degree.trim() || null,

                    branch:
                        form.branch.trim() || null,

                    academicYear:
                        form.academicYear.trim() || null,

                    semester:
                        form.semester
                            ? Number(form.semester)
                            : null,

                    graduationDate:
                        form.graduationDate || null,

                    currentSituation:
                        form.currentSituation || null,
                    talentVisible: form.talentVisible,

                    targetRole:
                        form.targetRole || null,

                    hoursPerWeek,

                    targetTimelineWeeks,

                    deadline:
                        form.deadline || null
                })
            });

            setSaved(true);

            if (onSaved) {
                await onSaved();
            }
        } catch (requestError) {
            console.error(
                'Unable to save career profile:',
                requestError
            );

            setError(
                requestError?.message ||
                    'Unable to save your career profile.'
            );
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="min-h-full bg-slate-50 p-5 lg:p-8">
            <div className="max-w-6xl mx-auto">

                {/* HEADER */}

                <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-5 mb-7">
                    <div>
                        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-indigo-600">
                            <UserRound size={14} />
                            Student · Career profile
                        </div>

                        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
                            Build your career profile
                        </h1>

                        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-500">
                            Tell SkillBridge where you are,
                            where you want to go, and how much
                            time you can invest. This information
                            powers your personalized skill-gap
                            analysis and adaptive roadmap.
                        </p>
                    </div>

                    <div className="rounded-2xl border border-indigo-100 bg-white px-5 py-4 shadow-sm min-w-[210px]">
                        <div className="flex items-center justify-between mb-2">
                            <span className="text-xs font-semibold text-slate-500">
                                Profile completeness
                            </span>

                            <span className="text-sm font-bold text-indigo-600">
                                {completeness}%
                            </span>
                        </div>

                        <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                            <div
                                className="h-full rounded-full bg-indigo-600 transition-all duration-500"
                                style={{
                                    width: `${completeness}%`
                                }}
                            />
                        </div>

                        <p className="mt-2 text-[11px] text-slate-400">
                            More complete profiles produce
                            better recommendations.
                        </p>
                    </div>
                </div>

                {/* STATUS */}

                {error && (
                    <div
                        role="alert"
                        className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                    >
                        {error}
                    </div>
                )}

                {saved && (
                    <div className="mb-5 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
                        <CheckCircle2 size={17} />
                        Career profile saved successfully.
                    </div>
                )}

                <form onSubmit={saveProfile}>

                    {/* ACADEMIC */}

                    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
                        <div className="border-b border-slate-100 px-5 py-5 sm:px-6">
                            <div className="flex items-center gap-3">
                                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                                    <GraduationCap size={20} />
                                </div>

                                <div>
                                    <h2 className="font-semibold text-slate-900">
                                        Academic background
                                    </h2>

                                    <p className="text-xs text-slate-500 mt-1">
                                        Help us understand your current
                                        education stage.
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="grid gap-5 p-5 sm:grid-cols-2 lg:p-6">
                            <Field
                                label="Degree"
                                name="degree"
                                value={form.degree}
                                onChange={updateField}
                                placeholder="B.Tech Computer Science"
                                required
                            />

                            <Field
                                label="Branch / Specialization"
                                name="branch"
                                value={form.branch}
                                onChange={updateField}
                                placeholder="Computer Science & Engineering"
                                required
                            />

                            <Field
                                label="Academic year"
                                name="academicYear"
                                value={form.academicYear}
                                onChange={updateField}
                                placeholder="3rd Year"
                            />

                            <Field
                                label="Current semester"
                                name="semester"
                                value={form.semester}
                                onChange={updateField}
                                placeholder="6"
                                type="number"
                                min="1"
                                max="12"
                            />

                            <Field
                                label="Expected graduation"
                                name="graduationDate"
                                value={form.graduationDate}
                                onChange={updateField}
                                type="date"
                            />
                        </div>
                    </section>

                    {/* CAREER */}

                    <section className="mt-5 rounded-2xl border border-slate-200 bg-white shadow-sm">
                        <div className="border-b border-slate-100 px-5 py-5 sm:px-6">
                            <div className="flex items-center gap-3">
                                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                                    <BriefcaseBusiness size={20} />
                                </div>

                                <div>
                                    <h2 className="font-semibold text-slate-900">
                                        Career direction
                                    </h2>

                                    <p className="text-xs text-slate-500 mt-1">
                                        Your target role becomes the
                                        reference point for skill-gap analysis.
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="grid gap-5 p-5 sm:grid-cols-2 lg:p-6">
                            <SelectField
                                label="Current situation"
                                name="currentSituation"
                                value={form.currentSituation}
                                onChange={updateField}
                                options={CURRENT_SITUATIONS}
                                placeholder="Select your current situation"
                            />

                            <SelectField
                                label="Target role"
                                name="targetRole"
                                value={form.targetRole}
                                onChange={updateField}
                                options={TARGET_ROLES}
                                placeholder="Select your target role"
                                required
                            />
                        </div>
                    </section>

                    {/* TIME */}

                    <section className="mt-5 rounded-2xl border border-slate-200 bg-white shadow-sm">
                        <div className="border-b border-slate-100 px-5 py-5 sm:px-6">
                            <div className="flex items-center gap-3">
                                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-600">
                                    <Clock3 size={20} />
                                </div>

                                <div>
                                    <h2 className="font-semibold text-slate-900">
                                        Learning commitment
                                    </h2>

                                    <p className="text-xs text-slate-500 mt-1">
                                        SkillBridge uses this to make your
                                        roadmap realistic.
                                    </p>
                                </div>
                            </div>
                        </div>

                        <div className="grid gap-5 p-5 sm:grid-cols-2 lg:p-6">
                            <Field
                                label="Hours available per week"
                                name="hoursPerWeek"
                                value={form.hoursPerWeek}
                                onChange={updateField}
                                placeholder="10"
                                type="number"
                                min="1"
                                max="168"
                                required
                            />

                            <Field
                                label="Target timeline"
                                name="targetTimelineWeeks"
                                value={form.targetTimelineWeeks}
                                onChange={updateField}
                                placeholder="12"
                                type="number"
                                min="1"
                                max="520"
                                required
                            />

                            <Field
                                label="Career deadline"
                                name="deadline"
                                value={form.deadline}
                                onChange={updateField}
                                type="date"
                            />
                        </div>
                    </section>

                    {/* INTELLIGENCE PREVIEW */}

                    <section className="mt-5 rounded-2xl border border-indigo-100 bg-indigo-50/60 p-5 sm:p-6">
                        <div className="flex gap-3">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-indigo-600 shadow-sm">
                                <Sparkles size={19} />
                            </div>

                            <div>
                                <h3 className="font-semibold text-slate-900">
                                    How SkillBridge will use this
                                </h3>

                                <p className="mt-1 text-sm leading-6 text-slate-600">
                                    Your profile will influence the skills
                                    selected for your roadmap, estimated
                                    learning workload, priority ordering,
                                    readiness analysis, and future AI
                                    recommendations.
                                </p>

                                <div className="mt-4 grid gap-2 sm:grid-cols-3">
                                    <div className="rounded-xl bg-white px-4 py-3">
                                        <Target
                                            size={16}
                                            className="text-indigo-600"
                                        />
                                        <p className="mt-2 text-xs font-semibold text-slate-800">
                                            Target role
                                        </p>
                                        <p className="mt-1 text-[11px] text-slate-500">
                                            Defines required skills
                                        </p>
                                    </div>

                                    <div className="rounded-xl bg-white px-4 py-3">
                                        <Clock3
                                            size={16}
                                            className="text-teal-600"
                                        />
                                        <p className="mt-2 text-xs font-semibold text-slate-800">
                                            Weekly capacity
                                        </p>
                                        <p className="mt-1 text-[11px] text-slate-500">
                                            Controls workload
                                        </p>
                                    </div>

                                    <div className="rounded-xl bg-white px-4 py-3">
                                        <CalendarDays
                                            size={16}
                                            className="text-amber-600"
                                        />
                                        <p className="mt-2 text-xs font-semibold text-slate-800">
                                            Timeline
                                        </p>
                                        <p className="mt-1 text-[11px] text-slate-500">
                                            Controls priorities
                                        </p>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    {/* SAVE */}
                    <label className="mt-6 flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
                        <input type="checkbox" checked={form.talentVisible}
                            onChange={event => setForm(previous => ({ ...previous, talentVisible: event.target.checked }))}
                            className="mt-1" />
                        <span>Let industry accounts discover my profile
                            <span className="mt-1 block text-xs text-slate-500">Share my name, education, target role and recorded skill levels in talent search. Save this profile to apply. Turn this off and save to stop future discovery.</span>
                        </span>
                    </label>

                    <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
                        <button
                            type="submit"
                            disabled={saving}
                            className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                            <Save size={17} />

                            {saving
                                ? 'Saving profile...'
                                : 'Save career profile'}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
