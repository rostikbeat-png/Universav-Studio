import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { studio } from '../server/main.ts';
import { trustedOrigin } from '../server/oauth.ts';
import { googleProblem, providers } from '../server/oidc.ts';
import { project } from './project.mjs';

const rsa = generateKeyPairSync('rsa',{modulusLength:2048});
const ec = generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
const apple = 'https://appleid.apple.com', google = 'https://accounts.google.com';
const domain = 'https://music.example.org';
const settings = {
  APPLE_SERVICES_ID:'org.example.music',APPLE_KEY_ID:'ABCDEFGHIJ',APPLE_TEAM_ID:'1234567890',
  APPLE_PRIVATE_KEY:ec.privateKey.export({format:'pem',type:'pkcs8'}),
  APPLE_CALLBACK:domain+'/api/auth/apple/callback',
  GOOGLE_CLIENT_ID:'unit-client',GOOGLE_CLIENT_SECRET:'fixture'
};
let app,origin,now = Date.now(), tx, changes, exchanges = 0, reads = 0, rotated = false;
const seconds = () => Math.floor(now/1000);
const realFetch = globalThis.fetch;
const errors = [], log = [];
// The log of the server says why the last sign-in failed, once and in these words.
function reason(expected) {
  assert.equal(log.length,1,log.join('\n'));
  assert.match(log[0],/^\d{4}-\d\d-\d\dT[\d:.]+Z Google sign-in failed: /);
  const words = log.pop().split('failed: ')[1];
  if (expected instanceof RegExp) assert.match(words,expected); else assert.equal(words,expected);
}
// Test process only. No fallback to a network transport.
globalThis.fetch = async (url,options)=>{
  try {
    assert.equal(options.redirect,'error');
    assert.ok(options.signal);
    if (options.method === 'GET') {
      reads++;
      assert.equal(url,'https://www.googleapis.com/oauth2/v3/certs');
      return Response.json({keys:[{...rsa.publicKey.export({format:'jwk'}),alg:'RS256',use:'sig',kid:rotated?'two':'one'}]});
    }
    exchanges++;
    assert.equal(url,'https://oauth2.googleapis.com/token');
    const form = Object.fromEntries(options.body);
    assert.equal(form.grant_type,'authorization_code');
    assert.equal(form.code,'only-once');
    assert.equal(form.redirect_uri,tx.params.redirect_uri);
    assert.equal(form.client_id,tx.params.client_id);
    assert.equal(form.client_secret,'fixture');
    assert.equal(createHash('sha256').update(form.code_verifier).digest('base64url'),tx.params.code_challenge);
    if (changes.network) return new Response(changes.network,{status:changes.status ?? 400});
    if (changes.lost) throw new TypeError('fetch failed private',{cause:{code:'ECONNRESET'}});
    const input = encode({alg:'RS256',kid:rotated?'two':'one',...changes.header})+'.'+encode({
      iss:google,aud:form.client_id,exp:seconds()+300,iat:seconds(),nonce:tx.params.nonce,
      email_verified:true,email:tx.name+'@studio.invalid',sub:'same-sub',...changes.claims
    });
    const signature = sign('RSA-SHA256',Buffer.from(input),rsa.privateKey);
    if (changes.tamper) signature[0] ^= 1;
    return Response.json({id_token:input+'.'+signature.toString('base64url')});
  } catch (e) { if (!changes.lost) errors.push(e); throw e; }
};

