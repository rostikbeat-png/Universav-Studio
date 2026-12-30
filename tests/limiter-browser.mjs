import assert from 'node:assert/strict';
import { E, check, near, withStudio } from './sound-page.mjs';

// The look-ahead limiter on test signals: ceiling, distortion, dynamics, timing, old projects and A/B.
// "Hard" is the previous algorithm, a clip at the same ceiling.
await withStudio(async () => {
  await E(`(()=>{
    // Runs a signal through one limiter. Returns the source, the result and the delay of the limiter.
    window.limit=async(fn,{rate=48000,seconds=2,ceiling=.92,hard=false}={})=>{
      const c=new OfflineAudioContext(2,rate*seconds,rate),x=c.createBuffer(2,rate*seconds,rate);
      for(let ch=0;ch<2;ch++){const a=x.getChannelData(ch);for(let i=0;i<a.length;i++)a[i]=fn(i/rate,ch,i)}
      const s=c.createBufferSource();s.buffer=x;let frames=0;
      if(hard){const w=c.createWaveShaper();w.curve=Float32Array.from({length:4097},(_,i)=>clamp(i/2048-1,-ceiling,ceiling));s.connect(w).connect(c.destination)}
      else{const l=createLimiter(c,ceiling);frames=l.frames;s.connect(l.input);l.output.connect(c.destination)}
      s.start();return {x,y:await c.startRendering(),frames,rate}};
    window.sine=(f,level)=>t=>level*Math.sin(2*Math.PI*f*t);
    // Level of one frequency in the second second, and everything else relative to a tone, in dB.
    window.part=(b,f)=>{const a=b.getChannelData(0),r=b.sampleRate;let c=0,s=0;for(let i=0;i<r;i++){const w=2*Math.PI*f*i/r;c+=a[r+i]*Math.cos(w);s+=a[r+i]*Math.sin(w)}return [2*c/r,2*s/r]};
    window.level=(b,f)=>Math.hypot(...part(b,f));
    window.rest=(b,f)=>{const a=b.getChannelData(0),r=b.sampleRate,[c,s]=part(b,f);let e=0;for(let i=0;i<r;i++){const w=2*Math.PI*f*i/r;e+=(a[r+i]-c*Math.cos(w)-s*Math.sin(w))**2}return 10*Math.log10(e/r/((c*c+s*s)/2))};
    window.random=()=>{let v=1;return()=>(v=v*16807%2147483647)/2147483647*2-1};
  })()`);

  await check('the ceiling holds for tones, noise and a single sample at three sample rates', async () => {
    const r = await E(`(async()=>{const out=[];for(const rate of [44100,48000,96000])for(const ceiling of [.5,.92,1]){
      const noise=random();
      const signals={bass:sine(40,4),tone:sine(1000,4),high:sine(7000,8),just:sine(997,ceiling*1.01),
        noise:t=>noise()*8*(Math.sin(t*9)>0?1:.05),click:(t,ch,i)=>ch&&i===rate>>1?20:.3*Math.sin(3000*t),square:t=>Math.sin(400*t)>0?3:-3};
      for(const [name,fn] of Object.entries(signals)){const q=await limit(fn,{rate,ceiling,seconds:1});out.push([name,rate,ceiling,peak(q.y)])}}
      return out})()`);
    for (const [name, rate, ceiling, top] of r) assert.ok(top <= Math.fround(ceiling) && top > ceiling * .98, [name, rate, ceiling, top].join(' '));
    return r.length + ' signals, highest peak ' + Math.max(...r.map(x => x[3] / x[2])).toFixed(5) + ' of the ceiling';
  });

  await check('distortion of steady tones 12 dB over the ceiling', async () => {
    const r = await E(`(async()=>{const out=[];for(const f of [40,100,1000,7000])out.push([f,rest((await limit(sine(f,3.68))).y,f),rest((await limit(sine(f,3.68),{hard:true})).y,f)]);return out})()`);
    for (const [f, smooth, hard] of r) assert.ok(smooth < -80 && hard > -20, f + ' Hz ' + smooth + ' ' + hard);
    return r.map(([f, s, h]) => `${f} Hz ${s.toFixed(0)} dB, hard ${h.toFixed(0)} dB`).join('; ');
  });

  await check('a loud bass disturbs a high tone less than with the hard clip', async () => {
    const [smooth, hard] = await E(`(async()=>{const mix=t=>1.6*Math.sin(2*Math.PI*60*t)+.4*Math.sin(2*Math.PI*3000*t);
      return Promise.all([false,true].map(async hard=>{const {y}=await limit(mix,{hard});
        return 20*Math.log10(Math.hypot(level(y,3120),level(y,2880),level(y,3060),level(y,2940))/level(y,3000))}))})()`);
    assert.ok(smooth < hard - 20 && smooth < -30, smooth + ' ' + hard);
    return `side tones ${smooth.toFixed(0)} dB, hard ${hard.toFixed(0)} dB`;
  });

  await check('dynamics: quiet sound is untouched, the level returns after a peak, the stereo image stays', async () => {
    const r = await E(`(async()=>{
      const quiet=await limit(sine(500,.9)),a=quiet.x.getChannelData(0),z=quiet.y.getChannelData(0);let same=0;
      for(let i=0;i+quiet.frames<a.length;i++)same=Math.max(same,Math.abs(a[i]-z[i+quiet.frames]));
      const step=await limit((t,ch)=>(ch?.5:1)*(t>1&&t<1.2?2:.4)*Math.cos(2*Math.PI*1000*t),{ceiling:.9});
      const l=step.y.getChannelData(0),q=step.y.getChannelData(1);
      const at=t=>{let v=0;for(let i=0;i<96;i++)v=Math.max(v,Math.abs(l[Math.round(t*48000)+step.frames+i]));return v};
      let image=0;for(let i=0;i<l.length;i++)image=Math.max(image,Math.abs(l[i]*.5-q[i]));
      return {same,before:at(.99),loud:at(1.1),after:at(1.21),back:at(1.4),image}})()`);
    assert.ok(r.same < 1e-4, 'quiet ' + r.same);
    assert.ok(Math.abs(r.before - .4) < .002 && Math.abs(r.back - .4) < .002, 'the reduction starts just before the peak and ends within 0.2 s: ' + JSON.stringify(r));
    assert.ok(r.loud > .88 && r.after < .3 && r.image < 1e-5, JSON.stringify(r));
    return `quiet difference ${r.same.toExponential(1)}, 0.4 becomes ${r.after.toFixed(2)} right after the peak and ${r.back.toFixed(2)} 0.2 s later`;
  });

  await check('tracks, stems and exports stay on the grid', async () =>
    near(await E(`(async()=>{const out=[];
      for(const [rack,master] of [[[limiter()],[]],[[limiter(),fx('comp',.5)],[limiter()]],[[],[limiter(),fx('comp',.4),limiter(.8)]]]){
        const x=song([audio('dry',[clip(pulse,4)]),audio('fx',[clip(pulse,20)],rack)],master),n=x.tracks.length;
        const b=await bounce(x);out.push(onset(b,.5),onset(b,2.5),onset(await bounce(x,-1,true),.5),onset(await bounce(x,n-1),2.5),onset(await bounceRange(x,16,48),.5))}
      return out})()`), .6, 'offsets'));

  // Delay compensation must not cost anything: the end of a stereo clip, the level of a mono track, the sound of a kick.
  await check('a limiter or a compressor with nothing to do leaves the mix unchanged', async () => {
    const r = await E(`(async()=>{
      const n=48000,wave=new AudioBuffer({length:n,sampleRate:48000,numberOfChannels:2});
      for(let c=0;c<2;c++){const a=wave.getChannelData(c);for(let i=0;i<n;i++)a[i]=.25*Math.sin(2*Math.PI*(c?330:440)*i/n)}
      const stereo=await addAsset('Stereo.wav',new Uint8Array(audioWav(wave)));
      const midi=(kind,inst,notes)=>{const t=track(kind,inst,inst);Object.assign(t,{vol:1,pan:0,cut:20000,mix:0,rack:[],notes});return t};
      const contents={
        stereo:()=>audio('a',[0,16,32].map(s=>clip(stereo,s,{d:8}))),
        synth:()=>midi(3,'synth',[0,16,32].map(s=>({n:57,s,d:8,v:.4}))),
        drums:()=>midi(0,'drum',[0,8,16,24].map((s,i)=>({n:i%2?38:36,s,d:1,v:.4}))),
      };
      const setups={none(){},own:(t)=>{t.rack=[limiter()]},other:(t,q)=>{q.rack=[limiter()]},master:(t,q,x)=>{x.master.rack=[limiter()]},compressor:(t,q)=>{q.rack=[fx('comp',.5)]}};
      const out=[];
      for(const [name,make] of Object.entries(contents)){let plain;
        for(const [setup,change] of Object.entries(setups)){
          const t=make(),q=audio('silent',[]),x=song([t,q],[]);change(t,q,x);const b=await bounce(x);
          if(!plain){plain=b;out.push([name,'peak',peak(b)]);continue}
          let worst=0;for(let c=0;c<2;c++){const u=plain.getChannelData(c),v=b.getChannelData(c);for(let i=0;i<u.length;i++)worst=Math.max(worst,Math.abs(u[i]-v[i]))}
          out.push([name,setup,worst])}}
      return out})()`);
    for (const [name, setup, value] of r) assert.ok(setup === 'peak' ? value > .1 : value < 1e-4, [name, setup, value].join(' '));
    return 'largest difference ' + Math.max(...r.filter(x => x[1] !== 'peak').map(x => x[2])).toExponential(1);
  });

  await check('the master limiter is the last stage, after the fader and mastering', async () => {
    const r = await E(`(async()=>{const x=song([1,2,3].map(()=>audio('l',[clip(loud,0)])),[limiter(.92)]);x.master.vol=1.35;
      const full=peak(await bounce(x)),raw=peak(await bounce(x,-1,true));x.master.rack=[fx('limit',.92)];
      return {full,raw,previous:peak(await bounce(x))}})()`);
    assert.ok(r.full <= .92 && r.full > .9 && r.raw > 2 && r.previous <= .951, JSON.stringify(r));
    return JSON.stringify(r);
  });

  await check('live playback stays under the ceiling', async () => {
    const r = await E(`(async()=>{switchTo(song([1,2,3].map(()=>audio('l',[clip(loud,0),clip(loud,8),clip(loud,16)])),[limiter(.7)]),[],false);
      let tap,top=0,blocks=0;const original=graph,c=context();
      graph=(ctx,x,dest,...rest)=>{if(ctx===c){tap=c.createScriptProcessor(2048,2,2);dest.connect(tap);tap.connect(c.destination);
        tap.onaudioprocess=e=>{for(let ch=0;ch<2;ch++)for(const v of e.inputBuffer.getChannelData(ch))top=Math.max(top,Math.abs(v));blocks++}}return original(ctx,x,dest,...rest)};
      try{await play(p,0);await until(()=>cursor>16)}finally{graph=original;stop();tap?.disconnect()}
      return {top,blocks}})()`);
    assert.ok(r.blocks > 10 && r.top <= .7 && r.top > .68, JSON.stringify(r));
    return JSON.stringify(r);
  });

  await check('old projects keep the hard clip, new ones get the smooth limiter, files keep the choice', async () => {
    const r = await E(`(async()=>{
      const fresh=blankProject(),old=JSON.parse(JSON.stringify(projectData(fresh)));old.master.rack=[{id:'limit',v:.92,on:true}];
      const from=async x=>(await fromJSON(JSON.parse(JSON.stringify(x)))).master.rack.map(f=>[f.id,f.smooth]);
      const bad=copy(old);bad.master.rack[0].smooth='yes';const bare=copy(old);delete bare.master;
      const made=[],create=createLimiter;createLimiter=(...a)=>{made.push(1);return create(...a)};
      try{const x=song([audio('a',[clip(loud,0)])],old.master.rack);await bounce(x)}finally{createLimiter=create}
      return {fresh:fresh.master.rack,again:await from(projectData(fresh)),old:await from(old),bad:await from(bad),bare:(await from(bare)).at(-1),made:made.length}})()`);
    assert.equal(r.fresh[0].smooth, true);
    assert.deepEqual(r.again, [['limit', true]]);
    for (const x of [r.old[0], r.bad[0], r.bare]) assert.ok(x[0] === 'limit' && !x[1], JSON.stringify(r));
    assert.equal(r.made, 0, 'an old project never builds the new limiter');
  });

  await check('A/B: listen, keep, switch, undo, two languages', async () => {
    const r = await E(`(async()=>{const seen={};
      const x=song([1,2,3].map(()=>audio('l',[0,8,16].map(s=>clip(loud,s)))),[fx('limit',.92)]);switchTo(x,[],false);tab='studio';masterEdit=true;pane='fx';bar=0;refreshProject();
      const open=async()=>{await new Promise(r=>setTimeout(r,60));await until(()=>document.querySelector('.compareLimiter'));document.querySelector('.compareLimiter').click();await until(()=>document.querySelector('[data-limiter=b]'))};
      const loops=[],create=AudioContext.prototype.createBufferSource;AudioContext.prototype.createBufferSource=function(){const s=create.call(this);loops.push(s);return s};
      for(const lang of ['en','uk']){language=lang;await open();seen[lang]=$('limiterContent').textContent;
        document.querySelector('[data-limiter=b]').click();document.querySelector('[data-limiter=a]').click();
        seen.pressed=[...document.querySelectorAll('[data-limiter]')].map(e=>e.getAttribute('aria-pressed')).join();
        const buttons=()=>[...$('limiterContent').querySelectorAll('button')];
        seen['controls'+lang]=buttons().map(b=>b.textContent.trim());
        seen['metrics'+lang]=[...$('limiterContent').querySelectorAll('tbody tr')].map(tr=>tr.cells.length);
        buttons()[2].click();
        seen['stopped'+lang]=[...document.querySelectorAll('[data-limiter]')].every(e=>e.getAttribute('aria-pressed')==='false');
        buttons()[3].click();seen['kept'+lang]=!p.master.rack[0].smooth&&!editHistory.past.length&&!$('modal').open}
      AudioContext.prototype.createBufferSource=create;seen.loops=loops.filter(s=>s.loop).map(s=>[s.loopStart,s.loopEnd,s.loopEnd<=s.buffer.duration]);
      await open();$('limiterContent').querySelectorAll('button')[4].click();seen.switched=p.master.rack[0].smooth===true&&p.master.rack[0].v===.92&&p.master.rack.length===1;
      recall();seen.undone=!p.master.rack[0].smooth;
      await open();p.tracks[0].vol=.5;documentStore.edit('x',()=>{},'x');limiterCompare.choose(true);seen.stale=!p.master.rack[0].smooth;$('modal').close();
      return seen})()`);
    assert.ok(/Smooth/.test(r.en) && /not a true-peak limiter/.test(r.en) && /Плавний/.test(r.uk) && /не true-peak лімітер/.test(r.uk), JSON.stringify(r));
    assert.deepEqual(r.controlsen, ['A · Previous', 'B · Smooth', 'Stop', 'Use previous', 'Use smooth']);
    assert.deepEqual(r.controlsuk, ['A · Попередній', 'B · Плавний', 'Стоп', 'Залишити попередній', 'Використати плавний']);
    for (const lang of ['en', 'uk']) {
      assert.deepEqual(r['metrics'+lang], [3,3,3]);
      assert.equal(r['stopped'+lang], true);
    }
    assert.equal(r.loops.length, 4);
    for (const loop of r.loops) assert.deepEqual(loop, [0, r.loops[0][1], true], 'A and B repeat after the same time');
    assert.ok(r.loops[0][1] > 0);
    assert.ok(r.pressed === 'true,false' && r.kepten && r.keptuk && r.switched && r.undone && r.stale, JSON.stringify(r));
  });

  // For information only: this is why the limiter is not called a true-peak limiter.
  await check('peaks between the samples are measured, not promised', async () => {
    const over = await E(`(async()=>{const {y}=await limit(t=>3*Math.sin(2*Math.PI*12000*t+Math.PI/4),{ceiling:.7,seconds:1});
      // Four times oversampling with a windowed sinc.
      const a=y.getChannelData(0);let top=0;for(let i=24000;i<24400;i++)for(let q=0;q<4;q++){let v=0;
        for(let k=-32;k<32;k++){const t=q/4-k,w=.5+.5*Math.cos(Math.PI*t/33);v+=a[i+k]*(t?Math.sin(Math.PI*t)/(Math.PI*t):1)*w}top=Math.max(top,Math.abs(v))}
      return 20*Math.log10(top/.7)})()`);
    assert.ok(over > 1 && over < 4, 'the measurement itself is wrong: ' + over);
    return `worst case tone is ${over.toFixed(1)} dB over the ceiling between the samples`;
  });
});
