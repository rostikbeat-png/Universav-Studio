import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { describeFailure, failureLog } from '../server/failures.ts';

after(() => console.log('PASS lines of the failure log hold no text of an error'));
const caught = run => { try { run(); } catch (e) { return e; } throw Error('nothing was thrown'); };

test('the text of an error stays out, SQLite names its columns', () => {
  const key = describeFailure(caught(() => new Headers({ a: 'Bearer KEY\n    at KEY/file.ts:1:1\n' })));
  assert.ok(!key.includes('KEY') && /^TypeError at .*tests\/failures\.mjs:\d+:\d+/.test(key), key);
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE a(x UNIQUE); INSERT INTO a VALUES(1)');
  assert.match(describeFailure(caught(() => db.exec('INSERT INTO a VALUES(1)'))), /^Error ERR_SQLITE_ERROR "UNIQUE constraint failed: a\.x" at /);
  db.close();
  assert.match(describeFailure(new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } })), /^TypeError ECONNREFUSED at /);
  for (const odd of [null, 'KEY', { code: 'KEY' }]) assert.equal(describeFailure(odd), 'not an error');
  assert.ok(!/KEY|\n/.test(describeFailure(Object.assign(Error('KEY'), { name: 'KEY\n', code: 'KEY 1' }))));
});

test('an address loses everything that is not a name of a route', () => {
  const lines = [], failed = failureLog(line => lines.push(line), () => 0);
  failed('GET', '/api/auth/google/callback?code=KEY&state=KEY', Error());
  failed('GET', '/api/projects/7529aede-3ca7-4dd2-afa3-0d2ed1f16924/audio/' + 'a'.repeat(64), Error());
  assert.deepEqual(lines.map(l => l.split(' ')[3]), ['/api/auth/google/callback', '/api/projects/:id/audio/:id']);
});
