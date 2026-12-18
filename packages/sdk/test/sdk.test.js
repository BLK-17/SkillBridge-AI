import test from 'node:test';
import assert from 'node:assert/strict';
import { SkillBridgeApiError, SkillBridgeClient } from '../src/index.js';

test('SkillBridgeClient sends bearer headers and surfaces structured API errors', async () => {
    const seen = [];
    const client = new SkillBridgeClient({
        baseUrl: 'https://api.example.invalid/api/',
        token: 'tok-123',
        fetchImpl: async (url, init) => {
            seen.push({ url, auth: init.headers.Authorization, method: init.method });
            if (url.endsWith('/fail')) {
                return new Response(JSON.stringify({ error: { code: 'FORBIDDEN', message: 'Denied' } }), { status: 403 });
            }
            return new Response(JSON.stringify({ ok: true, languages: ['python', 'typescript'] }), { status: 200 });
        }
    });

    const langs = await client.listCodingLanguages();
    assert.deepEqual(langs.languages, ['python', 'typescript']);
    assert.equal(seen[0].url, 'https://api.example.invalid/api/coding/languages');
    assert.equal(seen[0].auth, 'Bearer tok-123');

    await assert.rejects(
        () => client.request('/fail'),
        (err) => err instanceof SkillBridgeApiError && err.status === 403 && err.code === 'FORBIDDEN'
    );
});
