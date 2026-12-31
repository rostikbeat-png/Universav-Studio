import type { IncomingMessage, ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import type { ProviderName } from './oidc.ts';
import { randomBytes } from 'node:crypto';
import { check, text } from './projects.ts';
import { SignInError } from './failures.ts';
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
    .run(email,'Профіль Google');
  if (!added.changes) return null;
  db.prepare('INSERT INTO identities(provider,sub,owner) VALUES(?,?,?)').run(provider,sub,added.lastInsertRowid);
  return added.lastInsertRowid;
}

const random = () => randomBytes(32).toString('base64url');
export function oauth(db: DatabaseSync,env: NodeJS.ProcessEnv,origin: string,clock: () => number,failed: (error: unknown) => void) {
  const clients = providers(env,origin), exchange = exchangeTokens(clock);
  const pending = new Map<string, Login>(), secure = origin.startsWith('https:');
  let starts: number[] = [], busy = 0;
  return async (req: IncomingMessage,res: ServerResponse,session: SignIn)=>{
    const path = req.url ?? '';
    if (path === '/api/auth/providers' && req.method === 'GET')
      return {google:!!clients.google};
    const match = /^\/api\/auth\/google\/(start|callback)(\?.*)?$/.exec(path);
    check(match,404);
    const [,action,query] = match, name = 'google' as const, client = clients.google;
    check(client,404);
    const cookie = (secure?'__Host-':'')+'us05_'+name;
    function bind(value: string,age: number) {
      res.appendHeader('Set-Cookie',`${cookie}=${value}; Path=${secure?'/':`/api/auth/${name}/callback`}; `+
        `HttpOnly; SameSite=Lax; Max-Age=${age}${secure?'; Secure':''}`);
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
    check(req.method === 'GET' && query,403);
    const form = new URLSearchParams(query);
    const state = form.get('state'), tx = state === null ? undefined : pending.get(state);
    function finish(status: 'failed' | 'ok' | 'collision') {
      res.writeHead(303,{Location:'/#auth-'+status});
      res.end();
    }
    // The browser gets one answer for every reason, the owner of the server finds the reason in the log.
    function fail(error: unknown) {
      failed(error);
      finish('failed');
    }
    const cookies = (req.headers.cookie || '').split(/;\s*/).filter(c=>c.startsWith(cookie+'='));
    if (state === null || !tx || tx.name !== name || tx.until <= clock() || form.getAll('state').length !== 1)
      return fail(new SignInError('unknown or expired attempt'));
    if (cookies.length !== 1 || cookies[0] !== cookie+'='+tx.browser) return fail(new SignInError('no cookie of this attempt in the browser'));
    pending.delete(state);
    bind('',0);
    const code = form.get('code');
    if (form.has('error') || form.has('error_description')) return fail(new SignInError('refused by Google',0,form.get('error')));
    if (form.getAll('code').length !== 1 || code === null || !text(code,4096)) return fail(new SignInError('no usable code from Google'));
    if (busy >= 4) return fail(new SignInError('too many sign-ins at once'));
    busy++;
    try {
      const claims = await exchange(name,client,code,tx);
      if (tx.until <= clock()) throw new SignInError('unknown or expired attempt');
      db.exec('BEGIN IMMEDIATE');
      try {
        const owner = identity(db,name,claims);
        if (owner) session(owner,normalizeEmail(claims.email));
        db.exec('COMMIT');
        return finish(owner?'ok':'collision');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    } catch (e) { return fail(e); }
    finally { busy--; }
  };
}
