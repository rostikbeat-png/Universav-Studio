import {check, projectRoute, capacity} from './projects.ts';
import {releaseParts} from './audio.ts';

import type {DatabaseSync} from 'node:sqlite';
import type {Project} from '../src/core/project.d.ts';

type Access = {owner: number; version: number};
type DashboardRow = Access & {
  id: string; name: string; bpm: number; bars: number; tracks: number; updated: number; bytes: number;
};

const lifetime = 30*86400000;
export function librarySchema(db: DatabaseSync){
  db.exec(`CREATE TABLE IF NOT EXISTS bin(id TEXT PRIMARY KEY, owner INTEGER REFERENCES users, name TEXT, removed INTEGER, bytes INTEGER, data TEXT);
    CREATE INDEX IF NOT EXISTS by_removed ON bin(owner,removed);
    CREATE TABLE IF NOT EXISTS editors(project TEXT REFERENCES projects(id) ON DELETE CASCADE, member INTEGER REFERENCES users, PRIMARY KEY(project,member));
    CREATE INDEX IF NOT EXISTS by_editor ON editors(member);
    CREATE TABLE IF NOT EXISTS previews(project TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,version INTEGER,info TEXT);`);
}
// Occupancy bitmaps stay bounded even for long recordings with many MIDI events.
function geometry(x: Project,len: number){
  const lanes=x.tracks.slice(0,20).map(t=>{
    let bits=new Uint8Array(128);
    for(const n of t.notes) bits.fill(1,Math.floor(n.s*8/len),Math.ceil((n.s+n.d)*8/len));
    return [t.kind,bits.join('')];
  });
  return {key:x.key,mode:x.mode,lanes};
}
function expire(db: DatabaseSync,now: number){
  if(db.prepare('DELETE FROM bin WHERE removed<=?').run(now-lifetime).changes)releaseParts(db);
}
export function archive(db: DatabaseSync,owner: number,id: string,now: number){
  expire(db,now);
  const bytes=db.prepare('SELECT coalesce(sum(bytes),0) total FROM bin WHERE owner=?').get(owner)!.total as number;
  const r=db.prepare('SELECT bytes FROM projects WHERE owner=? AND id=?').get(owner,id) as {bytes: number};
  check(bytes+r.bytes<=capacity,413,'Кошик заповнений. Відновіть проєкти або звільніть місце.');
  db.prepare('INSERT INTO bin SELECT id,owner,name,?,bytes,data FROM projects WHERE owner=? AND id=?').run(now,owner,id);
}
export function accessible(db: DatabaseSync,user: number,id: string){
  const row=db.prepare('SELECT owner,version FROM projects WHERE id=? AND (owner=? OR EXISTS (SELECT 1 FROM editors WHERE project=? AND member=?))').get(id,user,id,user) as Access | undefined;
  check(row,404,'Проєкт недоступний');
  return row;
}
export function dashboard(db: DatabaseSync,user: number,now: number){
  const rows=db.prepare(`SELECT id,name,bpm,bars,tracks,updated,version,bytes,owner FROM projects WHERE owner=? OR id IN
    (SELECT project FROM editors WHERE member=?) ORDER BY updated DESC LIMIT 128`).all(user,user) as DashboardRow[];
  return rows.map(({owner,...r})=>{
    let preview: ReturnType<typeof geometry>;
    const cached=db.prepare('SELECT info FROM previews WHERE project=? AND version=?').get(r.id,r.version);
    if(cached) preview=JSON.parse(cached.info as string);
    else {
      preview=geometry(JSON.parse(db.prepare('SELECT data FROM projects WHERE id=?').get(r.id)!.data as string),r.bars);
      db.prepare('INSERT OR REPLACE INTO previews VALUES(?,?,?)').run(r.id,r.version,JSON.stringify(preview));
    }
    return {...r,preview,shared:owner!==user};
  });
}
export function libraryAction(db: DatabaseSync,user: number,op: string,b: unknown,now: number){
  expire(db,now);
  if(op==='bin')return db.prepare('SELECT id,name,removed,bytes FROM bin WHERE owner=? ORDER BY removed DESC').all(user);
  check(typeof b==='object' && b!==null && 'id' in b && typeof b.id==='string');
  if(op==='restore'||op==='purge'){
    const item=db.prepare('SELECT data FROM bin WHERE owner=? AND id=?').get(user,b.id);
    check(item,404);
    const result=op==='restore'?projectRoute(db,user,null,'POST',{project:JSON.parse(item.data as string)},now):{};
    db.prepare('DELETE FROM bin WHERE owner=? AND id=?').run(user,b.id);
    releaseParts(db);
    return result;
  }
  const {owner,version}=accessible(db,user,b.id);
  if(op==='revision')return {version};
  if(op==='copy'){
    check('version' in b && version===b.version,409);
    const x=JSON.parse(db.prepare('SELECT data FROM projects WHERE id=?').get(b.id)!.data as string);
    x.name=x.name.slice(0,135)+' · '+('english' in b && b.english?'Copy':'Копія');
    // The copy of a shared project takes its audio from the account of the owner.
    return projectRoute(db,user,null,'POST',{project:x},now,owner);
  }
  check(owner===user,403);
  if(op==='invite'||op==='revoke'){
    check('email' in b && typeof b.email==='string'&&b.email.length<=254);
    const member=db.prepare('SELECT id FROM users WHERE email=?').get(b.email.toLowerCase().trim());
    check(member&&member.id!==user,400,'Потрібен інший зареєстрований користувач цього сервера.');
    if(op==='invite')db.prepare('INSERT OR IGNORE INTO editors VALUES(?,?)').run(b.id,member.id);
    else db.prepare('DELETE FROM editors WHERE project=? AND member=?').run(b.id,member.id);
  }
  check(['members','invite','revoke'].includes(op),404);
  return db.prepare('SELECT name,email FROM users JOIN editors ON member=users.id WHERE project=?').all(b.id);
}
