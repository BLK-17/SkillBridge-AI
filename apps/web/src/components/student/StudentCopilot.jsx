import { useEffect, useRef, useState } from 'react';
import { Bot, ChevronDown, RotateCcw, Send, Sparkles, Trash2, X } from 'lucide-react';
import { api } from '../../lib/api';
import { createInterviewRequests } from '../../lib/interviewRequests';
import { copilotResponseMessage, receivedTime } from '../../lib/outputClarity';

const INITIAL_MESSAGE = `Hi! I'm your SkillBridge Student Copilot.\n\nI can help you understand your skills, career roadmap, interview preparation, and job readiness using your SkillBridge data.\n\nWhat would you like help with?`;

const QUICK_ACTIONS = [
    { label: 'My skill gaps', prompt: 'What are my highest-priority skill gaps and why?' },
    { label: 'What should I learn next?', prompt: 'What should I learn next based on my skills, roadmap, target role, and industry demand?' },
    { label: 'Prepare me for a job', prompt: 'Prepare me for a job in my target role using my strengths, gaps, and interview evidence.' },
    { label: 'Practice interview', action: 'interview' },
    { label: 'Explain my roadmap', prompt: 'Explain my current roadmap, next task, and why it matters for my target role.' },
    { label: 'Why am I not ready?', prompt: 'Why is my readiness low or high for my target role?' },
    { label: 'Show my progress', prompt: 'How am I progressing on my roadmap?' },
    { label: 'Open roadmap', action: 'roadmap' }
];

export function CopilotMessage({ message }) {
    const received = receivedTime(message.receivedAt);
    return <div className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
        <div className={`max-w-[88%] rounded-xl px-3 py-2 text-xs leading-relaxed ${message.role === 'user' ? 'bg-emerald-600 text-white' : 'border border-slate-200 bg-white text-slate-700'}`}>
            <p className="whitespace-pre-line">{message.text}</p>
            {message.role === 'assistant' && message.provenance && <footer className="mt-2 border-t border-slate-100 pt-2 text-[10px] leading-relaxed text-slate-500">
                <span className="block font-semibold">{message.provenance.label}</span>
                {received && <span>Received <time dateTime={received.dateTime}>{received.label}</time> in this browser</span>}
            </footer>}
        </div>
    </div>;
}

