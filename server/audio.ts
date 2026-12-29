import {createHash} from 'node:crypto';
import {check, capacity} from './projects.ts';
import type {DatabaseSync} from 'node:sqlite';

// Audio lives beside the project JSON in parts of at most 3 MiB (a multiple of 3 bytes,
// so that the browser can join the parts as base64). A part belongs to one account and
// is named by its SHA-256, so equal audio of one account is stored once.
export const partBytes = 3 * 1024 * 1024;
export const partName = /^[0-9a-f]{64}$/;
// The browser sends the parts first and saves the project after that. Parts that no
// project has taken wait for an hour.
const waiting = 3600000, waitingParts = 2048;
type Owner = number | string;
type Part = {owner: number; hash: string};
const unused = 'NOT EXISTS (SELECT 1 FROM audio_use u WHERE u.owner=audio.owner AND u.hash=audio.hash)';

function sweep(db: DatabaseSync, now: number) {
  db.prepare(`DELETE FROM audio WHERE stored<=? AND ${unused}`).run(now-waiting);
}
export function audioSchema(db: DatabaseSync, now: number) {
  db.exec(`CREATE TABLE IF NOT EXISTS audio(owner INTEGER NOT NULL REFERENCES users(id),hash TEXT NOT NULL,
      bytes INTEGER NOT NULL,stored INTEGER NOT NULL,data BLOB NOT NULL,PRIMARY KEY(owner,hash));
    CREATE TABLE IF NOT EXISTS audio_use(owner INTEGER NOT NULL,hash TEXT NOT NULL,project TEXT NOT NULL,
      PRIMARY KEY(project,hash),FOREIGN KEY(owner,hash) REFERENCES audio(owner,hash));
    CREATE INDEX IF NOT EXISTS by_audio_use ON audio_use(owner,hash);`);
  // A server from before separate audio storage may have emptied the trash.
  db.exec('BEGIN IMMEDIATE');
  try {
    releaseParts(db);
    sweep(db,now);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
function drop(db: DatabaseSync, parts: Part[]) {
  const remove = db.prepare(`DELETE FROM audio WHERE owner=? AND hash=? AND ${unused}`);
  for (const {owner,hash} of parts) remove.run(owner,hash);
}

export function storePart(db: DatabaseSync, owner: number, data: Uint8Array, now: number) {
  check(data.length);
  sweep(db,now);
  const hash = createHash('sha256').update(data).digest('hex');
  // An abandoned upload never blocks the account: the oldest waiting parts make room.
  const queue = db.prepare(`SELECT owner,hash,bytes FROM audio WHERE owner=? AND hash<>? AND ${unused}
    ORDER BY stored DESC,rowid DESC`).all(owner,hash) as (Part & {bytes: number})[];
  let room = capacity - data.length;
  drop(db,queue.filter((part,i) => (room -= part.bytes) < 0 || i >= waitingParts-1));
  db.prepare(`INSERT INTO audio(owner,hash,bytes,stored,data) VALUES(?,?,?,?,?)
    ON CONFLICT(owner,hash) DO UPDATE SET stored=excluded.stored`).run(owner,hash,data.length,now,data);
  return {hash};
}
// Only audio of a project that the caller may open: the caller checks accessible() first.
export function readPart(db: DatabaseSync, owner: number, project: string, hash: string) {
  const row = db.prepare(`SELECT data FROM audio WHERE owner=? AND hash=? AND EXISTS
    (SELECT 1 FROM audio_use u WHERE u.owner=audio.owner AND u.hash=audio.hash AND u.project=?)`).get(owner,hash,project);
  check(row,404,'Аудіо проєкту недоступне');
  return row.data as Uint8Array;
}
// `source` is a second account whose audio may be used: the editor who saves a shared
// project, or the owner of a shared project that an editor copies.
export function measureParts(db: DatabaseSync, owner: Owner, source: Owner, project: string, hashes: Set<string>) {
  const find = db.prepare('SELECT bytes FROM audio WHERE owner=? AND hash=?');
  const used = db.prepare('SELECT 1 FROM audio_use WHERE project=? AND hash=?');
  const missing = [];
  let total = 0;
  for (const hash of hashes) {
    let row = find.get(source,hash);
    // An editor may name audio of the owner only if this project has it already.
    if (!row && source !== owner && used.get(project,hash)) row = find.get(owner,hash);
    if (row) total += row.bytes as number;
    else missing.push(hash);
  }
  // The browser sends the named parts again, see drain() in src/account.js.
  if (missing.length) throw Object.assign(new Error('Аудіо проєкту треба надіслати ще раз'),{status:410,missing});
  return total;
}
export function useParts(db: DatabaseSync, owner: Owner, source: Owner, project: string, hashes: Set<string>, now: number) {
  const own = db.prepare('SELECT 1 FROM audio WHERE owner=? AND hash=?');
  const copy = db.prepare(`INSERT INTO audio(owner,hash,bytes,stored,data)
    SELECT ?,hash,bytes,?,data FROM audio WHERE owner=? AND hash=?`);
  const add = db.prepare('INSERT OR IGNORE INTO audio_use(owner,hash,project) VALUES(?,?,?)');
  const old = db.prepare('SELECT owner,hash FROM audio_use WHERE project=?').all(project) as Part[];
  for (const hash of hashes) {
    if (!own.get(owner,hash)) copy.run(owner,now,source,hash);
    add.run(owner,hash,project);
  }
  const gone = old.filter(part => !hashes.has(part.hash));
  const forget = db.prepare('DELETE FROM audio_use WHERE project=? AND hash=?');
  for (const {hash} of gone) forget.run(project,hash);
  drop(db,gone);
}
// Call after rows were removed from the trash.
export function releaseParts(db: DatabaseSync) {
  drop(db,db.prepare(`DELETE FROM audio_use WHERE project NOT IN (SELECT id FROM projects)
    AND project NOT IN (SELECT id FROM bin) RETURNING owner,hash`).all() as Part[]);
}
