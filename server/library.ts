import {check, projectRoute, capacity, storageUsage} from './projects.ts';
import {releaseParts} from './audio.ts';

import type {DatabaseSync} from 'node:sqlite';
import type {Project} from '../src/core/project.d.ts';

// A member is an editor or a listener. A listener opens, plays and copies, but never writes.
export type Role = 'owner' | 'editor' | 'listener';
type Access = {owner: number; version: number; role: Role | null};
type DashboardRow = Access & {
  ownerName: string; members: number;
  id: string; name: string; bpm: number; bars: number; tracks: number; updated: number; bytes: number;
};

const lifetime = 30*86400000;
export function librarySchema(db: DatabaseSync){
  db.exec(`CREATE TABLE IF NOT EXISTS bin(id TEXT PRIMARY KEY, owner INTEGER REFERENCES users, name TEXT, removed INTEGER, bytes INTEGER, data TEXT);
    CREATE INDEX IF NOT EXISTS by_removed ON bin(owner,removed);
    CREATE TABLE IF NOT EXISTS editors(project TEXT REFERENCES projects(id) ON DELETE CASCADE, member INTEGER REFERENCES users, PRIMARY KEY(project,member));
    CREATE INDEX IF NOT EXISTS by_editor ON editors(member);
    CREATE TABLE IF NOT EXISTS listeners(project TEXT REFERENCES projects(id) ON DELETE CASCADE, member INTEGER REFERENCES users, PRIMARY KEY(project,member));
    CREATE INDEX IF NOT EXISTS by_listener ON listeners(member);
    CREATE TABLE IF NOT EXISTS previews(project TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,version INTEGER,info TEXT);
    CREATE TABLE IF NOT EXISTS bin_version(project TEXT PRIMARY KEY REFERENCES bin(id) ON DELETE CASCADE,version INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS bin_members(project TEXT NOT NULL REFERENCES bin(id) ON DELETE CASCADE,
      member INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,role TEXT NOT NULL,PRIMARY KEY(project,member));
    CREATE TABLE IF NOT EXISTS bin_chat(project TEXT NOT NULL REFERENCES bin(id) ON DELETE CASCADE,id TEXT NOT NULL,
      author INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,at INTEGER NOT NULL,data TEXT NOT NULL,PRIMARY KEY(project,id));`);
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
  db.prepare('INSERT INTO bin SELECT id,owner,name,?,bytes,data FROM projects WHERE owner=? AND id=?').run(now,owner,id);
  // What the deletion of the project removes together with it: restore() brings it back.
  db.prepare('INSERT INTO bin_version SELECT id,version FROM projects WHERE owner=? AND id=?').run(owner,id);
  const keep=db.prepare('INSERT INTO bin_members VALUES(?,?,?)');
  for(const {id:member,role} of members(db,id))keep.run(id,member,role);
  db.prepare('INSERT INTO bin_chat SELECT project,id,author,at,data FROM producer_chat WHERE project=? ORDER BY rowid').run(id);
  // archive and deletion share the transaction in handle().
  check(storageUsage(db,owner,true).used<=capacity,413,'Кошик заповнений. Відновіть проєкти або звільніть місце.');
}
// Brings a project back under the same address and version, with its members and its chat. Shares the transaction in
// handle(): when the account has no room for the project, it stays in the trash as it was.
function restore(db: DatabaseSync,user: number,id: string,data: string,now: number){
  const version=db.prepare('SELECT version FROM bin_version WHERE project=?').get(id)?.version as number|undefined;
  const team=db.prepare('SELECT member,role FROM bin_members WHERE project=?').all(id) as {member:number; role:Role}[];
  const chat=db.prepare('SELECT id,author,at,data FROM bin_chat WHERE project=? ORDER BY rowid').all(id) as {id:string; author:number; at:number; data:string}[];
  // The row leaves the trash first: an address in the trash is taken.
  db.prepare('DELETE FROM bin WHERE owner=? AND id=?').run(user,id);
  // A project deleted by an earlier version of the server has no saved version and gets a new address, as before.
  const row=projectRoute(db,user,null,'POST',{project:JSON.parse(data),key:version===undefined?undefined:id},now);
  check(row&&'id' in row&&typeof row.id==='string',500);
  const project=row.id;
  if(version!==undefined){
    db.prepare('UPDATE projects SET version=? WHERE owner=? AND id=?').run(version,user,project);
    row.version=version;
  }
  for(const {member,role} of team)share(db,project,member,role==='listener');
  const say=db.prepare('INSERT INTO producer_chat(project,id,author,at,data) VALUES(?,?,?,?,?)');
  for(const m of chat)say.run(project,m.id,m.author,m.at,m.data);
  return row;
}
function share(db: DatabaseSync,project: string,member: number,listener: boolean){
  db.prepare(listener?'INSERT INTO listeners VALUES(?,?)':'INSERT INTO editors VALUES(?,?)').run(project,member);
}
export const listenOnly='Проєкт відкрито лише для слухання. Щоб змінювати, зробіть копію.';
// Editors have their own table since the first sharing, listeners got a second one. A server of an
// earlier version does not know listeners and gives them no access. With two rows the smaller right wins.
const roleOf=`CASE WHEN p.owner=:user THEN 'owner'
  WHEN EXISTS (SELECT 1 FROM listeners WHERE project=p.id AND member=:user) THEN 'listener'
  WHEN EXISTS (SELECT 1 FROM editors WHERE project=p.id AND member=:user) THEN 'editor' END`;
