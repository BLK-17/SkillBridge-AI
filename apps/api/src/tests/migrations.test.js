import test from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase } from '../initDb.js';

function harness({ fail = false, existingDemo = false } = {}) {
  const applied = new Set();
  const statements = [];
  let released = 0;
  const client = {
    query: async (sql, params) => {
      statements.push(sql);
      if (sql.startsWith('SELECT name FROM skillbridge_migrations')) return { rows: applied.has(params[0]) ? [{ name: params[0] }] : [] };
      if (sql.startsWith('INSERT INTO skillbridge_migrations')) applied.add(params[0]);
      if (sql.startsWith('SELECT 1 FROM job_postings')) return { rows: existingDemo ? [{ exists: true }] : [] };
      if (fail && sql.includes('CREATE EXTENSION')) throw new Error('migration fixture failure');
      return { rows: [] };
    },
    release: () => { released++; }
  };
  return { db: { connect: async () => client }, applied, statements, get released() { return released; } };
}

test('migration ledger prevents repeated seeds and baselines existing demo demand', async () => {
  const fixture = harness({ existingDemo: true });
  await initDatabase(fixture.db, 'development');
  assert.ok(fixture.applied.has('004_lmi_demand_data.sql'));
  assert.ok(!fixture.statements.some(sql => sql.includes('1. SOFTWARE / FULL STACK DEMAND')));
  const commits = fixture.statements.filter(sql => sql === 'COMMIT').length;
  await initDatabase(fixture.db, 'development');
  assert.equal(fixture.statements.filter(sql => sql === 'COMMIT').length, commits);
  assert.equal(fixture.released, 2);
});

test('production does not install demo accounts or synthetic demand', async () => {
  const fixture = harness();
  await initDatabase(fixture.db, 'production');
  assert.equal(fixture.applied.has('004_lmi_demand_data.sql'), false);
  assert.equal(fixture.applied.has('006_demo_users.sql'), false);
});

test('failed migrations roll back, fail the command and release the lock', async () => {
  const fixture = harness({ fail: true });
  await assert.rejects(initDatabase(fixture.db, 'production'), /migration fixture failure/);
  assert.ok(fixture.statements.includes('ROLLBACK'));
  assert.ok(fixture.statements.includes('SELECT pg_advisory_unlock(834725109)'));
  assert.equal(fixture.applied.size, 0);
  assert.equal(fixture.released, 1);
});
