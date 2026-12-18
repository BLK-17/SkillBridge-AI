import { writeFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';

const base = process.env.TEST_API_URL || 'http://localhost:4000/api';
if (!['localhost', '127.0.0.1'].includes(new URL(base).hostname)) throw new Error('This demo profiler only targets localhost.');
const scenarios = {
  student: ['/students/me', '/students/me/passport', '/students/me/intelligence/evidence', '/roadmap/me'],
  college: ['/college/me', '/college/me/courses', '/college/me/alignment', '/college/me/demand'],
  industry: ['/industry/overview', '/industry/job-postings', '/industry/candidates', '/industry/demand']
};
const rows = [];
for (const [role, paths] of Object.entries(scenarios)) {
  const login = await fetch(`${base}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `${role}demo@skillbridge.com`, password: `${role[0].toUpperCase()}${role.slice(1)}@123` })
  });
  if (!login.ok) throw new Error(`${role} demo login failed (${login.status})`);
  const { token } = await login.json();
  if (!token) throw new Error('Demo token missing');
  for (const path of paths) {
    const samples = [];
    let bytes = 0;
    for (let i = 0; i < 6; i += 1) {
      const start = performance.now();
      const response = await fetch(`${base}${path}`, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(30000) });
      const body = await response.arrayBuffer();
      if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
      bytes = body.byteLength;
      samples.push(Math.round((performance.now() - start) * 10) / 10);
    }
    const warm = samples.slice(1).sort((a, b) => a - b);
    rows.push({ role, path, firstMs: samples[0], warmMedianMs: warm[2], warmMaxMs: warm[4], bytes, samples });
  }
}
const report = { measuredAt: new Date().toISOString(), method: 'Local demo data; six sequential GETs per endpoint, first request separate, five warm samples. Includes HTTP response transfer. Not a load test or production SLA.', rows };
await writeFile(process.argv[2] || 'docs/api-performance.json', JSON.stringify(report, null, 2) + '\n');
console.table(rows.map(({ samples, ...row }) => row));
