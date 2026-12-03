import test from 'node:test';
import assert from 'node:assert/strict';

for (const [name, authPath] of [['truthy_api', '/api/v1/auth/login'], ['ack_api', '/api/v1/auth/refresh']]) {
  test(`${name} preview never reports a real authenticated session or database`, async () => {
    const originalPort = process.env.PORT;
    process.env.PORT = '0';
    const { server } = await import(`../../../../services/${name}/server.js`);
    if (!server.listening) await new Promise(resolve => server.once('listening', resolve));
    try {
      const base = `http://127.0.0.1:${server.address().port}`;
      const auth = await fetch(base + authPath, { method: 'POST' });
      assert.equal(auth.status, 501);
      const body = await auth.json();
      assert.equal(body.demo, true);
      assert.equal(body.accessToken, undefined);
      const health = await (await fetch(base + '/api/v1/health')).json();
      assert.equal(health.database, 'not_configured');
      assert.equal(health.demo, true);
      assert.match(await (await fetch(base)).text(), /Learning preview/);
    } finally {
      await new Promise(resolve => server.close(resolve));
      if (originalPort === undefined) delete process.env.PORT; else process.env.PORT = originalPort;
    }
  });
}
