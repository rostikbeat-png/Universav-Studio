import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import { createHash, generateKeyPairSync, sign, verify } from 'node:crypto';
import { studio } from '../server/main.mjs';
import { trustedOrigin } from '../server/oauth.mjs';
import { project } from './project.mjs';

const rsa = generateKeyPairSync('rsa',{modulusLength:2048});
const ec = generateKeyPairSync('ec',{namedCurve:'prime256v1'});
const encode = obj => Buffer.from(JSON.stringify(obj)).toString('base64url');
const decode = value => JSON.parse(Buffer.from(value,'base64url'));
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
const errors = [];
// Test process only. No fallback to a network transport.
globalThis.fetch = async (url,options)=>{
  try {
    const isApple = tx.name === 'apple';
    assert.equal(options.redirect,'error');
    assert.ok(options.signal);
    if (options.method === 'GET') {
      reads++;
      assert.equal(url,isApple ? apple+'/auth/keys' : 'https://www.googleapis.com/oauth2/v3/certs');
      return Response.json({keys:[{...rsa.publicKey.export({format:'jwk'}),alg:'RS256',use:'sig',kid:rotated?'two':'one'}]});
    }
    exchanges++;
    assert.equal(url,isApple ? apple+'/auth/token' : 'https://oauth2.googleapis.com/token');
    const form = Object.fromEntries(options.body);
    assert.equal(form.grant_type,'authorization_code');
    assert.equal(form.code,'only-once');
    assert.equal(form.redirect_uri,tx.params.redirect_uri);
    assert.equal(form.client_id,tx.params.client_id);
    if (isApple) {
      const [h,p,s] = form.client_secret.split('.');
      assert.deepEqual(decode(h),{alg:'ES256',kid:settings.APPLE_KEY_ID});
      assert.deepEqual(decode(p),{iss:settings.APPLE_TEAM_ID,sub:settings.APPLE_SERVICES_ID,
        aud:apple,iat:seconds(),exp:seconds()+300});
      assert.ok(verify('sha256',Buffer.from(h+'.'+p),{key:ec.publicKey,dsaEncoding:'ieee-p1363'},Buffer.from(s,'base64url')));
    } else {
      assert.equal(form.client_secret,'fixture');
      assert.equal(createHash('sha256').update(form.code_verifier).digest('base64url'),tx.params.code_challenge);
    }
    if (changes.network) return new Response('private failure',{status:400});
    const input = encode({alg:'RS256',kid:rotated?'two':'one',...changes.header})+'.'+encode({
      iss:isApple?apple:google,aud:form.client_id,exp:seconds()+300,iat:seconds(),nonce:tx.params.nonce,
      email_verified:isApple?'true':true,email:tx.name+'@studio.invalid',sub:'same-sub',...changes.claims
    });
    const signature = sign('RSA-SHA256',Buffer.from(input),rsa.privateKey);
    if (changes.tamper) signature[0] ^= 1;
    return Response.json({id_token:input+'.'+signature.toString('base64url')});
  } catch (e) { errors.push(e); throw e; }
};

