import { testFile } from './studio-fixture.mjs';
import { CHROME_PATH as chromeExe } from './chrome.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { once } from 'node:events';

// Run against an already-running disposable Studio browser (offline or hosted).
// All fixtures below are elementary oscillator/noise-free test signals, not songs.
export async function checkAudioTools(E,send,wait,size) {
  const prior=await E('JSON.stringify({p,history:editHistory.past,sel:editorSelection.track,bar,pane,focused:editorSelection.note,clipIndex:editorSelection.clip})');
  const assertReject=async expr=>assert.ok(await E('(async()=>{try{await ('+expr+');return false}catch(e){return !!e.message}})()'));
  try {
    await E("commit('Audio tools signal fixture',()=>{p.bpm=120;p.sections=[{id:'i',start:0,bars:4,section:'Intro',plain:true}];p.tracks.forEach(t=>{t.notes=[];t.takes=[];t.regions=[]})});newTrack('audio','Synthetic test input')");
    await E("(async()=>{const rate=48000,b=new AudioBuffer({length:rate*4.5,sampleRate:rate,numberOfChannels:1}),a=b.getChannelData(0);for(let i=0;i<a.length;i++){let t=i/rate,k=t%.5,en=k<.21?Math.min(1,k/.008,(.21-k)/.012):0;a[i]=.4*Math.max(0,en)*Math.sin(2*Math.PI*440*t)}const f=await addAsset('Synthetic 440 Hz pulses.wav',new Uint8Array(audioWav(b)));await place(f.id,16,false,{},current());window.audioToolsFixture={clip:current().notes[editorSelection.clip],trackIndex:editorSelection.track,asset:f.id}})()");
    const before=await E('JSON.stringify({p,history:editHistory.past,rev:documentStore.revision})');
    const report=await E("audioTools.analyze({scope:'clip'})");
    assert.ok(report.duration>4.49&&report.duration<4.51);
    assert.ok(report.audio.peak>.38&&report.audio.peak<.41 && report.audio.rms>.16&&report.audio.rms<.20);
    assert.equal(report.audio.clippedSamples,0);
    // Chrome resamples imported WAVs to the playback context during decoding.
    const rate=await E('context().sampleRate');
    assert.equal(report.audio.sampleRate,rate);
    assert.ok(report.audio.tempo&&Math.abs(report.audio.tempo.bpm-120)<2,JSON.stringify(report.audio.tempo));
    assert.equal(report.audio.pitch?.midi,69); assert.ok(report.audio.pitch.confidence>.85);
    assert.equal(report.audio.key,null); assert.ok(report.audio.timbre.mid>90);
    assert.deepEqual(await E('JSON.stringify({p,history:editHistory.past,rev:documentStore.revision})'),before,'Read-only audio analysis');
    // Real offline render with an imported clip plus one elementary existing MIDI test note.
    await E("commit('MIDI fixture',()=>{p.tracks[3].notes=[{n:69,s:0,d:4,v:.3},{n:69,s:3,d:4,v:.2}]})");
    assert.equal(await E('(async()=>new DataView(audioWav(await bounce(p))).getUint32(24,true))()'),48000,'WAV export rate');
    const rendered=await E("audioTools.analyze({scope:'section'})");
    assert.equal(rendered.midi.count,2); assert.equal(rendered.midi.overlaps,1); assert.equal(rendered.audio.channels,2);
    assert.ok(rendered.audio.peak>0&&rendered.duration===8);
    const track=await E("audioTools.analyze({scope:'track'})");
    assert.equal(track.midi.count,0); assert.ok(track.audio.peak>0);
    assert.ok((await E("audioTools.analyze({scope:'mix'})")).audio.rms>0);
    // Preview creates a real visible plan and no project edits. Approval adds one lane.
    const base=await E('JSON.stringify({p,history:editHistory.past,rev:documentStore.revision})');
    const source=await E('JSON.stringify(current())');
    const plan=await E("(async()=>{window.ap=await audioTools.preview({operation:'pitch-to-midi'});return ap})()");
    assert.ok(plan.requiresApproval&&plan.notes.length>=7,JSON.stringify(plan));
    assert.ok(plan.notes.every(n=>n.n===69&&n.s>=16&&n.s+n.d<=52.0001&&n.d>0&&n.v>0));
    assert.equal(await E('JSON.stringify({p,history:editHistory.past,rev:documentStore.revision})'),base);
    const saved=await E('({len:p.tracks.length,undo:editHistory.past.length,rev:documentStore.revision})');
    const applied=await E('audioTools.apply(ap.id)');
    assert.equal(applied.notes,plan.notes.length);
    assert.equal(await E('p.tracks.length'),saved.len+1); assert.equal(await E('editHistory.past.length'),saved.undo+1);
    assert.equal(await E('JSON.stringify(p.tracks[audioToolsFixture.trackIndex])'),source);
    assert.equal(await E('JSON.stringify(current().notes)'),JSON.stringify(plan.notes));
    assert.ok(await E("current().inst==='synth'&&pane==='notes'"));
    await E('recall();editorSelection.track=audioToolsFixture.trackIndex;editorSelection.clip=0;refreshProject()');
    assert.equal(await E('JSON.stringify(current())'),source);
    assert.equal(await E('p.tracks.length'),saved.len);
    // Stale/direct mutation, locked source and cancel never apply.
    await E("(async()=>{window.ap=await audioTools.preview({operation:'pitch-to-midi'});current().lock=true})()");
    await assertReject('audioTools.apply(ap.id)');
    await assertReject("audioTools.preview({operation:'pitch-to-midi'})");
    await E('current().lock=false');
    await E("(async()=>{window.ap=await audioTools.preview({operation:'pitch-to-midi'});p.tracks[0].name+=' altered';})()");
    await assertReject('audioTools.apply(ap.id)');
    await E("(async()=>{p.tracks[0].name=p.tracks[0].name.replace(/ altered$/,'');window.ap=await audioTools.preview({operation:'pitch-to-midi'});audioTools.cancel(ap.id)})()");
    await assertReject('audioTools.apply(ap.id)');
    assert.equal(await E('p.tracks.length'),saved.len);
    // Real stereo center and difference mathematics, not source separation.
    await E("(async()=>{const rate=48000,b=new AudioBuffer({length:rate,sampleRate:rate,numberOfChannels:2}),l=b.getChannelData(0),r=b.getChannelData(1);for(let i=0;i<l.length;i++){const m=.25*Math.sin(2*Math.PI*440*i/rate),s=.20*Math.sin(2*Math.PI*330*i/rate);l[i]=m+s;r[i]=m-s}const f=await addAsset('Stereo calibration.wav',new Uint8Array(audioWav(b)));await place(f.id,0,false,{},current());window.stereoAsset=f.id})()");
    const beforeMS=await E('JSON.stringify({p,history:editHistory.past,rev:documentStore.revision})');
    const msp=await E("(async()=>{window.ms=await audioTools.preview({operation:'mid-side'});return ms})()");
    assert.ok(msp.requiresApproval&&msp.layers.length===2);
    assert.ok(Math.abs(msp.layers[0].peakDb-20*Math.log10(.25))<.2);
    assert.ok(Math.abs(msp.layers[1].peakDb-20*Math.log10(.20))<.2);
    assert.equal(await E('JSON.stringify({p,history:editHistory.past,rev:documentStore.revision})'),beforeMS);
    const orig=await E('JSON.stringify(current())'),oldCount=await E('p.tracks.length');
    const msResult=await E('audioTools.apply(ms.id)');
    assert.equal(msResult.tracks,2); assert.equal(await E('p.tracks.length'),oldCount+2);
    assert.ok(await E("p.tracks.slice(-2).every(t=>t.inst==='audio'&&t.mute&&t.notes.length===1)"));
    assert.equal(await E('JSON.stringify(p.tracks[audioToolsFixture.trackIndex])'),orig);
    const errors=await E("(async()=>{const src=await decode(stereoAsset),mid=await decode(p.tracks.at(-2).notes[0].src),side=await decode(p.tracks.at(-1).notes[0].src);let reconstruction=0,center=0,difference=0;for(let i=0;i<src.length;i++){const l=src.getChannelData(0)[i],r=src.getChannelData(1)[i],m0=mid.getChannelData(0)[i],m1=mid.getChannelData(1)[i],s0=side.getChannelData(0)[i],s1=side.getChannelData(1)[i];reconstruction=Math.max(reconstruction,Math.abs((m0+s0)-l),Math.abs((m1+s1)-r));center=Math.max(center,Math.abs(m0-m1));difference=Math.max(difference,Math.abs(s0+s1));}return {reconstruction,center,difference}})()");
    assert.ok(errors.reconstruction<.0002&&errors.center<.0001&&errors.difference<.0001,JSON.stringify(errors));
    await E('recall();editorSelection.track=audioToolsFixture.trackIndex;editorSelection.clip=current().notes.findIndex(n=>n.src===stereoAsset);refreshProject()');
    assert.equal(await E('p.tracks.length'),oldCount);
    assert.equal(await E('JSON.stringify(current())'),orig);
    await assertReject("audioTools.preview({operation:'pitch-to-midi'})");
    // An isolated calibration triad (three simultaneous test tones) verifies chord
    // confidence and that dual-mono polyphonic audio is NOT labeled transcribable.
    await E("(async()=>{const rate=48000,b=new AudioBuffer({length:rate,sampleRate:rate,numberOfChannels:1}),a=b.getChannelData(0);for(let i=0;i<a.length;i++)a[i]=.15*(Math.sin(2*Math.PI*261.6256*i/rate)+Math.sin(2*Math.PI*329.6276*i/rate)+Math.sin(2*Math.PI*391.9954*i/rate));const f=await addAsset('Isolated spectral calibration.wav',new Uint8Array(audioWav(b)));await place(f.id,0,false,{},current())})()");
    const triad=await E("audioTools.analyze({scope:'clip'})");
    assert.ok(triad.audio.chords.some(c=>c.name==='C'&&c.confidence>.66),JSON.stringify(triad.audio.chords));
    assert.equal(triad.audio.key,null); // one isolated chord does not establish a key
    await assertReject("audioTools.preview({operation:'pitch-to-midi'})");
    // Silence, near digital full scale, all measured values honest.
    await E("(async()=>{const b=new AudioBuffer({length:48000,sampleRate:48000,numberOfChannels:1});const f=await addAsset('Silence fixture.wav',new Uint8Array(audioWav(b)));await place(f.id,0,false,{},current())})()");
    const silence=await E("audioTools.analyze({scope:'clip'})");
    assert.equal(silence.audio.peak,0);assert.equal(silence.audio.peakDb,null);assert.equal(silence.audio.rmsDb,null);
    assert.equal(silence.audio.tempo,null);assert.equal(silence.audio.key,null);assert.equal(silence.audio.pitch,null);
    await assertReject("audioTools.preview({operation:'pitch-to-midi'})");
    await E("(async()=>{const b=new AudioBuffer({length:context().sampleRate,sampleRate:context().sampleRate,numberOfChannels:1});b.getChannelData(0).fill(1);const f=await addAsset('Full scale test.wav',new Uint8Array(audioWav(b)));await place(f.id,0,false,{},current())})()");
    const full=await E("audioTools.analyze({scope:'clip'})");
    assert.ok(full.audio.peak>.9999&&full.audio.clippedSamples===2*rate&&full.audio.clipPercent>99);
    console.log('PASS actual Chrome audio scopes, PCM peak/RMS/full-scale, 120 BPM pulses, pitch 69, MIDI overlap, approval/undo, stale/lock/cancel, stereo reconstruction, silence');
  } finally {
    await E("(()=>{const s=JSON.parse("+JSON.stringify(prior)+");switchTo(s.p,s.history);editorSelection.track=s.sel;bar=s.bar;pane=s.pane;editorSelection.note=s.focused;editorSelection.clip=s.clipIndex;refreshProject();delete window.audioToolsFixture;delete window.ap;delete window.ms;delete window.stereoAsset})()");
  }
}

