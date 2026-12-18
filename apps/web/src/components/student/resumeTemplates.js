export const RESUME_TEMPLATES = [
    {
        id: 'modern-teal',
        name: 'Modern Teal',
        description: 'Clean executive header with SkillBridge teal accents and structured skill badges.',
        accentClass: 'border-l-4 border-teal',
        headerClass: 'bg-tealLight/50 border-b border-teal/20',
        headingClass: 'text-teal'
    },
    {
        id: 'classic-editorial',
        name: 'Classic Editorial',
        description: 'Fraunces serif typography with formal academic and industry section dividers.',
        accentClass: 'border-t-4 border-ink',
        headerClass: 'border-b-2 border-ink',
        headingClass: 'display text-ink'
    },
    {
        id: 'compact-technical',
        name: 'Compact Technical',
        description: 'High-density engineering layout prioritizing technical stack, projects, and impact.',
        accentClass: 'border border-border',
        headerClass: 'bg-paper border-b border-border',
        headingClass: 'mono text-ink-soft uppercase tracking-wider text-xs'
    }
];

export function getResumeTemplate(templateId) {
    return RESUME_TEMPLATES.find((t) => t.id === templateId) || RESUME_TEMPLATES[0];
}
