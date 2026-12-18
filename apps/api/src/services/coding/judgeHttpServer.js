import http from 'node:http';
import { getLanguageCapabilities } from './languageRegistry.js';
import { executeCodeInSandboxAsync } from './codeExecutor.js';

export function startJudgeHttpServer({ port = Number(process.env.JUDGE_WORKER_PORT || 4100) } = {}) {
    const requiredToken = process.env.SKILLBRIDGE_JUDGE_DISPATCH_TOKEN || '';

    const server = http.createServer(async (req, res) => {
        const send = (code, payload) => {
            res.writeHead(code, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify(payload));
        };

        if (req.method === 'GET' && req.url === '/health') {
            return send(200, {
                ok: true,
                isolatedContainer: process.env.SKILLBRIDGE_ISOLATED_CONTAINER === 'true',
                languages: getLanguageCapabilities()
            });
        }

        if (req.method === 'POST' && req.url === '/execute') {
            if (requiredToken && req.headers.authorization !== `Bearer ${requiredToken}`) {
                return send(401, { error: 'Unauthorized judge dispatch token.' });
            }
            let body = '';
            req.on('data', (c) => {
                body += c;
                if (body.length > 1024 * 1024) {
                    send(413, { error: 'Payload too large.' });
                    req.destroy();
                }
            });
            req.on('end', async () => {
                try {
                    const payload = JSON.parse(body || '{}');
                    const result = await executeCodeInSandboxAsync(payload);
                    return send(200, result);
                } catch (err) {
                    return send(500, {
                        status: 'internal_judge_error',
                        verdict: 'internal_judge_error',
                        error: String(err?.message || 'Judge execution error').slice(0, 240)
                    });
                }
            });
            return undefined;
        }

        return send(404, { error: 'Not found' });
    });

    server.listen(port, '0.0.0.0', () => {
        console.log(`SkillBridge isolated judge HTTP worker listening on ${port}`);
    });
    return server;
}

if (process.argv[1] && process.argv[1].endsWith('judgeHttpServer.js')) {
    startJudgeHttpServer();
}
