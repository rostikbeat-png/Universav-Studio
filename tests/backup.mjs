// Copies of the database of the server and the way back: when they are made, what they hold, what goes, what a failure changes.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { closeSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { backups, surplus } from '../server/backup.ts';
import { restore } from '../server/restore.ts';
import { studio } from '../server/main.ts';
import { project } from './project.mjs';

const dir = mkdtempSync(join(tmpdir(), 'studio-backup-')), day = 86400000, start = Date.UTC(2026, 1, 1, 18, 30);
const A = 'aaaaaaaa', B = 'bbbbbbbb';
after(() => { rmSync(dir, { recursive: true, force: true }); console.log('PASS daily copies of the database, copies before an update, clean-up, damage and restore'); });

const place = name => { const folder = resolve(dir, name); mkdirSync(folder); return { file: resolve(folder, 'studio-local.sqlite'), folder: resolve(folder, 'copies') }; };
// A studio without its page, `now` and the version of the program can be changed between two calls.
function keeper({ file, folder }) {
  const lines = [], state = { now: start, build: A, lines, names: () => { try { return readdirSync(folder).sort(); } catch { return []; } } };
  let make, build;
  state.due = async () => {
    // Another version always comes with a new start of the server.
    if (build !== state.build) make = backups({ file, folder, build: build = state.build, clock: () => state.now, log: line => lines.push(line) });
    await make();
    return state.names();
  };
  return state;
}
// Preparing the data does not have to wait for the disk. The copies themselves do wait.
function quick(file) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA synchronous=OFF');
  return db;
}
function small(file, rows = 0) {
  const db = quick(file);
  db.exec(`PRAGMA journal_mode=WAL; CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT); CREATE TABLE sessions(hash TEXT);
    CREATE TABLE projects(id TEXT PRIMARY KEY,data TEXT); CREATE INDEX by_data ON projects(data);`);
  db.exec('BEGIN');
  for (let i = 0; i < rows; i++) db.prepare('INSERT INTO projects VALUES(?,?)').run('p' + i, String(i).padStart(4, '0').repeat(500));
  db.exec('COMMIT');
  return db;
}
let turn = 0;
const work = file => { const db = quick(file); db.prepare('INSERT INTO projects VALUES(?,?)').run('later' + turn++, ''); db.close(); };
const read = (file, sql) => { const db = new DatabaseSync(file, { readOnly: true }); try { return db.prepare(sql).all(); } finally { db.close(); } };
const refused = (fn, words) => assert.throws(fn, e => words.test(e.message) || assert.fail(e.message));

async function open(t, file) {
  const app = studio({ file, standalone: '<html ></html>', log() {} });
  // A failed test must not keep the server and the process open.
  t.after(() => { app.close(); app.closeAllConnections(); });
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');
  const origin = `http://127.0.0.1:${app.address().port}`;
  return {
    async call(path, method = 'GET', cookie = '', data, expected = 200) {
      const res = await fetch(origin + '/api/' + path, { method, headers: { origin, cookie, 'content-type': data instanceof Uint8Array ? 'application/octet-stream' : 'application/json' },
        body: data instanceof Uint8Array ? data : data && JSON.stringify(data) });
      const bytes = Buffer.from(await res.arrayBuffer());
      assert.equal(res.status, expected, `${method} ${path}: ${res.status} ${bytes.subarray(0, 200)}`);
      return res.headers.get('content-type') === 'application/octet-stream' ? bytes
        : Object.assign(JSON.parse(bytes), { cookie: res.headers.get('set-cookie')?.split(';')[0] });
    },
    async close() { app.close(); app.closeAllConnections(); await once(app, 'close'); },
  };
}

