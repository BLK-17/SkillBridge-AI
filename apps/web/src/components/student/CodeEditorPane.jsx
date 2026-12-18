import { useEffect, useMemo, useRef, useState } from 'react';
import {
    Maximize2,
    Minimize2,
    Moon,
    Play,
    RotateCcw,
    Search,
    Send,
    Sparkles,
    Sun,
    Terminal,
    Wand2
} from 'lucide-react';
import { ActionButton, Badge } from '../UI';

const ALL_LANGUAGE_LABELS = {
    python: 'Python 3',
    c: 'C (GCC C17)',
    cpp: 'C++ (G++ C++20)',
    java: 'Java (JDK)',
    javascript: 'JavaScript (Node 22)',
    typescript: 'TypeScript',
    sql: 'SQL (SQLite Isolated)'
};

function checkBracketBalance(source) {
    const pairs = { ')': '(', ']': '[', '}': '{' };
    const stack = [];
    for (const ch of String(source || '')) {
        if (ch === '(' || ch === '[' || ch === '{') stack.push(ch);
        else if (ch in pairs) {
            if (stack.pop() !== pairs[ch]) return false;
        }
    }
    return stack.length === 0;
}

export default function CodeEditorPane({
    problem,
    language,
    languageCapabilities = [],
    onLanguageChange,
    code,
    onCodeChange,
    onReset,
    customInput = '',
    onCustomInputChange,
    onRun,
    onSubmit,
    onHint,
    onExplain,
    busy = false,
    hintLoading = false,
    explainLoading = false
}) {
    const problemLangs = Array.isArray(problem?.languages) && problem.languages.length
        ? problem.languages
        : Object.keys(ALL_LANGUAGE_LABELS);
    const languages = problemLangs;

    const [theme, setTheme] = useState('light');
    const [fontSize, setFontSize] = useState(13);
    const [fullscreen, setFullscreen] = useState(false);
    const [showFind, setShowFind] = useState(false);
    const [findText, setFindText] = useState('');
    const [replaceText, setReplaceText] = useState('');
    const [showCustomInput, setShowCustomInput] = useState(false);
    const [autosaveAt, setAutosaveAt] = useState(null);
    const gutterRef = useRef(null);
    const editorRef = useRef(null);

    const capabilityMap = useMemo(() => {
        const map = new Map();
        for (const item of languageCapabilities) map.set(item.id, item);
        return map;
    }, [languageCapabilities]);

    const activeCap = capabilityMap.get(language);
    const lineCount = Math.max(1, String(code || '').split('\n').length);
    const bracketsBalanced = useMemo(() => checkBracketBalance(code), [code]);

    useEffect(() => {
        if (!problem?.slug || !language) return;
        const timer = setTimeout(() => {
            try {
                window.localStorage.setItem(`sb:coding:${problem.slug}:${language}`, String(code || ''));
                setAutosaveAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
            } catch { /* ignore storage failure */ }
        }, 350);
        return () => clearTimeout(timer);
    }, [code, language, problem?.slug]);

    const handleFindReplaceAll = () => {
        if (!findText) return;
        onCodeChange?.(String(code || '').split(findText).join(replaceText));
    };

    const handleKeyDown = (e) => {
        const target = e.currentTarget;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
            e.preventDefault();
            setShowFind((prev) => !prev);
            return;
        }
        if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
            e.preventDefault();
            onRun?.();
            return;
        }
        if (e.key === 'Tab') {
            e.preventDefault();
            const start = target.selectionStart;
            const end = target.selectionEnd;
            if (e.shiftKey && start === end) {
                const before = code.slice(0, start);
                if (before.endsWith('  ')) {
                    const next = before.slice(0, -2) + code.slice(end);
                    onCodeChange?.(next);
                    requestAnimationFrame(() => {
                        target.selectionStart = target.selectionEnd = Math.max(0, start - 2);
                    });
                }
                return;
            }
            const next = code.slice(0, start) + '  ' + code.slice(end);
            onCodeChange?.(next);
            requestAnimationFrame(() => {
                target.selectionStart = target.selectionEnd = start + 2;
            });
            return;
        }
        if (e.key === 'Enter') {
            const start = target.selectionStart;
            const lineStart = code.lastIndexOf('\n', start - 1) + 1;
            const currentLine = code.slice(lineStart, start);
            const indentMatch = currentLine.match(/^(\s+)/);
            const extra = /[{:]$/.test(currentLine.trim()) ? '  ' : '';
            const indent = (indentMatch ? indentMatch[1] : '') + extra;
            if (indent) {
                e.preventDefault();
                const next = code.slice(0, start) + '\n' + indent + code.slice(target.selectionEnd);
                onCodeChange?.(next);
                requestAnimationFrame(() => {
                    target.selectionStart = target.selectionEnd = start + 1 + indent.length;
                });
            }
        }
    };

    return (
        <div
            className={fullscreen
                ? 'fixed inset-0 z-50 bg-paper p-5 flex flex-col gap-3 overflow-y-auto'
                : 'space-y-3'}
        >
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                    <label htmlFor="coding-lang-select" className="text-xs font-semibold text-muted uppercase">
                        Language
                    </label>
                    <select
                        id="coding-lang-select"
                        value={language}
                        onChange={(e) => onLanguageChange?.(e.target.value)}
                        className="rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-medium text-ink"
                    >
                        {languages.map((lang) => {
                            const cap = capabilityMap.get(lang);
                            const label = cap?.label || ALL_LANGUAGE_LABELS[lang] || lang;
                            const tag = cap && !cap.runtimeAvailable ? ' (Compiler Unavailable)' : '';
                            return (
                                <option key={lang} value={lang}>
                                    {label}{tag}
                                </option>
                            );
                        })}
                    </select>
                    <Badge variant="slate">{problem?.entryFunction || 'solution'}()</Badge>
                    {activeCap && (
                        <Badge variant={activeCap.runtimeAvailable ? 'default' : 'coral'}>
                            {activeCap.runtimeAvailable ? activeCap.version : 'Runtime Unavailable'}
                        </Badge>
                    )}
                    <Badge variant={bracketsBalanced ? 'slate' : 'amber'}>
                        {bracketsBalanced ? 'Brackets OK' : 'Unmatched Bracket'}
                    </Badge>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                    <button
                        type="button"
                        onClick={() => setShowFind((prev) => !prev)}
                        title="Find & Replace (Ctrl+F)"
                        className="rounded-lg border border-border bg-white px-2 py-1 text-[11px] font-medium text-ink hover:border-teal inline-flex items-center gap-1"
                    >
                        <Search size={12} aria-hidden="true" /> Find
                    </button>
                    <select
                        aria-label="Editor font size"
                        value={fontSize}
                        onChange={(e) => setFontSize(Number(e.target.value))}
                        className="rounded-lg border border-border bg-white px-2 py-1 text-[11px] text-ink"
                    >
                        <option value={12}>12px</option>
                        <option value={13}>13px</option>
                        <option value={15}>15px</option>
                    </select>
                    <button
                        type="button"
                        onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
                        title="Toggle editor theme"
                        className="rounded-lg border border-border bg-white px-2 py-1 text-[11px] font-medium text-ink hover:border-teal inline-flex items-center gap-1"
                    >
                        {theme === 'light' ? <Moon size={12} aria-hidden="true" /> : <Sun size={12} aria-hidden="true" />}
                        {theme === 'light' ? 'Dark' : 'Light'}
                    </button>
                    <button
                        type="button"
                        onClick={onReset}
                        title="Reset to starter template"
                        className="rounded-lg border border-border bg-white px-2 py-1 text-[11px] font-medium text-ink hover:border-teal inline-flex items-center gap-1"
                    >
                        <RotateCcw size={12} aria-hidden="true" /> Reset
                    </button>
                    <button
                        type="button"
                        onClick={() => setFullscreen((prev) => !prev)}
                        title="Toggle fullscreen editor"
                        className="rounded-lg border border-border bg-white px-2 py-1 text-[11px] font-medium text-ink hover:border-teal inline-flex items-center gap-1"
                    >
                        {fullscreen ? <Minimize2 size={12} aria-hidden="true" /> : <Maximize2 size={12} aria-hidden="true" />}
                        {fullscreen ? 'Exit' : 'Fullscreen'}
                    </button>
                </div>
            </div>

            {activeCap && !activeCap.runtimeAvailable && (
                <div className="rounded-xl border border-amber/40 bg-amber/10 px-3 py-2 text-xs text-ink">
                    <strong>Compiler notice:</strong> {activeCap.blockerReason || `${activeCap.label} compiler is not installed on this local host.`} Choose Python, JavaScript, TypeScript, or SQL for live local execution, or deploy a worker image with GCC/JDK.
                </div>
            )}

            {showFind && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-paper p-2.5 text-xs">
                    <input
                        type="text"
                        placeholder="Find text..."
                        value={findText}
                        onChange={(e) => setFindText(e.target.value)}
                        className="rounded-lg border border-border bg-white px-2.5 py-1 text-xs"
                    />
                    <input
                        type="text"
                        placeholder="Replace with..."
                        value={replaceText}
                        onChange={(e) => setReplaceText(e.target.value)}
                        className="rounded-lg border border-border bg-white px-2.5 py-1 text-xs"
                    />
                    <ActionButton type="button" size="sm" variant="secondary" onClick={handleFindReplaceAll}>
                        Replace All
                    </ActionButton>
                </div>
            )}

            <div
                className={`relative flex rounded-xl border border-border overflow-hidden ${
                    theme === 'dark' ? 'bg-slate-950 text-slate-100' : 'bg-paper/80 text-ink'
                }`}
            >
                <div
                    ref={gutterRef}
                    aria-hidden="true"
                    style={{ fontSize: `${fontSize}px`, lineHeight: '1.6' }}
                    className={`select-none px-3 py-4 text-right mono border-r ${
                        theme === 'dark' ? 'border-slate-800 bg-slate-900 text-slate-500' : 'border-border bg-white/70 text-muted'
                    }`}
                >
                    {Array.from({ length: lineCount }, (_, idx) => (
                        <div key={idx + 1}>{idx + 1}</div>
                    ))}
                </div>
                <textarea
                    ref={editorRef}
                    aria-label="Code editor"
                    spellCheck={false}
                    rows={fullscreen ? 22 : 14}
                    value={code}
                    style={{ fontSize: `${fontSize}px`, lineHeight: '1.6' }}
                    onScroll={(e) => {
                        if (gutterRef.current) gutterRef.current.scrollTop = e.currentTarget.scrollTop;
                    }}
                    onChange={(e) => onCodeChange?.(e.target.value)}
                    onKeyDown={handleKeyDown}
                    className={`w-full resize-y bg-transparent p-4 mono focus:outline-none ${
                        theme === 'dark' ? 'text-slate-100' : 'text-ink'
                    }`}
                />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3 text-[11px] text-muted">
                    <button
                        type="button"
                        onClick={() => setShowCustomInput((prev) => !prev)}
                        className="inline-flex items-center gap-1 font-medium text-teal hover:underline"
                    >
                        <Terminal size={12} aria-hidden="true" />
                        {showCustomInput ? 'Hide Custom Input Console' : 'Custom Input Console'}
                    </button>
                    {autosaveAt && <span>Auto-saved {autosaveAt}</span>}
                    <span className="hidden sm:inline">Shortcuts: Ctrl+Enter run · Ctrl+F find</span>
                </div>

                <div className="flex flex-wrap gap-2">
                    <ActionButton type="button" size="sm" variant="outline" icon={Sparkles} loading={hintLoading} onClick={onHint}>
                        AI Hint
                    </ActionButton>
                    {onExplain && (
                        <ActionButton type="button" size="sm" variant="outline" icon={Wand2} loading={explainLoading} onClick={onExplain}>
                            Explain Code
                        </ActionButton>
                    )}
                    <ActionButton type="button" size="sm" variant="secondary" icon={Play} loading={busy} onClick={onRun}>
                        Run Sample Tests
                    </ActionButton>
                    <ActionButton type="button" size="sm" variant="primary" icon={Send} loading={busy} onClick={onSubmit}>
                        Submit Solution
                    </ActionButton>
                </div>
            </div>

            {showCustomInput && (
                <div className="rounded-xl border border-border bg-white p-3 space-y-1.5">
                    <label htmlFor="coding-custom-input" className="text-[11px] font-semibold text-muted uppercase">
                        Custom Input (JSON arguments array for JS/TS/Python or INSERT statements for SQL)
                    </label>
                    <textarea
                        id="coding-custom-input"
                        rows={3}
                        value={customInput}
                        onChange={(e) => onCustomInputChange?.(e.target.value)}
                        placeholder={language === 'sql'
                            ? "INSERT INTO employees VALUES (1, 'Neha', 'AI', 150000);"
                            : '[[2, 7, 11, 15], 9]'}
                        className="w-full rounded-lg border border-border bg-paper/60 p-2 mono text-xs text-ink"
                    />
                </div>
            )}
        </div>
    );
}