export default function StudentCopilot({ navigate }) {
    const [open, setOpen] = useState(false);
    const [messages, setMessages] = useState([]);
    const [draft, setDraft] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [lastPrompt, setLastPrompt] = useState('');
    const inputRef = useRef(null);
    const [requests] = useState(() => createInterviewRequests());

    useEffect(() => () => requests.cancel(), [requests]);

    useEffect(() => {
        if (open) inputRef.current?.focus();
    }, [open]);

    const openCopilot = () => {
        setOpen(true);
        setMessages((current) => current.length ? current : [{ role: 'assistant', text: INITIAL_MESSAGE }]);
    };

    const sendMessage = (prompt = draft) => {
        const message = String(prompt || '').trim();
        if (!message || loading || requests.pending) return;

        setLastPrompt(message);
        setDraft('');
        setError('');
        setMessages((current) => [...current, { role: 'user', text: message }]);
        setLoading(true);

        return requests.run({
            message: 'The Copilot response timed out. Please retry your question.',
            request: signal => api('/ai/student-copilot', {
                method: 'POST',
                signal,
                body: JSON.stringify({ message })
            }),
            onValue: result => setMessages((current) => [
                ...current,
                copilotResponseMessage(result)
            ]),
            onError: requestError => setError(requestError.code === 'INTERVIEW_REQUEST_TIMEOUT'
                ? 'The Copilot response timed out. Please retry your question.'
                : 'I\'m temporarily unable to reach the AI service. Please try again.'),
            onSettled: () => setLoading(false)
        })?.promise;
    };

    const clearConversation = () => {
        requests.cancel();
        setLoading(false);
        setMessages([{ role: 'assistant', text: INITIAL_MESSAGE }]);
        setError('');
        setLastPrompt('');
    };

    const handleQuickAction = (action) => {
        if (action.action === 'interview') {
            navigate('/student/mock-interview');
            return;
        }
        if (action.action === 'roadmap') {
            navigate('/student/learn');
            return;
        }
        sendMessage(action.prompt);
    };

    if (!open) {
        return (
            <button
                type="button"
                onClick={openCopilot}
                aria-label="Open Student Copilot"
                title="Open Student Copilot"
                className="fixed bottom-5 right-5 z-40 flex h-14 w-14 items-center justify-center rounded-full border border-emerald-300/40 bg-ink text-white shadow-xl shadow-slate-900/20 transition hover:-translate-y-0.5 hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-400 focus:ring-offset-2"
            >
                <Sparkles size={22} className="text-emerald-300" />
            </button>
        );
    }

    return (
        <section
            aria-label="Student Copilot"
            className="fixed bottom-4 right-4 z-40 flex w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/20"
        >
            <header className="flex items-center justify-between bg-ink px-4 py-3 text-white">
                <div className="flex min-w-0 items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-400/15 text-emerald-300">
                        <Bot size={17} />
                    </span>
                    <div className="min-w-0">
                        <h2 className="truncate text-sm font-semibold">Student Copilot</h2>
                        <p className="truncate text-[11px] text-slate-300">Your AI study &amp; career assistant</p>
                    </div>
                </div>
                <div className="flex items-center gap-1">
                    <button type="button" onClick={() => setOpen(false)} aria-label="Minimize Student Copilot" title="Minimize" className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white focus:outline-none focus:ring-2 focus:ring-emerald-300">
                        <ChevronDown size={17} />
                    </button>
                    <button type="button" onClick={clearConversation} aria-label="Clear Student Copilot conversation" title="Clear conversation" className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white focus:outline-none focus:ring-2 focus:ring-emerald-300">
                        <Trash2 size={15} />
                    </button>
                    <button type="button" onClick={() => setOpen(false)} aria-label="Close Student Copilot" title="Close" className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white focus:outline-none focus:ring-2 focus:ring-emerald-300">
                        <X size={17} />
                    </button>
                </div>
            </header>

            <div className="max-h-[min(30rem,60vh)] space-y-3 overflow-y-auto bg-slate-50 px-3 py-3" aria-live="polite">
                {messages.map((message, index) => <CopilotMessage key={`${message.role}-${index}`} message={message} />)}
                {loading && <p className="text-xs text-slate-500">Student Copilot is checking your SkillBridge data...</p>}
                {error && (
                    <div role="alert" className="flex items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                        <span>{error}</span>
                        {lastPrompt && (
                            <button type="button" onClick={() => sendMessage(lastPrompt)} aria-label="Retry Copilot request" title="Retry" className="rounded-md p-1 text-rose-700 hover:bg-rose-100 focus:outline-none focus:ring-2 focus:ring-rose-400">
                                <RotateCcw size={14} />
                            </button>
                        )}
                    </div>
                )}
                {messages.length === 1 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                        {QUICK_ACTIONS.map((action) => (
                            <button key={action.label} type="button" onClick={() => handleQuickAction(action)} className="rounded-full border border-emerald-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-emerald-800 transition hover:border-emerald-400 hover:bg-emerald-50 focus:outline-none focus:ring-2 focus:ring-emerald-400">
                                {action.label}
                            </button>
                        ))}
                    </div>
                )}
            </div>

            <form onSubmit={(event) => { event.preventDefault(); sendMessage(); }} className="flex gap-2 border-t border-slate-200 bg-white p-3">
                <input
                    ref={inputRef}
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    placeholder="Ask about your career path..."
                    aria-label="Ask Student Copilot"
                    disabled={loading}
                    className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                />
                <button type="submit" aria-label="Send message" title="Send message" disabled={loading || !draft.trim()} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-emerald-400">
                    <Send size={15} />
                </button>
            </form>
        </section>
    );
}
