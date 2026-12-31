import assert from 'node:assert/strict';
import { E, check, near, withStudio } from './sound-page.mjs';

// Timing of recorded takes and of the mix, and the ceiling of the previous limiter, in a real Chrome.
// All signals are test pulses and tones.
const LIMIT_MS = 5;

await withStudio(async () => {
  // ---------------------------------------------------------------- mix
  await check('a compressor on one track does not move it against the others', async () =>
    near(await E(`(async()=>{const out=[];for(const rack of [[],[fx('comp',.5)],[fx('comp',.5),fx('comp',.3)]]){
      const x=song([audio('dry',[clip(pulse,4)]),audio('fx',[clip(pulse,20)],rack)]),b=await bounce(x);
      out.push(onset(b,.5),onset(b,2.5))}return out})()`), .5, 'offsets'));

  await check('master and mastering compressors do not move the export', async () =>
    near(await E(`(async()=>{const out=[];for(const mastering of [false,true]){
      const x=song([audio('dry',[clip(pulse,0),clip(pulse,4)])],[fx('comp',.5)]);
      if(mastering)x.master.processing={low:0,mid:0,high:0,ratio:1.5,threshold:-18,gain:0,enabled:true,target:'stream'};
      if(mastering&&!validMasterProcessing(x.master.processing))throw Error('fixture');
      const b=await bounce(x);out.push(onset(b,.5),onset(b,0))}return out})()`), .6, 'offsets'));

  await check('exported stems line up with each other', async () =>
    near(await E(`(async()=>{const x=song([audio('dry',[clip(pulse,4)]),audio('fx',[clip(pulse,4)],[fx('comp',.5)])]),n=x.tracks.length;
      return [onset(await bounce(x,n-2),.5),onset(await bounce(x,n-1),.5)]})()`), .5, 'offsets'));

  await check('volume automation and ducking stay on the grid of a delayed track', async () =>
    near(await E(`(async()=>{
      // A steady tone. Automation opens at bar 2, a silent kick ducks at bar 3.
      const steady=n=>{const t=audio('steady',[clip(loud,16,{d:8}),clip(loud,32,{d:8})]);return t};
      const x=song([steady(),audio('other',[],[fx('comp',.5)])]);
      x.sections=[{id:'a',start:0,bars:1,section:'A'},{id:'b',start:1,bars:3,section:'B'}];
      const t=x.tracks.at(-2);t.notes=[clip(loud,12,{d:8}),clip(loud,28,{d:8})];t.auto={0:0,1:1};t.duck=1;
      x.tracks[0].notes=[{n:36,s:32,d:1,v:.00001}];x.tracks[0].vol=0;
      const b=await bounce(x),a=b.getChannelData(0),r=b.sampleRate;
      let open=0;while(open<a.length&&Math.abs(a[open])<.05)open++;
      // The first quiet millisecond after the kick time shows where the duck starts.
      const level=i=>{let v=0;for(let k=0;k<48;k++)v=Math.max(v,Math.abs(a[i+k]));return v};
      const normal=level(Math.round(3.95*r));let duck=Math.round(3.97*r);while(level(duck)>normal*.6)duck++;
      return [1000*(open/r-2),1000*(duck/r-4)]})()`), 1.1, 'offsets'));

  await check('the metronome stays with the tracks', async () =>
    near(await E(`(async()=>{const x=song([audio('fx',[clip(pulse,18)],[fx('comp',.5)])]);await warm(x);
      const c=new OfflineAudioContext(2,48000*3,48000),g=graph(c,x,c.destination);schedule(c,x,g,0,64,0,true,true);
      const b=await c.startRendering(),click=1*0.5;return [onset(b,click,.05)-onset(b,2.25,.05)]})()`), 1, 'click against pulse'));

  await check('a project without a compressor renders the same samples as before', async () => {
    const r = await E(`(async()=>{const x=song([audio('a',[clip(pulse,4)],[fx('delay',.3)]),audio('b',[clip(pulse,8)],[fx('limit',.92)])],[fx('limit',.92)]);
      await warm(x);const c=new OfflineAudioContext(2,48000*4,48000),delays=[],create=c.createDelay.bind(c);
      c.createDelay=max=>{delays.push(max);return create(max)};graph(c,x,c.destination);return delays})()`);
    assert.deepEqual(r, [2], 'only the delay effect itself may create a delay line');
  });

  await check('a trimmed clip plays the source samples unchanged', async () => {
    const worst = await E(`(async()=>{const b=await decode(loud.id),part=await clipBuf({src:loud.id,from:.1234},p),a=b.getChannelData(0),z=part.getChannelData(0),
      from=Math.floor(.1234*b.sampleRate);let worst=0;for(let i=0;i<z.length;i++)worst=Math.max(worst,Math.abs(z[i]-(a[from+i]||0)));return worst})()`);
    assert.ok(worst < 1e-5, 'difference ' + worst);
    return 'difference ' + worst.toExponential(1);
  });

  // The first frame must follow the fade-in at every place inside a block, also when the start time is rounded.
  // A constant signal shows the frame that the fade-in misses.
  await check('a sound that does not begin with silence starts without a click', async () => {
    const [clicks, largest] = await E(`(async()=>{const wave=new AudioBuffer({length:4800,sampleRate:48000,numberOfChannels:1});wave.getChannelData(0).fill(.5);
      const id=await addAsset('Constant.wav',new Uint8Array(audioWav(wave))),mapped=track(7,'pad','synth');
      Object.assign(mapped,{map:{60:id.id},notes:[{n:60,s:0,d:.2,v:1}]});
      let clicks=0,largest=0;
      for(const t of [audio('clip',[clip(id,0,{d:.2,fadeIn:.003})]),mapped]){const x=song([t]);await warm(x);
        for(let frame=0;frame<1024;frame++){const c=new OfflineAudioContext(1,frame+2,48000),at=frame/48000;
          voice(c,t,t.notes[0],at,c.destination,unit(x),x,[],0,[at,c.destination]);
          const top=Math.max(...(await c.startRendering()).getChannelData(0).map(Math.abs));
          largest=Math.max(largest,top);if(top>.02)clicks++}}
      return [clicks,largest]})()`);
    assert.ok(clicks === 0 && largest > 0, clicks + ' clicks in 2048 starts, largest ' + largest);
    return '2048 starts, first frames up to ' + largest.toFixed(3) + ' of 0.5';
  });

  // ------------------------------------------------------------ limiter
  await check('the limiter holds its ceiling and adds no delay', async () => {
    const r = await E(`(async()=>{const out=[];for(const ceiling of [.5,.92]){
      const x=song([audio('a',[clip(loud,0)]),audio('b',[clip(loud,0)]),audio('c',[clip(loud,0)])],[fx('limit',ceiling)]);
      out.push({ceiling,raw:peak(await bounce(x,-1,true)),mix:peak(await bounce(x))})}
      const q=song([audio('a',[clip(pulse,4)])],[fx('limit',.92)]),off=copy(q);off.master.rack[0].on=false;
      const a=await bounce(q,-1,true),b=await bounce(off,-1,true),u=a.getChannelData(0),v=b.getChannelData(0);
      let quiet=0;for(let i=0;i<u.length;i++)quiet=Math.max(quiet,Math.abs(u[i]-v[i]));
      const open=copy(q);open.master.rack=[];open.tracks.push(...[1,2,3].map(()=>audio('l',[clip(loud,0)])));
      return {out,quiet,shift:onset(a,.5),unlimited:peak(await bounce(open)),unlimitedRaw:peak(await bounce(open,-1,true))}})()`);
    for (const { ceiling, raw, mix } of r.out) assert.ok(raw <= ceiling + 1e-4 && raw > ceiling * .98 && mix <= .951, JSON.stringify(r));
    assert.ok(r.unlimitedRaw > 1.5 && r.unlimited <= .951, 'the output stage stops the overload: ' + JSON.stringify(r));
    assert.ok(r.quiet < 1e-3 && Math.abs(r.shift) < .5, 'quiet signal unchanged: ' + JSON.stringify(r));
    return JSON.stringify(r.out.map(x => [x.ceiling, +x.raw.toFixed(4)])) + ', quiet signal differs by ' + r.quiet.toExponential(1);
  });

  await check('the live mix reports its real delay', async () =>
    near(await E(`(async()=>{const out=[];for(const master of [[],[fx('comp',.5)]]){
      const x=song([audio('dry',[clip(pulse,4)]),audio('fx',[],[fx('comp',.5)])],master);await warm(x);
      const c=new OfflineAudioContext(2,48000*2,48000),g=graph(c,x,c.destination);schedule(c,x,g,0,64,0,true);
      out.push(onset(await c.startRendering(),.5)-1000*g.delay)}return out})()`), .6, 'offsets'));

  // ---------------------------------------------------------- recording
  // A worker plays the role of the microphone. It delivers blocks of 10 ms by the clock, like a sound
  // card, and each block holds the sound that was in the air `input` seconds earlier. The page tells
  // it when the pulses of the grid leave the speakers.
  // On a busy computer this microphone itself can be late, or the output clock can jump by a block. Then the
  // sound in the file is shifted before the program gets it: one block that is 4 ms late moved a take by 5 ms.
  // Such a take says nothing about the program, so it is repeated. The decision looks only at the microphone
  // and the clock while the recorders start, never at the result, and the number of repeats is printed.
  await E(`(()=>{
    window.fakeMic=async(input,phase)=>{
      const track=new MediaStreamTrackGenerator({kind:'audio'}),origin=performance.timeOrigin;
      const worker=new Worker(URL.createObjectURL(new Blob([\`
        const turn=new MessageChannel();turn.port1.onmessage=()=>tick();
        let pulses=[],late=[],writer,next,input,origin,stopped=false,seed=1;const N=480,R=48000;
        const now=()=>(performance.timeOrigin+performance.now()-origin)/1000;
        onmessage=e=>{const d=e.data;if(d.stop){stopped=true;postMessage(late);return}if(d.pulses){pulses=d.pulses;return}
          input=d.input;origin=d.origin;writer=d.writable.getWriter();next=now()+d.phase;tick()};
        function tick(){if(stopped)return;
          while(now()>=next){const a=new Float32Array(N),begin=next-N/R-input;
            for(let i=0;i<N;i++){seed=(seed*16807)%2147483647;let v=(seed/2147483647-.5)*.002;const t=begin+i/R;
              for(const at of pulses){const x=t-at;if(x>=0&&x<.03)v+=.5*Math.cos(2*Math.PI*1000*x)}a[i]=v}
            if(now()-next>.0015)late.push(next);
            writer.write(new AudioData({format:'f32',sampleRate:R,numberOfFrames:N,numberOfChannels:1,timestamp:Math.round(begin*1e6),data:a})).catch(()=>{});
            next+=N/R}
          // Timers in a worker are up to 5 ms late, messages are not: wait with them just before a block.
          next-now()>.007?setTimeout(tick,1):turn.port2.postMessage(0)}\`],{type:'text/javascript'})));
      worker.postMessage({writable:track.writable,input,origin,phase},[track.writable]);
      track.getSettings=()=>({latency:input});
      return {stream:new MediaStream([track]),worker};
    };
    window.takes=async(rack,starts,input)=>{
      const c=context();await c.resume();
      switchTo(song([audio('Source',[4,8,12,20,24,28].map(s=>clip(pulse,s)),rack)]),[],false);tab='studio';refreshProject();
      const devices=navigator.mediaDevices.getUserMedia,begin=MediaRecorder.prototype.start,out=[],queue=[...starts];let repeats=0;
      try{
        while(queue.length){
          const start=queue[0],began=[],clock=[];
          MediaRecorder.prototype.start=function(){began.push(performance.now()/1000);return begin.call(this)};
          c.getOutputTimestamp=()=>{const o=AudioContext.prototype.getOutputTimestamp.call(c);clock.push(o.performanceTime/1000-o.contextTime);return o};
          const mic=await fakeMic(input,Math.random()*.01),u=unit(p),before=p.tracks.flatMap(t=>t.notes).length;
          navigator.mediaDevices.getUserMedia=async()=>mic.stream;
          bar=start;armedTrack=null;editorSelection.track=0;await record();await until(()=>playing);
          const stamp=c.getOutputTimestamp(),first=stamp.performanceTime/1000+live.when+live.bus.delay-stamp.contextTime;
          delete c.getOutputTimestamp;
          mic.worker.postMessage({pulses:[4,8,12].map(s=>first+s*u)});
          await until(()=>cursor>start*16+14.5);await record();
          await until(()=>rec.state==='inactive'&&p.tracks.flatMap(t=>t.notes).length>before);
          const late=await new Promise(ok=>{mic.worker.onmessage=e=>ok(e.data);mic.worker.postMessage({stop:true})});mic.worker.terminate();
          const steady=!late.some(t=>t>began[0]-.02&&t<began.at(-1)+.02)&&Math.max(...clock)-Math.min(...clock)<.0015;
          const i=p.tracks.findIndex(t=>t.takes.length),n=p.tracks[i].notes.at(-1);
          if(n.s!==start*16)throw Error('The take must stay on the bar line');
          // The trimmed start must survive saving and opening.
          const again=(await fromJSON(JSON.parse(JSON.stringify(projectData(p))))).tracks[i].notes.at(-1);
          if(!(n.from>0)||Math.abs(again.from-n.from)>1e-6||Math.abs(again.d-n.d)>1e-6)throw Error('The start of the take is lost: '+JSON.stringify([n,again]));
          // Render only the take: the source stays silent.
          if(!steady){if(++repeats>12)throw Error('The computer is too busy: the test microphone is late in every take');
            commit('Clear take',()=>{p.tracks[i].notes=[];p.tracks[i].takes=[]});continue}
          queue.shift();
          const y=copy(p);y.tracks.forEach((t,k)=>{t.mute=k!==i;t.rack=[]});y.master.rack=[];
          const b=await bounce(y);
          out.push([4,8,12].map(s=>onset(b,(start*16+s)*u,.24)).reduce((a,v)=>Math.abs(v)>Math.abs(a)?v:a,0));
          commit('Clear take',()=>{p.tracks[i].notes=[];p.tracks[i].takes=[]});
        }
      }finally{navigator.mediaDevices.getUserMedia=devices;MediaRecorder.prototype.start=begin;delete c.getOutputTimestamp;stop()}
      return {out,repeats}};
  })()`);
  const onGrid = ({ out, repeats }, what) => near(out, LIMIT_MS, what) + (repeats ? `, ${repeats} repeated because the test microphone was late` : '');
  await check('recorded pulses return to the grid', async () =>
    onGrid(await E(`takes([],[0,1,0,1,0,1],.025)`), 'offsets of 6 takes'));
  await check('recorded pulses return to the grid with a compressor in the project', async () =>
    onGrid(await E(`takes([fx('comp',.5)],[0,1,1],.025)`), 'offsets of 3 takes'));
  await check('a count-in of one bar does not move a take', async () => {
    await E('countIn=1');
    try { return onGrid(await E(`takes([],[0,1],.025)`), 'offsets of 2 takes'); }
    finally { await E('countIn=0'); }
  });
  await check('a slower input device is compensated too', async () =>
    onGrid(await E(`takes([],[0,1],.12)`), 'offsets of 2 takes'));
});
