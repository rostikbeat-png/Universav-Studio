import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { check, text } from './projects.ts';
import { releaseParts } from './audio.ts';
import { normalizeEmail } from './oauth.ts';

import type { DatabaseSync } from 'node:sqlite';

type Credentials = {salt:string|null; hash:Uint8Array|null};
type SessionRow = {hash:string; expires:number; google:string|null; device:string|null};
export type Passwords = ReturnType<typeof passwords>;

export const sessionTime = 86400000;
// Removing an account without a password needs a Google sign-in that is not older than this.
const freshTime = 10*60000;

export function accountSchema(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS session_devices(
    hash TEXT PRIMARY KEY REFERENCES sessions(hash) ON DELETE CASCADE,device TEXT NOT NULL);`);
}

// One budget for sign-in, registration, change of password and removal of an account.
export function passwords(clock: () => number) {
  const busy = 'Спробуйте за хвилину';
  let attempts: number[] = [], hashing = 0;
  return {
    attempt() {
      attempts = attempts.filter(time => time > clock()-60000);
      check(attempts.length < 20 && hashing < 2,429,busy);
      attempts.push(clock());
    },
    async derive(password: string,salt: string) {
      // Several request bodies can finish concurrently after the initial rate check.
      check(hashing < 2,429,busy);
      hashing++;
      try {
        return await new Promise<Buffer>((resolve,reject) =>
          scrypt(password,salt,64,{N:131072,r:8,p:1,maxmem:160*1024*1024},
            (err,key) => err ? reject(err) : resolve(key)));
      } finally { hashing--; }
    },
  };
}
export const validPassword = (value: unknown): value is string =>
  typeof value === 'string' && value.length >= 12 && value.length <= 128;

// Only a short name of the program and the system is stored, so that the user recognises a session.
export function deviceName(agent = '') {
  const first = (list: [RegExp,string][]) => list.find(([pattern]) => pattern.test(agent))?.[1];
  const browser = first([[/Edg(?:e|A|iOS)?\//,'Edge'],[/OPR\//,'Opera'],[/Firefox\/|FxiOS\//,'Firefox'],[/Chrome\/|CriOS\//,'Chrome'],[/Safari\//,'Safari']]);
  const system = first([[/Android/,'Android'],[/iPhone|iPad/,'iOS'],[/Windows/,'Windows'],[/Mac OS X/,'macOS'],[/CrOS/,'ChromeOS'],[/Linux/,'Linux']]);
  return [browser,system].filter(Boolean).join(' · ');
}

export function accounts(db: DatabaseSync,clock: () => number,{attempt,derive}: Passwords) {
  function transaction(fn: () => void) {
    db.exec('BEGIN IMMEDIATE');
    try { fn(); db.exec('COMMIT'); }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  const credentials = (id: number) => db.prepare('SELECT salt,hash FROM users WHERE id=?').get(id) as Credentials | undefined;
  const sessionsOf = (id: number) => db.prepare(`SELECT s.hash,s.expires,g.email AS google,d.device FROM sessions s
    LEFT JOIN google_sessions g ON g.hash=s.hash LEFT JOIN session_devices d ON d.hash=s.hash
    WHERE s.owner=? AND s.expires>? ORDER BY s.expires DESC`).all(id,clock()) as SessionRow[];
  const isFresh = (row: SessionRow | undefined) => !!row?.google && row.expires-sessionTime > clock()-freshTime;

  function view(id: number,hash: string) {
    const rows = sessionsOf(id);
    return {
      password: !!credentials(id)?.hash,
      fresh: isFresh(rows.find(row => row.hash === hash)),
      sessions: rows.map(row => ({current:row.hash === hash,started:row.expires-sessionTime,google:!!row.google,device:row.device ?? ''}))
        .sort((a,b) => Number(b.current)-Number(a.current)),
    };
  }
  async function verify(id: number,password: unknown,current: () => boolean) {
    attempt();
    check(typeof password === 'string' && password.length <= 128,403,'Невірний пароль');
    const user = credentials(id);
    check(user?.hash && user.salt,400,'Цей профіль не має пароля: вхід лише через Google.');
    const key = await derive(password,user.salt);
    check(current(),401,'Увійдіть знову');
    check(timingSafeEqual(user.hash,key),403,'Невірний пароль');
  }
  // Every table with rows of a user must be named here. tests/accounts.mjs compares this list with the database.
  function remove(id: number) {
    // Members lose the project together with the rows in editors, listeners and previews (ON DELETE CASCADE).
    db.prepare('DELETE FROM projects WHERE owner=?').run(id);
    db.prepare('DELETE FROM bin WHERE owner=?').run(id);
    releaseParts(db);
    db.prepare('DELETE FROM audio WHERE owner=?').run(id);
    db.prepare('DELETE FROM editors WHERE member=?').run(id);
    db.prepare('DELETE FROM listeners WHERE member=?').run(id);
    db.prepare('DELETE FROM bin_members WHERE member=?').run(id);
    db.prepare('DELETE FROM mix_requests WHERE owner=?').run(id);
    // Wishes written in a project of somebody else.
    db.prepare('DELETE FROM producer_chat WHERE author=?').run(id);
    db.prepare('DELETE FROM bin_chat WHERE author=?').run(id);
    db.prepare('DELETE FROM sessions WHERE owner=?').run(id);
    db.prepare('DELETE FROM identities WHERE owner=?').run(id);
    db.prepare('DELETE FROM users WHERE id=?').run(id);
  }

  // `current` says whether the same session is still signed in. It is asked again after every wait.
  async function route(op: string,body: Record<string,unknown>,user: {id:number; email:string},hash: string,current: () => boolean) {
    const {id} = user;
    if (op === 'name') {
      check(typeof body.name === 'string' && text(body.name,60),400,'Вкажіть ім’я до 60 символів.');
      db.prepare('UPDATE users SET name=? WHERE id=?').run(body.name.trim(),id);
      return {name:body.name.trim()};
    }
    if (op === 'sessions') {
      const {changes} = db.prepare('DELETE FROM sessions WHERE owner=? AND hash<>?').run(id,hash);
      return {ended:Number(changes)};
    }
    if (op === 'password') {
      check(validPassword(body.password),400,'Новий пароль: від 12 до 128 символів.');
      await verify(id,body.old,current);
      const salt = randomBytes(16).toString('hex'), key = await derive(body.password,salt);
      check(current(),401,'Увійдіть знову');
      transaction(()=>{
        db.prepare('UPDATE users SET salt=?,hash=? WHERE id=?').run(salt,key,id);
        db.prepare('DELETE FROM sessions WHERE owner=? AND hash<>?').run(id,hash);
      });
      return {};
    }
    check(op === 'delete',404);
    check(typeof body.email === 'string' && normalizeEmail(body.email) === user.email,400,'Введіть електронну пошту цього профілю.');
    if (credentials(id)?.hash) await verify(id,body.password,current);
    else check(isFresh(sessionsOf(id).find(row => row.hash === hash)),403,'Підтвердьте видалення новим входом через Google.');
    transaction(() => remove(id));
    return {};
  }
  return {view,route};
}
