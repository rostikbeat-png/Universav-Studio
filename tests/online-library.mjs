import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { studio } from '../server/main.mjs';

const VCSL='c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e', SG='dbfd6ec52d4ed53b60bdbea5fc6adf295127c027';
const piano='Chordophones/Zithers/Grand Piano, Kawai/Sustains/GPiano_sus_C4_v2_rr1_Player.wav';
const pianoLow='Chordophones/Zithers/Grand Piano, Kawai/Sustains/GPiano_sus_C#-1_v2_rr1_Player.wav';
const clap='Idiophones/Struck Idiophones/Claps/Clap_rr1.wav';
const fsa='stargate-sample-pack/fugue-state-audio/drums/kicks/synthkit-kick.wav';
const noise='stargate-sample-pack/stargate/noise/pink-plain.wav';
const CC0='https://creativecommons.org/publicdomain/zero/1.0/';
const data=Buffer.alloc(244);
data.write('RIFF',0); data.writeUInt32LE(data.length-8,4); data.write('WAVEfmt ',8);
data.writeUInt32LE(16,16); data.writeUInt16LE(1,20); data.writeUInt16LE(1,22);
data.writeUInt32LE(44100,24); data.writeUInt32LE(88200,28); data.writeUInt16LE(2,32);
data.writeUInt16LE(16,34); data.write('data',36); data.writeUInt32LE(200,40);
const sha=createHash('sha1').update('blob '+data.length+'\0').update(data).digest('hex');
const blob=(path,more={})=>({path,size:data.length,sha,type:'blob',mode:'100644',...more});
const vTree={sha:VCSL,truncated:false,tree:[
  blob(piano),blob(pianoLow),blob(clap),blob('Chordophones/Zithers/Grand Piano, Kawai/Loops/Piano_C4.wav'),
  blob('Chordophones/Zithers/Grand Piano, Kawai/Unknown/GrandPiano.wav'),
  blob('Aerophones/Reed Aerophones/Tenor Saxophone/Riffs/Sax_C4.wav'),
  blob('Idiophones/Struck Idiophones/Claps/../../evil.wav'),
  blob('Idiophones/Struck Idiophones/Claps/big.wav',{size:100_000_000}),
  blob('Idiophones/Struck Idiophones/Claps/link.wav',{mode:'120000'}),
  blob('Unknown/Other/Claps/Clap_rr2.wav'),
  ...Array.from({length:26},(_,i)=>blob('Idiophones/Struck Idiophones/Claps/Clap_rr'+(i+2)+'.wav'))
]};
const sTree={sha:SG,truncated:false,tree:[blob(fsa),blob(noise),
  blob('stargate-sample-pack/fugue-state-audio/loops/120-crossed.wav'),
  blob('stargate-sample-pack/freesound/drums/clap/other.wav'),
  blob('stargate-sample-pack/fugue-state-audio/guitar-fx/a-dive1.wav'),
  blob('stargate-sample-pack/microlag/One-Shots/Vocals/December.wav'),
  blob('stargate-sample-pack/fugue-state-audio/drums/kicks/demo.wav')]};
