import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { Server } from 'node:http';
import { studio } from '../main.mjs';
import { safeBrief } from '../brief.mjs';

// Exercise the emitted imports, SQLite and HTML without real accounts or providers.
const checkBrief: (prompt: string, original: boolean) => boolean = safeBrief;
assert.equal(checkBrief('original instrumental', true), true);
const server: Server = studio({
  file: ':memory:',
  env: {},
  provider: undefined,
  timeout: undefined,
  soundFetch: undefined,
});
server.listen(0, '127.0.0.1');
try {
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address !== 'string');
  const origin = `http://127.0.0.1:${address.port}`;
  const health = await fetch(origin + '/api/health');
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'ok', version: '0.18' });
  const page = await fetch(origin);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /data-local="true"/);
  console.log('PASS compiled ESM server, brief, in-memory SQLite, health and hosted HTML');
} finally {
  server.close();
  server.closeAllConnections();
}
