// Audio of a project is stored beside its JSON: limits, rights, old projects, trash, copies.
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';
import { studio } from '../server/main.ts';
import { project } from './project.mjs';

const dir = mkdtempSync(resolve('tests/audio-storage-')), file = resolve(dir, 'test.sqlite');
const MiB = 1048576, size = 3 * MiB, hour = 3600000, day = 86400000;
let now = Date.UTC(2026, 1, 1), app, origin;
async function begin() {
  app = studio({ file, clock: () => now });
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');
  origin = `http://127.0.0.1:${app.address().port}`;
}
async function stop() {
  app.close();
  app.closeAllConnections();
  await once(app, 'close');
}
async function send(path, method, cookie, body, headers = {}) {
  const res = await fetch(origin + '/api/' + path, { method, body, headers: { origin, cookie, ...headers } });
  const data = Buffer.from(await res.arrayBuffer());
  return { status: res.status, headers: res.headers, data };
}
async function call(path, method = 'GET', cookie = '', data, expected = 200) {
  const r = await send(path, method, cookie, data && JSON.stringify(data), { 'content-type': 'application/json' });
  const body = JSON.parse(r.data);
  assert.equal(r.status, expected, `${method} ${path}: ${r.status} ${body.error || ''}`);
  return Object.assign(body, { cookie: r.headers.get('set-cookie')?.split(';')[0] });
}
const octet = { 'content-type': 'application/octet-stream' };
async function upload(cookie, data, expected = 200, headers = octet) {
  const r = await send('audio', 'POST', cookie, data, headers);
  assert.equal(r.status, expected, `upload: ${r.status} ${r.data.subarray(0, 200)}`);
  return JSON.parse(r.data).hash;
}
const asset = (parts, id = 'uaudio1') => ({ id, cat: 'Власні', name: 'take.wav', n: 60, bpm: 0, parts });
const song = (...assets) => ({ ...project, assets });
const sql = (text, ...values) => {
  const db = new DatabaseSync(file, { readOnly: true });
  try { return db.prepare(text).all(...values); } finally { db.close(); }
};
// Only the recorded size matters for the limits, so the test does not write hundreds of megabytes.
function pretend(owner, hash, bytes) {
  const db = new DatabaseSync(file);
  db.prepare('INSERT INTO audio(owner,hash,bytes,stored,data) VALUES(?,?,?,?,?)').run(owner, hash, bytes, now, new Uint8Array(1));
  db.close();
}
const hashes = () => sql('SELECT hash FROM audio ORDER BY hash').map(r => r.hash);
const sha = data => createHash('sha256').update(data).digest('hex');
const user = async name => (await call('register', 'POST', '', { name, email: name + '@studio.invalid', password: randomBytes(20).toString('hex') })).cookie;

