import { createHash, createPublicKey, verify } from 'node:crypto';
import type { KeyObject } from 'node:crypto';
import { SignInError } from './failures.ts';
import { check, text as validText } from './projects.ts';
import type { SignInReason } from './failures.ts';

export type ProviderName = keyof typeof endpoints;
type Client = { id: string; redirect: string };
type GoogleClient = Client & { secret: string };
type Clients = { google?: GoogleClient };
type Challenge = { nonce: string; verifier: string };
type KeyCache = { keys: Map<string,KeyObject>; retry: number; expires: number; pending?: Promise<void> | null };
const text = (value: unknown, limit: number): value is string => !!validText(value,limit);
// A check whose reason goes to the log of the server. The browser only learns that the sign-in failed.
function need(ok: unknown,reason: SignInReason): asserts ok {
  if (!ok) throw new SignInError(reason);
}
function fields(value: unknown): Record<string,unknown> {
  check(value !== null && typeof value === 'object');
  return value as Record<string,unknown>;
}

const google = 'https://accounts.google.com';
const endpoints = {
  google: {authorize:google+'/o/oauth2/v2/auth', token:'https://oauth2.googleapis.com/token',
    keys:'https://www.googleapis.com/oauth2/v3/certs', issuers:[google,'accounts.google.com']},
};

const callbackOf = (name: ProviderName, origin: string) => `${origin}/api/auth/${name}/callback`;
export function providers(env: NodeJS.ProcessEnv, origin: string) {
  const result: Clients = {};
  if (text(env.GOOGLE_CLIENT_ID,512) && text(env.GOOGLE_CLIENT_SECRET,1024) &&
      env.GOOGLE_CALLBACK === callbackOf('google',origin))
    result.google = {id:env.GOOGLE_CLIENT_ID, secret:env.GOOGLE_CLIENT_SECRET, redirect:env.GOOGLE_CALLBACK};
  return result;
}

// Why providers() leaves Google out although the owner of the server has begun to set it up. For the log, so it names
// settings and the right address, never the value of a setting.
export function googleProblem(env: NodeJS.ProcessEnv, origin: string) {
  const limits = {GOOGLE_CLIENT_ID:512, GOOGLE_CLIENT_SECRET:1024, GOOGLE_CALLBACK:Infinity};
  const names = Object.keys(limits) as (keyof typeof limits)[], missing = names.filter(name => !env[name]?.trim());
  if (missing.length === names.length) return;
  if (missing.length) return missing.join(', ')+' is missing';
  const right = callbackOf('google',origin);
  if (env.GOOGLE_CALLBACK !== right) return 'GOOGLE_CALLBACK must be exactly '+right;
  const bad = names.filter(name => !text(env[name],limits[name]));
  if (bad.length) return bad.join(', ')+' cannot be used';
}

export function authorization(name: ProviderName, client: Client, {state,nonce,verifier}: Challenge & {state:string}) {
  const params = new URLSearchParams({client_id:client.id, redirect_uri:client.redirect,
    response_type:'code', state, nonce, scope:'openid email profile',prompt:'select_account',code_challenge_method:'S256',
    code_challenge:createHash('sha256').update(verifier).digest('base64url')});
  return endpoints[name].authorize+'?'+params;
}

async function answer(res: Response, limit: number) {
  let length = 0;
  const chunks: Uint8Array[] = [];
  need(res.body,'unusable answer of Google');
  for await (const chunk of res.body) {
    length += chunk.length;
    need(length <= limit,'unusable answer of Google');
    chunks.push(chunk);
  }
  return fields(JSON.parse(Buffer.concat(chunks).toString()));
}
async function request(url: string, body?: URLSearchParams) {
  const res = await fetch(url,{method:body?'POST':'GET',body,redirect:'error',signal:AbortSignal.timeout(6000)});
  if (!res.ok) {
    // Google names the reason in a code, for example invalid_client after a wrong secret.
    const {error} = await answer(res,4096).catch(() => ({error:''}));
    throw new SignInError(body ? 'token request' : 'request for signing keys',res.status,error);
  }
  return answer(res,65536);
}

export function exchangeTokens(clock: () => number) {
  const cache = new Map<string,KeyCache>();
  async function signingKey(url: string,kid: string) {
    if (!cache.has(url)) cache.set(url,{keys:new Map(),retry:0,expires:0});
    const entry = cache.get(url)!, now = clock();
    if (entry.expires > now && entry.keys.has(kid)) return entry.keys.get(kid)!;
    // Coalesce refreshes and limit unknown-kid misses, including failed fetches.
    if (!entry.pending && now >= entry.retry) {
      entry.retry = now+10000;
      entry.pending = request(url).then(({keys})=>{
        check(Array.isArray(keys) && keys.length <= 64);
        const next = new Map<string,KeyObject>();
        for (const value of keys) {
          const k = fields(value);
          if (k.kty !== 'RSA' || (k.use && k.use !== 'sig') || (k.alg && k.alg !== 'RS256')) continue;
          check(text(k.kid,256) && !next.has(k.kid) && !k.d);
          const key = createPublicKey({key:k,format:'jwk'});
          check((key.asymmetricKeyDetails?.modulusLength ?? 0) >= 2048);
          next.set(k.kid,key);
        }
        entry.keys = next;
        entry.expires = clock()+300000;
      }).finally(()=>{entry.pending = null;});
    }
    await entry.pending;
    need(entry.expires > clock() && entry.keys.has(kid),'unknown signing key');
    return entry.keys.get(kid)!;
  }
  const seconds = () => Math.floor(clock()/1000);
  return async (name: ProviderName,client: GoogleClient,code: string,{nonce,verifier}: Challenge)=>{
    const provider = endpoints[name];
    const {id_token:jwt} = await request(provider.token,new URLSearchParams({
      client_id:client.id, redirect_uri:client.redirect, grant_type:'authorization_code',code,
      client_secret:client.secret, code_verifier:verifier
    }));
    need(text(jwt,16384),'form of the token');
    const parts = jwt.split('.');
    need(parts.length === 3 && parts.every(p=>/^[\w-]+$/.test(p) &&
      Buffer.from(p,'base64url').toString('base64url') === p),'form of the token');
    const decode = (part: string) => fields(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.from(part,'base64url'))));
    const [header,data,sig] = parts, h = decode(header);
    need(h.alg === 'RS256' && text(h.kid,256) && !('crit' in h),'form of the token');
    const key = await signingKey(provider.keys,h.kid);
    need(verify('RSA-SHA256',Buffer.from(header+'.'+data),key,Buffer.from(sig,'base64url')),'signature of the token');
    const c = decode(data), now = seconds();
    const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
    need(typeof c.iss === 'string' && provider.issuers.includes(c.iss),'issuer of the token');
    need(aud.includes(client.id) && aud.every(a=>typeof a === 'string') &&
      ((aud.length === 1 && c.azp === undefined) || c.azp === client.id),'token is for another client');
    need(typeof c.exp === 'number' && typeof c.iat === 'number' && Number.isSafeInteger(c.exp) && c.exp > now && Number.isSafeInteger(c.iat) &&
      c.iat <= now+60 && c.iat >= now-360 && c.exp > c.iat &&
      (c.nbf === undefined || (typeof c.nbf === 'number' && Number.isSafeInteger(c.nbf) && c.nbf <= now)),'time of the token, check the clock of the server');
    need(c.nonce === nonce,'token of another attempt');
    need(text(c.sub,255) && text(c.email,254),'no usable profile in the token');
    need(c.email_verified === true,'email is not verified by Google');
    return {sub:c.sub,email:c.email};
  };
}