async function begin(https=false,configured=true) {
  const env = configured ? {...settings} : {};
  if (https) env.STUDIO_HTTPS_ORIGIN = domain;
  env.STUDIO_AI_OWNER_EMAIL = 'google@studio.invalid';
  app = studio({file:':memory:',env,clock:()=>now,provider:async()=>{throw Error('unexpected')}});
  app.listen(0,'127.0.0.1');
  await once(app,'listening');
  origin = https ? domain : 'http://127.0.0.1:'+app.address().port;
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
  } else {
    assert.equal(url.origin+url.pathname,apple+'/auth/authorize');
    assert.equal(params.scope,'email name');
    assert.equal(params.prompt,undefined);
    assert.equal(params.response_mode,'form_post');
    assert.match(result.cookies[0],/^__Host-.*Path=\/; HttpOnly; SameSite=None; Max-Age=300; Secure/);
  }
  tx = {name,params,cookie:result.cookies[0].split(';')[0]};
  changes = {};
}
async function callback(status='ok',extra={},options={}) {
  const params = new URLSearchParams({state:tx.params.state,code:'only-once',...extra});
  const result = await call(`auth/${tx.name}/callback`+(tx.name==='google'?'?'+params:''),
    {cookie:tx.cookie,...(tx.name==='apple' && {body:String(params),from:apple,type:'application/x-www-form-urlencoded'}),...options});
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
  await begin(false,false);
  assert.deepEqual((await call('auth/providers')).data,{google:false,apple:false});
  assert.equal((await call('auth/google/callback?state=x&code=y')).status,404);
  await stop();
  await begin();
  assert.deepEqual((await call('auth/providers')).data,{google:true,apple:false});
  assert.equal((await call('auth/apple/start',{body:'{}'})).status,404);
  assert.equal((await call('auth/google/start',{body:'{}',from:apple})).status,403);
  assert.equal((await call('auth/google/callback?state=x&code=y')).location,'/#auth-failed');
  await start();
  await callback('failed',{state:'wrong'});
  await callback('failed',{}, {cookie:''});
  assert.equal(exchanges,0);
  const session = await callback();
  await callback('failed');
  assert.equal(exchanges,1);
  const me = (await call('me',{cookie:session})).data;
  assert.equal((await call('me',{cookie:'us05=invalid; '+session})).status,403);
  assert.equal(me.email,'google@studio.invalid');
  assert.equal(me.ai.models.length,3);
  assert.equal((await call('login',{body:JSON.stringify({email:me.email,password:'no-password-here'})})).status,401);
  await start();
  assert.equal((await call('me',{cookie:await callback()})).data.id,me.id);
  assert.equal(reads,1);
  await start();
  now += 301000;
  await callback('failed');
  assert.equal(exchanges,2);
  const local = {email:'local@studio.invalid',name:'Local',password:'only-a-test-password'};
  const registered = await call('register',{body:JSON.stringify(local)});
  assert.equal(registered.status,200);
  await start();
  changes.claims = {sub:'other',email:'LOCAL@studio.invalid'};
  await callback('collision');
  assert.equal((await call('me',{cookie:registered.cookies[0].split(';')[0]})).data.email,local.email);
  for (const failure of [{tamper:true},{network:true},{header:{kid:'unknown'}},{header:{alg:'none'}},
    ...[{iss:apple},{aud:'other'},{aud:['unit-client','other']},{azp:'other'},{exp:seconds()},
      {iat:seconds()+120},{iat:seconds()-500},{nonce:'wrong'},{sub:''},{email_verified:false}].map(claims=>({claims}))]) {
    await start();
    changes = failure;
    await callback('failed');
  }
  rotated = true;
  now += 11000;
  await start();
  await callback();
  assert.equal(reads,3);
  now += 61000;
  for (let i=0;i<20;i++) await start();
  assert.equal((await call('auth/google/start',{body:'{}'})).status,429);
  await stop();
  await begin(true);
  assert.deepEqual((await call('auth/providers')).data,{google:true,apple:true});
  assert.equal((await call('register',{body:JSON.stringify({name:'Public squatting test',email:'google@studio.invalid',password:'only-a-test-password'})})).status,403);
  assert.equal((await call('auth/providers',{host:'127.0.0.1'})).status,403);
  assert.equal((await call('logout',{from:apple,body:'{}'})).status,403);
  const before = exchanges;
  await start('apple');
  await callback(403,{}, {from:domain});
  await callback(403,{}, {type:'application/json'});
  await callback(400,{unrelated:'data'});
  await callback('failed',{}, {cookie:''});
  await callback('failed',{state:'bad'});
  assert.equal(exchanges,before);
  const appleSession = await callback('ok',{user:'{"email":"untrusted@studio.invalid"}'});
  await callback('failed');
  assert.equal(exchanges,before+1);
  const appleUser = (await call('me',{cookie:appleSession})).data;
  assert.equal(appleUser.email,'apple@studio.invalid');
  assert.equal((await call('me',{cookie:appleSession+'; '+appleSession})).status,403);
  assert.equal((await call('me',{cookie:'__Host-us05=invalid; '+appleSession})).status,403);
  assert.equal((await call('me',{cookie:appleSession.replace('__Host-us05=','us05=')})).status,401);
  assert.deepEqual(appleUser.ai.models,[]);
  await start('google');
  const other = await callback();
  assert.notEqual((await call('me',{cookie:other})).data.id,appleUser.id);
  const created = await call('projects',{cookie:appleSession,body:JSON.stringify({project})});
  assert.equal(created.status,200);
  assert.equal((await call('projects/'+created.data.id,{cookie:other})).status,404);
  const body = JSON.stringify(created.data);
  assert.equal((await call('analysis',{cookie:other,body})).status,404);
  assert.equal((await call('analysis',{cookie:appleSession,body})).data.quota.remaining,7);
  assert.equal((await call('me',{cookie:other})).data.quota.remaining,8);
  await start('apple');
  const returning = await callback();
  assert.equal((await call('projects',{cookie:returning})).data[0].id,created.data.id);
  await start('apple');
  changes.claims = {nonce:'bad'};
  await callback('failed');
  await start('apple');
  changes.claims = {email_verified:'false'};
  await callback('failed');
  console.log('PASS isolated Google/Apple code flows, PKCE, ES256, RS256, cache/rotation, claims, browser binding, replay, collision, isolation, limits');
} finally {
  globalThis.fetch = realFetch;
  if (app?.listening) await stop();
}