test('a copy of a running studio holds everything and opens on another computer', async t => {
  const here = place('running'), there = place('other-computer'), keep = keeper(here);
  const login = { email: 'a@studio.invalid', password: randomBytes(20).toString('hex') };
  let app = await open(t, here.file);
  const { cookie } = await app.call('register', 'POST', '', { name: 'a', ...login }), take = randomBytes(100000);
  const { hash } = await app.call('audio', 'POST', cookie, take);
  const song = { ...project, assets: [{ id: 'uaudio1', cat: 'Власні', name: 'take.wav', n: 60, bpm: 0, parts: [hash] }] };
  const { id } = await app.call('projects', 'POST', cookie, { project: song }), gone = await app.call('projects', 'POST', cookie, { project });
  for (const x of ['f', '8', '0']) await app.call(`projects/${id}/chat`, 'POST', cookie, { message: { id: x.repeat(8) + crypto.randomUUID().slice(8), role: 'user', text: 'Wish ' + x } });
  const said = (await app.call(`projects/${id}/chat`, 'GET', cookie)).messages;
  assert.deepEqual(said.map(x => x.text), ['Wish f', 'Wish 8', 'Wish 0']);
  await app.call('projects/' + gone.id, 'DELETE', cookie, { version: gone.version });
  assert.ok(existsSync(here.file + '-wal'), 'the newest data is not in the main file yet');

  const [name] = await keep.due();
  assert.match(name, /^studio-2026-02-01-1830-aaaaaaaa\.sqlite$/);
  assert.match(keep.lines.join(), /^2026-02-01T18:30:00\.000Z Backup made: studio-2026-02-01-1830-aaaaaaaa\.sqlite, 0\.\d MB$/);
  assert.deepEqual(keep.names(), [name], 'no parts and no files of SQLite beside the copy');
  assert.deepEqual(readdirSync(dirname(here.file)).filter(x => x.includes('making')), []);
  await app.call('projects/' + id, 'GET', cookie);
  refused(() => restore({ ...here, name }), /studio is running/);
  assert.ok(!readdirSync(dirname(here.file)).some(x => x.includes('restor')), 'a refused restore changes nothing');
  await app.close();

  assert.deepEqual(restore({ file: there.file, folder: here.folder, name }), { found: '1 accounts, 1 projects', aside: '' });
  app = await open(t, there.file);
  await app.call('me', 'GET', cookie, undefined, 401);
  const again = (await app.call('login', 'POST', '', login)).cookie;
  assert.deepEqual((await app.call('projects/' + id, 'GET', again)).project.assets, song.assets);
  assert.deepEqual(await app.call(`projects/${id}/audio/${hash}`, 'GET', again), take);
  assert.deepEqual((await app.call(`projects/${id}/chat`, 'GET', again)).messages, said, 'the order of the chat stays');
  assert.deepEqual((await app.call('library/bin', 'POST', again, {})).map(x => x.id), [gone.id], 'the trash too');
  await app.close();

  // The same studio, started and only looked at on another day.
  const later = keeper({ file: there.file, folder: there.folder });
  assert.equal((await later.due()).length, 1);
  later.now += day;
  app = await open(t, there.file);
  await app.close();
  assert.equal((await later.due()).length, 1, 'a start changes nothing, so there is nothing to copy');
  assert.equal(later.lines.length, 1);
});

test('one copy a day and one before another version, never two for a plain restart', async () => {
  const here = place('days'), keep = keeper(here);
  assert.deepEqual(await keep.due(), [], 'the first start has nothing to copy');
  small(here.file, 1).close();
  assert.equal((await keep.due()).length, 1, 'the next check of the same server makes the first copy');
  keep.now += 3600000;
  work(here.file);
  assert.equal((await keep.due()).length, 1);
  assert.equal((await Object.assign(keeper(here), { now: keep.now }).due()).length, 1, 'a restart of the same version');
  Object.assign(keep, { build: B, now: keep.now + 60000 });
  assert.equal((await keep.due()).at(-1), 'studio-2026-02-01-1931-bbbbbbbb.sqlite');
  work(here.file);
  assert.equal((await Object.assign(keeper(here), { now: keep.now + 60000, build: B }).due()).length, 2, 'a version that keeps failing at the start');
  keep.build = A;
  keep.now += 120000;
  assert.equal((await keep.due()).length, 3, 'back to the older version');
  work(here.file);
  keep.now += day;
  assert.equal((await keep.due()).length, 4);
  assert.equal(keep.lines.length, 4);
  // A wrong clock: a copy from the future must not stop the copies of today.
  copyFileSync(resolve(here.folder, keep.names()[0]), resolve(here.folder, 'studio-2036-01-01-0000-cccccccc.sqlite'));
  keep.now += day;
  work(here.file);
  assert.equal((await keep.due()).length, 6);
});

test('a studio that nobody uses and a lost database do not push out the good copies', async () => {
  const here = place('idle'), keep = keeper(here), next = async () => { keep.now += day; return keep.due(); };
  small(here.file, 5).close();
  const [made] = await keep.due();
  for (let i = 1; i <= 6; i++) copyFileSync(resolve(here.folder, made), resolve(here.folder, `studio-2026-01-2${i}-0800-${A}.sqlite`));
  const good = keep.names();
  for (let i = 0; i < 2; i++) assert.deepEqual(await next(), good);
  keep.build = B;
  assert.deepEqual(await next(), good, 'an update without a change since the last copy');

  rmSync(here.file);
  assert.deepEqual(await next(), good);
  assert.match(keep.lines.at(-1), /Backup problem: there is no database, but there are copies of one\. See docs\/BACKUP\.md$/);
  small(here.file).close();
  for (let i = 0; i < 2; i++) await next();
  assert.deepEqual(keep.names().slice(0, -1), good.slice(1), 'the empty studio takes one place, not seven');
  assert.equal(restore({ ...here, name: good.at(-1) }).found, '0 accounts, 5 projects');
});