async function begin(https=false,configured=true) {
  const env = configured ? {...settings} : {};
  if (https) env.STUDIO_HTTPS_ORIGIN = domain;
  env.STUDIO_AI_OWNER_EMAIL = 'google@studio.invalid';
  app = studio({file:':memory:',env,clock:()=>now,log:line=>log.push(line),provider:async()=>{throw Error('unexpected')}});
  app.listen(0,'127.0.0.1');
  await once(app,'listening');
  origin = https ? domain : 'http://127.0.0.1:'+app.address().port;
  // The port is known only now, so the server has started without the address of the callback and says so.
  assert.deepEqual(log.splice(0),configured ? ['Google sign-in is off: GOOGLE_CALLBACK is missing'] : []);
  if (configured) env.GOOGLE_CALLBACK = origin+'/api/auth/google/callback';
}
async function stop() {
  app.close();
  await once(app,'close');
}
function call(path,{body,cookie='',from=origin,type='application/json',host=new URL(origin).host}={}) {
  return new Promise((resolve,reject)=>{
    const req = request({hostname:'127.0.0.1',port:app.address().port,path:'/api/'+path,
      method:body===undefined?'GET':'POST',headers:{host,origin:from,cookie,'content-type':type}},res=>{
      let raw = '';
      res.on('data',chunk=>raw+=chunk);
      res.on('end',()=>resolve({status:res.statusCode,location:res.headers.location,
        cookies:res.headers['set-cookie']||[],data:raw && JSON.parse(raw)}));
    });
    req.on('error',reject);
    req.end(body);
  });
}
async function start(name='google') {
  const result = await call(`auth/${name}/start`,{body:'{}'});
  assert.equal(result.status,200);
  const url = new URL(result.data.url), params = Object.fromEntries(url.searchParams);
  assert.equal(params.redirect_uri,`${origin}/api/auth/${name}/callback`);
  assert.equal(params.response_type,'code');
  assert.ok(params.state && params.nonce && !params.client_secret && !params.code_verifier);
  assert.match(result.cookies[0],/HttpOnly.*Max-Age=300/);
  if (name === 'google') {
    assert.equal(url.origin+url.pathname,google+'/o/oauth2/v2/auth');
    assert.equal(params.scope,'openid email profile');
    assert.equal(params.prompt,'select_account');
    assert.equal(params.code_challenge_method,'S256');
    assert.match(result.cookies[0],/SameSite=Lax/);
    if (origin.startsWith('https:')) assert.match(result.cookies[0],/^__Host-.*Path=\/; HttpOnly; SameSite=Lax; Max-Age=300; Secure/);
  }
  tx = {name,params,cookie:result.cookies[0].split(';')[0]};
  changes = {};
}
async function callback(status='ok',extra={},options={}) {
  const params = new URLSearchParams({state:tx.params.state,code:'only-once',...extra});
  const result = await call(`auth/${tx.name}/callback`+'?'+params,
    {cookie:tx.cookie,...options});
  if (errors.length) throw errors[0];
  if (typeof status === 'number') assert.equal(result.status,status);
  else {
    assert.equal(result.status,303);
    assert.equal(result.location,'/#auth-'+status);
  }
  const session = result.cookies.find(c=>c.startsWith(origin===domain?'__Host-us05=':'us05='));
  assert.equal(!!session,status==='ok');
  if (session) {
    assert.match(session,/HttpOnly; SameSite=Strict/);
    if (origin===domain) assert.match(session,/^__Host-us05=[a-f0-9]{64}; Path=\/; HttpOnly; SameSite=Strict; Max-Age=86400; Secure$/);
    else assert.match(session,/^us05=[a-f0-9]{64}; Path=\/api;/);
    return session.split(';')[0];
  }
}
try {
  for (const bad of ['http://music.example.org','https://127.0.0.1','https://localhost',
    'https://app.localhost','https://[::1]','https://music.example.org/path']) assert.throws(()=>trustedOrigin(bad));
  // What the owner of the server reads after the start. It never quotes a setting: a key can stand in the wrong line.
  const at = 'http://localhost:8767', right = at+'/api/auth/google/callback', full = {GOOGLE_CLIENT_ID:'SECRET-id',GOOGLE_CLIENT_SECRET:'SECRET-key',GOOGLE_CALLBACK:right};
  for (const [env,words] of [[{},undefined],[{GOOGLE_CLIENT_ID:'',GOOGLE_CLIENT_SECRET:'',GOOGLE_CALLBACK:' '},undefined],[full,undefined],
    [{...full,GOOGLE_CLIENT_SECRET:''},'GOOGLE_CLIENT_SECRET is missing'],[{GOOGLE_CLIENT_ID:'SECRET-id'},'GOOGLE_CLIENT_SECRET, GOOGLE_CALLBACK is missing'],
    [{...full,GOOGLE_CLIENT_ID:'SECRET\nid'},'GOOGLE_CLIENT_ID cannot be used'],
    ...['http://127.0.0.1:8767/api/auth/google/callback',right+'/',right+' ','SECRET-key'].map(GOOGLE_CALLBACK=>[{...full,GOOGLE_CALLBACK},'GOOGLE_CALLBACK must be exactly '+right])]) {
    const problem = googleProblem(env,at);
    assert.equal(problem,words);
    assert.equal(!!providers(env,at).google,!problem && !!env.GOOGLE_CLIENT_ID,'the warning and the sign-in agree');
  }
  await begin(false,false);
  assert.deepEqual((await call('auth/providers')).data,{google:false});
  assert.equal((await call('auth/google/callback?state=x&code=y')).status,404);
  await stop();
  await begin();
  assert.deepEqual((await call('auth/providers')).data,{google:true});
  assert.equal((await call('auth/apple/start',{body:'{}'})).status,404);
  assert.equal((await call('auth/google/start',{body:'{}',from:apple})).status,403);
  assert.equal((await call('auth/google/callback?state=x&code=y')).location,'/#auth-failed');
  reason('unknown or expired attempt');
  await start();
  await callback('failed',{state:'wrong'});
  reason('unknown or expired attempt');
  await callback('failed',{}, {cookie:''});
  reason('no cookie of this attempt in the browser');
  assert.equal(exchanges,0);
  const session = await callback();
  assert.deepEqual(log,[]);
  await callback('failed');
  reason('unknown or expired attempt');
  assert.equal(exchanges,1);
  const me = (await call('me',{cookie:session})).data;
  assert.equal((await call('me',{cookie:'us05=invalid; '+session})).status,403);
  assert.equal(me.email,'google@studio.invalid');
  assert.equal(me.ai.models.length,3);
  assert.equal((await call('login',{body:JSON.stringify({email:me.email,password:'no-password-here'})})).status,401);
  await start();
  assert.equal((await call('me',{cookie:await callback()})).data.id,me.id);
  assert.equal(reads,1);
  // Google sends the user back with an error instead of a code.
  for (const [error,words] of [['access_denied','refused by Google: access_denied'],['PRIVATE words','refused by Google']]) {
    await start();
    await callback('failed',{error,error_description:'PRIVATE'});
    reason(words);
  }
  await start();
  now += 301000;
  await callback('failed');
  reason('unknown or expired attempt');
  assert.equal(exchanges,2);
  const local = {email:'local@studio.invalid',name:'Local',password:'only-a-test-password'};
  const registered = await call('register',{body:JSON.stringify(local)});
  assert.equal(registered.status,200);
  await start();
  changes.claims = {sub:'other',email:'LOCAL@studio.invalid'};
  await callback('collision');
  assert.equal((await call('me',{cookie:registered.cookies[0].split(';')[0]})).data.email,local.email);
  const time = 'time of the token, check the clock of the server', client = 'token is for another client';
  for (const [failure,words] of [[{tamper:true},'signature of the token'],
    [{network:'PRIVATE'},'token request, status 400'],
    [{network:'{"error":"invalid_client","error_description":"PRIVATE"}',status:401},'token request, status 401, invalid_client'],
    [{network:'{"error":"PRIVATE"}'},'token request, status 400'],[{network:'x'.repeat(9000),status:503},'token request, status 503'],
    [{lost:true},/^TypeError ECONNRESET at .*server\/oidc\.[jt]s:\d+:\d+/],
    [{header:{kid:'unknown'}},'unknown signing key'],[{header:{alg:'none'}},'form of the token'],
    ...[[{iss:apple},'issuer of the token'],[{aud:'other'},client],[{aud:['unit-client','other']},client],[{azp:'other'},client],[{exp:seconds()},time],
      [{iat:seconds()+120},time],[{iat:seconds()-500},time],[{nonce:'wrong'},'token of another attempt'],[{sub:''},'no usable profile in the token'],
      [{email_verified:false},'email is not verified by Google']].map(([claims,words])=>[{claims},words])]) {
    await start();
    changes = failure;
    await callback('failed');
    reason(words);
  }
  rotated = true;
  now += 11000;
  await start();
  await callback();
  assert.equal(reads,3);
  now += 61000;
  for (let i=0;i<20;i++) await start();
  assert.equal((await call('auth/google/start',{body:'{}'})).status,429);
  // Anybody can open the address of the callback. That must not fill the disk.
  assert.deepEqual(log,[]);
  for (let i=0;i<30;i++) await call('auth/google/callback?state=PRIVATE&code=PRIVATE');
  assert.equal(log.length,20);
  now += 60000;
  await call('auth/google/callback?state=x&code=y');
  assert.deepEqual([log.length,log[20].endsWith('Google sign-in failed: 10 more before')],[22,true]);
  assert.ok(!/PRIVATE|private|only-once|fixture|studio\.invalid/.test(log.join()));
  log.length = 0;
  await stop();
  await begin(true);
  assert.deepEqual((await call('auth/providers')).data,{google:true});
  assert.equal((await call('register',{body:JSON.stringify({name:'Public squatting test',email:'google@studio.invalid',password:'only-a-test-password'})})).status,403);
  assert.equal((await call('auth/providers',{host:'127.0.0.1'})).status,403);
  assert.equal((await call('logout',{from:apple,body:'{}'})).status,403);
  const before = exchanges;
  assert.equal((await call('auth/apple/start',{body:'{}'})).status,404);
  assert.equal((await call('auth/apple/callback?state=x&code=y')).status,404);
  assert.equal((await call('auth/apple/callback',{from:apple,body:'state=x',type:'application/x-www-form-urlencoded'})).status,403);
  assert.equal((await call('auth/apple/callback',{from:domain,body:'{}'})).status,404);
  await start();
  await callback('failed',{}, {cookie:''});
  await callback('failed',{state:'bad'});
  assert.equal(exchanges,before);
  changes.claims = {email:'first@studio.invalid',sub:'first-user'};
  const firstSession = await callback('ok',{user:'{"email":"untrusted@studio.invalid"}'});
  await callback('failed');
  assert.equal(exchanges,before+1);
  const firstUser = (await call('me',{cookie:firstSession})).data;
  assert.equal(firstUser.email,'first@studio.invalid');
  assert.equal((await call('me',{cookie:firstSession+'; '+firstSession})).status,403);
  assert.equal((await call('me',{cookie:'__Host-us05=invalid; '+firstSession})).status,403);
  assert.equal((await call('me',{cookie:firstSession.replace('__Host-us05=','us05=')})).status,401);
  assert.deepEqual(firstUser.ai.models,[]);
  await start('google');
  const other = await callback();
  assert.notEqual((await call('me',{cookie:other})).data.id,firstUser.id);
  const created = await call('projects',{cookie:firstSession,body:JSON.stringify({project})});
  assert.equal(created.status,200);
  assert.equal((await call('projects/'+created.data.id,{cookie:other})).status,404);
  const body = JSON.stringify(created.data);
  assert.equal((await call('analysis',{cookie:other,body})).status,404);
  assert.equal((await call('analysis',{cookie:firstSession,body})).data.quota.remaining,7);
  assert.equal((await call('me',{cookie:other})).data.quota.remaining,8);
  await start();
  changes.claims = {email:'first@studio.invalid',sub:'first-user'};
  const returning = await callback();
  assert.equal((await call('projects',{cookie:returning})).data[0].id,created.data.id);
  await start();
  changes.claims = {nonce:'bad'};
  await callback('failed');
  await start();
  changes.claims = {email_verified:'false'};
  await callback('failed');
  assert.ok(log.length && !/PRIVATE|only-once|fixture|invalid|first/.test(log.join()),log.join('\n'));
  console.log('PASS isolated Google code flow, retired Apple routes, PKCE, RS256, cache/rotation, claims, browser binding, replay, collision, isolation, limits');
} finally {
  globalThis.fetch = realFetch;
  if (app?.listening) await stop();
}
