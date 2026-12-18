import { Play, Send, Sparkles } from 'lucide-react';
import { ActionButton, Badge } from '../UI';

export default function CodeEditorPane({
    problem,
    language,
    onLanguageChange,
    code,
    onCodeChange,
    onRun,
    onSubmit,
    onHint,
    busy = false,
    hintLoading = false
}) {
    const languages = Array.isArray(problem?.languages) ? problem.languages : ['javascript', 'python'];

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                    <label htmlFor="coding-lang-select" className="text-xs font-semibold text-muted uppercase">
                        Language
                    </label>
                    <select
                        id="coding-lang-select"
                        value={language}
                        onChange={(e) => onLanguageChange?.(e.target.value)}
                        className="rounded-lg border border-border bg-white px-3 py-1.5 text-xs font-medium text-ink"
                    >
                        {languages.map((lang) => (
                            <option key={lang} value={lang}>
                                {lang === 'javascript' ? 'JavaScript (Node Sandbox)' : 'Python 3 (Isolated)'}
                            </option>
                        ))}
                    </select>
                    <Badge variant="slate">{problem?.entryFunction || 'solution'}()</Badge>
                </div>

                <div className="flex flex-wrap gap-2">
                    <ActionButton type="button" size="sm" variant="outline" icon={Sparkles} loading={hintLoading} onClick={onHint}>
                        AI Hint
                    </ActionButton>
                    <ActionButton type="button" size="sm" variant="secondary" icon={Play} loading={busy} onClick={onRun}>
                        Run Sample Tests
                    </ActionButton>
                    <ActionButton type="button" size="sm" variant="primary" icon={Send} loading={busy} onClick={onSubmit}>
                        Submit Solution
                    </ActionButton>
                </div>
            </div>

            <textarea
                aria-label="Code editor"
                spellCheck={false}
                rows={14}
                value={code}
                onChange={(e) => onCodeChange?.(e.target.value)}
                onKeyDown={(e) => {
                    if (e.key === 'Tab') {
                        e.preventDefault();
                        const target = e.currentTarget;
                        const start = target.selectionStart;
                        const end = target.selectionEnd;
                        const next = code.slice(0, start) + '  ' + code.slice(end);
                        onCodeChange?.(next);
                        requestAnimationFrame(() => {
                            target.selectionStart = target.selectionEnd = start + 2;
                        });
                    }
                }}
                className="w-full rounded-xl border border-border bg-paper/70 p-4 mono text-xs leading-relaxed text-ink focus:outline-none focus:ring-2 focus:ring-teal"
            />
        </div>
    );
}
