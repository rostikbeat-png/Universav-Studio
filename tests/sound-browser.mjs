import { testFile } from './studio-fixture.mjs';
import { CHROME_PATH as chromeExe } from './chrome.mjs';
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const dir=mkdtempSync(resolve('tests/sound-chrome-'));
const chrome=spawn(chromeExe,['--headless=new','--remote-debugging-pipe','--no-first-run','--disable-sync','--disable-background-networking','--disable-component-update','--disable-default-apps','--disable-extensions','--mute-audio','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND','--autoplay-policy=no-user-gesture-required','--user-data-dir='+resolve(dir,'profile'),'about:blank'],{stdio:['ignore','ignore','pipe','pipe','pipe'],env:{...process.env,TMP:dir,TEMP:dir}});
let seq=0,stream='',sessionId;const pending=new Map();chrome.stderr.resume();chrome.stdio[4].setEncoding('utf8').on('data',chunk=>{stream+=chunk;const parts=stream.split('\0');stream=parts.pop();for(const part of parts){const m=JSON.parse(part);if(m.id)pending.get(m.id)?.(m);}});
function send(method,params={}){return new Promise((ok,no)=>{const id=++seq,timer=setTimeout(()=>no(Error('timeout '+method)),30000);pending.set(id,m=>{clearTimeout(timer);pending.delete(id);m.error?no(Error(m.error.message)):ok(m.result)});chrome.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0')})}
async function E(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;}
try{
 const {targetId}=await send('Target.createTarget',{url:'about:blank'});sessionId=(await send('Target.attachToTarget',{targetId,flatten:true})).sessionId;
 await send('Runtime.enable');await send('Page.navigate',{url:pathToFileURL(testFile(dir)).href});
 for(let j=0;j<100&&!await E('typeof applyTrapSound==="function"').catch(()=>false);j++)await new Promise(r=>setTimeout(r,150));
 const result=await E(`(async()=>{
  const x=blankProject(2);x.bpm=120;x.tracks.forEach(t=>{t.notes=[];t.mute=false;t.solo=false;t.rack=[]});
  x.tracks[0].notes=[{n:36,s:0,d:1,v:.9},{n:38,s:8,d:1,v:.8},{n:42,s:12,d:.3,v:.6}];
  x.tracks[1].notes=[{n:36,s:0,d:6,v:.8}];
  x.tracks[2].notes=[{n:48,s:0,d:4,v:.7},{n:60,s:8,d:4,v:.55},{n:72,s:16,d:4,v:.25}];
  x.tracks[3].notes=[{n:69,s:4,d:2,v:.5}];x.tracks[4].notes=[{n:60,s:0,d:15,v:.45}];x.tracks[5].notes=[{n:42,s:10,d:.3,v:.5}];
  const notes=JSON.stringify(x.tracks.map(t=>t.notes));const baseline=await bounce(x);const before=analyzeMix(baseline);
  applyTrapSound(x);const after=analyzeMix(await bounce(x));const raw=analyzeMix(await bounce(x,-1,true));
  const afterNotes=JSON.stringify(x.tracks.map(t=>t.notes));const zones=x.tracks[2].notes.map(n=>trapZone(x.tracks[2],n));
  const repeat=analyzeMix(await bounce(x));const restored=await fromJSON(copy(x)); const roundtrip=analyzeMix(await bounce(restored));
  // Check decoded isolated sample pitch with normalized autocorrelation near its expected period.
  const pitchChecks=await Promise.all(zones.map(async z=>{const b=await decode(z.id),a=b.getChannelData(0),lag=b.sampleRate/hz(z.root),offset=Math.floor(.08*b.sampleRate),length=Math.min(Math.floor(.15*b.sampleRate),a.length-offset-Math.ceil(lag*1.04));let best=-1;
    for(let d=Math.floor(lag*.97);d<=Math.ceil(lag*1.03);d++){let xy=0,xx=0,yy=0;for(let i=offset;i<offset+length;i++){const x=a[i],y=a[i+d];xy+=x*y;xx+=x*x;yy+=y*y;}best=Math.max(best,xy/Math.sqrt(xx*yy));}return {id:z.id,correlation:best};}));
  return {before,after,raw,repeat,roundtrip,zones,pitchChecks,notesPreserved:notes===afterNotes,profileCount:x.tracks.filter(t=>t.soundProfile).length,legacyUntouched:!blankProject().tracks.some(t=>t.soundProfile),masterFx:x.master.rack.length};
 })()`);
 console.log(JSON.stringify(result,null,2));
 assert.ok(result.notesPreserved&&result.legacyUntouched);assert.ok(result.pitchChecks.every(q=>q.correlation>.6),JSON.stringify(result.pitchChecks));assert.equal(result.profileCount,6);assert.equal(result.masterFx,0);
 assert.equal(result.zones.length,3);assert.ok(result.zones.every((z,i)=>Math.abs(z.root-[48,60,72][i])<=4));
 assert.ok(result.raw.peak<-1&&result.after.clip===0&&Number.isFinite(result.after.lufs));for(const b of [result.repeat,result.roundtrip]){assert.equal(b.clip,result.after.clip);assert.ok(Math.abs(b.peak-result.after.peak)<.001);assert.ok(Math.abs(b.lufs-result.after.lufs)<.001);}
 console.log('PASS isolated opt-in palette: note identity, sample zones, raw headroom, deterministic render, import round-trip and legacy default');
}finally{try{await send('Browser.close')}catch{};await new Promise(r=>setTimeout(r,500));try{rmSync(dir,{recursive:true,force:true})}catch{}}

