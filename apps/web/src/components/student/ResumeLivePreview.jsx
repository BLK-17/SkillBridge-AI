import { getResumeTemplate } from './resumeTemplates';

export default function ResumeLivePreview({ data = {}, templateId = 'modern-teal', targetRole = '' }) {
    const tpl = getResumeTemplate(templateId);
    const contact = data?.contact || {};
    const skills = Array.isArray(data?.skills) ? data.skills : [];
    const experience = Array.isArray(data?.experience) ? data.experience : [];
    const projects = Array.isArray(data?.projects) ? data.projects : [];
    const education = Array.isArray(data?.education) ? data.education : [];

    return (
        <article
            aria-label="Live resume preview"
            className={`rounded-2xl bg-white shadow-sm overflow-hidden text-ink ${tpl.accentClass}`}
        >
            <header className={`p-6 ${tpl.headerClass}`}>
                <h2 className="text-xl font-bold text-ink">
                    {data.fullName || 'Your Name'}
                </h2>
                <p className="text-sm text-ink-soft mt-0.5">
                    {data.headline || targetRole || 'Software Engineering Candidate'}
                </p>
                <p className="text-xs text-muted mt-2 flex flex-wrap gap-x-3 gap-y-1">
                    {contact.email && <span>{contact.email}</span>}
                    {contact.phone && <span>{contact.phone}</span>}
                    {contact.location && <span>{contact.location}</span>}
                    {contact.github && <span>{contact.github}</span>}
                    {contact.linkedin && <span>{contact.linkedin}</span>}
                </p>
            </header>

            <div className="p-6 space-y-5 text-sm">
                {data.summary && (
                    <section>
                        <h3 className={`font-semibold text-sm mb-1.5 ${tpl.headingClass}`}>Summary</h3>
                        <p className="text-xs text-ink-soft leading-relaxed whitespace-pre-wrap">{data.summary}</p>
                    </section>
                )}

                {skills.length > 0 && (
                    <section>
                        <h3 className={`font-semibold text-sm mb-2 ${tpl.headingClass}`}>Technical Skills</h3>
                        <div className="flex flex-wrap gap-1.5">
                            {skills.map((skill) => (
                                <span
                                    key={skill}
                                    className="rounded-md bg-paper border border-border px-2 py-0.5 text-xs font-medium text-ink"
                                >
                                    {skill}
                                </span>
                            ))}
                        </div>
                    </section>
                )}

                {experience.length > 0 && (
                    <section>
                        <h3 className={`font-semibold text-sm mb-2 ${tpl.headingClass}`}>Experience</h3>
                        <div className="space-y-3">
                            {experience.map((exp, idx) => (
                                <div key={`${exp.company}-${idx}`}>
                                    <div className="flex justify-between gap-2 text-xs font-semibold text-ink">
                                        <span>{exp.role} · {exp.company}</span>
                                        <span className="text-muted font-normal">{exp.duration}</span>
                                    </div>
                                    {Array.isArray(exp.highlights) && exp.highlights.length > 0 && (
                                        <ul className="mt-1 list-disc list-inside text-xs text-ink-soft space-y-0.5">
                                            {exp.highlights.map((h, i) => <li key={i}>{h}</li>)}
                                        </ul>
                                    )}
                                </div>
                            ))}
                        </div>
                    </section>
                )}

                {projects.length > 0 && (
                    <section>
                        <h3 className={`font-semibold text-sm mb-2 ${tpl.headingClass}`}>Projects</h3>
                        <div className="space-y-2.5">
                            {projects.map((proj, idx) => (
                                <div key={`${proj.name}-${idx}`}>
                                    <div className="flex justify-between gap-2 text-xs font-semibold text-ink">
                                        <span>{proj.name}</span>
                                        {proj.tech && <span className="mono text-[11px] text-teal">{proj.tech}</span>}
                                    </div>
                                    {Array.isArray(proj.highlights) && proj.highlights.length > 0 && (
                                        <ul className="mt-1 list-disc list-inside text-xs text-ink-soft space-y-0.5">
                                            {proj.highlights.map((h, i) => <li key={i}>{h}</li>)}
                                        </ul>
                                    )}
                                </div>
                            ))}
                        </div>
                    </section>
                )}

                {education.length > 0 && (
                    <section>
                        <h3 className={`font-semibold text-sm mb-2 ${tpl.headingClass}`}>Education</h3>
                        <div className="space-y-1.5">
                            {education.map((edu, idx) => (
                                <div key={`${edu.institution}-${idx}`} className="flex justify-between text-xs">
                                    <span>
                                        <strong>{edu.degree}</strong> — {edu.institution}
                                    </span>
                                    <span className="text-muted">{edu.year} {edu.score}</span>
                                </div>
                            ))}
                        </div>
                    </section>
                )}
            </div>
        </article>
    );
}
