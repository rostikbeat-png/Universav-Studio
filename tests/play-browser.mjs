import assert from 'node:assert/strict';
import { E, check, near, send, withStudio } from './sound-page.mjs';
import { addTakes, onGrid } from './takes-page.mjs';

// Playing by hand in a real Chrome: letter keys, a MIDI device made by the test, recording of notes, count-in.
const LIMIT_MS = 5;
const key = (type, code, text = '', extra = {}) => send('Input.dispatchKeyEvent',
  { type, code, key: text || code.replace('Key', '').toLowerCase(), ...(type === 'keyDown' && text ? { text } : {}), ...extra });
const down = (code, extra) => key('keyDown', code, code.replace('Key', '').toLowerCase(), extra);
const up = code => key('keyUp', code);
const wait = ms => new Promise(r => setTimeout(r, ms));

await withStudio(async () => {
  await E(`(()=>{
    // Listens to everything that leaves the page.
    const connect=AudioNode.prototype.connect,taps=new WeakMap();
    AudioNode.prototype.connect=function(to,...rest){
      if(to instanceof AudioDestinationNode&&this.context instanceof AudioContext){
        if(!taps.has(this.context)){const a=this.context.createAnalyser();a.fftSize=32768;taps.set(this.context,a);window.ear=a}
        connect.call(this,taps.get(this.context));
      }
      return connect.call(this,to,...rest)};
    window.level=(samples=2048)=>{if(!window.ear)return 0;const a=new Float32Array(ear.fftSize);ear.getFloatTimeDomainData(a);return a.subarray(-samples).reduce((v,x)=>Math.max(v,Math.abs(x)),0)};
    // Every look reaches back to the one before it, so a busy computer cannot hide the loudest moment.
    window.loudest=async ms=>{let v=0,seen;for(const end=performance.now()+ms;performance.now()<end;){
      const now=window.ear?.context.currentTime,missed=seen===undefined?0:Math.ceil((now-seen)*ear.context.sampleRate)+512;
      v=Math.max(v,level(Math.max(2048,missed)));seen=now;await new Promise(r=>setTimeout(r,15))}return v};
    window.lane=(name,patch={})=>Object.assign(track(3,name,'synth'),{rack:[],release:.05,vol:.8},patch);
    window.open3=(...tracks)=>{const x=song(tracks);x.master.rack=[];switchTo(x,[],false);tab='studio';focusTrack(x.tracks.length-tracks.length);refreshProject()};
    window.mount=()=>{document.getElementById('playTools')?.remove();const row=document.createElement('div');row.id='playTools';
      row.style.cssText='position:fixed;left:8px;bottom:8px;display:flex;z-index:9';
      row.innerHTML='<studio-play-keys></studio-play-keys><studio-midi-input></studio-midi-input><studio-count-in></studio-count-in>';
      document.body.append(row)};
    open3(lane('One'),lane('Two',{kind:1}),audio('Voice',[]));mount();
  })()`);

  await check('three controls fit into a row of 34 px', async () => {
    const heights = await E(`[...document.querySelectorAll('#playTools>*')].map(e=>e.getBoundingClientRect().height)`);
    assert.ok(heights.length === 3 && heights.every(h => h > 20 && h <= 34), heights.join());
    return heights.join();
  });

  await check('letters do nothing until the switch is on', async () => {
    await down('KeyA'); await up('KeyA');
    assert.equal(await E('livePlay.sounding()'), 0);
    assert.equal(await E(`(async()=>loudest(150))()`), 0);
    await down('KeyL'); await up('KeyL');
    assert.equal(await E('loop'), true, 'L is the loop');
    await E('loop=false;transportUI()');
  });

  await check('a held key sounds and stops with the key', async () => {
    await E(`document.querySelector('studio-play-keys button').click()`);
    await down('KeyA');
    const loud = await E('loudest(250)');
    await down('KeyA', { autoRepeat: true });
    assert.equal(await E('livePlay.sounding()'), 1);
    await up('KeyA');
    assert.equal(await E('livePlay.sounding()'), 0);
    await wait(250);
    const quiet = await E('loudest(100)');
    assert.ok(loud > .05 && quiet < 1e-4, loud + ' then ' + quiet);
    return 'peak ' + loud.toFixed(3) + ', after the release ' + quiet.toExponential(1);
  });

  await check('the keys use the effects and the fader of the track', async () => {
    const play = async () => { await down('KeyA'); const v = await E('loudest(250)'); await up('KeyA'); await wait(200); return v; };
    const plain = await play();
    await E(`commit('Fader',()=>{p.tracks[editorSelection.track].vol=.2},true)`);
    const low = await play();
    await E(`commit('Fader',()=>{p.tracks[editorSelection.track].vol=.8;p.tracks[editorSelection.track].rack=[fx('limit',.05)]},true)`);
    const cut = await play();
    await E(`commit('Fader',()=>{p.tracks[editorSelection.track].rack=[]},true)`);
    assert.ok(Math.abs(low / plain - .25) < .03 && cut < plain * .5, [plain, low, cut].join());
    return [plain, low, cut].map(v => v.toFixed(3)).join(', ');
  });

  await check('only colliding shortcuts are off while the switch is on', async () => {
    await down('KeyL');
    assert.deepEqual(await E('[loop,livePlay.sounding()]'), [false, 1]);
    await up('KeyL');
    const before = await E('metro');
    await down('KeyM'); await up('KeyM');
    assert.equal(await E('metro'), !before);
    await E('metro=false;transportUI()');
    const first = await E(`document.querySelector('.lp-octave').textContent`);
    await down('KeyX'); await up('KeyX');
    assert.deepEqual([first, await E(`document.querySelector('.lp-octave').textContent`)], ['C4', 'C5']);
    await down('KeyZ'); await up('KeyZ');
  });

  await check('a field keeps its letters', async () => {
    const notes = await E(`(()=>{const f=document.createElement('input');f.id='probe';$('main').append(f);f.focus();return p.tracks.flatMap(t=>t.notes).length})()`);
    await down('KeyA');
    assert.equal(await E('livePlay.sounding()'), 0);
    await up('KeyA');
    assert.deepEqual(await E(`[$('probe').value,p.tracks.flatMap(t=>t.notes).length]`), ['a', notes]);
    await E(`$('probe').remove()`);
  });

  await check('no note hangs after blur, another track, a dialog or the switch', async () => {
    const left = [];
    for (const leave of [`window.dispatchEvent(new Event('blur'))`, `focusTrack(p.tracks.length-2)`, `livePlay.setKeys(false);livePlay.setKeys(true)`]) {
      await down('KeyA'); await down('KeyG');
      assert.equal(await E('livePlay.sounding()'), 2);
      await E(leave);
      left.push(await E('livePlay.sounding()'));
      await up('KeyA'); await up('KeyG');
    }
    await down('KeyA'); await E(`helpPanel()`); await up('KeyA');
    left.push(await E('livePlay.sounding()'));
    await down('KeyD');
    left.push(await E('livePlay.sounding()'));
    await up('KeyD'); await E(`$('modal').close()`);
    assert.deepEqual(left, [0, 0, 0, 0, 0]);
    assert.equal(await E(`document.querySelector('.lp-octave').textContent`), 'C2', 'the bass track begins lower');
    await wait(1200);
    assert.ok(await E('loudest(100)') < 1e-4);
  });

  await check('an audio track says why it is silent', async () => {
    await E(`focusTrack(p.tracks.length-1)`);
    await down('KeyA'); await up('KeyA');
    assert.equal(await E(`$('toast').textContent`), await E(`tr('Виберіть доріжку з нотами, щоб грати')`));
    await E(`livePlay.setKeys(false);focusTrack(p.tracks.length-3)`);
  });

  // ---------------------------------------------------------------- MIDI
  await E(`(()=>{
    window.device={id:'fake',name:'Test keys',state:'connected',onmidimessage:null};
    window.midiAccess={inputs:new Map([['fake',device]]),onstatechange:null};
    // Bytes at a moment of performance.now(), like a driver delivers them.
    window.press=(data,at=performance.now())=>device.onmidimessage?.({data:new Uint8Array(data),timeStamp:at,target:device});
    window.askMidi=answer=>Object.defineProperty(navigator,'requestMIDIAccess',{configurable:true,value:answer});
  })()`);
  await check('no MIDI in the browser and a refusal are explained', async () => {
    const texts = await E(`(async()=>{const out=[];
      for(const [language,answer] of [['uk',undefined],['en',undefined],['uk',async()=>{throw new DOMException('no','NotAllowedError')}],['en',async()=>{throw new DOMException('no','NotAllowedError')}]]){
        globalThis.language=language;askMidi(answer);await studio.actions.connectMidi();await new Promise(r=>setTimeout(r,30));await new Promise(r=>setTimeout(r,30));
        out.push([studio.actions.midiInputView().state,$('toast').textContent,document.querySelector('studio-midi-input [role=status]').textContent===$('toast').textContent])}
      globalThis.language='uk';return out})()`);
    assert.deepEqual(texts.map(t => [t[0], t[2]]), [['none', true], ['none', true], ['refused', true], ['refused', true]]);
    assert.ok(/Chrome/.test(texts[1][1]) && /site settings/.test(texts[3][1]) && /[а-я]/.test(texts[0][1] + texts[2][1]), JSON.stringify(texts));
  });

  await check('a MIDI keyboard plays with its force and pedal', async () => {
    const r = await E(`(async()=>{askMidi(async()=>midiAccess);await studio.actions.connectMidi();await new Promise(r=>setTimeout(r,30));
      const names=[...document.querySelectorAll('studio-midi-input option')].map(o=>o.textContent),out={names};
      press([0x90,60,120]);out.hard=await loudest(200);press([0x80,60,0]);out.off=livePlay.sounding();await new Promise(r=>setTimeout(r,200));
      press([0x90,60,30]);out.soft=await loudest(200);
      press([0xb0,64,127]);press([0x80,60,0]);out.pedal=livePlay.sounding();press([0xb0,64,0]);out.free=livePlay.sounding();
      press([0x90,62,90]);device.state='disconnected';midiAccess.onstatechange({});out.gone=livePlay.sounding();
      await new Promise(r=>setTimeout(r,30));out.empty=document.querySelector('studio-midi-input [role=status]').textContent;device.state='connected';midiAccess.onstatechange({});
      return out})()`);
    assert.ok(r.names.includes('Test keys'));
    assert.deepEqual([r.off, r.pedal, r.free, r.gone], [0, 1, 0, 0]);
    assert.ok(Math.abs(r.soft / r.hard - .25) < .04, r.soft + ' / ' + r.hard);
    assert.ok(r.empty.length > 10);
    return 'peaks ' + r.hard.toFixed(3) + ' and ' + r.soft.toFixed(3);
  });

  // ------------------------------------------------------ recording notes
  // The player hears a beat and presses at that moment. The test takes the moment from the output clock itself.
  await E(`(()=>{window.performAt=async(notes,setup='')=>{
      const before=editHistory.past.length;await record();
      if(rec.state!=='recording'||!playing)throw Error('no recording: '+$('toast').textContent);
      const c=context(),o=c.getOutputTimestamp(),u=unit(p),start=o.performanceTime+1000*(live.when+live.bus.delay-o.contextTime),from=live.cycle??bar*16;
      for(const [n,s,d] of notes){press([0x90,n,100],start+(s-from)*u*1000);press([0x80,n,0],start+(s+d-from)*u*1000)}
      return {before,start}};
    window.lastTake=()=>p.tracks[editorSelection.track].notes.map(n=>[n.n,n.s,n.d])})()`);
  const offsets = (notes, wanted) => {
    assert.deepEqual(notes.map(n => n[0]), wanted.map(n => n[0]));
    return near(notes.flatMap((n, i) => [125 * (n[1] - wanted[i][1]), 125 * (n[2] - wanted[i][2])]), LIMIT_MS, 'offsets');
  };
  const played = [[60, 16, 2], [64, 20, 1], [67, 25, 6]];
  await check('recorded notes land where they were heard, as one clip and one undo', async () => {
    const r = await E(`(async()=>{noteGrid=false;bar=1;const {before}=await performAt(${JSON.stringify(played)});await record();
      const t=p.tracks[editorSelection.track],out={notes:lastTake(),regions:t.regions,steps:editHistory.past.length-before,playing,state:rec.state};
      recall();out.undone=p.tracks[editorSelection.track].notes.length;return out})()`);
    assert.deepEqual([r.steps, r.playing, r.state, r.undone, r.regions], [1, false, 'inactive', 0, [{ start: 1, bars: 1 }]]);
    return offsets(r.notes, played);
  });

  await check('a count-in is shown and does not move the notes, also with a compressor', async () => {
    const r = await E(`(async()=>{noteGrid=false;countIn=1;bar=1;commit('Comp',()=>{p.tracks[1].rack=[fx('comp',.5)]});
      const {start}=await performAt([[59,8,2],...${JSON.stringify(played)}]),seen=[],begin=performance.now();
      while(performance.now()<start+100){const b=document.querySelector('.lp-count b')?.textContent??'';if(seen.at(-1)!==b)seen.push(b);await new Promise(r=>setTimeout(r,10))}
      const cursorAt=cursor;await record();const notes=lastTake();recall();return {seen,wait:start-begin,cursorAt,notes}})()`);
    assert.deepEqual(r.seen, ['4', '3', '2', '1', '']);
    assert.ok(r.wait > 1900 && r.wait < 2300 && r.cursorAt >= 16 && r.cursorAt < 18, JSON.stringify(r));
    return offsets(r.notes, played);
  });

  await check('the grid straightens uneven playing', async () => {
    const notes = await E(`(async()=>{noteGrid=true;countIn=0;bar=1;await performAt([[60,16.3,2],[64,19.7,1],[67,24.6,2]]);await record();const n=lastTake();recall();return n})()`);
    assert.deepEqual(notes.map(n => n[1]), [16, 20, 25]);
  });

  await check('a loop adds every lap and plays what was recorded before', async () => {
    const r = await E(`(async()=>{noteGrid=true;countIn=0;bar=0;customCycle=[1,1];loop=true;layoutState.loopMode='range';
      const heard=[],original=AudioScheduledSourceNode.prototype.start,span=16;
      await performAt([[60,0,2],[64,20,2]]);
      OscillatorNode.prototype.start=function(at){if(Math.abs(this.frequency.value-hz(60))<.5)heard.push(at-live.when);return original.call(this,at)};
      try{await until(()=>heard.length>=4)}finally{delete OscillatorNode.prototype.start}
      await record();loop=false;const notes=lastTake();recall();return {notes,heard}})()`);
    assert.deepEqual(r.notes.map(n => n.slice(0, 2)), [[60, 0], [64, 4]]);
    assert.ok(Math.abs(r.heard[0] - 2) < .01 && Math.abs(r.heard.at(-1) - 4) < .01, r.heard.join());
    return 'the note of lap 1 sounds at ' + r.heard.map(v => v.toFixed(2)).join(', ') + ' s';
  });

  await check('Space and the end of the song keep the take', async () => {
    const r = await E(`(async()=>{noteGrid=true;bar=0;await performAt([[60,4,1]]);studio.actions.togglePlay();const first=lastTake();recall();
      bar=3;await performAt([[61,50,1]]);await until(()=>!playing);const second=lastTake();recall();return [first,second,rec.state,bar]})()`);
    assert.deepEqual([r[0], r[1], r[2]], [[[60, 4, 1]], [[61, 50, 1]], 'inactive']);
  });

  await check('a locked track and an empty take change nothing', async () => {
    const r = await E(`(async()=>{const steps=editHistory.past.length,t=p.tracks[editorSelection.track];t.lock=true;await record();const locked=[playing,$('toast').textContent];t.lock=false;
      await record();await record();return [locked,editHistory.past.length-steps,$('toast').textContent]})()`);
    assert.deepEqual([r[0][0], r[1]], [false, 0]);
    assert.ok(r[0][1] && r[2] && r[0][1] !== r[2]);
  });

  await check('the graph of one played track is taken apart without the other tracks', async () => {
    assert.equal(await E(`(()=>{const c=context(),x=song([lane('One'),lane('Two')]);
      try{const g=graph(c,x,c.destination,x.tracks.length-1),empty=g.strips.filter(s=>!s).length;g.dispose();return empty>0}catch(e){return e.message}})()`), true);
  });

  // --------------------------------------------------------- microphone
  await check('the echo of the last note sounds after the end of the song, until something stops it', async () => {
    const r = await E(`(async()=>{const old=p,note=[{n:69,s:14,d:1.5,v:1}],make=rack=>{const x=song([lane('End',{notes:note,rack})]);x.master.rack=[];x.sections[0].bars=1;x.bpm=120;return x};
      const pause=ms=>new Promise(r=>setTimeout(r,ms)),run=async(rack,to)=>{switchTo(make(rack),[],false);await play(p,to?0:8,to);await until(()=>!playing);await pause(150)};
      try{await run([fx('delay',1)]);const echo=await loudest(500),at=cursor;stop();await pause(120);const stopped=await loudest(150);
        await run([]);const dry=await loudest(300);
        await run([fx('delay',1)]);commit('Edit',()=>{p.bpm=121});await pause(120);const edited=await loudest(150);
        await run([fx('delay',1)],15);const part=await loudest(300);
        return {echo,at,stopped,dry,edited,part}}finally{stop();switchTo(old,[],false);tab='studio';refreshProject();mount()}})()`);
    assert.ok(r.echo > .01, 'echo ' + r.echo);
    assert.equal(r.at, 0, 'the cursor goes back at once');
    assert.ok([r.stopped, r.dry, r.edited, r.part].every(v => v < 1e-3), JSON.stringify(r));
    return 'peak ' + r.echo.toFixed(3);
  });

  await check('audio is recorded after the count-in, an early stop records nothing', async () => {
    const r = await E(`(async()=>{studio.actions.chooseMidi('off');bar=1;countIn=1;
      const lanes=()=>p.tracks.flatMap(t=>t.takes).length,none=lanes();
      await record();await until(()=>playing);await until(()=>document.querySelector('.lp-count'));await record();await until(()=>!playing&&rec.state==='inactive');
      await new Promise(r=>setTimeout(r,600));const early=[lanes()-none,!!document.querySelector('.lp-count'),$('toast').textContent];
      await record();await until(()=>playing);await until(()=>cursor>20);await record();await until(()=>lanes()>none).catch(()=>{throw Error('no take: '+JSON.stringify([rec.state,playing,cursor,early,$('toast').textContent,p.tracks.map(t=>[t.name,t.notes.length,t.takes.length])]))});
      const n=p.tracks.find(t=>t.takes.length).notes.at(-1);countIn=0;return {early,s:n.s,from:n.from,d:n.d}})()`);
    assert.deepEqual(r.early.slice(0, 2), [0, false]);
    assert.ok(r.s === 16 && r.from > 2 && r.from < 2.6 && r.d > 3 && r.d < 7, JSON.stringify(r));
    return `the clip hides ${r.from.toFixed(2)} s of the file and lasts ${r.d.toFixed(1)} steps`;
  });

  // ---------------------------------------------------------- metronome
  await check('the click has volume and accent, the defaults sound as before', async () => {
    const r = await E(`(async()=>{const x=song([]);await warm(x);
      const render=async click=>{const c=new OfflineAudioContext(2,48000*2.2,48000),g=graph(c,x,c.destination);schedule(c,x,g,0,16,0,true,click);
        const b=await c.startRendering();const a=b.getChannelData(0),zero=at=>{let n=0;for(let i=Math.round(at*48000)+200;i<Math.round((at+.03)*48000);i++)n+=(a[i]>=0)!==(a[i+1]>=0);return n};
        return {a,first:peak(b,0,.1),later:peak(b,.5,.6),pitch:[zero(0),zero(.5)]}};
      const old=await render(true),same=await render({volume:.69,accent:true}),quiet=await render({volume:.345,accent:true}),flat=await render({volume:.69,accent:false});
      let gap=0;for(let i=0;i<old.a.length;i++)gap=Math.max(gap,Math.abs(old.a[i]-same.a[i]));
      return {gap,half:quiet.first/old.first,old:old.pitch,flat:flat.pitch}})()`);
    assert.ok(r.gap === 0 && Math.abs(r.half - .5) < .02 && r.old[0] > r.old[1] && r.flat[0] === r.flat[1], JSON.stringify(r));
    return JSON.stringify(r);
  });

  await check('tapping sets the tempo in one step', async () => {
    const r = await E(`(async()=>{const steps=editHistory.past.length;for(const t of [0,600,1200,1810])studio.actions.tapBeat(t);
      const shown=studio.actions.metronomeView().tapped;await until(()=>p.bpm!==120,3000);const bpm=p.bpm,count=editHistory.past.length-steps;recall();return [shown,bpm,count,p.bpm]})()`);
    assert.deepEqual(r, [100, 100, 1, 120]);
  });

  await check('a count-in of one bar does not move a take', async () => {
    await addTakes();
    await E('countIn=1');
    try { return onGrid(await E(`takes([],[0,1],.025)`), 'offsets of 2 takes'); }
    finally { await E('countIn=0'); }
  });
});
