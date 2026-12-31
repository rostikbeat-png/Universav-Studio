// Puts a copy made by backup.ts in the place of the database. The studio must be stopped. See docs/BACKUP.md.
//   node server/restore.ts          shows the copies
//   node server/restore.ts <name>   restores one, the database that was there stays beside it under another name
import { existsSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Refusal, dataPlaces, intact, sqliteCode, transfer } from './backup.ts';
import { describeFailure } from './failures.ts';

function contents(db: DatabaseSync) {
  const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name IN ('users','sessions','projects')").all();
  if (tables.length !== 3) throw new Refusal('This file is not a database of the studio.');
  const {accounts,projects} = db.prepare('SELECT (SELECT count(*) FROM users) AS accounts,(SELECT count(*) FROM projects) AS projects').get()!;
  return `${accounts} accounts, ${projects} projects`;
}
function about(path: string) {
  try {
    const db = new DatabaseSync(path,{readOnly:true});
    try { return contents(db); } finally { db.close(); }
  } catch { return 'cannot be read'; }
}
// Every open connection holds a lock on the database. If nobody else has one, an exclusive lock is possible.
function mustBeStopped(file: string) {
  if (!existsSync(file)) return;
  const db = new DatabaseSync(file,{timeout:1000});
  try { db.exec('PRAGMA locking_mode=EXCLUSIVE; BEGIN EXCLUSIVE; ROLLBACK'); }
  catch (e) {
    if ([5,6].includes(sqliteCode(e))) throw new Refusal('The studio is running. Stop it first, then repeat the command.');
    // Any other error means damage, and that is the reason to restore.
  } finally { db.close(); }
}
export function restore({file,folder,name,now = Date.now()}: {file:string; folder:string; name:string; now?:number}) {
  if (basename(name) !== name || !name.endsWith('.sqlite') || !existsSync(join(folder,name))) throw new Refusal(`There is no copy with the name ${name}`);
  mustBeStopped(file);
  const near = file+'.restoring', temporary = [near,near+'-journal'], aside = `${file}.before-restore-${new Date(now).toISOString().slice(0,19).replaceAll(':','-')}`;
  if (existsSync(aside)) throw new Refusal('Wait a second and repeat the command.');
  const moved: string[] = [];
  let found: string;
  try {
    for (const x of temporary) rmSync(x,{force:true});
    transfer(join(folder,name),near);
    const db = new DatabaseSync(near);
    try {
      if (!intact(db)) throw new Refusal('This copy is damaged. Choose another one.');
      found = contents(db);
      // A session that was ended after the copy was made must not come back.
      db.exec('DELETE FROM sessions');
    } finally { db.close(); }
    // A forgotten -wal or -journal of the old database would be written into the restored one.
    for (const end of ['','-wal','-shm','-journal']) if (existsSync(file+end)) {
      renameSync(file+end,aside+end);
      moved.push(end);
    }
    renameSync(near,file);
  } catch (e) {
    for (const end of moved) renameSync(aside+end,file+end);
    throw e;
  } finally { for (const x of temporary) rmSync(x,{force:true}); }
  return {found,aside:moved.length ? aside : ''};
}

if (import.meta.main) {
  const {file,folder} = dataPlaces(), name = process.argv[2];
  try {
    if (name) {
      const {found,aside} = restore({file,folder,name});
      console.log(`Restored: ${found}. Start the studio, everybody has to sign in again.`);
      if (aside) console.log('The database that was there is kept as '+aside);
    } else {
      const names = existsSync(folder) ? readdirSync(folder).filter(x => x.endsWith('.sqlite')).sort() : [];
      console.log(names.length ? `Copies in ${folder}, the time in a name is UTC:` : `There are no copies in ${folder}`);
      for (const x of names) console.log(`  ${x}  ${(statSync(join(folder,x)).size/1048576).toFixed(1)} MB  ${about(join(folder,x))}`);
    }
  } catch (e) {
    console.error(e instanceof Refusal ? e.message : 'The copy was not restored: '+describeFailure(e));
    process.exitCode = 1;
  }
}
