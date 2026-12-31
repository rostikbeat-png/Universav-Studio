// Copies of the whole database: one a day and one before another version of the program touches the data, if something has
// changed since the last one.
// A thread of its own makes them, so the studio answers meanwhile. The way back is restore.ts, see docs/BACKUP.md.
import { createHash } from 'node:crypto';
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, renameSync, rmSync, statSync, statfsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { dataRoot } from './data-root.mjs';
import { describeFailure } from './failures.ts';

const keepDays = 7, keepOthers = 3;
// The time is UTC. The end is the version of the program that used the data next. Only files with such a name are ever removed.
const pattern = /^studio-(\d{4}-\d{2}-\d{2})-\d{4}-([0-9a-f]{8})\.sqlite$/;
const damaged = 'the database is damaged', noSpace = 'not enough free space';

export type Copy = {name:string; day:string; build:string};
type Job = {file:string; folder:string; build:string; now:number};
type Result = {done:boolean; made?:string; bytes?:number; problem?:string};
// Something the owner of the server can act on, in fixed words.
export class Refusal extends Error {}
export const sqliteCode = (e: unknown) => ((e as {errcode?:number} | undefined)?.errcode ?? 0) & 255;
const isDamage = (e: unknown) => [11,26].includes(sqliteCode(e));
function reason(e: unknown) {
  const code = (e as {code?:string} | undefined)?.code ?? '';
  return e instanceof Refusal ? e.message : isDamage(e) ? damaged : code === 'ENOSPC' || sqliteCode(e) === 13 ? noSpace :
    ['EACCES','EPERM','EROFS'].includes(code) ? 'no right to write to the folder for copies' : describeFailure(e);
}

// Where the database of this server is and where its copies go. Two servers must not share the folder.
export function dataPlaces(env: NodeJS.ProcessEnv = process.env) {
  const file = env.STUDIO_DB_PATH || fileURLToPath(new URL('studio-local.sqlite',dataRoot));
  return {file,folder:env.STUDIO_BACKUP_DIR || join(dirname(file),'backups')};
}
// Another code means another program: the server, the shared core or the page has changed.
export function programCode() {
  const root = fileURLToPath(new URL('../',import.meta.url)), hash = createHash('sha256');
  for (const folder of ['dist','server','src','src/core']) {
    const names = readdirSync(join(root,folder),{withFileTypes:true}).filter(x => x.isFile()).map(x => x.name).sort();
    for (const name of names) hash.update(name).update(readFileSync(join(root,folder,name)));
  }
  return hash.digest('hex').slice(0,8);
}

export function intact(db: DatabaseSync) {
  try { return (db.prepare('PRAGMA integrity_check(1)').get() as {integrity_check:string}).integrity_check === 'ok'; }
  catch (e) { if (isDamage(e)) return false; throw e; }
}
function readParts(path: string,each?: (part: Buffer) => void) {
  const hash = createHash('sha256'), space = Buffer.allocUnsafe(1048576), f = openSync(path,'r');
  try {
    for (let n; (n = readSync(f,space));) {
      const part = space.subarray(0,n);
      hash.update(part);
      each?.(part);
    }
  } finally { closeSync(f); }
  return hash.digest('hex');
}
// SQLite itself is ten times slower in a folder of Windows mounted in Docker, and a network disk can break its locks.
// So only a finished file goes there, and what arrived is read again.
export function transfer(from: string,to: string) {
  const out = openSync(to,'wx',0o600);
  let sent: string;
  try {
    sent = readParts(from,part => writeFileSync(out,part));
    fsyncSync(out);
  } finally { closeSync(out); }
  if (readParts(to) !== sent) throw new Refusal('the file on the disk differs from the copy');
}
// The same data always gives the same bytes.
function same(a: string,b: string) {
  try { return statSync(a).size === statSync(b).size && readParts(a) === readParts(b); }
  catch { return false; }
}
// Some network disks do not say how much is free.
function room(folder: string) {
  const {blocks,bavail,bsize} = statfsSync(folder);
  return blocks ? bavail*bsize : Infinity;
}
function makeCopy(file: string,target: string,last?: string) {
  const near = file+'.making-backup', part = target+'.part', temporary = [near,near+'-journal',part];
  const bytes = [file,file+'-wal'].reduce((sum,x) => sum+(existsSync(x) ? statSync(x).size : 0),0);
  // The studio must be able to save while a copy is made and after it.
  for (const folder of [dirname(file),dirname(target)]) if (room(folder) < 3*bytes) throw new Refusal(noSpace);
  try {
    for (const x of temporary) rmSync(x,{force:true});
    closeSync(openSync(near,'wx',0o600));
    const db = new DatabaseSync(file,{readOnly:true,timeout:5000});
    let whole: boolean;
    try {
      whole = intact(db);
      // Unlike the database itself, such a copy holds no remains of what was deleted.
      db.prepare('VACUUM INTO ?').run(near);
    } finally { db.close(); }
    const copy = new DatabaseSync(near);
    try {
      // VACUUM takes a broken index over as it is. The rows are what matters, an index can be built from them.
      if (!whole) copy.exec('REINDEX');
      if (!intact(copy)) throw new Refusal(whole ? 'the new copy did not pass the check' : damaged);
    } finally { copy.close(); }
    // A studio that nobody uses must not push out the good copies with seven equal ones.
    if (last && same(last,near)) return {whole,made:false};
    transfer(near,part);
    renameSync(part,target);
    return {whole,made:true};
  } finally { for (const x of temporary) rmSync(x,{force:true}); }
}

