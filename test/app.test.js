import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';

const testDir = await mkdtemp(path.join(os.tmpdir(), 'rishubot-server-test-'));
process.env.ANTHROPIC_API_KEY = 'test-api-key';
process.env.DATA_DIR = path.join(testDir, 'data');
process.env.UPLOADS_DIR = path.join(testDir, 'uploads');

const { createApp } = await import('../src/app.js');
const server = createApp().listen(0);
await once(server, 'listening');
const address = server.address();
const baseUrl = `http://127.0.0.1:${address.port}`;

after(async () => {
  await new Promise((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
  await rm(testDir, { recursive: true, force: true });
});

test('root and API health endpoints return success', async () => {
  const rootResponse = await fetch(`${baseUrl}/`);
  assert.equal(rootResponse.status, 200);
  assert.deepEqual(await rootResponse.json(), { ok: true, service: 'rishubot-server' });

  const healthResponse = await fetch(`${baseUrl}/api/health`);
  assert.equal(healthResponse.status, 200);
  assert.deepEqual(await healthResponse.json(), { ok: true });
});

test('existing model and conversation routes remain available', async () => {
  const modelsResponse = await fetch(`${baseUrl}/api/models`);
  assert.equal(modelsResponse.status, 200);
  assert.ok((await modelsResponse.json()).some((model) => model.id === 'rishu-general'));

  const conversationsResponse = await fetch(`${baseUrl}/api/conversations`);
  assert.equal(conversationsResponse.status, 200);
  assert.deepEqual(await conversationsResponse.json(), []);
});

test('CORS preflight allows the production and local frontend origins', async () => {
  for (const origin of ['https://rishubot.amplify.app', 'http://localhost:4200']) {
    const response = await fetch(`${baseUrl}/api/chat/stream`, {
      method: 'OPTIONS',
      headers: {
        Origin: origin,
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type,authorization',
      },
    });

    assert.equal(response.status, 204);
    assert.equal(response.headers.get('access-control-allow-origin'), origin);
    assert.match(response.headers.get('access-control-allow-methods'), /POST/);
    assert.match(response.headers.get('access-control-allow-headers'), /Content-Type/i);
    assert.match(response.headers.get('access-control-allow-headers'), /Authorization/i);
  }
});

test('CORS does not allow an unrelated origin', async () => {
  const response = await fetch(`${baseUrl}/api/chat/stream`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://untrusted.example',
      'Access-Control-Request-Method': 'POST',
    },
  });

  assert.equal(response.status, 204);
  assert.equal(response.headers.get('access-control-allow-origin'), null);
});
