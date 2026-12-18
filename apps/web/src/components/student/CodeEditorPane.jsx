import { useEffect, useMemo, useRef, useState } from 'react';
import {
    ChevronDown,
    ChevronUp,
    Maximize2,
    Minimize2,
    Moon,
    Play,
    RotateCcw,
    Save,
    Search,
    Send,
    Settings2,
    SkipForward,
    Sparkles,
    Sun,
    Wand2,
    WrapText
} from 'lucide-react';
import { ActionButton, Badge } from '../UI';

const ALL_LANGUAGE_LABELS = {
    python: 'Python 3',
    c: 'C (GCC C17)',
    cpp: 'C++ (G++ C++20)',
    java: 'Java (JDK)',
    javascript: 'JavaScript (Node 22)',
    typescript: 'TypeScript',
    sql: 'SQL (SQLite Isolated)',
    csharp: 'C# (.NET SDK)',
    go: 'Go',
    rust: 'Rust',
    kotlin: 'Kotlin (JVM)',
    ruby: 'Ruby',
    php: 'PHP CLI',
    swift: 'Swift',
    r: 'R (Rscript)',
    bash: 'Bash'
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

function formatBraceOrIndentCode(source, tabWidth = 2, language = 'javascript') {
    const rawLines = String(source || '').replace(/\r\n/g, '\n').split('\n');
    if (language === 'python' || language === 'sql') {
        return rawLines.map((l) => l.replace(/\t/g, ' '.repeat(tabWidth)).replace(/\s+$/, '')).join('\n');
    }
    let depth = 0;
    const indentStr = ' '.repeat(tabWidth);
    return rawLines.map((line) => {
        const trimmed = line.trim();
        if (!trimmed) return '';
        if (/^[}\])]/.test(trimmed)) depth = Math.max(0, depth - 1);
        const formatted = `${indentStr.repeat(depth)}${trimmed}`;
        if (/[{[(]\s*$/.test(trimmed) && !/^\/\//.test(trimmed)) depth += 1;
        return formatted;
    }).join('\n');
}

export default function CodeEditorPane({
    problem,
    language,
    languageCapabilities = [],
    onLanguageChange,
    code,
    onCodeChange,
    onSaveDraft,
    savedAt = null,
    dirty = false,
    onReset,
    onNextProblem,
    hasNextProblem = false,
    onRun,
    onSubmit,
    onHint,
    onExplain,
    busy = false,
    submitting = false,
    hintLoading = false,
    explainLoading = false
}) {
    const problemLangs = Array.isArray(problem?.languages) && problem.languages.length
        ? problem.languages
        : Object.keys(ALL_LANGUAGE_LABELS);
    const languages = problemLangs;

    // Dark editor inside light application shell by default, toggleable by user
    const [theme, setTheme] = useState('dark');
    const [fontSize, setFontSize] = useState(13);
    const [tabSize, setTabSize] = useState(2);
    const [wordWrap, setWordWrap] = useState(false);
    const [showSettings, setShowSettings] = useState(false);
    const [fullscreen, setFullscreen] = useState(false);
    const [collapsed, setCollapsed] = useState(false);
    const [showFind, setShowFind] = useState(false);
    const [findText, setFindText] = useState('');
    const [replaceText, setReplaceText] = useState('');
    const [localSavedAt, setLocalSavedAt] = useState(null);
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
                setLocalSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
            } catch { /* ignore storage failure */ }
        }, 300);
        return () => clearTimeout(timer);
    }, [code, language, problem?.slug]);

    const handleFindReplaceAll = () => {
        if (!findText) return;
        onCodeChange?.(String(code || '').split(findText).join(replaceText));
    };

    const handleFormat = () => {
        onCodeChange?.(formatBraceOrIndentCode(code, tabSize, language));
    };

    const indentSpaces = ' '.repeat(tabSize);

    const handleKeyDown = (e) => {
        const target = e.currentTarget;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
            e.preventDefault();
            onSaveDraft?.();
            return;
        }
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
                if (before.endsWith(indentSpaces)) {
                    const next = before.slice(0, -indentSpaces.length) + code.slice(end);
                    onCodeChange?.(next);
                    requestAnimationFrame(() => {
                        target.selectionStart = target.selectionEnd = Math.max(0, start - indentSpaces.length);
                    });
                }
                return;
            }
            const next = code.slice(0, start) + indentSpaces + code.slice(end);
            onCodeChange?.(next);
            requestAnimationFrame(() => {
                target.selectionStart = target.selectionEnd = start + indentSpaces.length;
            });
            return;
        }
        if (e.key === 'Enter') {
            const start = target.selectionStart;
            const lineStart = code.lastIndexOf('\n', start - 1) + 1;
            const currentLine = code.slice(lineStart, start);
            const indentMatch = currentLine.match(/^(\s+)/);
            const extra = /[{:]$/.test(currentLine.trim()) ? indentSpaces : '';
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

    const effectiveSavedLabel = savedAt || localSavedAt;

    return (
        <div
            className={fullscreen
                ? 'fixed inset-0 z-50 bg-paper p-5 flex flex-col gap-3 overflow-y-auto'
                : 'space-y-2.5'}
        >
            <div className="flex flex-wrap items-center justify-between gap-2 pr-16 lg:pr-20">
                <div className="flex flex-wrap items-center gap-2">
                    <label htmlFor="coding-lang-select" className="sr-only">
                        Programming Language
                    </label>
                    <select
                        id="coding-lang-select"
                        value={language}
                        onChange={(e) => onLanguageChange?.(e.target.value)}
                        className="rounded-lg border border-border bg-white px-2.5 py-1.5 text-xs font-semibold text-ink"
                    >
                        {languages.map((lang) => {
                            const cap = capabilityMap.get(lang);
                            const label = cap?.label || ALL_LANGUAGE_LABELS[lang] || lang;
                            const suffix = cap && !cap.runtimeAvailable ? ' (Unavailable)' : '';
                            return (
                                <option key={lang} value={lang}>
                                    {label}{suffix}
                                </option>
                            );
                        })}
                    </select>
                    {activeCap && (
                        <Badge variant={activeCap.runtimeAvailable ? 'default' : 'coral'}>
                            {activeCap.runtimeAvailable ? activeCap.version : 'Runtime Unavailable'}
                        </Badge>
                    )}
                    <Badge variant={bracketsBalanced ? 'slate' : 'amber'}>
                        {bracketsBalanced ? 'Brackets Balanced' : 'Unmatched Bracket'}
                    </Badge>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                    {onSaveDraft && (
                        <button
                            type="button"
                            onClick={onSaveDraft}
                            title="Save Draft (Ctrl+S)"
                            className="rounded-lg border border-border bg-white px-2 py-1 text-[11px] font-medium text-ink hover:border-teal inline-flex items-center gap-1"
                        >
                            <Save size={12} aria-hidden="true" /> Save
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={handleFormat}
                        title="Format code indentation"
                        className="rounded-lg border border-border bg-white px-2 py-1 text-[11px] font-medium text-ink hover:border-teal inline-flex items-center gap-1"
                    >
                        <WrapText size={12} aria-hidden="true" /> Format
                    </button>
                    <button
                        type="button"
                        onClick={() => setShowFind((prev) => !prev)}
                        title="Find & Replace (Ctrl+F)"
                        className="rounded-lg border border-border bg-white px-2 py-1 text-[11px] font-medium text-ink hover:border-teal inline-flex items-center gap-1"
                    >
                        <Search size={12} aria-hidden="true" /> Find
                    </button>
                    <button
                        type="button"
                        onClick={() => setShowSettings((prev) => !prev)}
                        title="Editor Settings"
                        className="rounded-lg border border-border bg-white px-2 py-1 text-[11px] font-medium text-ink hover:border-teal inline-flex items-center gap-1"
                    >
                        <Settings2 size={12} aria-hidden="true" /> Settings
                    </button>
                    <button
                        type="button"
                        onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
                        title="Switch editor theme"
                        className="rounded-lg border border-border bg-white px-2 py-1 text-[11px] font-medium text-ink hover:border-teal inline-flex items-center gap-1"
                    >
                        {theme === 'dark' ? <Sun size={12} aria-hidden="true" /> : <Moon size={12} aria-hidden="true" />}
                        {theme === 'dark' ? 'Light' : 'Dark'}
                    </button>
                    <button
                        type="button"
                        onClick={onReset}
                        title="Reset Code to starter template"
                        className="rounded-lg border border-border bg-white px-2 py-1 text-[11px] font-medium text-ink hover:border-teal inline-flex items-center gap-1"
                    >
                        <RotateCcw size={12} aria-hidden="true" /> Reset Code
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
                    <button
                        type="button"
                        onClick={() => setCollapsed((prev) => !prev)}
                        title={collapsed ? 'Expand code editor' : 'Collapse code editor'}
                        className="rounded-lg border border-border bg-white px-2 py-1 text-[11px] font-medium text-ink hover:border-teal inline-flex items-center gap-1"
                    >
                        {collapsed ? <ChevronDown size={12} aria-hidden="true" /> : <ChevronUp size={12} aria-hidden="true" />}
                        {collapsed ? 'Expand' : 'Collapse'}
                    </button>
                </div>
            </div>

            {activeCap && !activeCap.runtimeAvailable && (
                <div className="rounded-xl border border-amber/40 bg-amber/10 px-3 py-2 text-xs text-ink">
                    <strong>Runtime unavailable:</strong> {activeCap.blockerReason || `${activeCap.label} is not installed on this host.`} Select Python 3, JavaScript, TypeScript, or SQL for live local evaluation.
                </div>
            )}

            {showSettings && (
                <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-paper p-2.5 text-xs">
                    <label className="flex items-center gap-1.5">
                        Font size:
                        <select
                            aria-label="Editor font size"
                            value={fontSize}
                            onChange={(e) => setFontSize(Number(e.target.value))}
                            className="rounded-lg border border-border bg-white px-2 py-0.5 text-xs"
                        >
                            <option value={12}>12px</option>
                            <option value={13}>13px</option>
                            <option value={15}>15px</option>
                        </select>
                    </label>
                    <label className="flex items-center gap-1.5">
                        Indent:
                        <select
                            aria-label="Indent size"
                            value={tabSize}
                            onChange={(e) => setTabSize(Number(e.target.value))}
                            className="rounded-lg border border-border bg-white px-2 py-0.5 text-xs"
                        >
                            <option value={2}>2 spaces</option>
                            <option value={4}>4 spaces</option>
                        </select>
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                            type="checkbox"
                            checked={wordWrap}
                            onChange={(e) => setWordWrap(e.target.checked)}
                        />
                        Word wrap
                    </label>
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

            {!collapsed && (
                <div
                    className={`relative flex rounded-xl border overflow-hidden ${
                        theme === 'dark' ? 'border-slate-800 bg-slate-950 text-slate-100' : 'border-border bg-white text-ink'
                    }`}
                >
                    <div
                        ref={gutterRef}
                        aria-hidden="true"
                        style={{ fontSize: `${fontSize}px`, lineHeight: '1.6' }}
                        className={`select-none px-3 py-3.5 text-right mono border-r ${
                            theme === 'dark' ? 'border-slate-800 bg-slate-900 text-slate-500' : 'border-border bg-paper/70 text-muted'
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
                        rows={fullscreen ? 22 : 12}
                        value={code}
                        style={{ fontSize: `${fontSize}px`, lineHeight: '1.6' }}
                        onScroll={(e) => {
                            if (gutterRef.current) gutterRef.current.scrollTop = e.currentTarget.scrollTop;
                        }}
                        onChange={(e) => onCodeChange?.(e.target.value)}
                        onKeyDown={handleKeyDown}
                        className={`w-full resize-y bg-transparent p-3.5 mono focus:outline-none ${
                            wordWrap ? 'whitespace-pre-wrap' : 'whitespace-pre'
                        } ${theme === 'dark' ? 'text-slate-100' : 'text-ink'}`}
                    />
                </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pr-16 lg:pr-20">
                <div className="flex items-center gap-2.5 text-[11px] text-muted">
                    {effectiveSavedLabel && <span>Saved {effectiveSavedLabel}</span>}
                    {dirty && <span className="text-amber font-medium">Unsaved draft</span>}
                    <span className="hidden sm:inline">Ctrl+S Save · Ctrl+Enter Run · Ctrl+F Find</span>
                </div>

                <div className="flex flex-wrap gap-2">
                    <ActionButton type="button" size="sm" variant="outline" icon={Sparkles} loading={hintLoading} onClick={onHint}>
                        Hint
                    </ActionButton>
                    {onExplain && (
                        <ActionButton type="button" size="sm" variant="outline" icon={Wand2} loading={explainLoading} onClick={onExplain}>
                            Explain
                        </ActionButton>
                    )}
                    {onNextProblem && (
                        <ActionButton type="button" size="sm" variant="outline" icon={SkipForward} disabled={!hasNextProblem} onClick={onNextProblem}>
                            Next Problem
                        </ActionButton>
                    )}
                    <ActionButton type="button" size="sm" variant="secondary" icon={Play} loading={busy && !submitting} onClick={onRun}>
                        Run
                    </ActionButton>
                    <ActionButton type="button" size="sm" variant="primary" icon={Send} loading={submitting} onClick={onSubmit}>
                        Submit
                    </ActionButton>
                </div>
            </div>
        </div>
    );
}
