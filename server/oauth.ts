import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import type { ProviderName } from './oidc.ts';
import { randomBytes } from 'node:crypto';
import { check, text } from './projects.ts';
import { authorization, exchangeTokens, providers } from './oidc.ts';

type Login = {
  name: ProviderName; state: string; nonce: string; browser: string; verifier: string; until: number;
};
type SignIn = (owner: number | bigint, email: string | null) => void;

export function trustedOrigin(value: string | undefined) {
  if (!value) return;
  const url = new URL(value);
  check(value === url.origin && url.protocol === 'https:' && !url.port &&
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(url.hostname) &&
    !/\.(localhost|local|invalid|test|example|internal|onion)$/.test(url.hostname));
  return value;
}

export function normalizeEmail(raw: unknown) {
  const email = typeof raw === 'string' ? raw.trim().normalize('NFKC').toLowerCase() : '';
  check(text(email,254) && /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email));
  return email;
}

function identity(db: DatabaseSync,provider: ProviderName,{sub,email:raw}: {sub:string;email:string}) {
  const email = normalizeEmail(raw);
  const found = db.prepare('SELECT owner FROM identities WHERE provider=? AND sub=?').get(provider,sub);
  if (found) return found.owner as number;
  const added = db.prepare('INSERT OR IGNORE INTO users(email,name) VALUES(?,?)')
    .run(email,provider === 'google' ? 'Профіль Google' : 'Профіль Apple');
  if (!added.changes) return null;
  db.prepare('INSERT INTO identities(provider,sub,owner) VALUES(?,?,?)').run(provider,sub,added.lastInsertRowid);
  return added.lastInsertRowid;
}

async function appleForm(req: IncomingMessage) {
  check(req.headers.origin === 'https://appleid.apple.com' &&
    /^application\/x-www-form-urlencoded(?:;\s*charset=utf-8)?$/i.test(req.headers['content-type'] ?? ''),403);
  let length = 0;
  const chunks = [];
  for await (const chunk of req) {
    length += chunk.length;
    check(length <= 16384,413);
    chunks.push(chunk);
  }
  const form = new URLSearchParams(Buffer.concat(chunks).toString());
  for (const key of form.keys())
    check(['state','code','user','error','error_description'].includes(key) && form.getAll(key).length === 1);
  return form;
}

const random = () => randomBytes(32).toString('base64url');
export function oauth(db: DatabaseSync,env: NodeJS.ProcessEnv,origin: string,clock: () => number) {
  const clients = providers(env,origin), exchange = exchangeTokens(clock);
  const pending = new Map<string, Login>(), secure = origin.startsWith('https:');
  let starts: number[] = [], busy = 0;
  return async (req: IncomingMessage,res: ServerResponse,session: SignIn)=>{
    const path = req.url ?? '';
    if (path === '/api/auth/providers' && req.method === 'GET')
      return {google:!!clients.google,apple:!!clients.apple};
    const match = /^\/api\/auth\/(google|apple)\/(start|callback)(\?.*)?$/.exec(path);
    check(match,404);
    const [,provider,action,query] = match, name = provider as ProviderName, client = clients[name], apple = name === 'apple';
    check(client,404);
    const cookie = (secure?'__Host-':'')+'us05_'+name;
    function bind(value: string,age: number) {
      res.appendHeader('Set-Cookie',`${cookie}=${value}; Path=${secure?'/':`/api/auth/${name}/callback`}; `+
        `HttpOnly; SameSite=${apple?'None':'Lax'}; Max-Age=${age}${secure?'; Secure':''}`);
    }
    const now = clock();
    for (const [state,t] of pending) if (t.until <= now) pending.delete(state);
    if (action === 'start') {
      check(req.method === 'POST' && !query && req.headers.origin === origin,403);
      starts = starts.filter(time=>time > now-60000);
      check(starts.length < 20 && pending.size < 100,429,'Спробуйте за хвилину');
      starts.push(now);
      const tx = {name,state:random(),nonce:random(),browser:random(),verifier:random(),until:now+300000};
      pending.set(tx.state,tx);
      bind(tx.browser,300);
      return {url:authorization(name,client,tx)};
    }
    check(apple ? req.method === 'POST' && !query : req.method === 'GET' && query,403);
    const form = apple ? await appleForm(req) : new URLSearchParams(query);
    const state = form.get('state'), tx = state === null ? undefined : pending.get(state);
    function finish(status: 'failed' | 'ok' | 'collision') {
      res.writeHead(303,{Location:'/#auth-'+status});
      res.end();
    }
    const cookies = (req.headers.cookie || '').split(/;\s*/).filter(c=>c.startsWith(cookie+'='));
    if (state === null || !tx || tx.name !== name || tx.until <= clock() || cookies.length !== 1 ||
        cookies[0] !== cookie+'='+tx.browser || form.getAll('state').length !== 1) return finish('failed');
    pending.delete(state);
    bind('',0);
    const code = form.get('code');
    if (form.has('error') || form.has('error_description') || form.getAll('code').length !== 1 ||
        code === null || !text(code,4096) || busy >= 4) return finish('failed');
    busy++;
    try {
      const claims = await exchange(name,client,code,tx);
      check(tx.until > clock());
      db.exec('BEGIN IMMEDIATE');
      try {
        const owner = identity(db,name,claims);
        if (owner) session(owner,name === 'google' ? normalizeEmail(claims.email) : null);
        db.exec('COMMIT');
        return finish(owner?'ok':'collision');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    } catch { return finish('failed'); }
    finally { busy--; }
  };
}
