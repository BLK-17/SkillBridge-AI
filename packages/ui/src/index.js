export const DESIGN_TOKENS = {
    theme: 'light',
    colors: {
        paper: '#f7f6f2',
        surface: '#ffffff',
        ink: '#16232e',
        muted: '#5f6f7d',
        teal: '#2f6f62',
        tealLight: '#e4efec',
        amber: '#c4832b',
        coral: '#c95645',
        border: '#dde3e8'
    },
    radii: {
        card: '16px',
        control: '12px',
        pill: '9999px'
    }
};

export const SUPPORTED_UI_LOCALES = ['en', 'te', 'hi', 'mr'];

export function getVerdictBadgeMeta(verdict = '') {
    const v = String(verdict || '').toLowerCase();
    if (v === 'accepted') return { label: 'Accepted', variant: 'teal' };
    if (v === 'wrong_answer' || v === 'presentation_error') return { label: v.replace('_', ' '), variant: 'coral' };
    if (v === 'time_limit_exceeded' || v === 'memory_limit_exceeded' || v === 'output_limit_exceeded') {
        return { label: v.replace(/_/g, ' '), variant: 'amber' };
    }
    if (v === 'infrastructure_unavailable') return { label: 'Compiler Unavailable', variant: 'slate' };
    return { label: v.replace(/_/g, ' ') || 'Pending', variant: 'coral' };
}

export function formatRuntimeMemory(runtimeMs = 0, memoryKb = null) {
    const rt = `${Math.max(0, Number(runtimeMs) || 0)} ms`;
    const mem = memoryKb !== null && memoryKb !== undefined && Number(memoryKb) > 0
        ? `${Number(memoryKb)} KB`
        : 'Unavailable';
    return `${rt} · ${mem}`;
}
