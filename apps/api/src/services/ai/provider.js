const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';

export async function generateAI({
    system,
    user,
    temperature = 0.2,
    maxTokens = 1200
}) {
    const apiKey = process.env.GROQ_API_KEY;

    if (!apiKey) {
        throw new Error('GROQ_API_KEY is not configured');
    }

    const response = await fetch(GROQ_URL, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({
            model: process.env.GROQ_MODEL || 'qwen/qwen3.8-27b',
            temperature,
            max_tokens: maxTokens,
            messages: [
                {
                    role: 'system',
                    content: system
                },
                {
                    role: 'user',
                    content: user
                }
            ]
        })
    });

    if (!response.ok) {
        const text = await response.text();
        throw new Error(`AI provider error ${response.status}: ${text}`);
    }

    const data = await response.json();

    return data?.choices?.[0]?.message?.content || '';
}