try {
  await begin();
  const A = await user('a'), B = await user('b'), C = await user('c');

  // Ten minutes of 16-bit stereo WAV at 44.1 kHz: about 101 MiB, the old limit was about 24 MiB.
  const wav = randomBytes(44 + 600 * 44100 * 4), parts = [];
  for (let i = 0; i < wav.length; i += size) parts.push(await upload(A, wav.subarray(i, i + size)));
  assert.equal(parts.length, 34);
  const long = await call('projects', 'POST', A, { project: song(asset(parts)) });
  assert.ok(long.bytes > wav.length && long.bytes < wav.length + 10000, 'the size of the project includes its audio');
  await stop();
  await begin();
  const opened = await call('projects/' + long.id, 'GET', A);
  assert.deepEqual(opened.project.assets, [asset(parts)]);
  const got = [];
  for (const part of opened.project.assets[0].parts) {
    const r = await send(`projects/${long.id}/audio/${part}`, 'GET', A);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'application/octet-stream');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    got.push(r.data);
  }
  assert.ok(Buffer.concat(got).equals(wav));
  // An edit of the notes sends no audio and keeps it.
  const edited = await call('projects/' + long.id, 'PUT', A, { version: 1, project: { ...song(asset(parts)), bpm: 90 } });
  assert.equal(edited.version, 2);
  assert.equal(hashes().length, 34);
  // A conflict creates a second project with the same large recording. Its
  // metadata counts twice, but the sound occupies space only once per account.
  const conflict = await call('projects', 'POST', A, { project: { ...song(asset(parts)), bpm:111 } });
  const expected = edited.bytes + conflict.bytes - wav.length;
  assert.equal(conflict.accountBytes, expected);
  const ownRows = await call('projects', 'GET', A);
  assert.ok(ownRows.filter(r => !r.shared).every(r => r.accountBytes === expected));
  const updatedCopy = await call('projects/' + conflict.id, 'PUT', A,
    { version:1, project:{ ...song(asset(parts)), bpm:112 } });
  assert.equal(updatedCopy.accountBytes, expected);
  const duplicate = await call('library/copy', 'POST', A, { id:long.id, version:edited.version });
  await call('projects/' + conflict.id, 'DELETE', A, updatedCopy);
  await call('projects/' + duplicate.id, 'DELETE', A, duplicate);
  for (const id of [conflict.id, duplicate.id]) await call('library/purge', 'POST', A, {id});
  assert.equal(hashes().length, 34);
  assert.equal((await call('projects', 'GET', A))[0].accountBytes, edited.bytes);
  console.log('PASS large conflict copies share audio quota, including edits and the separate trash limit');
  // The account limit is the same as before and counts audio.
  pretend(1, 'e'.repeat(64), 28 * MiB);
  await call('projects', 'POST', A, { project: song(asset(['e'.repeat(64)])) }, 413);
  assert.equal((await call('projects/' + long.id, 'GET', A)).project.bpm, 90);
  console.log('PASS ten minutes of stereo WAV: saved, server restarted, same bytes back, account limit kept');

  // Rights and bad input.
  const one = randomBytes(5000), hash = sha(one);
  await upload('', one, 401);
  await upload(A, one, 403, { ...octet, origin: 'http://127.0.0.1:1' });
  await upload(A, one, 403, { ...octet, 'x-studio-user': '2' });
  await upload(A, one, 415, { 'content-type': 'text/plain' });
  await upload(A, new Uint8Array(0), 400);
  await upload(A, new Uint8Array(size + 1), 413);
  await call(`projects/${long.id}/audio`, 'POST', A, {}, 404);
  await call('audio/' + parts[0], 'GET', A, undefined, 404);
  await call('audio', 'GET', A, undefined, 404);
  await call('audio/' + parts[0], 'POST', A, {}, 404);
  await call(`projects/${long.id}/audio/${parts[0]}`, 'GET', '', undefined, 401);
  await call(`projects/${long.id}/audio/${parts[0]}`, 'GET', B, undefined, 404);
  // Knowing the name of somebody else's audio is not enough to put it into an own project.
  const refused = await call('projects', 'POST', B, { project: song(asset([parts[0]])) }, 410);
  assert.deepEqual(refused.missing, [parts[0]], 'the answer names what has to be sent again');
  // The own project of A does not use this part, so it is not readable through it.
  assert.equal(await upload(A, one), hash);
  await call(`projects/${long.id}/audio/${hash}`, 'GET', A, undefined, 404);
  for (const bad of [[], ['x'], [1], 'x', [hash.toUpperCase()], Array(65).fill(hash)])
    await call('projects', 'POST', A, { project: song(asset(bad)) }, 400);
  await call('projects', 'POST', A, { project: song({ ...asset([hash]), audio: 'AAAA' }) }, 400);
  await call('projects', 'POST', A, { project: song({ ...asset(), parts: undefined }) }, 400);
  await call('projects', 'POST', A, { project: song(asset(['0'.repeat(64)])) }, 410);
  const many = Array.from({ length: 33 }, (_, i) => asset(Array.from({ length: 64 }, (_, j) => sha(i + '/' + j)), 'umany' + i));
  await call('projects', 'POST', A, { project: song(...many) }, 400);
  console.log('PASS audio rights: session, owner, origin, type, size, unknown and foreign parts');

  // Uploaded but never saved: removed after an hour by the next upload, saved audio stays.
  now += hour + 1;
  assert.equal(await upload(B, one), hash);
  assert.deepEqual(hashes(), [...parts, hash].sort());
  // Unsaved uploads are limited as well, but an abandoned one never blocks the account:
  // the oldest parts make room, those of other accounts and of saved projects stay.
  const waiting = () => sql('SELECT hash FROM audio WHERE owner=3 ORDER BY stored').map(r => r.hash);
  pretend(3, 'c'.repeat(64), 100 * MiB);
  now++;
  pretend(3, 'd'.repeat(64), 27 * MiB);
  now++;
  const small = await upload(C, randomBytes(MiB));
  assert.deepEqual(waiting(), ['c'.repeat(64), 'd'.repeat(64), small]);
  now++;
  const next = await upload(C, randomBytes(MiB));
  assert.deepEqual(waiting(), ['d'.repeat(64), small, next]);
  assert.deepEqual(hashes().filter(h => parts.includes(h)).length, 34);
  assert.ok(hashes().includes(hash));
  now += hour + 1;

  // Equal audio of two projects is stored once and lives until the last one is gone.
  const two = randomBytes(7000), h2 = sha(two);
  for (const data of [one, two]) await upload(B, data);
  const first = await call('projects', 'POST', B, { project: song(asset([hash]), asset([h2, hash], 'uaudio2')) });
  const second = await call('projects', 'POST', B, { project: song(asset([hash])) });
  const mine = () => sql('SELECT hash FROM audio WHERE owner=2 ORDER BY hash').map(r => r.hash);
  assert.deepEqual(mine(), [hash, h2].sort());
  // Audio removed from the project goes at once; the browser uploads it again after undo.
  let head = await call('projects/' + first.id, 'PUT', B, { version: 1, project: song(asset([hash])) });
  assert.deepEqual(mine(), [hash]);
  await call('projects/' + first.id, 'PUT', B, { version: head.version, project: song(asset([h2])) }, 410);
  await upload(B, two);
  head = await call('projects/' + first.id, 'PUT', B, { version: head.version, project: song(asset([h2])) });
  assert.deepEqual(mine(), [hash, h2].sort());

  // Trash, restore, purge and the end of 30 days.
  await call('projects/' + first.id, 'DELETE', B, head);
  await call(`projects/${first.id}/audio/${h2}`, 'GET', B, undefined, 404);
  now += 2 * hour;
  await upload(C, one);
  assert.deepEqual(mine(), [hash, h2].sort(), 'audio of a project in the trash is kept');
  const [binned] = await call('library/bin', 'POST', B, {}).then(r => Object.values(r));
  assert.equal(binned.bytes, head.bytes);
  const restored = await call('library/restore', 'POST', B, { id: first.id });
  assert.ok((await send(`projects/${restored.id}/audio/${h2}`, 'GET', B)).data.equals(two));
  const twin = await call('library/copy', 'POST', B, { id: restored.id, version: restored.version });
  await call('projects/' + restored.id, 'DELETE', B, restored);
  await call('library/purge', 'POST', B, { id: restored.id });
  assert.ok((await send(`projects/${twin.id}/audio/${h2}`, 'GET', B)).data.equals(two), 'the copy keeps its audio');
  await call('projects/' + twin.id, 'DELETE', B, twin);
  now += 31 * day;
  const B2 = (await user('b2'));
  await call('library/bin', 'POST', B2, {});
  assert.deepEqual(mine(), [hash], 'the end of the trash period removes audio that nobody uses');
  console.log('PASS equal audio stored once; undo, trash, restore, copy, purge and expiry');

  // Sharing. All sessions are over after 31 days, so new accounts.
  const D = await user('d'), E = await user('e');
  const secret = randomBytes(900), h3 = await upload(D, secret);
  await upload(D, one);
  const other = await call('projects', 'POST', D, { project: song(asset([h3])) });
  const shared = await call('projects', 'POST', D, { project: song(asset([hash])) });
  await call('library/invite', 'POST', D, { id: shared.id, email: 'e@studio.invalid' });
  assert.ok((await send(`projects/${shared.id}/audio/${hash}`, 'GET', E)).data.equals(one));
  await call(`projects/${other.id}/audio/${h3}`, 'GET', E, undefined, 404);
  await call(`projects/${shared.id}/audio/${h3}`, 'GET', E, undefined, 404);
  // An editor cannot pull audio of another project of the owner into the shared one by its name.
  const pull = await call('projects/' + shared.id, 'PUT', E, { version: 1, project: song(asset([hash]), asset([h3], 'uaudio2')) }, 410);
  assert.deepEqual(pull.missing, [h3]);
  assert.equal(await upload(E, two), h2);
  const both = song(asset([hash]), asset([h2], 'uaudio2'));
  const joint = await call('projects/' + shared.id, 'PUT', E, { version: 1, project: both });
  assert.ok((await send(`projects/${shared.id}/audio/${h2}`, 'GET', D)).data.equals(two), 'the owner hears the audio of the editor');
  assert.equal('accountBytes' in joint, false, 'shared save hides owner storage');
  assert.equal('accountBytes' in (await call('projects','GET',E)).find(r=>r.id===shared.id), false);
  const taken = await call('library/copy', 'POST', E, { id: shared.id, version: joint.version });
  await call('library/revoke', 'POST', D, { id: shared.id, email: 'e@studio.invalid' });
  await call(`projects/${shared.id}/audio/${hash}`, 'GET', E, undefined, 404);
  await call('projects/' + shared.id, 'DELETE', D, joint);
  await call('library/purge', 'POST', D, { id: shared.id });
  for (const [h, data] of [[hash, one], [h2, two]])
    assert.ok((await send(`projects/${taken.id}/audio/${h}`, 'GET', E)).data.equals(data), 'the copy of the editor is independent');
  console.log('PASS shared project: editor hears and adds audio, own copy survives, no access after revoke');

  // A pre-6.4 server purged a project without knowing about audio_use.
  const orphan = await upload(D, randomBytes(301)), keep = await upload(D, one);
  const purged = await call('projects', 'POST', D, { project: song(asset([orphan, keep])) });
  const archived = await call('projects', 'POST', D, { project: song(asset([keep])) });
  for (const row of [purged, archived]) await call('projects/' + row.id, 'DELETE', D, row);
  const pending = await upload(D, randomBytes(302));
  await stop();
  {
    const db = new DatabaseSync(file);
    db.prepare('DELETE FROM bin WHERE id=?').run(purged.id);
    // The trash of such a server has no saved version.
    db.prepare('DELETE FROM bin_version WHERE project=?').run(archived.id);
    db.close();
  }
  await begin();
  assert.equal(sql('SELECT hash FROM audio_use WHERE project=?', purged.id).length, 0);
  assert.ok(!hashes().includes(orphan));
  assert.ok(hashes().includes(pending), 'an upload still waiting for its project survives');
  const restoredSound = await call('library/restore', 'POST', D, { id: archived.id });
  assert.deepEqual([restoredSound.id === archived.id, restoredSound.version], [false, 1]);
  assert.ok((await send(`projects/${restoredSound.id}/audio/${keep}`, 'GET', D)).data.equals(one));
  assert.ok((await send(`projects/${taken.id}/audio/${h2}`, 'GET', E)).data.equals(two));
  console.log('PASS restart removes only abandoned audio after a purge by an older server');

  // A database from before this step: no audio tables, audio inside the JSON.
  const F = await user('f');
  const old = { ...song({ id: 'uold01', cat: 'Власні', name: 'old.wav', n: 60, bpm: 0, audio: one.toString('base64') }) };
  const before = await call('projects', 'POST', F, { project: old });
  const deleted = await call('projects', 'POST', F, { project: { ...old, name: 'Trash' } });
  await call('projects/' + deleted.id, 'DELETE', F, deleted);
  await stop();
  {
    const db = new DatabaseSync(file);
    db.exec('DROP TABLE audio_use; DROP TABLE audio;');
    db.close();
  }
  const row = () => sql('SELECT data,version,bytes FROM projects WHERE id=?', before.id)[0];
  const original = row();
  await begin();
  assert.deepEqual((await call('projects/' + before.id, 'GET', F)).project.assets, old.assets);
  const back = await call('library/restore', 'POST', F, { id: deleted.id });
  assert.deepEqual((await call('projects/' + back.id, 'GET', F)).project.assets, old.assets);
  assert.deepEqual(row(), original, 'opening does not change an old project');
  const renamed = await call('projects/' + before.id, 'PATCH', F, { version: 1, name: 'Renamed' });
  assert.deepEqual((await call('projects/' + before.id, 'GET', F)).project.assets, old.assets);
  // The next save of the new page moves the audio out of the JSON.
  await upload(F, one);
  const { audio, ...plain } = old.assets[0];
  const moved = await call('projects/' + before.id, 'PUT', F, { version: renamed.version, project: { ...old, assets: [{ ...plain, parts: [hash] }] } });
  assert.ok(moved.bytes < original.bytes);
  assert.ok((await send(`projects/${before.id}/audio/${hash}`, 'GET', F)).data.toString('base64') === audio);
  // Parts that nobody saved do not survive a restart after their hour.
  await upload(F, two);
  await stop();
  now += hour + 1;
  await begin();
  assert.deepEqual(hashes(), [hash]);
  console.log('PASS old database: projects with embedded audio open, rename, restore and move on the next save');
} finally {
  if (app?.listening) await stop();
  rmSync(dir, { recursive: true, force: true });
}
