const test = require('node:test');
const assert = require('node:assert');

process.env.BACKEND_URL = 'http://127.0.0.1:1'; // jaan bujhkar band port
const app = require('../server');

test('healthz 200, aur backend down ho to 502', async () => {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.strictEqual((await fetch(`${url}/healthz`)).status, 200);
    assert.strictEqual((await fetch(`${url}/api/items`)).status, 502);
  } finally {
    server.close();
  }
});