// Every request about a project of somebody else goes through this function. It says who may read:
// a route that writes also has to refuse the role "listener".
export function accessible(db: DatabaseSync,user: number,id: string){
  const row=db.prepare(`SELECT p.owner,p.version,${roleOf} role FROM projects p WHERE p.id=:id`).get({user,id}) as Access | undefined;
  check(row?.role,404,'Проєкт недоступний');
  return {...row,role:row.role};
}
export function dashboard(db: DatabaseSync,user: number,now: number){
  const rows=db.prepare(`SELECT p.id,p.name,p.bpm,p.bars,p.tracks,p.updated,p.version,p.bytes,p.owner,${roleOf} role,u.name ownerName,
    (SELECT count(*) FROM (SELECT member FROM editors WHERE project=p.id UNION SELECT member FROM listeners WHERE project=p.id)) members
    FROM projects p JOIN users u ON u.id=p.owner WHERE p.owner=:user OR p.id IN
    (SELECT project FROM editors WHERE member=:user UNION SELECT project FROM listeners WHERE member=:user)
    ORDER BY p.updated DESC LIMIT 128`).all({user}) as DashboardRow[];
  const accountBytes = storageUsage(db,user).used;
  return rows.map(({owner,ownerName,members,...r})=>{
    let preview: ReturnType<typeof geometry>;
    const cached=db.prepare('SELECT info FROM previews WHERE project=? AND version=?').get(r.id,r.version);
    if(cached) preview=JSON.parse(cached.info as string);
    else {
      preview=geometry(JSON.parse(db.prepare('SELECT data FROM projects WHERE id=?').get(r.id)!.data as string),r.bars);
      db.prepare('INSERT OR REPLACE INTO previews VALUES(?,?,?)').run(r.id,r.version,JSON.stringify(preview));
    }
    return {...r,preview,shared:owner!==user,...(owner===user ? {accountBytes,members} : {ownerName})};
  });
}
export function libraryAction(db: DatabaseSync,user: number,op: string,b: unknown,now: number){
  expire(db,now);
  if(op==='bin')return db.prepare('SELECT id,name,removed,bytes FROM bin WHERE owner=? ORDER BY removed DESC').all(user);
  check(typeof b==='object' && b!==null && 'id' in b && typeof b.id==='string');
  if(op==='restore'||op==='purge'){
    const item=db.prepare('SELECT data FROM bin WHERE owner=? AND id=?').get(user,b.id);
    check(item,404);
    const result=op==='restore'?restore(db,user,b.id,item.data as string,now):{};
    if(op==='purge')db.prepare('DELETE FROM bin WHERE owner=? AND id=?').run(user,b.id);
    releaseParts(db);
    return result;
  }
  const {owner,version,role}=accessible(db,user,b.id);
  if(op==='revision')return {version,role};
  if(op==='copy'){
    check('version' in b && version===b.version,409);
    const x=JSON.parse(db.prepare('SELECT data FROM projects WHERE id=?').get(b.id)!.data as string);
    x.name=x.name.slice(0,135)+' · '+('english' in b && b.english?'Copy':'Копія');
    // The copy of a shared project takes its audio from the account of the owner.
    return projectRoute(db,user,null,'POST',{project:x},now,owner);
  }
  const forget=(member: number)=>{
    for(const table of ['editors','listeners'])db.prepare(`DELETE FROM ${table} WHERE project=? AND member=?`).run(b.id as string,member);
  };
  if(op==='leave'){
    check(owner!==user,400);
    forget(user);
    return {};
  }
  check(owner===user,403);
  check(['members','invite','role','revoke'].includes(op),404);
  if(op!=='members'){
    check('email' in b && typeof b.email==='string'&&b.email.length<=254);
    const wanted='role' in b?b.role:'editor';
    check(op==='revoke'||wanted==='editor'||wanted==='listener');
    const member=db.prepare('SELECT id FROM users WHERE email=?').get(b.email.toLowerCase().trim())?.id as number|undefined;
    check(member&&member!==user,400,'Потрібен інший зареєстрований користувач цього сервера.');
    if(op==='role')check(members(db,b.id).some(m=>m.id===member),404,'Цей користувач уже не має доступу.');
    forget(member);
    if(op!=='revoke')share(db,b.id,member,wanted==='listener');
  }
  return members(db,b.id).map(({id,...member})=>member);
}
function members(db: DatabaseSync,project: string){
  return db.prepare(`SELECT u.id,u.name,u.email,'listener' role FROM listeners JOIN users u ON member=u.id WHERE project=:project
    UNION SELECT u.id,u.name,u.email,'editor' FROM editors JOIN users u ON member=u.id WHERE project=:project
      AND member NOT IN (SELECT member FROM listeners WHERE project=:project)
    ORDER BY 3`).all({project}) as {id:number; name:string; email:string; role:Role}[];
}