test('the first copy of the last 7 days and the last 3 of the others stay, foreign files too', async () => {
  const copy = (d, time, build = A) => ({ name: `studio-2026-03-${String(d).padStart(2, '0')}-${time}-${build}.sqlite`, day: `2026-03-${String(d).padStart(2, '0')}`, build });
  const all = [];
  for (let d = 1; d <= 10; d++) all.push(copy(d, '0800'), copy(d, '1200', B));
  const left = list => list.filter(x => !surplus(list).includes(x)).map(x => x.name.slice(15, 22));
  assert.deepEqual(left(all), ['04-0800', '05-0800', '06-0800', '07-0800', '08-0800', '08-1200', '09-0800', '09-1200', '10-0800', '10-1200']);
  // Studio opened now and then: the age does not matter, seven days with a copy do.
  assert.deepEqual(left([copy(1, '0800'), copy(9, '0800'), copy(20, '0800')]), ['01-0800', '09-0800', '20-0800']);
  assert.deepEqual(left([1, 2, 3, 4, 5].map(m => copy(1, '080' + m))), ['01-0801', '01-0803', '01-0804', '01-0805']);
  assert.deepEqual(surplus([]), []);

  const here = place('clean-up'), keep = keeper(here), mine = ['notes.txt', 'keep-studio-2026-01-01-0800-aaaaaaaa.sqlite', 'studio-local.sqlite', 'studio-2020-01-01.sqlite'];
  small(here.file, 1).close();
  mkdirSync(resolve(here.folder, 'studio-2020-01-01-0000-aaaaaaaa.sqlite'), { recursive: true });
  for (const x of mine) writeFileSync(resolve(here.folder, x), 'mine');
  for (const x of all) writeFileSync(resolve(here.folder, x.name), '');
  writeFileSync(resolve(here.folder, all[0].name + '.part'), 'left by a stopped server');
  writeFileSync(here.file + '.making-backup', 'left by a stopped server');
  keep.now = Date.UTC(2026, 2, 11, 8);
  const names = await keep.due();
  assert.deepEqual(names.filter(x => /^studio-2026-03/.test(x)).map(x => x.slice(15, 22)),
    ['05-0800', '06-0800', '07-0800', '08-0800', '08-1200', '09-0800', '09-1200', '10-0800', '10-1200', '11-0800']);
  assert.deepEqual(names.filter(x => !/^studio-2026-03/.test(x)), [...mine, 'studio-2020-01-01-0000-aaaaaaaa.sqlite'].sort());
  assert.ok(!existsSync(here.file + '.making-backup'));
});

// Writes over one page of a closed database.
function spoil(file, page, size, bytes) {
  const f = openSync(file, 'r+');
  writeSync(f, bytes, 0, bytes.length, (page - 1) * size);
  closeSync(f);
}
test('a damaged database: nothing older goes, what can be read is still copied, a copy brings it back', async () => {
  const here = place('damage'), keep = keeper(here), db = small(here.file, 400);
  const size = db.prepare('PRAGMA page_size').get().page_size, root = name => db.prepare('SELECT rootpage AS n FROM sqlite_schema WHERE name=?').get(name).n;
  const index = root('by_data'), table = root('projects');
  db.close();
  const [good] = await keep.due();
  for (let i = 1; i <= 8; i++) copyFileSync(resolve(here.folder, good), resolve(here.folder, `studio-2026-01-0${i}-0000-${A}.sqlite`));

  // An empty leaf in the place of an index: the rows are fine, the index knows none of them.
  const empty = Buffer.alloc(size);
  empty[0] = 10;
  empty.writeUInt16BE(size, 5);
  work(here.file);
  spoil(here.file, index, size, empty);
  keep.now += day;
  let names = await keep.due();
  assert.equal(names.length, 10, 'nine older copies and a new one');
  assert.equal(read(resolve(here.folder, names.at(-1)), 'SELECT count(*) n FROM projects')[0].n, 401);
  assert.equal(read(resolve(here.folder, names.at(-1)), 'PRAGMA integrity_check')[0].integrity_check, 'ok');
  assert.deepEqual(keep.lines.slice(-2).map(x => x.slice(25)), [keep.lines.at(-2).slice(25), 'Backup problem: the database is damaged. See docs/BACKUP.md']);
  assert.match(keep.lines.at(-2), /Backup made/);

  spoil(here.file, table, size, Buffer.alloc(size, 255));
  keep.now += day;
  assert.deepEqual(await keep.due(), names, 'no new copy, no part of one, nothing removed');
  await keep.due();
  assert.equal(keep.lines.filter(x => x.includes('damaged')).length, 2, 'the same words once a day');

  const broken = readFileSync(here.file), { found, aside } = restore({ ...here, name: good });
  assert.equal(found, '0 accounts, 400 projects');
  assert.deepEqual(readFileSync(aside), broken, 'the damaged file stays for a rescue');
  assert.equal(read(here.file, 'PRAGMA integrity_check')[0].integrity_check, 'ok');
  work(here.file);
  names = await keep.due();
  assert.equal(names.at(-1), `studio-2026-02-03-1830-${A}.sqlite`, 'the copies go on');
});

