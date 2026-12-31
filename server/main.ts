import {vstBridge} from './vst.ts';
import {backups,dataPlaces,programCode} from './backup.ts';
import {libraryAction,accessible,dashboard,archive,librarySchema,listenOnly} from './library.ts';
import {accountSchema,accounts,deviceName,passwords,sessionTime,validPassword} from './accounts.ts';
import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { check, text, capacity, maxBody, projectRoute, report } from './projects.ts';
import { audioSchema, partBytes, readPart, storePart } from './audio.ts';
import { normalizeEmail, oauth, trustedOrigin } from './oauth.ts';
import { googleProblem } from './oidc.ts';
import { assistant } from './ai.ts';
import { chatBytes, chatRoute, chatSchema } from './chat.ts';
import { failureLog, signInLog } from './failures.ts';
import { assistantApprovalBytes } from './assistant-protocol.ts';
import { beatRequestBytes } from './beat-protocol.ts';
import { partApprovalBytes } from './part-protocol.ts';
import { soundLibrary } from './sounds.ts';

import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AssistantOptions } from './ai.ts';

type StudioOptions = Partial<Omit<AssistantOptions,'db'>> & {
  file: string | URL; soundFetch?: typeof fetch; standalone?: string; log?: (line: string) => void;
};
type Session = {id:number; name:string; email:string; period:number; spent:number; google:string|null};
type Account = {id:number; salt:string|null; hash:Uint8Array|null};