const safe={
  source:'freesound',provider:'freesound',category:'sound_effect',license:'cc0',license_version:'1.0',
  license_url:CC0,mature:false,title:'Door click',creator:'Test Author',tags:[{name:'door'},{name:'foley'}],
  duration:500,filesize:44144,filetype:'wav',id:'babebabe-1234-1234-1234-acde00000000',
  foreign_landing_url:'https://freesound.org/people/Test-Author/sounds/12345/'
};
const unsafe=[
  {category:'music'}, {category:['sound_effect','music']}, {license:'by'}, {license_url:'https://evil.invalid/'},
  {source:'jamendo'}, {provider:'unknown'}, {duration:30001}, {duration:null}, {mature:true}, {mature:null},
  {title:'Door soundtrack'}, {tags:[{name:'foley'},{name:'melody'}]},
  {foreign_landing_url:'https://freesound.org.evil.invalid/people/test/sounds/123/'},
  {foreign_landing_url:'https://freesound.org/people/test/sounds/123/?q=http://evil'}, {genres:['pop']},
  {audio_set:{title:'Album'}}, {unstable__sensitivity:true}, {creator:'Unknown'}, {tags:[] ,title:'unclear'}
];
let audioMode='ok',calls=[],catalogError=false,openverseError=false;
const responseJSON = x=>new Response(JSON.stringify(x),{headers:{'Content-Type':'application/json'}});
async function soundFetch(url, options) {
  calls.push({url,options});
  const u=new URL(url);
  assert.equal(options.redirect,'error'); assert.equal(options.credentials,'omit');
  assert.equal(options.headers.Authorization,undefined); assert.equal(options.headers.Cookie,undefined);
  assert.ok(options.signal instanceof AbortSignal);
  if(u.hostname==='api.github.com') {
    assert.equal(u.search,'?recursive=1');
    assert.match(u.pathname,new RegExp('^/repos/(?:sgossner/VCSL/git/trees/'+VCSL+'|stargatedaw/stargate-sample-pack/git/trees/'+SG+')$'));
    if(catalogError) return responseJSON({...vTree,truncated:true});
    return responseJSON(u.pathname.includes(VCSL)?vTree:sTree);
  }
  if(u.hostname==='api.openverse.org') {
    assert.equal(u.pathname,'/v1/audio/');
    assert.equal(u.searchParams.get('category'),'sound_effect'); assert.equal(u.searchParams.get('license'),'cc0');
    assert.equal(u.searchParams.get('source'),'freesound'); assert.equal(u.searchParams.get('mature'),'false');
    assert.equal(u.searchParams.get('unstable__include_sensitive_results'),null);
    if(openverseError) return new Response('limit',{status:429});
    return responseJSON({page:Number(u.searchParams.get('page')),page_count:3,result_count:20,
      results:[safe,...unsafe.map(x=>({...safe,...x}))]});
  }
  assert.equal(u.hostname,'raw.githubusercontent.com');
  assert.ok(u.pathname.startsWith('/sgossner/VCSL/'+VCSL+'/')||u.pathname.startsWith('/stargatedaw/stargate-sample-pack/'+SG+'/'));
  if(audioMode==='network') throw new TypeError('network');
  if(audioMode==='redirect') return Response.redirect('http://127.0.0.1/',302);
  if(audioMode==='type') return new Response(data,{headers:{'content-type':'text/html'}});
  if(audioMode==='header') return new Response(data,{headers:{'content-type':'audio/wav','content-length':'100000000'}});
  if(audioMode==='stream') return new Response(new Uint8Array(data.length+1),{headers:{'content-type':'audio/wav'}});
  if(audioMode==='magic') return new Response(Buffer.alloc(data.length),{headers:{'content-type':'audio/wav'}});
  if(audioMode==='structure') {const bad=Buffer.from(data);bad.writeUInt32LE(0,40);return new Response(bad,{headers:{'content-type':'audio/wav'}});}
  if(audioMode==='hash') {const bad=Buffer.from(data);bad[44]=1;return new Response(bad,{headers:{'content-type':'audio/wav'}});}
  return new Response(data,{headers:{'content-type':'audio/wav'}});
}
let now=Date.UTC(2026,1,1,13), app=studio({file:':memory:',daily:2,clock:()=>now,soundFetch});
app.listen(0,'127.0.0.1'); await once(app,'listening');
const origin='http://127.0.0.1:'+app.address().port;
async function call(path,body,cookie,status=200,extra={}) {
  const response=await fetch(origin+'/api/'+path,{method:body===undefined?'GET':'POST',
    headers:{origin,cookie:cookie||'','content-type':'application/json',...extra},body:JSON.stringify(body)});
  const type=response.headers.get('content-type'), result=type?.startsWith('audio/')?
    Buffer.from(await response.arrayBuffer()):await response.json();
  assert.equal(response.status,status, path+' -> '+JSON.stringify(result));
  return {body:result,cookie:response.headers.get('set-cookie')?.split(';')[0],type,response};
}
try {
  const register=async name=>call('register',{name,email:name+'@studio.invalid',password:randomBytes(18).toString('hex')});
  const a=await register('a'), b=await register('b'), A=a.cookie,B=b.cookie;
  const req={q:'',source:'vcsl',page:1};
  await call('sounds/search',req,'',401);
  await call('sounds/search',req,A,403,{origin:'http://evil.invalid'});
  await call('sounds/search',req,A,403,{'x-studio-user':'999'});
  await call('sounds/search',{...req,source:'evil'},A,400);
  await call('sounds/search',{...req,q:'http://evil'},A,400);
  await call('sounds/search',{...req,page:0},A,400);
  await call('sounds/search',{...req,page:201},A,400);
  await call('sounds/search',{...req,extra:true},A,400);
  await call('sounds/search',{...req,source:'openverse'},A,400);
  assert.equal(calls.length,0);
  assert.equal((await call('me',undefined,A)).body.quota.remaining,2);
  const first=(await call('sounds/search',req,A)).body;
  assert.equal(first.page,1); assert.equal(first.total,29); assert.equal(first.pages,2); assert.equal(first.items.length,24);
  const second=(await call('sounds/search',{...req,page:2},A)).body;
  assert.equal(second.items.length,5);
  assert.equal(new Set([...first.items,...second.items].map(x=>x.name)).size,29);
  assert.equal(calls.filter(x=>x.url.includes('git/trees')).length,1);
  assert.equal(calls.filter(x=>x.url.includes('raw.githubusercontent')).length,0);
  assert.ok(first.items.every(x=>x.available&&x.source==='vcsl'&&x.license==='CC0'&&x.format==='wav'&&x.size===data.length));
  const results=(await call('sounds/search',{...req,q:'PIANO C4'},A)).body.items;
  assert.equal(results.length,1); assert.equal(results[0].n,60);
  assert.equal((await call('sounds/search',{...req,q:'piano C#-1'},A)).body.items[0].n,1);
  const claps=(await call('sounds/search',{...req,q:'clap'},A)).body;
  assert.equal(claps.total,27); assert.ok(claps.items.every(x=>x.n===null));
  const id=results[0].id;
  await call('sounds/audio',{id:'https://raw.githubusercontent.com/foo'},A,400);
  await call('sounds/audio',{id,url:'http://127.0.0.1'},A,400);
  await call('sounds/audio',{id},B,404);
  assert.equal(calls.filter(x=>x.url.includes('raw.githubusercontent')).length,0);
  const audio=await call('sounds/audio',{id},A);
  assert.equal(audio.type,'audio/wav'); assert.deepEqual(audio.body,data);
  assert.equal(audio.response.headers.get('x-content-type-options'),'nosniff');
  assert.ok(calls.at(-1).url.includes('C4_v2_rr1_Player.wav'));
  for(const [mode,status] of [['network',502],['redirect',502],['type',502],['header',413],['stream',413],
    ['magic',502],['structure',502],['hash',502]]) {
    audioMode=mode; await call('sounds/audio',{id},A,status);
  }
  audioMode='ok';
  const sg=(await call('sounds/search',{...req,source:'stargate'},A)).body;
  assert.equal(sg.total,2); assert.ok(sg.items.every(x=>x.source==='stargate'&&x.n===null&&x.available));
  await call('sounds/audio',{id:sg.items[0].id},A);
  assert.equal((await call('sounds/search',{...req,source:'stargate',q:'kick'},A)).body.total,1);
  const ov=(await call('sounds/search',{q:'door',source:'openverse',page:1},A)).body;
  assert.equal(ov.items.length,1); assert.equal(ov.items[0].creator,'Test Author'); assert.equal(ov.items[0].duration,.5);
  assert.equal(ov.items[0].available,false); assert.match(ov.notice,/not endorsed/);
  const n=calls.length;
  await call('sounds/audio',{id:ov.items[0].id},A,409);
  await call('sounds/search',{q:'door',source:'openverse',page:1},A);
  assert.equal(calls.length,n); // short metadata cache; no direct audio
  openverseError=true;
  await call('sounds/search',{q:'rain',source:'openverse',page:1},A,503);
  const count=calls.length;
  await call('sounds/search',{q:'wind',source:'openverse',page:1},A,503);
  assert.equal(calls.length,count); // honor provider limit
  assert.equal((await call('me',undefined,A)).body.quota.remaining,2);
  assert.equal((await call('me',undefined,B)).body.quota.remaining,2);
  now+=16*60000;
  await call('sounds/audio',{id},A,404);
  for(let i=0;i<24;i++) await call('sounds/search',{...req,q:'clap'},B);
  await call('sounds/search',req,B,429);
  now+=61_000; await call('sounds/search',req,B);
  await call('logout',{},A);
  await call('sounds/search',req,A,401);
  console.log('PASS pinned VCSL/Stargate catalog, pagination, note roots, auth/isolation, preview integrity, MIME/redirect/caps, strict Openverse source-links, provider throttling, no AI debit, ID expiry');
} finally { app.close(); await once(app,'close'); }