test('a folder that cannot be used is reported and never stops the studio', async () => {
  const here = place('no-folder'), keep = keeper(here);
  small(here.file, 1).close();
  writeFileSync(here.folder, 'a file where the folder should be');
  await keep.due();
  await keep.due();
  assert.equal(keep.lines.length, 1);
  assert.match(keep.lines[0], /^2026-02-01T18:30:00\.000Z Backup problem: (?:no right to write to the folder for copies|Error E[A-Z]+ at .*backup\.[jt]s:\d+:\d+.*)\. See docs\/BACKUP\.md$/);
  keep.now += day;
  await keep.due();
  assert.equal(keep.lines.length, 2);
  rmSync(here.folder);
  assert.equal((await keep.due()).length, 1);
});

test('restore refuses what is not a good copy and leaves the database as it was', async () => {
  const here = place('refusals'), keep = keeper(here);
  small(here.file, 3).close();
  const [name] = await keep.due(), was = readFileSync(here.file), copy = x => resolve(here.folder, x);
  copyFileSync(copy(name), copy('spoiled.sqlite'));
  const [{ n }] = read(copy(name), "SELECT rootpage AS n FROM sqlite_schema WHERE name='projects'"), [{ page_size: size }] = read(copy(name), 'PRAGMA page_size');
  spoil(copy('spoiled.sqlite'), n, size, Buffer.alloc(size, 255));
  writeFileSync(copy('text.sqlite'), 'x'.repeat(5000));
  const other = quick(copy('other.sqlite'));
  other.exec('CREATE TABLE users(id)');
  other.close();
  for (const [bad, words] of [['../studio-local.sqlite', /no copy/], ['missing.sqlite', /no copy/], ['', /no copy/], ['spoiled.sqlite', /damaged/],
    ['text.sqlite', /damaged/], ['other.sqlite', /not a database of the studio/]]) refused(() => restore({ ...here, name: bad }), words);
  assert.deepEqual(readFileSync(here.file), was);
  assert.ok(!readdirSync(dirname(here.file)).some(x => x.includes('restor')));

  // The old -wal file must not get into the restored database.
  const db = quick(here.file);
  db.exec("PRAGMA journal_mode=WAL; INSERT INTO projects VALUES('later','')");
  for (const end of ['', '-wal']) copyFileSync(here.file + end, resolve(dir, 'hot' + end));
  db.close();
  for (const end of ['', '-wal']) copyFileSync(resolve(dir, 'hot' + end), here.file + end);
  const { aside } = restore({ ...here, name });
  assert.equal(read(here.file, 'SELECT count(*) n FROM projects')[0].n, 3);
  assert.equal(read(aside, 'SELECT count(*) n FROM projects')[0].n, 4, 'the newer data is kept beside it');

  // Somebody removed the broken database by hand and forgot the -wal beside it.
  const ruin = place('ruin'), live = small(ruin.file, 3);
  live.exec("INSERT INTO users(name) VALUES('BEFORE.')");
  live.close();
  const [first] = await keeper(ruin).due(), edited = quick(ruin.file);
  edited.exec("PRAGMA journal_mode=WAL; UPDATE users SET name='CHANGED'");
  copyFileSync(ruin.file + '-wal', resolve(dir, 'forgotten'));
  edited.close();
  rmSync(ruin.file);
  copyFileSync(resolve(dir, 'forgotten'), ruin.file + '-wal');
  // A command that was stopped leaves the journal of its unfinished work.
  const half = small(resolve(dir, 'half.sqlite'), 50);
  half.exec("PRAGMA journal_mode=DELETE; PRAGMA cache_size=1; BEGIN; UPDATE projects SET data=data||'x'");
  copyFileSync(resolve(dir, 'half.sqlite-journal'), ruin.file + '.restoring-journal');
  half.exec('ROLLBACK');
  half.close();
  const kept = restore({ ...ruin, name: first }).aside;
  assert.ok(existsSync(kept + '-wal') && !existsSync(ruin.file + '-wal'));
  assert.equal(read(ruin.file, 'SELECT name FROM users')[0].name, 'BEFORE.');
  assert.equal(read(ruin.file, 'PRAGMA integrity_check')[0].integrity_check, 'ok');
});

