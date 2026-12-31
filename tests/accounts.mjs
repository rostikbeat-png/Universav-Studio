// Roles in shared projects, account settings and removal of an account, over HTTP and on a database of an earlier version.
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { studio } from '../server/main.ts';
import { deviceName } from '../server/accounts.ts';
import { model, plan } from './ai-fixture.mjs';
import { project } from './project.mjs';

const dir = mkdtempSync(resolve('tests/accounts-')), file = resolve(dir, 'test.sqlite');
const google = 'google@studio.invalid', day = 86400000;
let now = Date.now(), app, origin;
async function begin() {
  app = studio({ file, standalone: '<html lang="uk">', clock: () => now, daily: 5,
    env: { STUDIO_AI_OWNER_EMAIL: google }, provider: async () => JSON.stringify(plan) });
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');
  origin = `http://127.0.0.1:${app.address().port}`;
}
async function stop() {
  app.close();
  await once(app, 'close');
}
async function request(path, method, cookie, body, status, type = 'application/json') {
  const r = await fetch(origin + '/api/' + path, { method, body, headers: { cookie, origin, 'content-type': type,
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36' } });
  const data = r.headers.get('content-type').includes('json') ? await r.json() : new Uint8Array(await r.arrayBuffer());
  assert.equal(r.status, status, `${method} ${path}: ${r.status} ${data.error ?? ''}`);
  return { data, cookie: r.headers.get('set-cookie')?.split(';')[0] };
}
const get = async (path, cookie, status = 200) => (await request(path, 'GET', cookie, undefined, status)).data;
const post = async (path, cookie, body = {}, status = 200) => (await request(path, 'POST', cookie, JSON.stringify(body), status)).data;
const put = async (path, cookie, body, status = 200) => (await request(path, 'PUT', cookie, JSON.stringify(body), status)).data;
const enter = async (path, body) => (await request(path, 'POST', '', JSON.stringify(body), 200)).cookie;
const upload = async (bytes, cookie) => (await request('audio', 'POST', cookie, bytes, 200, 'application/octet-stream')).data.hash;
const person = name => ({ name, email: name.toLowerCase() + '@studio.invalid', password: randomBytes(12).toString('hex') });
const query = (sql, ...values) => {
  const db = new DatabaseSync(file);
  try { return db.prepare(sql).all(...values); } finally { db.close(); }
};
// What the Google callback does. The exchange with Google itself is checked by oauth.mjs.
function googleSession(email = google) {
  const db = new DatabaseSync(file), token = randomBytes(32).toString('hex'), hash = createHash('sha256').update(token).digest('hex');
  try {
    const id = db.prepare('SELECT id FROM users WHERE email=?').get(email)?.id ??
      db.prepare('INSERT INTO users(email,name) VALUES(?,?)').run(email, 'Google').lastInsertRowid;
    db.prepare('INSERT OR IGNORE INTO identities VALUES(?,?,?)').run('google', 'sub-' + email, id);
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash, id, now + day);
    db.prepare('INSERT INTO google_sessions VALUES(?,?)').run(hash, email);
    return 'us05=' + token;
  } finally { db.close(); }
}
const withAudio = parts => ({ ...project, assets: [{ id: 'utake1', cat: 'Власні', name: 'take.wav', n: 60, bpm: 0, parts }],
  tracks: project.tracks.map((t, i) => i === 6 ? { ...t, inst: 'audio', notes: [{ s: 0, d: 4, n: 60, v: 1, src: 'utake1' }] } : t) });

async function roles() {
  const owner = person('Owner'), editor = person('Editor'), guest = person('Guest');
  const [A, B, C] = [await enter('register', owner), await enter('register', editor), await enter('register', guest)];
  const part = await upload(randomBytes(64), A);
  const song = (await post('projects', A, { project: withAudio([part]) })), path = 'projects/' + song.id;
  const closed = await post('projects', A, { project });
  const share = (op, email, role, status = 200, who = A) => post('library/' + op, who, { id: song.id, email, role }, status);

  await share('invite', guest.email, 'owner', 400);
  await share('invite', guest.email, 'listener', 404, C);
  assert.deepEqual(await share('invite', guest.email, 'listener'), [{ name: 'Guest', email: guest.email, role: 'listener' }]);
  // Without a role an invitation makes an editor, as before.
  assert.deepEqual((await share('invite', editor.email)).map(m => m.role), ['editor', 'listener']);
  assert.deepEqual((await get('projects', A)).map(r => [r.id === song.id, r.role, r.shared, r.members]).sort(), [[false, 'owner', false, 0], [true, 'owner', false, 2]]);

  // A listener reads the project and its audio, and may take a copy.
  const [row] = await get('projects', C);
  assert.deepEqual([row.id, row.role, row.shared, row.ownerName, 'members' in row, 'accountBytes' in row], [song.id, 'listener', true, 'Owner', false, false]);
  const opened = await get(path, C);
  assert.deepEqual([opened.role, opened.shared, opened.project.name], ['listener', true, 'Blank']);
  assert.equal((await get(path + '/audio/' + part, C)).length, 64);
  assert.deepEqual(await post('library/revision', C, { id: song.id }), { version: 1, role: 'listener' });
  const copy = await post('library/copy', C, { id: song.id, version: 1 });
  assert.ok(!(await get('projects/' + copy.id, C)).shared);
  assert.equal((await get('projects/' + copy.id + '/audio/' + part, C)).length, 64);

  // Nothing that a listener sends changes the project of the owner.
  const before = JSON.stringify(query('SELECT * FROM projects WHERE id=?', song.id));
  await put(path, C, { version: 1, project: { ...project, bpm: 99 } }, 403);
  for (const method of ['PATCH', 'DELETE']) await request(path, method, C, JSON.stringify({ version: 1, name: 'Mine' }), 403);
  for (const op of ['members', 'invite', 'role', 'revoke']) await share(op, guest.email, 'editor', 403, C);
  await post('analysis', C, { id: song.id, version: 1 }, 404);
  await get('projects/' + closed.id, C, 404);
  await get('projects/' + closed.id + '/audio/' + part, C, 404);
  await post('library/copy', C, { id: closed.id, version: 1 }, 404);
  assert.equal(JSON.stringify(query('SELECT * FROM projects WHERE id=?', song.id)), before);

  // An AI plan needs a project of one's own, also for the only account that may use AI.
  const G = googleSession();
  await share('invite', google, 'listener');
  const ask = { model, id: song.id, version: 1, consent: true, prompt: 'lower first channel', request: randomUUID() };
  await post('mix', G, ask, 404);
  const own = await post('projects', G, { project: { ...project, tracks: project.tracks.map((t, i) => i ? t : { ...t, notes: [{ s: 0, n: 60, d: 1, v: .5 }] }) } });
  const ready = await post('mix', G, { ...ask, id: own.id, request: randomUUID() });
  await post('mix/approve', G, { id: song.id, version: 1, token: ready.token, plan: ready.plan }, 409);
  await post('mix/approve', C, { id: song.id, version: 1, token: ready.token, plan: ready.plan }, 403);

  // A changed role works at once, in both directions.
  await share('role', 'nobody@studio.invalid', 'editor', 400);
  await share('role', guest.email, 'editor');
  const second = await put(path, C, { version: 1, project: withAudio([part]) });
  assert.deepEqual([second.version, second.role, 'accountBytes' in second], [2, 'editor', false]);
  await share('role', guest.email, 'listener');
  await put(path, C, { version: 2, project }, 403);
  assert.equal((await put(path, B, { version: 2, project: withAudio([part]) })).version, 3);
  assert.equal(query('SELECT count(*) n FROM listeners l JOIN editors e USING(project,member)')[0].n, 0);

  // After removal the next request already fails, also for audio.
  assert.equal((await share('revoke', guest.email)).length, 2);
  for (const url of [path, path + '/audio/' + part]) await get(url, C, 404);
  await post('library/revision', C, { id: song.id }, 404);
  await post('library/copy', C, { id: song.id, version: 3 }, 404);
  await put(path, C, { version: 3, project }, 404);
  await share('role', guest.email, 'editor', 404);
  // Members may leave, the owner may not.
  await post('library/leave', B, { id: song.id });
  await get(path, B, 404);
  await post('library/leave', A, { id: song.id }, 400);
  console.log('PASS roles: a listener reads, plays and copies, cannot write, delete, share or approve AI plans; removed members lose the project and its audio at once');
  return { A, C, owner, guest, song, part };
}

async function settings({ C, guest }) {
  assert.equal(deviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Safari/604.1'), 'Safari · iOS');
  assert.equal(deviceName('Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Safari/537.36 Edg/140.0'), 'Edge · Windows');
  assert.equal(deviceName('curl/8'), '');
  await get('account', '', 401);
  await post('account/name', C, { name: ' ' }, 400);
  await post('account/name', C, { name: ' New <name> ' });
  assert.equal((await get('me', C)).name, 'New <name>');
  await post('account/other', C, {}, 404);

  const D = await enter('login', guest);
  const view = await get('account', C);
  assert.deepEqual([view.password, view.fresh, view.sessions.map(s => [s.current, s.google, s.device])],
    [true, false, [[true, false, 'Chrome · Windows'], [false, false, 'Chrome · Windows']]]);
  assert.ok(!/[0-9a-f]{64}/.test(JSON.stringify(view)), 'the list never shows session keys');
  assert.deepEqual(await post('account/sessions', C), { ended: 1 });
  await get('me', D, 401);

  const E = await enter('login', guest), password = randomBytes(12).toString('hex');
  await post('account/password', C, { old: 'x'.repeat(12), password }, 403);
  await post('account/password', C, { old: guest.password, password: 'short' }, 400);
  assert.equal((await get('account', C)).sessions.length, 2, 'a refused change ends nothing');
  await post('account/password', C, { old: guest.password, password });
  await get('me', C);
  await get('me', E, 401);
  await post('login', '', guest, 401);
  guest.password = password;
  await enter('login', guest);
  // A Google profile has no password to change.
  await post('account/password', googleSession(), { old: password, password }, 400);
  now += 61000;
  for (let i = 0; i < 20; i++) await post('login', '', {}, 400);
  await post('account/password', C, { old: guest.password, password }, 429);
  await post('account/delete', C, { email: guest.email, password }, 429);
  now += 61000;
  console.log('PASS account: name, sessions, password change ends other sessions, one limit for all password checks');
}

// Tables with rows of a user. A new one also belongs in remove() of server/accounts.ts.
const userTables = { audio: 'owner', audio_use: 'owner', bin: 'owner', bin_chat: 'author', bin_members: 'member', editors: 'member', identities: 'owner', listeners: 'member',
  mix_requests: 'owner', producer_chat: 'author', projects: 'owner', sessions: 'owner' };
function tablesOfUsers() {
  const found = {};
  for (const { name } of query("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")) {
    const linked = query('SELECT "from" column FROM pragma_foreign_key_list(?) WHERE "table"=\'users\'', name).map(k => k.column);
    const owned = query('SELECT name FROM pragma_table_info(?)', name).map(c => c.name).filter(c => ['owner', 'member', 'user'].includes(c));
    for (const column of new Set([...linked, ...owned])) found[name] = column;
  }
  return found;
}
async function removal({ A, C, owner, guest, song, part }) {
  assert.deepEqual(tablesOfUsers(), userTables, 'a table with rows of users is not known to remove() in server/accounts.ts');
  const id = email => query('SELECT id FROM users WHERE email=?', email)[0]?.id;
  const ownerId = id(owner.email), left = who => Object.entries(userTables).filter(([table, column]) => query(`SELECT 1 FROM ${table} WHERE ${column}=?`, who).length).map(([table]) => table);
  await post('library/invite', A, { id: song.id, email: guest.email, role: 'listener' });
  const theirs = await post('projects', C, { project });
  await post('library/invite', C, { id: theirs.id, email: owner.email, role: 'editor' });
  const spare = await post('projects', A, { project: withAudio([await upload(randomBytes(32), A)]) });
  await request('projects/' + spare.id, 'DELETE', A, JSON.stringify({ version: 1 }), 200);
  await upload(randomBytes(16), A);
  await get(`projects/${song.id}/audio/${part}`, C);
  // A project of somebody else in the trash still knows its members and their messages.
  const gone = await post('projects', C, { project });
  await post('library/invite', C, { id: gone.id, email: owner.email, role: 'editor' });
  await post(`projects/${gone.id}/chat`, A, { message: { id: randomUUID(), role: 'user', text: 'Wish' } });
  await request('projects/' + gone.id, 'DELETE', C, JSON.stringify({ version: 1 }), 200);
  assert.deepEqual(left(ownerId), ['audio', 'audio_use', 'bin', 'bin_chat', 'bin_members', 'editors', 'projects', 'sessions']);

  await post('account/delete', A, { email: guest.email, password: owner.password }, 400);
  await post('account/delete', A, { email: owner.email, password: guest.password }, 403);
  await post('account/delete', A, { email: owner.email }, 403);
  await get('projects/' + song.id, A);
  const { cookie } = await request('account/delete', 'POST', A, JSON.stringify({ email: ' Owner@Studio.invalid ', password: owner.password }), 200);
  assert.equal(cookie, 'us05=');
  await get('me', A, 401);
  assert.deepEqual([left(ownerId), id(owner.email)], [[], undefined]);
  const back = await post('library/restore', C, { id: gone.id });
  assert.deepEqual([back.id, await post('library/members', C, { id: back.id }), (await get(`projects/${back.id}/chat`, C)).messages], [gone.id, [], []]);
  await request('projects/' + back.id, 'DELETE', C, JSON.stringify({ version: back.version }), 200);
  // The shared project is gone for its listener, everything of the listener is still there.
  await get('projects/' + song.id, C, 404);
  await get(`projects/${song.id}/audio/${part}`, C, 404);
  assert.deepEqual((await get('projects', C)).map(r => [r.role, r.members]), [['owner', 0], ['owner', 0]]);
  await post('login', '', owner, 401);

  // Without a password the last Google sign-in must be younger than ten minutes.
  const old = googleSession();
  now += 11 * 60000;
  assert.equal((await get('account', old)).fresh, false);
  await post('account/delete', old, { email: google }, 403);
  const fresh = googleSession();
  await post('account/delete', old, { email: google }, 403);
  assert.deepEqual([(await get('account', fresh)).fresh, (await get('account', fresh)).password], [true, false]);
  const googleId = id(google);
  assert.ok(left(googleId).includes('mix_requests') && left(googleId).includes('identities'));
  await post('account/delete', fresh, { email: google });
  await get('me', old, 401);
  assert.deepEqual(left(googleId), []);
  assert.deepEqual(query('PRAGMA foreign_key_check'), []);
  console.log('PASS removal of an account: password or fresh Google sign-in, no rows left, other accounts unchanged');
}

// The tables exactly as version 0.18 made them, with a shared project and a session.
async function earlierDatabase() {
  await stop();
  const old = resolve(dir, 'old.sqlite'), db = new DatabaseSync(old), token = 'c'.repeat(64);
  const digest = createHash('sha256').update(token).digest('hex'), id = randomUUID(), data = JSON.stringify({ ...project, id });
  db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,name TEXT,salt TEXT,hash BLOB,period INTEGER DEFAULT -1,spent INTEGER DEFAULT 0);
    CREATE TABLE sessions(hash TEXT PRIMARY KEY,owner INTEGER REFERENCES users,expires INTEGER);
    CREATE TABLE identities(provider TEXT NOT NULL,sub TEXT NOT NULL,owner INTEGER NOT NULL REFERENCES users(id),PRIMARY KEY(provider,sub));
    CREATE TABLE projects(id TEXT PRIMARY KEY,owner INTEGER REFERENCES users,name TEXT,bpm REAL,bars INTEGER,tracks INTEGER,updated INTEGER,version INTEGER DEFAULT 1,bytes INTEGER,data TEXT);
    CREATE TABLE bin(id TEXT PRIMARY KEY, owner INTEGER REFERENCES users, name TEXT, removed INTEGER, bytes INTEGER, data TEXT);
    CREATE TABLE editors(project TEXT REFERENCES projects(id) ON DELETE CASCADE, member INTEGER REFERENCES users, PRIMARY KEY(project,member));
    CREATE TABLE previews(project TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,version INTEGER,info TEXT);
    INSERT INTO users(id,email,name) VALUES(1,'one@studio.invalid','One'),(2,'two@studio.invalid','Two');`);
  db.prepare('INSERT INTO projects VALUES(?,1,?,120,4,7,?,3,?,?)').run(id, 'Old song', now, data.length, data);
  db.prepare('INSERT INTO editors VALUES(?,2)').run(id);
  db.prepare('INSERT INTO sessions VALUES(?,2,?)').run(digest, now + day);
  db.close();
  const current = studio({ file: old, standalone: '<html lang="uk">', clock: () => now });
  current.listen(0, '127.0.0.1');
  await once(current, 'listening');
  origin = `http://127.0.0.1:${current.address().port}`;
  try {
    const cookie = 'us05=' + token, [row] = await get('projects', cookie);
    assert.deepEqual([row.name, row.role, row.ownerName, row.preview.lanes.length], ['Old song', 'editor', 'One', 7]);
    assert.equal((await put('projects/' + id, cookie, { version: 3, project })).version, 4);
    assert.deepEqual((await get('account', cookie)).sessions.map(s => [s.current, s.device]), [[true, '']]);
    // The older version used for some time may add an editor next to a listener. The smaller right wins.
    const both = new DatabaseSync(old);
    both.prepare('INSERT INTO listeners VALUES(?,2)').run(id);
    both.close();
    await put('projects/' + id, cookie, { version: 4, project }, 403);
  } finally {
    current.close();
    await once(current, 'close');
  }
  console.log('PASS a database of the earlier version opens, its editors keep their right');
}

try {
  await begin();
  const people = await roles();
  await settings(people);
  await removal(people);
  await earlierDatabase();
} finally {
  if (app.listening) await stop();
  rmSync(dir, { recursive: true, force: true });
}
