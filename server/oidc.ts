import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import type { KeyObject } from 'node:crypto';
import { check, text as validText } from './projects.ts';

export type ProviderName = keyof typeof endpoints;
type Client = { id: string; redirect: string };
type GoogleClient = Client & { secret: string };
type AppleClient = Client & { key: KeyObject; kid: string; team: string };
type Clients = { google?: GoogleClient; apple?: AppleClient };
type Challenge = { nonce: string; verifier: string };
type KeyCache = { keys: Map<string,KeyObject>; retry: number; expires: number; pending?: Promise<void> | null };
const text = (value: unknown, limit: number): value is string => !!validText(value,limit);
function fields(value: unknown): Record<string,unknown> {
  check(value !== null && typeof value === 'object');
  return value as Record<string,unknown>;
}

const apple = 'https://appleid.apple.com';
const google = 'https://accounts.google.com';
const endpoints = {
  google: {authorize:google+'/o/oauth2/v2/auth', token:'https://oauth2.googleapis.com/token',
    keys:'https://www.googleapis.com/oauth2/v3/certs', issuers:[google,'accounts.google.com']},
  apple: {authorize:apple+'/auth/authorize', token:apple+'/auth/token',
    keys:apple+'/auth/keys', issuers:[apple]}
};

export function providers(env: NodeJS.ProcessEnv, origin: string) {
  const result: Clients = {};
  const redirect = (name: ProviderName) => `${origin}/api/auth/${name}/callback`;
  if (text(env.GOOGLE_CLIENT_ID,512) && text(env.GOOGLE_CLIENT_SECRET,1024) &&
      env.GOOGLE_CALLBACK === redirect('google'))
    result.google = {id:env.GOOGLE_CLIENT_ID, secret:env.GOOGLE_CLIENT_SECRET, redirect:env.GOOGLE_CALLBACK};
  if (origin.startsWith('https:') && env.APPLE_CALLBACK === redirect('apple') &&
      text(env.APPLE_SERVICES_ID,255) && [env.APPLE_TEAM_ID,env.APPLE_KEY_ID].every(
        v => typeof v === 'string' && /^[A-Z0-9]{10}$/.test(v))) {
    try {
      const key = createPrivateKey(env.APPLE_PRIVATE_KEY!.replaceAll('\\n','\n'));
      if (key.asymmetricKeyType === 'ec' && key.asymmetricKeyDetails?.namedCurve === 'prime256v1')
        result.apple = {id:env.APPLE_SERVICES_ID, team:env.APPLE_TEAM_ID!, kid:env.APPLE_KEY_ID!,
          key, redirect:env.APPLE_CALLBACK};
    } catch { /* Invalid optional credentials leave password access available. */ }
  }
  return result;
}

export function authorization(name: ProviderName, client: Client, {state,nonce,verifier}: Challenge & {state:string}) {
  const params = new URLSearchParams({client_id:client.id, redirect_uri:client.redirect,
    response_type:'code', state, nonce, ...(name === 'google' ?
      {scope:'openid email profile',prompt:'select_account',code_challenge_method:'S256',
        code_challenge:createHash('sha256').update(verifier).digest('base64url')} :
      {scope:'email name',response_mode:'form_post'})});
  return endpoints[name].authorize+'?'+params;
}

function appleSecret({id,key,kid,team}: AppleClient, now: number) {
  const encode = (obj: object) => Buffer.from(JSON.stringify(obj)).toString('base64url');
  const input = encode({alg:'ES256',kid})+'.'+encode({iss:team,sub:id,aud:apple,iat:now,exp:now+300});
  return input+'.'+sign('sha256',Buffer.from(input),{key,dsaEncoding:'ieee-p1363'}).toString('base64url');
}

async function request(url: string, body?: URLSearchParams) {
  const res = await fetch(url,{method:body?'POST':'GET',body,redirect:'error',signal:AbortSignal.timeout(6000)});
  if (!res.ok) {
    await res.body?.cancel();
    check(false);
  }
  let length = 0;
  const chunks: Uint8Array[] = [];
  check(res.body);
  for await (const chunk of res.body) {
    length += chunk.length;
    check(length <= 65536);
    chunks.push(chunk);
  }
  return fields(JSON.parse(Buffer.concat(chunks).toString()));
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
    check(entry.expires > clock() && entry.keys.has(kid));
    return entry.keys.get(kid)!;
  }
  const seconds = () => Math.floor(clock()/1000);
  return async (name: ProviderName,client: GoogleClient | AppleClient,code: string,{nonce,verifier}: Challenge)=>{
    const provider = endpoints[name];
    const {id_token:jwt} = await request(provider.token,new URLSearchParams({
      client_id:client.id, redirect_uri:client.redirect, grant_type:'authorization_code',code,
      ...(name === 'google' ? {client_secret:(client as GoogleClient).secret,code_verifier:verifier} :
        {client_secret:appleSecret(client as AppleClient,seconds())})
    }));
    check(text(jwt,16384));
    const parts = jwt.split('.');
    check(parts.length === 3 && parts.every(p=>/^[\w-]+$/.test(p) &&
      Buffer.from(p,'base64url').toString('base64url') === p));
    const decode = (part: string) => fields(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.from(part,'base64url'))));
    const [header,data,sig] = parts, h = decode(header);
    check(h.alg === 'RS256' && text(h.kid,256) && !('crit' in h));
    const key = await signingKey(provider.keys,h.kid);
    check(verify('RSA-SHA256',Buffer.from(header+'.'+data),key,Buffer.from(sig,'base64url')));
    const c = decode(data), now = seconds();
    const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
    check(typeof c.iss === 'string' && provider.issuers.includes(c.iss) && aud.includes(client.id) &&
      aud.every(a=>typeof a === 'string') &&
      ((aud.length === 1 && c.azp === undefined) || c.azp === client.id));
    check(typeof c.exp === 'number' && typeof c.iat === 'number' && Number.isSafeInteger(c.exp) && c.exp > now && Number.isSafeInteger(c.iat) &&
      c.iat <= now+60 && c.iat >= now-360 && c.exp > c.iat &&
      (c.nbf === undefined || (typeof c.nbf === 'number' && Number.isSafeInteger(c.nbf) && c.nbf <= now)));
    check(c.nonce === nonce && text(c.sub,255) && text(c.email,254) &&
      (c.email_verified === true || (name === 'apple' && c.email_verified === 'true')));
    return {sub:c.sub,email:c.email};
  };
}