test('the program itself makes the copy before it changes the tables and another one the next day, and the command restores it', async t => {
  const here = place('program'), env = { ...process.env, STUDIO_DB_PATH: here.file, STUDIO_BACKUP_DIR: here.folder, STUDIO_HOST: '127.' + [...randomBytes(3)].map(x => x % 254 + 1).join('.') };
  // Node runs the sources, and the compiled files in test:server.
  const program = name => ['ts', 'js'].map(x => fileURLToPath(new URL(`../server/${name}.${x}`, import.meta.url))).find(x => existsSync(x));
  // A database of an older version, which has one table less.
  await (await open(t, here.file)).close();
  const old = quick(here.file);
  old.exec("DROP TABLE producer_chat; INSERT INTO projects(id,name) VALUES('a','a'),('b','b')");
  old.close();
  // An hour of its timer takes 0.2 s here, and after a second the next day begins.
  const fast = `const every=setInterval,real=Date.now,begun=real();globalThis.setInterval=(f,ms,...rest)=>every(f,ms===3600000?200:ms,...rest);
    Date.now=()=>real()+(real()-begun>1000?${day}:0);`;
  // An address of its own keeps the test away from a studio and from other tests. A system without it can only show the first copy.
  const server = spawn(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(fast), program('main')], { env, stdio: ['ignore', 'pipe', 'pipe'] }), ended = once(server, 'close');
  let out = '';
  const made = () => out.match(/Backup made: studio-\d{4}-\d{2}-\d{2}-\d{4}-[0-9a-f]{8}\.sqlite, 0\.\d MB/g) ?? [];
  await new Promise(done => {
    for (const stream of [server.stdout, server.stderr]) stream.on('data', x => { out += x; if (made().length === 2) done(); });
    server.once('close', done);
    setTimeout(done, 20000).unref();
  });
  server.kill();
  await ended;
  const noAddress = out.includes('EADDRNOTAVAIL');
  assert.ok(noAddress || out.includes('Ctrl+C to stop'), out);
  assert.equal(made().length, noAddress ? 1 : 2, out);
  const tables = file => read(file, "SELECT name FROM sqlite_schema WHERE type='table' ORDER BY name").map(x => x.name), [name, tomorrow] = readdirSync(here.folder);
  assert.ok(!tables(resolve(here.folder, name)).includes('producer_chat'), 'the first copy is older than the new table');
  if (!noAddress) {
    assert.ok(tables(resolve(here.folder, tomorrow)).includes('producer_chat'));
    assert.equal(Date.parse(tomorrow.slice(7, 17)) - Date.parse(name.slice(7, 17)), day);
  }

  const command = async (...args) => {
    const run = spawn(process.execPath, [program('restore'), ...args], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let text = '';
    for (const stream of [run.stdout, run.stderr]) stream.on('data', x => { text += x; });
    const [code] = await once(run, 'close');
    return { code, text };
  };
  mkdirSync(resolve(here.folder, 'folder.sqlite'));
  writeFileSync(resolve(here.folder, 'text.sqlite'), 'x'.repeat(5000));
  const shown = await command();
  assert.ok(shown.code === 0 && shown.text.includes(name) && shown.text.includes('0 accounts, 2 projects'), shown.text);
  assert.equal(shown.text.match(/^ {2}(?:folder|text)\.sqlite .* cannot be read$/gm)?.length, 2, shown.text);
  const wrong = await command('missing.sqlite');
  assert.ok(wrong.code === 1 && /no copy with the name missing\.sqlite/.test(wrong.text), wrong.text);
  const right = await command(name);
  assert.ok(right.code === 0 && /Restored: 0 accounts, 2 projects/.test(right.text) && right.text.includes('.before-restore-'), right.text);
  assert.ok(!tables(here.file).includes('producer_chat'));
});