// Standalone actual user-entry (generated offline HTML) test. Browser profile is
// disposable; no original project or accounts are opened.
if(import.meta.main) {
  for(const rate of [44100,48000]) await runChrome(rate);
}

async function runChrome(rate) {
  const dir=mkdtempSync(resolve('tests/audio-chrome-'));
  assert.ok(existsSync(chromeExe),'Chrome installed');
  const chrome=spawn(chromeExe,['--headless=new','--remote-debugging-pipe','--no-first-run','--disable-sync',
    '--disable-background-networking','--disable-component-update','--disable-default-apps','--disable-extensions',
    '--disable-breakpad','--disable-crash-reporter','--no-proxy-server','--host-resolver-rules=MAP * ~NOTFOUND',
    '--mute-audio','--autoplay-policy=no-user-gesture-required','--user-data-dir='+resolve(dir,'profile'),'about:blank'],
    {stdio:['ignore','ignore','pipe','pipe','pipe'],env:{...process.env,TMP:dir,TEMP:dir}});
  const pending=new Map(),errors=[];let seq=0,stream='',sessionId;
  chrome.stdio[4].setEncoding('utf8').on('data',chunk=>{
    stream+=chunk;const parts=stream.split('\0');stream=parts.pop();
    for(const part of parts){const m=JSON.parse(part);if(m.id)pending.get(m.id)?.(m);
      if(m.method==='Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description);
      if(m.method==='Network.requestWillBeSent'&&/^https?:/.test(m.params.request.url))errors.push('external request');}
  });
  chrome.stderr.resume();
  function send(method,params={}) {
    const id=++seq;return new Promise((ok,no)=>{
      const timeout=setTimeout(()=>no(Error('timeout '+method)),30000);
      pending.set(id,m=>{clearTimeout(timeout);pending.delete(id);m.error?no(Error(m.error.message)):ok(m.result)});
      chrome.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');
    });
  }
  async function E(expression){
    const r=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});
    if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
    return r.result.value;
  }
  async function wait(condition) {
    const end=Date.now()+15000;
    while(Date.now()<end){if(errors.length)throw Error(errors.join('\n'));if(await E('Boolean('+condition+')').catch(()=>false))return;
      await new Promise(ok=>setTimeout(ok,60));}
    throw Error('timeout '+condition);
  }
  const size=(width,height)=>send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  try {
    const {targetId}=await send('Target.createTarget',{url:'about:blank'});
    sessionId=(await send('Target.attachToTarget',{targetId,flatten:true})).sessionId;
    await send('Runtime.enable');await send('Network.enable');await size(1440,950);
    await send('Page.navigate',{url:pathToFileURL(testFile(dir)).href});
    await wait("$('newLocal')");
    await E("$('newLocal').click()");
    await wait("typeof audioTools!=='undefined'&&typeof p!=='undefined'&&p?.tracks?.length>=6&&$('arr')");
    assert.equal(await E('(ac=new AudioContext({sampleRate:'+rate+'})).sampleRate'),rate);
    await checkAudioTools(E,send,wait,size);assert.deepEqual(errors,[]);
  } finally {
    chrome.kill();await once(chrome,'exit').catch(()=>{});
    for(let i=0;i<5;i++){try{rmSync(dir,{recursive:true,force:true});break;}catch(e){if(i===4)throw e;await new Promise(r=>setTimeout(r,200));}}
  }
}

