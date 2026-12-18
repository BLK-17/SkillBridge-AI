import { useState } from 'react';
import { MessageCircle, Send, Sparkles } from 'lucide-react';
import { api } from '../../lib/api';
import { ActionButton, Badge, Card, Header } from '../UI';

const STARTER_PROMPTS = [
    'What skill should I prioritize first for my target role?',
    'How can I improve my career readiness score this week?',
    'Suggest a portfolio project that closes my biggest gap.'
];

export default function CareerMentorPanel() {
    const [question, setQuestion] = useState('');
    const [messages, setMessages] = useState([]);
    const [asking, setAsking] = useState(false);
    const [error, setError] = useState('');

    const sendQuestion = async (promptText) => {
        const text = String(promptText ?? question).trim();
        if (!text || asking) return;
        setAsking(true);
        setError('');
        const nextHistory = [...messages, { role: 'user', content: text }];
        setMessages(nextHistory);
        setQuestion('');

        try {
            const res = await api('/students/me/career/mentor/ask', {
                method: 'POST',
                body: { question: text, conversation: nextHistory.slice(-8) }
            });
            setMessages((prev) => [
                ...prev,
                {
                    role: 'assistant',
                    content: res?.answer || 'No mentor response returned.',
                    source: res?.source || 'ai',
                    provider: res?.provider || 'SkillBridge AI'
                }
            ]);
        } catch (err) {
            setError(err?.message || 'Unable to reach AI Career Mentor.');
        } finally {
            setAsking(false);
        }
    };

    return (
        <div className="p-6 lg:p-10 max-w-5xl space-y-6">
            <Header
                eyebrow="AI Career Mentor"
                title="Personalized Career Guidance"
                description="Grounded in your PostgreSQL skill levels, recorded gaps, and active learning goals."
            />

            <Card className="space-y-4">
                <div className="flex flex-wrap gap-2">
                    {STARTER_PROMPTS.map((p) => (
                        <button
                            key={p}
                            type="button"
                            onClick={() => sendQuestion(p)}
                            disabled={asking}
                            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-paper px-3 py-1.5 text-xs font-medium text-ink hover:border-teal"
                        >
                            <Sparkles size={12} className="text-teal" />
                            {p}
                        </button>
                    ))}
                </div>

                <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                    {!messages.length ? (
                        <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted">
                            <MessageCircle size={22} className="mx-auto mb-2 text-teal" />
                            Ask any question about your roadmap, interview prep, project choice, or career readiness.
                        </div>
                    ) : (
                        messages.map((msg, idx) => (
                            <div
                                key={`${msg.role}-${idx}`}
                                className={`rounded-xl p-4 text-sm leading-relaxed ${
                                    msg.role === 'user'
                                        ? 'bg-tealLight/60 border border-teal/20 ml-6'
                                        : 'bg-white border border-border mr-6'
                                }`}
                            >
                                <div className="flex items-center justify-between gap-2 mb-1.5">
                                    <span className="text-xs font-semibold uppercase tracking-wide text-muted">
                                        {msg.role === 'user' ? 'You' : 'AI Career Mentor'}
                                    </span>
                                    {msg.provider && (
                                        <Badge variant={msg.source === 'fallback' ? 'amber' : 'default'}>
                                            {msg.provider}
                                        </Badge>
                                    )}
                                </div>
                                <p className="whitespace-pre-wrap text-ink">{msg.content}</p>
                            </div>
                        ))
                    )}
                </div>

                {error && (
                    <p role="alert" className="text-xs font-medium text-coral">
                        {error}
                    </p>
                )}

                <form
                    onSubmit={(e) => {
                        e.preventDefault();
                        sendQuestion();
                    }}
                    className="flex gap-2.5 pt-2 border-t border-border"
                >
                    <input
                        type="text"
                        value={question}
                        onChange={(e) => setQuestion(e.target.value)}
                        placeholder="Ask your AI Career Mentor…"
                        aria-label="Ask your AI Career Mentor"
                        disabled={asking}
                        className="flex-1 rounded-xl border border-border px-3.5 py-2.5 text-sm text-ink bg-white"
                    />
                    <ActionButton type="submit" variant="primary" icon={Send} loading={asking} disabled={!question.trim()}>
                        Send
                    </ActionButton>
                </form>
            </Card>
        </div>
    );
}