const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const day = 86400000;
// The page is 9 MB and holds nothing about a user. The browser keeps it and asks every time whether it
// has changed. Everything under /api/ stays `no-store`.
function pageSender(source: string | Buffer) {
  const body = Buffer.from(source), tag = `W/"${createHash('sha256').update(body).digest('base64url').slice(0,27)}"`;
  let small: Promise<Buffer> | undefined;
  return async (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader('Content-Type','text/html; charset=utf-8');
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; media-src blob:; img-src data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    res.setHeader('Cache-Control','no-cache');
    res.setHeader('ETag',tag);
    res.setHeader('Vary','Accept-Encoding');
    if ((req.headers['if-none-match'] ?? '').split(',').some(one => one.trim() === tag)) { res.statusCode = 304; return res.end(); }
    if (!/\bgzip\b(?!\s*;\s*q=0(?:\.0*)?\s*(?:,|$))/i.test(String(req.headers['accept-encoding'] ?? ''))) return res.end(body);
    const packed = await (small ??= promisify(gzip)(body));
    res.setHeader('Content-Encoding','gzip');
    return res.end(packed);
  };
}
async function read(req: IncomingMessage, type: RegExp, limit: number) {
  check(type.test(req.headers['content-type'] ?? ''),415);
  check(!req.headers['content-length'] || +req.headers['content-length'] <= limit,413);
  let length = 0;
  const chunks = [];
  for await (const chunk of req) {
    length += chunk.length;
    check(length <= limit,413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function json(req: IncomingMessage, limit: number) {
  const bytes = await read(req,/^application\/json(?:;\s*charset=utf-8)?$/i,limit);
  let data: unknown;
  try { data = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)); }
  catch { check(false); }
  check(data && typeof data === 'object' && !Array.isArray(data));
  return data as Record<string,unknown>;
}

// The one address the server answers to. In Docker it is not the address inside the container.
export const ownAddress = (external?: string, local?: string, port?: number) => external || local || `http://127.0.0.1:${port}`;

export function studio({file, standalone = readFileSync(new URL('../dist/Studio.html',import.meta.url),'utf8'), daily = 8, clock = Date.now, env = {}, provider, timeout, soundFetch, lookup, log = console.error}: StudioOptions) {
  const external = trustedOrigin(env.STUDIO_HTTPS_ORIGIN);
  const localOrigin = env.STUDIO_LOCAL_ORIGIN;
  let auth: ReturnType<typeof oauth> | undefined;
  check(Number.isSafeInteger(daily) && daily >= 0 && daily <= 100000);
  if (['openai','free'].includes(env.STUDIO_AI_PROVIDER ?? '')) daily = Math.min(daily,8);
  // The owner of the server may give more credits a day for the free engines. The limits of each engine,
  // of a minute and of all users together stay as they are. Any other value leaves the usual number.
  const credits = env.STUDIO_FREE_DAILY_CREDITS ?? '';
  if (env.STUDIO_AI_PROVIDER === 'free' && /^[1-9]\d{0,2}$/.test(credits) && +credits <= 200) daily = +credits;
  const sendHtml = pageSender(standalone
    .replace('<html ','<html data-local="true" ')
    .replace("connect-src 'none'", "connect-src 'self'")
    .replace('Universal Studio 0.18 · Offline','Universal Studio 0.18 · Local'));
  const sendOffline = external ? undefined : pageSender(standalone);
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA foreign_keys=ON;
    PRAGMA journal_mode=WAL;
    PRAGMA synchronous=NORMAL;
    PRAGMA busy_timeout=5000;
    PRAGMA temp_store=MEMORY;
    PRAGMA cache_size=-16384;
    CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,name TEXT,
      salt TEXT,hash BLOB,period INTEGER DEFAULT -1,spent INTEGER DEFAULT 0);
    CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,owner INTEGER REFERENCES users,expires INTEGER);
    CREATE INDEX IF NOT EXISTS by_session_expiry ON sessions(expires);
    CREATE TABLE IF NOT EXISTS identities(provider TEXT NOT NULL,sub TEXT NOT NULL,
      owner INTEGER NOT NULL REFERENCES users(id),PRIMARY KEY(provider,sub));
    CREATE TABLE IF NOT EXISTS projects(id TEXT PRIMARY KEY,owner INTEGER REFERENCES users,
      name TEXT,bpm REAL,bars INTEGER,tracks INTEGER,updated INTEGER,version INTEGER DEFAULT 1,
      bytes INTEGER,data TEXT);
    CREATE INDEX IF NOT EXISTS by_owner ON projects(owner,updated);`);
  librarySchema(db);
  accountSchema(db);
  audioSchema(db,clock());
  chatSchema(db);
  const vst=vstBridge(env,!!external);
  const ai = assistant({db,clock,daily,env,provider,timeout,lookup});
  const sounds = soundLibrary({fetcher:soundFetch,clock});
  const secrets = passwords(clock);
  const account = accounts(db,clock,secrets);
  const signInFailed = signInLog(log,clock);
  const originAt = (port?: number) => ownAddress(external,localOrigin,port);
  async function handle(req: IncomingMessage,res: ServerResponse) {
    const origin = originAt(req.socket.localPort);
    if (req.method === 'GET' && req.url === '/api/health') {
      res.setHeader('Cache-Control','no-store');
      return {status:'ok',version:'0.18'};
    }
    check(req.headers.host === new URL(origin).host,403);
    const method = req.method ?? '', path = req.url ?? '';
    const send = method !== 'GET' ? undefined : path === '/' ? sendHtml : path === '/offline' ? sendOffline : undefined;
    if (send) return void await send(req,res);
    check(path.startsWith('/api/'),404);
    const secure = !!external;
    if (method !== 'GET') check(req.headers.origin === origin,403);
    const cookieName = secure ? '__Host-us05' : 'us05';
    const cookie = (value: string,age: number) => res.appendHeader('Set-Cookie',
      `${cookieName}=${value}; Path=${secure?'/':'/api'}; HttpOnly; SameSite=Strict; Max-Age=${age}${secure?'; Secure':''}`);
    // Reject duplicate cookies before parsing the value (including malformed first
    // values). Public HTTPS never accepts the old unprefixed session cookie.
    const matching = (req.headers.cookie||'').split(';').map(c=>c.trim()).filter(c=>
      c.includes('=') && c.slice(0,c.indexOf('=')).trim()===cookieName);
    check(matching.length<=1,403,'Некоректний сеанс. Увійдіть знову.');
    const raw = matching[0]||'', value=raw.slice(cookieName.length+1);
    const token = raw.startsWith(cookieName+'=') && /^[a-f0-9]{64}$/.test(value) ? value : undefined;
    const hash = digest(token || '');
    function signIn(owner: number|bigint,googleEmail?: string|null) {
      const fresh = randomBytes(32).toString('hex');
      db.prepare('DELETE FROM sessions WHERE expires<=? OR hash=?').run(clock(),hash);
      db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(fresh),owner,clock()+sessionTime);
      if (googleEmail) db.prepare('INSERT INTO google_sessions VALUES(?,?)').run(digest(fresh),googleEmail);
      const device = deviceName(req.headers['user-agent']);
      if (device) db.prepare('INSERT INTO session_devices VALUES(?,?)').run(digest(fresh),device);
      cookie(fresh,sessionTime/1000);
    }
    if (path.startsWith('/api/auth/')) {
      if (/^\/api\/auth\/google\/start$/.test(path) && method === 'POST') await json(req,4096);
      auth ??= oauth(db,env,origin,clock,signInFailed);
      return auth(req,res,signIn);
    }
    if (method === 'POST' && ['/api/login','/api/register'].includes(path)) {
      check(!secure || path!=='/api/register',403,'Публічна реєстрація доступна лише через підтверджений Google.');
      secrets.attempt();
      const {email:raw,password,name} = await json(req,4096);
      const email = normalizeEmail(raw);
      const register = path.endsWith('register');
      check(validPassword(password) &&
        (!register || (typeof name === 'string' && text(name,60))));
      const user = db.prepare('SELECT id,salt,hash FROM users WHERE email=?').get(email) as Account | undefined;
      const salt = register || !user?.salt ? randomBytes(16).toString('hex') : user.salt;
      const key = await secrets.derive(password,salt);
      let owner: number | bigint | undefined = user?.id;
      if (register) {
        const result = db.prepare('INSERT OR IGNORE INTO users(email,name,salt,hash) VALUES(?,?,?,?)')
          .run(email,(name as string).trim(),salt,key);
        check(result.changes,409,'Цю пошту вже зареєстровано');
        owner = result.lastInsertRowid;
      } else check(user?.hash && timingSafeEqual(user.hash,key),401,'Невірна пошта або пароль');
      signIn(owner!);
      return {};
    }
    const match = /^\/api\/projects(?:\/([0-9a-f-]{36}))?$/.exec(path);
    const sound = /^\/api\/projects\/([0-9a-f-]{36})\/audio\/([0-9a-f]{64})$/.exec(path);
    const chat = /^\/api\/projects\/([0-9a-f-]{36})\/chat$/.exec(path);
    const session = () => db.prepare(`SELECT id,name,users.email,period,spent,g.email AS google FROM users JOIN sessions
      ON users.id=sessions.owner LEFT JOIN google_sessions g ON g.hash=sessions.hash
      WHERE sessions.hash=? AND expires>?`).get(hash,clock()) as Session | undefined;
    check(session(),401,'Увійдіть знову');
    const part = path === '/api/audio' && method === 'POST' ? await read(req,/^application\/octet-stream$/i,partBytes) : null;
    const body = method === 'GET' || part ? null : await json(req,(match && ['PUT','POST'].includes(method) || path==='/api/vst' && vst.list().length) ? maxBody :
      path === '/api/parts/approve' ? partApprovalBytes : path === '/api/beat' ? beatRequestBytes : path === '/api/assistant/approve' ? assistantApprovalBytes : chat ? chatBytes : 4096);
    const user = session();
    check(user,401);
    const {id,name,email} = user;
    check(!req.headers['x-studio-user'] || req.headers['x-studio-user'] === String(id),403,'Обліковий запис змінився');
    const period = Math.floor(clock()/day);
    function quota(spent: number) {
      return { daily, remaining: Math.max(0,daily-spent), reset:(period+1)*day, cost:1 };
    }
    if (path === '/api/me' && method === 'GET') {
      const current = ai.recover(id,clock()) ? session()! : user;
      // The interface shows setup advice only to the owner of the server.
      return {id,name,email,capacity,owner:ai.isOwner(user),...(vst.list().length?{vst:vst.list()}:{}),quota:quota(current.period === period ? current.spent : 0),ai:await ai.status(current)};
    }
    if (path === '/api/account' && method === 'GET') return account.view(id,hash);
    if (path.startsWith('/api/account/') && method === 'POST') {
      const result = await account.route(path.slice('/api/account/'.length),body!,user,hash,()=>session()?.id===id);
      if (path.endsWith('/delete')) cookie('',0);
      return result;
    }
    if(method==='POST' && path==='/api/vst'){
      const output=await vst.render(body);
      check(session()?.id===id,401);
      return output;
    }
    if (method === 'POST' && ['/api/mix','/api/mix/approve','/api/blueprint','/api/blueprint/approve','/api/actions','/api/actions/approve','/api/assistant','/api/assistant/approve','/api/parts','/api/parts/approve','/api/beat','/api/reference','/api/mastering'].includes(path))
      return ai.route(path,body,session,hash);
    if (path === '/api/logout' && method === 'POST') {
      db.prepare('DELETE FROM sessions WHERE hash=?').run(hash);
      cookie('',0);
      return {};
    }
    if (method === 'POST' && path === '/api/sounds/search') {
      const result = await sounds.search(id,body);
      check(session()?.id===id,401);
      return result;
    }
    if (method === 'POST' && path === '/api/sounds/audio') {
      const bytes = await sounds.audio(id,body);
      check(session()?.id===id,401);
      res.setHeader('Content-Type','audio/wav');
      res.setHeader('Content-Length',String(bytes.length));
      res.setHeader('Content-Disposition','inline; filename="sample.wav"');
      return res.end(bytes);
    }
    if (method === 'GET' && sound) {
      const bytes = readPart(db,accessible(db,id,sound[1]).owner,sound[1],sound[2]);
      res.setHeader('Content-Type','application/octet-stream');
      res.setHeader('Content-Length',String(bytes.length));
      return res.end(bytes);
    }
    db.exec('BEGIN IMMEDIATE');
    try {
      let result: unknown;
      if(part)result=storePart(db,id,part,clock());
      else if(path.startsWith('/api/library/')&&method==='POST'){
        result=libraryAction(db,id,path.slice('/api/library/'.length),body,clock());
      } else if(chat)result=chatRoute(db,id,chat[1],method,body,clock());
      else if(match){
        const key=match[1];
        if(!key && method==='GET')result=dashboard(db,id,clock());
        else{
          const {owner,role}=key?accessible(db,id,key):{owner:id,role:'owner'};
          check(id===owner || ['GET','PUT'].includes(method),403);
          check(role!=='listener' || method==='GET',403,listenOnly);
          if(key && method==='DELETE')archive(db,id,key,clock());
          // New audio of an editor waits in the editor's account until the project is saved.
          result=projectRoute(db,owner,key,method,body,clock(),id);
          if(key && owner!==id)Object.assign(result as object,{shared:true,role});
        }
      }
      else if (path === '/api/analysis' && method === 'POST') {
        check(body && typeof body.id === 'string');
        const debit = db.prepare(`UPDATE users SET spent=CASE WHEN period=? THEN spent+1 ELSE 1 END,
          period=? WHERE id=? AND ? > CASE WHEN period=? THEN spent ELSE 0 END RETURNING spent`)
          .get(period,period,id,daily,period);
        check(debit,429,'Кредити на сьогодні вичерпано');
        // An invalid owner, version or report rolls the debit back with the transaction.
        const summary = report(db,id,body.id,body.version);
        result = {summary,quota:quota(debit.spent as number)};
      } else check(false,404);
      db.exec('COMMIT');
      return result;
    } catch (e) { db.exec('ROLLBACK'); throw e; }
  }
  const failed = failureLog(log,clock);
  const server = createServer({requestTimeout:30000},async (req,res) => {
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Type','application/json; charset=utf-8');
    try {
      const data = await handle(req,res);
      if (!res.writableEnded) res.end(JSON.stringify(data));
    } catch (error) {
      const e = error as Error & {status?:number; missing?:string[]; retry?:number};
      res.statusCode = e.status || 500;
      // A browser that left in the middle of its own request is not a failure of the server.
      if (res.statusCode === 500 && (req.complete || !req.destroyed)) failed(req.method ?? '',req.url ?? '',error);
      res.end(JSON.stringify({error:e.status ? e.message : 'Помилка локального сервера',missing:e.missing,retry:e.retry}));
    }
  });
  server.once('close',()=>db.close());
  // Without this line the button for Google is simply not there.
  server.once('listening',()=>{
    const address = server.address(), problem = googleProblem(env,originAt(address && typeof address === 'object' ? address.port : undefined));
    if (problem) log('Google sign-in is off: '+problem);
  });
  return server;
}
if (import.meta.main) {
  const {file,folder} = dataPlaces(), backup = backups({file,folder,build:programCode()});
  // Before studio(), which brings the tables of an older version up to date.
  await backup();
  setInterval(backup,3600000).unref();
  const server = studio({file,daily:Number(process.argv[2] ?? 8),env:process.env});
  server.on('error',(e: NodeJS.ErrnoException)=>{console.error(e.code==='EADDRINUSE'?'Port 8767 is in use. Close the other local Studio server first.':e.message);process.exitCode=1;});
  for (const signal of ['SIGINT','SIGTERM']) process.once(signal,()=>{
    server.close();
    server.closeAllConnections();
  });
  server.listen(8767,process.env.STUDIO_HOST || '127.0.0.1',()=>{
    const url=new URL(ownAddress(process.env.STUDIO_HTTPS_ORIGIN,process.env.STUDIO_LOCAL_ORIGIN,8767)).origin+'/';
    console.log('Universal Studio 0.18 · '+url+' · Ctrl+C to stop');
    if(process.platform==='win32'&&process.argv.includes('--open'))
      execFile('rundll32.exe',['url.dll,FileProtocolHandler',url],{windowsHide:true},err=>{if(err)console.log('Open '+url);});
  });
}
