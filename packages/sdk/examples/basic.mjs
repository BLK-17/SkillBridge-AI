import { SkillBridgeClient } from '../src/index.js';

const client = new SkillBridgeClient({
    baseUrl: process.env.SKILLBRIDGE_API_URL || 'http://localhost:4000/api'
});

console.log('Configured SkillBridge SDK baseUrl:', client.baseUrl);
