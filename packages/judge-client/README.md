# `@skillbridge/judge-client`

Typed Coding Judge client covering SkillBridge Coding Arena execution (`python`, `c`, `cpp`, `java`, `javascript`, `typescript`, `sql`), asynchronous progress polling, worker health discovery, verdict formatters, and confidential redaction helpers.

## Installation
```bash
npm install @skillbridge/judge-client
```

## Async Submission & Polling
```js
import { SkillBridgeJudgeClient } from '@skillbridge/judge-client';

const client = new SkillBridgeJudgeClient({ baseUrl: 'http://localhost:4000/api/coding', token });
const queued = await client.submitSolution({ slug: 'two-sum-indices', language: 'javascript', code, async: true });
const status = await client.getSubmissionStatus(queued.submissionId || queued.id);
const health = await client.getWorkerHealth();
```
