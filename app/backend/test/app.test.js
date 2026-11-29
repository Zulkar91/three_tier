const test = require('node:test');
const assert = require('node:assert');
const { createApp } = require('../src/app');

async function withServer(deps, fn) {
  const server = createApp(deps).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  try {
    await fn(`http://127.0.0.1:${server.address().port}`);
  } finally {
    server.close();
  }
}

const Item = { create: async ({ name }) => ({ _id: '1', name }) };

test('healthz 200 deta hai', () =>
  withServer({ Item, isDbReady: () => false }, async (url) => {
    assert.strictEqual((await fetch(`${url}/healthz`)).status, 200);
  }));

test('DB down ho to readyz 503 deta hai', () =>
  withServer({ Item, isDbReady: () => false }, async (url) => {
    assert.strictEqual((await fetch(`${url}/readyz`)).status, 503);
  }));

test('item add hota hai, khali name reject hota hai', () =>
  withServer({ Item, isDbReady: () => true }, async (url) => {
    const post = (body) => fetch(`${url}/api/items`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    assert.strictEqual((await post({ name: 'kubectl seekhna' })).status, 201);
    assert.strictEqual((await post({ name: '   ' })).status, 400);
  }));

test('galat id par delete 400 deta hai', () =>
  withServer({ Item, isDbReady: () => true }, async (url) => {
    const res = await fetch(`${url}/api/items/abc`, { method: 'DELETE' });
    assert.strictEqual(res.status, 400);
  }));
