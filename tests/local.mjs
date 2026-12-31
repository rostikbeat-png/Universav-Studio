import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { studio } from '../server/main.ts';
import { project } from './project.mjs';

const dir = mkdtempSync(resolve('tests/local-'));
const file = resolve(dir,'test.sqlite');
let now = Date.UTC(2026,1,1,23,59), app, origin;
const log = [];
async function begin() {
  app = studio({file:pathToFileURL(file),daily:2,clock:()=>now,log:line=>log.push(line)});
  app.listen(0,'127.0.0.1');
  await once(app,'listening');
  origin = `http://127.0.0.1:${app.address().port}`;
}
async function stop() {
  app.close();
  await once(app,'close');
}
async function call(path,method='GET',cookie='',data,expected=200,from=origin) {
  const res = await fetch(origin+'/api/'+path,{method,headers:{
    origin:from,cookie,'content-type':'application/json'
  },body:typeof data === 'string'?data:JSON.stringify(data)});
  const body = await res.json();
  assert.equal(res.status,expected,`${method} ${path}: ${res.status} ${body.error||''}`);
  return {body,cookie:res.headers.get('set-cookie')?.split(';')[0],flags:res.headers.get('set-cookie')};
}
const a = {name:'Test A',email:' A@studio.invalid ',password:randomBytes(20).toString('hex')};
const b = {...a,name:'Test B',email:'b@studio.invalid'};
try {
  await begin();
  for(const [path,local] of [['/',true],['/offline',false]]){
    const res=await fetch(origin+path);assert.equal(res.status,200);
    const html=await res.text();
    assert.equal(/<html data-local="true" lang=/.test(html),local);
    assert.ok(html.includes('Universal Studio 0.18'));
  }
  // The browser keeps the page and asks whether it changed. Answers about people are never kept.
  const page=await fetch(origin+'/',{headers:{'accept-encoding':'gzip'}}), tag=page.headers.get('etag');
  assert.equal(page.headers.get('cache-control'),'no-cache');assert.equal(page.headers.get('content-encoding'),'gzip');
  assert.ok((await page.text()).includes('Universal Studio 0.18'));
  const same=await fetch(origin+'/',{headers:{'if-none-match':tag}});
  assert.equal(same.status,304);assert.ok(same.headers.get('content-security-policy').includes("default-src 'none'"));
  const plain=await fetch(origin+'/',{headers:{'accept-encoding':'gzip;q=0','if-none-match':'"old"'}});
  assert.equal(plain.status,200);assert.equal(plain.headers.get('content-encoding'),null);await plain.arrayBuffer();
  assert.equal((await fetch(origin+'/api/health')).headers.get('cache-control'),'no-store');
  await call('projects','GET','',undefined,401);
  await call('projects','POST','us05='+'a'.repeat(64),{project},401);
  await call('register','POST','',a,403,'http://127.0.0.1:1');
  await call('register','POST','','{',400);
  await call('register','POST','',{...a,email:'bad'},400);
  await call('register','POST','',{...a,password:'tiny'},400);
  await call('register','POST','',{...a,name:'x'.repeat(5000)},413);
  const reg = await call('register','POST','',a);
  assert.match(reg.flags,/HttpOnly; SameSite=Strict/);
  await call('register','POST','',{...a,email:'a@STUDIO.invalid'},409);
  await call('logout','POST',reg.cookie,{});
  await call('me','GET',reg.cookie,undefined,401);
  await call('login','POST','',{...a,password:a.password+'x'},401);
  const A = (await call('login','POST','',a)).cookie;
  const B = (await call('register','POST','',b)).cookie;
  await call('vst','POST',A,{},403);
  const db = new DatabaseSync(file,{readOnly:true});
  const stored = db.prepare('select salt,hash from users').all();
  assert.notEqual(stored[0].salt,stored[1].salt);
  assert.equal(stored[0].hash.length,64);
  assert.ok(!db.prepare('select hash from sessions').all().some(s=>A.includes(s.hash)));
  db.close();
  await call('projects','POST',A,{project:{...project,bpm:-3}},400);
  const created = (await call('projects','POST',A,{project})).body;
  assert.notEqual(created.id,project.id);
  const path = 'projects/'+created.id;
  assert.deepEqual((await call('projects','GET',B)).body,[]);
  for (const m of ['GET','PUT','PATCH','DELETE'])
    await call(path,m,B,m==='GET'?undefined:{...created,project},404);
  await call('analysis','POST',B,created,404);
  await call('analysis','POST',A,{id:created.id,version:99},409);
  const saved = (await call(path,'PUT',A,{version:1,project:{...project,bpm:110}})).body;
  await call(path,'PUT',A,{version:1,project},409);
  {
    // A create request repeated with the same key returns the same project.
    const key='11111111-2222-4333-8444-555555555555', before=(await call('projects','GET',A)).body.length;
    const one=(await call('projects','POST',A,{project,key})).body, again=(await call('projects','POST',A,{project,key})).body;
    assert.deepEqual([one.id,again.id,again.version],[key,key,1]);
    assert.equal((await call('projects','GET',A)).body.length,before+1);
    // Another account cannot reach or reveal that project by guessing the key.
    const foreign=(await call('projects','POST',B,{project,key})).body;
    assert.notEqual(foreign.id,key);
    const odd=(await call('projects','POST',A,{project,key:'../x'})).body;
    assert.match(odd.id,/^[0-9a-f-]{36}$/);
    for(const [who,id] of [[A,key],[B,foreign.id],[A,odd.id]])await call('projects/'+id,'DELETE',who,{version:1});
    // The key of a project in the trash is not reused.
    const later=(await call('projects','POST',A,{project,key})).body;
    assert.notEqual(later.id,key);
    await call('projects/'+later.id,'DELETE',A,{version:1});
    for(const [who,id] of [[A,key],[A,odd.id],[A,later.id],[B,foreign.id]])await call('library/purge','POST',who,{id});
  }
  const current = (await call(path,'PATCH',A,{version:saved.version,name:'Version 3'})).body;
  assert.equal((await call('analysis','POST',A,current)).body.quota.remaining,1);
  await stop();
  // Recreate the v0.4 schema on this populated test file before restart.
  const legacy = new DatabaseSync(file);
  legacy.exec('DROP TABLE identities');
  legacy.close();
  await begin();
  const migrated = new DatabaseSync(file,{readOnly:true});
  assert.equal(migrated.prepare('SELECT count(*) AS n FROM identities').get().n,0);
  migrated.close();
  assert.equal((await call('me','GET',A)).body.quota.remaining,1);
  await call('login','POST','',b);
  const opened = (await call(path,'GET',A)).body.project;
  assert.deepEqual(opened,{...project,bpm:110,name:'Version 3',id:created.id});
  assert.equal((await call('projects','GET',A)).body.length,1);
  const race = await Promise.all([1,2,3].map(async()=> {
    const r = await fetch(origin+'/api/analysis',{method:'POST',headers:{cookie:A,origin,
      'content-type':'application/json'},body:JSON.stringify(current)});
    await r.json();
    return r.status;
  }));
  assert.deepEqual(race.sort(),[200,429,429]);
  assert.equal((await call('me','GET',B)).body.quota.remaining,2);
  assert.equal((await call('me','GET',A)).body.quota.remaining,0);
  now += 120000;
  assert.equal((await call('analysis','POST',A,current)).body.quota.remaining,1);
  const lib=(op,cookie,body={},status=200)=>call('library/'+op,'POST',cookie,body,status);
  const grant={id:created.id,email:b.email};
  await lib('invite',B,grant,404);
  assert.equal((await lib('invite',A,grant)).body.length,1);
  assert.ok((await call('projects','GET',B)).body[0].shared);
  assert.equal((await call(path,'GET',B)).body.project.name,current.name);
  await lib('members',B,grant,403);
  await call(path,'DELETE',B,current,403);
  const changed=await call(path,'PUT',B,{version:current.version,project:{...project,memo:'Live',tracks:project.tracks.map(t=>({...t,rack:[{id:'eq8',on:true,gains:[1,0,3,-2,0,2,1,-1],v:1}]}))}});
  assert.equal((await lib('revision',A,grant)).body.version,changed.body.version);
  // The limiter algorithm is saved with the project, anything but a boolean is refused.
  const limited=smooth=>({version:changed.body.version,project:{...project,memo:'Live',master:{...project.master,rack:[{id:'limit',on:true,v:.92,smooth}]}}});
  await call(path,'PUT',B,limited('yes'),400);
  const chosen=await call(path,'PUT',B,limited(true));
  assert.equal((await call(path,'GET',A)).body.project.master.rack[0].smooth,true);
  changed.body=chosen.body;
  // Automation curves, the numbers of newer effects, sidechain links and crossfades are saved as they are, wrong ones are refused.
  const curve=[{s:0,v:.5},{s:64,v:1}];
  const mixed=(strip={},effect={},note={})=>({version:changed.body.version,project:{...project,memo:'Live',master:{...project.master,curves:{vol:curve}},
    tracks:project.tracks.map((t,i)=>i?t:{...t,link:'k1',curves:{vol:curve,pan:[{s:0,v:-1}]},...strip,notes:[{n:60,s:0,d:4,v:.8,cross:true,...note}],
      rack:[{id:'filter',v:.5,on:true,set:{type:1,res:.4},curve,...effect}]})}});
  for(const wrong of [mixed({curves:{vol:[{s:0,v:9}]}}),mixed({curves:{}}),mixed({link:'<b>'}),mixed({},{set:{res:5}}),mixed({},{set:{other:1}}),mixed({},{source:'k1'}),
    mixed({},{curve:[{s:9,v:0},{s:1,v:0}]}),mixed({},{},{cross:1})])await call(path,'PUT',B,wrong,400);
  const sent=mixed(),kept=await call(path,'PUT',B,sent),back=(await call(path,'GET',A)).body.project;
  assert.deepEqual([back.tracks[0],back.master.curves],[sent.project.tracks[0],sent.project.master.curves]);
  changed.body=kept.body;
  await call(path,'PUT',A,{version:current.version,project},409);
  await lib('revoke',A,grant);
  await call(path,'GET',B,undefined,404);
  await call(path,'DELETE',A,changed.body);
  assert.equal((await lib('bin',A)).body.length,1);
  await lib('restore',B,grant,404);
  const restored=(await lib('restore',A,grant)).body;
  assert.equal((await call('projects/'+restored.id,'GET',A)).body.project.memo,'Live');
  const cloned=(await lib('copy',A,{id:restored.id,version:restored.version})).body;
  assert.notEqual(cloned.id,restored.id);
  for(const r of [restored,cloned])await call('projects/'+r.id,'DELETE',A,r);
  await lib('purge',A,{id:cloned.id});
  assert.equal((await lib('bin',A)).body.length,1);
  console.log('PASS sharing, revoke, conflict, restore, independent duplicate, bin');

  // A project comes back from the trash as it was: the same address and version, its members and its chat.
  {
    const team=(await call('projects','POST',A,{project})).body,at='projects/'+team.id,say=(who,text)=>call(at+'/chat','POST',who,{message:{id:crypto.randomUUID(),role:'user',text}});
    const seen=async who=>(await call(at+'/chat','GET',who)).body.messages.map(m=>[m.text,m.mine]);
    await lib('invite',A,{id:team.id,email:b.email});
    await say(A,'Перше');await say(B,'Друге');await say(A,'Третє');
    const last=(await call(at,'PUT',B,{version:team.version,project:{...project,memo:'Team'}})).body;
    for(const role of ['editor','listener']){
      await lib('role',A,{id:team.id,email:b.email,role});
      await call(at,'DELETE',A,last);
      for(const who of [A,B]){await call(at,'GET',who,undefined,404);await call(at+'/chat','GET',who,undefined,404);}
      await lib('restore',B,{id:team.id},404);
      const back=(await lib('restore',A,{id:team.id})).body;
      assert.deepEqual([back.id,back.version],[team.id,last.version]);
      assert.equal((await call(at,'GET',B)).body.project.memo,'Team');
      assert.deepEqual((await lib('members',A,{id:team.id})).body.map(m=>[m.email,m.role]),[[b.email,role]]);
      assert.deepEqual(await seen(A),[['Перше',true],['Друге',false],['Третє',true]]);
      assert.deepEqual(await seen(B),[['Перше',false],['Друге',true],['Третє',false]]);
    }
    await call(at,'DELETE',A,last);
    await lib('purge',A,{id:team.id});
    await lib('restore',A,{id:team.id},404);
    console.log('PASS restore from the trash keeps the address, version, members and chat of a project');
  }

  // An unexpected failure leaves a line for the owner of the server, without anything of the user in it.
  {
    assert.deepEqual(log,[],'refused requests are not failures');
    const row=(await call('projects','POST',A,{project})).body,at='projects/'+row.id;
    const broken=data=>{const db=new DatabaseSync(file);db.prepare('UPDATE projects SET data=? WHERE id=?').run(data,row.id);db.close();};
    broken('Private words {\n    at secret/place.ts:1:1');
    assert.deepEqual((await call(at,'GET',A,undefined,500)).body,{error:'Помилка локального сервера'});
    assert.equal(log.length,1);
    assert.match(log[0],/^2026-\d\d-\d\dT[\d:.]+Z 500 GET \/api\/projects\/:id SyntaxError at .*server\/projects\.[jt]s:\d+:\d+/);
    for(const word of ['Private','secret',row.id])assert.ok(!log[0].includes(word),log[0]);
    // A page that asks again and again does not fill the disk.
    for(let i=0;i<30;i++)await call(at,'GET',A,undefined,500);
    assert.equal(log.length,20);
    now+=60000;
    await call(at,'GET',A,undefined,500);
    assert.deepEqual([log.length,log[20].endsWith('500 and 11 more before')],[22,true]);
    broken(JSON.stringify(project));
    await call(at,'DELETE',A,row);await lib('purge',A,{id:row.id});
    console.log('PASS log of failures: route and place in the code, no data of the user, at most 20 lines a minute');
  }

  await call(path,'GET',A,undefined,404);
  for (let i=0;i<64;i++) await call('projects','POST',A,{project});
  await call('projects','POST',A,{project},413);
  assert.equal((await call('projects','GET',B)).body.length,0);
  for(let i=0;i<20;i++) await call('login','POST','',{},400);
  await call('login','POST','',a,429);
  console.log('PASS auth, isolation, validation, CRUD/restart, synthetic v0.4 migration, concurrency, UTC rollover, throttling');
} finally {
  if (app?.listening) await stop();
  rmSync(dir,{recursive:true,force:true});
}
