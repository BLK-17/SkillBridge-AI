# `@skillbridge/sdk`

Official zero-dependency isomorphic client for SkillBridge AI REST APIs (Authentication, Coding Arena Judge, AI Engine, Reports, and Public Certificate Verification).

## Installation
```bash
npm install @skillbridge/sdk
```

## Example
```js
import { SkillBridgeClient } from '@skillbridge/sdk';

const client = new SkillBridgeClient({ baseUrl: 'http://localhost:4000/api' });
const health = await client.health();
console.log(health);
```