function copiesIn(folder: string): Copy[] {
  return readdirSync(folder,{withFileTypes:true}).filter(x => x.isFile()).flatMap(x => {
    const m = pattern.exec(x.name);
    return m ? [{name:m[0],day:m[1],build:m[2]}] : [];
  }).sort((a,b) => a.name < b.name ? -1 : 1);
}
// What may go, for copies in the order of time. The first copy of a day stays for the last 7 days that have one.
// The others were made before an update. Of those the last 3 stay, but none that is older than these days.
export function surplus(copies: Copy[]) {
  const first = copies.filter((x,i) => x.day !== copies[i-1]?.day).slice(-keepDays);
  const others = copies.filter(x => !first.includes(x) && x.day >= first[0].day).slice(-keepOthers);
  return copies.filter(x => !first.includes(x) && !others.includes(x));
}
function work({file,folder,build,now}: Job): Result {
  if (!existsSync(file)) {
    const lost = existsSync(folder) && copiesIn(folder).length;
    return {done:false,problem:lost ? 'there is no database, but there are copies of one' : undefined};
  }
  mkdirSync(folder,{recursive:true,mode:0o700});
  // A server that was stopped in the middle of a copy leaves a part of it.
  for (const x of readdirSync(folder)) if (x.endsWith('.part') && pattern.test(x.slice(0,-5))) rmSync(join(folder,x),{force:true});
  const time = new Date(now).toISOString(), day = time.slice(0,10), last = copiesIn(folder).filter(x => x.day <= day).at(-1);
  if (last?.day === day && last.build === build) return {done:true};
  const name = `studio-${day}-${time.slice(11,16).replace(':','')}-${build}.sqlite`;
  const {whole,made} = makeCopy(file,join(folder,name),last && join(folder,last.name));
  const result = {done:true,...(made ? {made:name,bytes:statSync(join(folder,name)).size} : {})};
  // The copy of a damaged database can lack some of the data, so every older one stays.
  if (!whole) return {...result,problem:damaged};
  try { for (const x of surplus(copiesIn(folder))) rmSync(join(folder,x.name)); }
  catch (e) { return {...result,problem:'an old copy cannot be removed: '+describeFailure(e)}; }
  return result;
}
if (!isMainThread && workerData?.studioBackup) {
  let result: Result;
  try { result = work(workerData.studioBackup); }
  catch (e) { result = {done:false,problem:reason(e)}; }
  parentPort!.postMessage(result);
}
function inThread(job: Job) {
  return new Promise<Result>(answer => {
    const thread = new Worker(new URL(import.meta.url),{workerData:{studioBackup:job}});
    thread.once('message',answer);
    thread.once('error',e => answer({done:false,problem:describeFailure(e)}));
    // Only the first answer counts, so this one is for a thread that ended without any.
    thread.once('exit',() => answer({done:false,problem:'the copy was interrupted'}));
  });
}

type Options = {file:string; folder:string; build:string; clock?:() => number; log?:(line: string) => void};
// Returns a function that makes a copy if one is due. Call it before the database is opened and then every hour.
// It never fails: without a copy the studio still has to work.
export function backups({file,folder,build,clock = Date.now,log = console.error}: Options) {
  let ready = '', said = '', running: Promise<void> | undefined;
  async function run() {
    const now = clock(), time = new Date(now).toISOString(), day = time.slice(0,10);
    if (ready === day) return;
    const {done,made,bytes = 0,problem} = await inThread({file,folder,build,now})
      .catch((e): Result => ({done:false,problem:describeFailure(e)}));
    if (done) ready = day;
    if (made) log(`${time} Backup made: ${made}, ${(bytes/1048576).toFixed(1)} MB`);
    // The next attempt is an hour later, the same words once a day are enough.
    if (problem && said !== day+problem) log(`${time} Backup problem: ${problem}. See docs/BACKUP.md`);
    if (problem) said = day+problem;
  }
  return () => running ??= run().finally(() => { running = undefined; });
}
