import assert from 'node:assert/strict';
import { E, check, withStudio } from './sound-page.mjs';

// Export of large songs: every clip keeps its processing, and the notes reach the audio graph a few bars at a time.
await withStudio(async () => {
  await E(`(async()=>{
    // One second: silence, then a tone from 0.5 s. Every clip starts inside the tone, the whole file does not.
    const b=new AudioBuffer({length:48000,sampleRate:48000,numberOfChannels:1});b.getChannelData(0).forEach((_,i,a)=>a[i]=i<24000?0:.6*Math.sin(2*Math.PI*1000*i/48000));
    window.late=await addAsset('late.wav',new Uint8Array(audioWav(b)),{buffer:b});
    window.cuts=(n,shift=0)=>{const x=song([audio('Cuts',Array.from({length:n},(_,i)=>({n:60,s:i*2,d:.4,v:1,src:late.id,sync:false,shift:0,fadeIn:.001,from:.5+shift+i*.0005,to:.55+shift+i*.0005})))]);
      x.sections[0].bars=Math.ceil(n/8);return x};
    window.silent=(b,n)=>Array.from({length:n},(_,i)=>i).filter(i=>peak(b,i*.25,i*.25+.05)<.05);
    // Much of what the studio can do at once, over six windows.
    window.rich=bpm=>{const x=song([]);x.bpm=bpm;x.swing=.18;x.sections=[{id:'v',start:0,bars:5,section:'Verse'},{id:'h',start:5,bars:7,section:'Chorus'}];
      const lane=(name,inst,notes,more={})=>Object.assign(track(inst==='drum'?0:3,name,inst),{notes,rack:[],takes:[]},more);
      x.tracks[0].inst='drum';x.tracks[0].notes=Array.from({length:48},(_,k)=>({n:k%2?42:36,s:k*4,d:1,v:.8}));
      x.tracks.push(lane('Keys','synth',Array.from({length:64},(_,k)=>({n:48+k*7%24,s:k*3,d:2,v:.5})),{duck:.6,auto:{0:.5,5:1},rack:[fx('delay',.4),fx('comp',.5)],curves:{vol:[{s:0,v:.2},{s:100,v:1},{s:192,v:.4}],pan:[{s:0,v:-1},{s:192,v:1}]}}),
        // Notes that sound over the border of two windows.
        lane('Pad','synth',Array.from({length:6},(_,k)=>({n:52+k,s:k*31,d:30,v:.4})),{rack:[fx('verb',.4)]}),
        audio('Clips',[clip(loud,30,{d:8}),clip(loud,36,{d:8,cross:true}),clip(loud,62,{d:8,from:.2}),clip(loud,130,{d:6,shift:3})]));
      return x};
    window.whole=async f=>{const own=OfflineAudioContext.prototype.suspend;OfflineAudioContext.prototype.suspend=undefined;try{return await f()}finally{OfflineAudioContext.prototype.suspend=own}};
    window.gap=(a,b)=>{if(a.length!==b.length)return 99;let m=0;for(let c=0;c<2;c++){const p=a.getChannelData(c),q=b.getChannelData(c);for(let i=0;i<p.length;i++)m=Math.max(m,Math.abs(p[i]-q[i]))}return 20*Math.log10(m||1e-9)};
  })()`);

  await check('300 different clips all sound, in the mix, alone and in a part of the song', async () => {
    const r = await E(`(async()=>{const x=cuts(300),i=x.tracks.length-1,part=await bounceRange(x,0,64);
      return [silent(await bounce(x),300),silent(await bounce(x,i),300),silent(part,32)]})()`);
    assert.deepEqual(r, [[], [], []]);
  });

  await check('sounds of another project prepared during a render take nothing away', async () => {
    const r = await E(`(async()=>{const x=cuts(300),y=cuts(300,.2),[a]=await Promise.all([bounce(x),warm(y)]);return silent(a,300)})()`);
    assert.deepEqual(r, []);
  });

  await check('notes are given to the graph shortly before they sound', async () => {
    const r = await E(`(async()=>{const own=OscillatorNode.prototype.start;let far=0,n=0;
      OscillatorNode.prototype.start=function(at=0){if(this.context instanceof OfflineAudioContext){n++;far=Math.max(far,at-this.context.currentTime)}return own.call(this,at)};
      try{const b=await bounce(rich(120));return [n,far,b.duration]}finally{OscillatorNode.prototype.start=own}})()`);
    assert.ok(r[0] > 100 && r[1] < 5 && r[2] > 20, r.join());
    return `at most ${r[1].toFixed(1)} s ahead in ${r[2].toFixed(0)} s of music`;
  });

  // The song at once is also the way for a browser that cannot pause a render.
  await check('the sound is the same as with all notes at once', async () => {
    const r = await E(`(async()=>{const out=[];for(const bpm of [90,120,134]){const x=rich(bpm);
      out.push(gap(await bounce(x),await whole(()=>bounce(x))),gap(await bounceRange(x,40,150),await whole(()=>bounceRange(x,40,150))))}return out})()`);
    assert.ok(r.every(v => v < -80), r.map(v => v.toFixed(0)).join());
    return 'largest difference ' + r.map(v => v.toFixed(0)).join(', ') + ' dBFS';
  });

  await check('an error in a later part of the song ends the render', async () => {
    const r = await E(`(async()=>{const x=rich(120);await warm(x);const own=OfflineAudioContext.prototype.createOscillator;
      OfflineAudioContext.prototype.createOscillator=function(){if(this.currentTime>5)throw Error('broken note');return own.call(this)};
      try{return await Promise.race([bounce(x).then(()=>'no error',e=>e.message),new Promise(r=>setTimeout(r,20000,'hangs'))])}finally{OfflineAudioContext.prototype.createOscillator=own}})()`);
    assert.equal(r, 'broken note');
  });

  // Many headphones and Bluetooth devices run at 44.1 kHz. The files must not be converted twice because of that.
  await check('high notes stay clean on a 44.1 kHz device', async () => {
    const r = await E(`(async()=>{const own=window.AudioContext,before=ac,out=[];
      window.AudioContext=class extends own{constructor(o){super({sampleRate:44100,...o})}};ac=undefined;
      try{for(const rate of [44100,48000])for(const hz of [1000,10000,15000]){
        const b=new AudioBuffer({length:rate*2,sampleRate:rate,numberOfChannels:1});b.getChannelData(0).forEach((_,i,a)=>a[i]=.5*Math.sin(2*Math.PI*hz*i/rate));
        const e=await addAsset('tone'+rate+hz+'.wav',new Uint8Array(audioWav(b,32))),x=song([audio('Tone',[{n:60,s:0,d:16,v:1,src:e.id,sync:false,shift:0}])]);
        // Everything in half a second that is not the tone itself, against the tone.
        const a=(await bounce(x)).getChannelData(0),n=24000;let s=0,c=0,all=0;
        for(let i=0;i<n;i++){const w=2*Math.PI*hz*i/48000,v=a[n+i];s+=v*Math.sin(w);c+=v*Math.cos(w);all+=v*v}
        const tone=(s*s+c*c)*2/n;out.push(10*Math.log10(Math.max(1e-20,all-tone)/tone))}
        return out}
      finally{await ac?.close();window.AudioContext=own;ac=before}})()`);
    const text = r.map(v => v.toFixed(0)).join(', ') + ' dB';
    assert.ok(r.every(v => v < -60), text);
    return 'everything but the tone ' + text;
  });

  await check('an echo at the end of the song fades out before the file ends', async () => {
    const r = await E(`(async()=>{const out=[],db=v=>20*Math.log10(Math.max(v,1e-6));
      for(const [bpm,rack,master] of [[60,[fx('delay',1)],[]],[90,[fx('delay',.5)],[fx('verb',.6)]],[35,[fx('verb',1),fx('comp',.5)],[]],[140,[],[fx('delay',1)]]]){
        const x=song([audio('Echo',[clip(loud,62,{d:2})],rack)],master);x.bpm=bpm;const b=await bounce(x);out.push(db(peak(b,b.duration-.1)/peak(b)))}
      const dry=await bounce(song([audio('Dry',[clip(loud,62,{d:2})])])),x=song([audio('Dry',[clip(loud,62,{d:2})]),audio('Echo',[clip(loud,62,{d:2})],[fx('delay',1)])]),n=x.tracks.length;
      return {out,dry:dry.duration,stems:[(await bounce(x)).length,(await bounce(x,n-2)).length,(await bounce(x,n-1)).length]}})()`);
    assert.ok(r.out.every(v => v < -60), r.out.map(v => v.toFixed(0)).join());
    assert.equal(r.dry, 10, 'a song without echo keeps two seconds');
    assert.equal(new Set(r.stems).size, 1, 'the mix and its tracks have one length');
    return 'last 100 ms ' + r.out.map(v => v.toFixed(0)).join(', ') + ' dB below the peak';
  });
});
console.log('PASS export of large songs');
