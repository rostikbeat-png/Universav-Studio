import assert from 'node:assert/strict';
import { E, check, near, send, withStudio } from './sound-page.mjs';

// Automation curves, the sidechain, the newer rack effects and crossfades in a real Chrome.
// All signals are made here. Levels are in dB.
const show = list => list.map(v => v.toFixed(2)).join(', ');

await withStudio(async () => {
  await E(`(async()=>{
    // audioWav() always writes two channels.
    const monoWav=b=>{const a=b.getChannelData(0),v=new DataView(new ArrayBuffer(44+a.length*2)),put=(at,s)=>[...s].forEach((c,i)=>v.setUint8(at+i,c.charCodeAt(0)));
      put(0,'RIFF');put(8,'WAVEfmt ');put(36,'data');v.setUint32(4,36+a.length*2,true);v.setUint32(16,16,true);v.setUint32(20,0x10001,true);v.setUint32(24,b.sampleRate,true);
      v.setUint32(28,b.sampleRate*2,true);v.setUint32(32,0x100002,true);v.setUint32(40,a.length*2,true);a.forEach((x,i)=>v.setInt16(44+i*2,Math.round(x*32767),true));return new Uint8Array(v.buffer)};
    window.made=async(name,fn,channels=1,seconds=4)=>{const rate=48000,b=new AudioBuffer({length:rate*seconds,sampleRate:rate,numberOfChannels:channels});
      for(let c=0;c<channels;c++){const a=b.getChannelData(c);for(let i=0;i<a.length;i++)a[i]=fn(i/rate,c,i)}
      return (await addAsset(name+'.wav',channels>1?new Uint8Array(audioWav(b)):monoWav(b))).id};
    // The same noise in every run.
    let seed=1;const noise=()=>(seed=seed*16807%2147483647)/2147483647*2-1;
    const sine=(hz,t)=>Math.sin(2*Math.PI*hz*t);
    window.sounds={
      music:await made('Music',(t,c)=>.25*sine(110,t)+.15*sine(440+c*3,t)+.1*sine(1800,t)*(t%.5<.2)+.05*noise(),2),
      monoMusic:await made('Mono music',t=>.25*sine(110,t)+.15*sine(440,t)+.05*noise()),
      tone:await made('Steady tone',t=>.5*sine(1000,t)),
      left:await made('Left tone',(t,c)=>c?0:.5*sine(1000,t),2),
      low:await made('Side bass',(t,c)=>(c?-1:1)*.4*sine(50,t),2),
      noiseA:await made('Noise A',()=>.4*noise()),noiseB:await made('Noise B',()=>.4*noise()),
      beat:await made('Noise beat',t=>.6*noise()*Math.exp(-12*(t%.5)),1,8),
      // A vowel with hiss from second 1 to 2.
      voice:await made('Voice',t=>.2*sine(200,t)+.1*sine(800,t)+(t>=1&&t<2?.4*(sine(7000,t)+sine(8300,t))/2:0)),
      // A loud tone for half a second, then only quiet noise.
      take:await made('Noisy take',t=>(t<.5?.5*sine(500,t):0)+.002*noise()),
    };
    window.part=(id,s=0,d=32,more={})=>({n:60,s,d,v:1,src:id,...more});
    window.lane=(name,id,rack=[],more={})=>Object.assign(audio(name,[].concat(id).map(n=>typeof n==='string'?part(n):n),rack),more);
    window.flat=v=>[{s:0,v}];
    window.rms=(b,from=0,to=b.duration,ch=0)=>{const a=b.getChannelData(ch),r=b.sampleRate;let sum=0,n=0;
      for(let i=Math.round(from*r);i<Math.min(a.length,to*r);i++){sum+=a[i]**2;n++}return 10*Math.log10(sum/n+1e-20)};
    // The level of one frequency.
    window.level=(b,hz,from,to,ch=0)=>{const a=b.getChannelData(ch),r=b.sampleRate;let x=0,y=0,n=0;
      for(let i=Math.round(from*r);i<to*r;i++){x+=a[i]*Math.cos(2*Math.PI*hz*i/r);y+=a[i]*Math.sin(2*Math.PI*hz*i/r);n++}return 10*Math.log10(4*(x*x+y*y)/n/n+1e-20)};
    // The error of one render against another, relative to the level of the first.
    window.error=(a,b,from=0,to=4,shift=0)=>{let sum=0,all=0;const r=a.sampleRate;for(let c=0;c<2;c++){const u=a.getChannelData(c),v=b.getChannelData(c);
      for(let i=Math.round(from*r);i<to*r;i++){sum+=(u[i]-v[i-Math.round(shift*r)])**2;all+=u[i]**2}}return 10*Math.log10(sum/all+1e-20)};
    window.render=async(x,run,seconds=6)=>{await warm(x);const c=new OfflineAudioContext(2,48000*seconds,48000),g=graph(c,x,c.destination);run(c,x,g);return c.startRendering()};
    // Small windows like those of live playback.
    window.pieces=(c,x,g,from,to,at=0,step=1.7)=>{for(let s=from;s<to;s+=step)schedule(c,x,g,s,Math.min(to,s+step),at+(s-from)*unit(x),s===from,false,to)};
  })()`);

  // ------------------------------------------------------------ curves
  await check('a curve without movement sounds like the fixed effect', async () => {
    const list = await E(`(async()=>{const out=[];const amounts={eq:-6,eq8:1,limit:.6,util:1.4,double:.5};
      for(const id of ['eq','eq8','highpass','lowpass','comp','drive','crush','chorus','flanger','phaser','delay','verb','limit','smooth','duck','deess','denoise','filter','util','double']){
        const smooth=id==='smooth',kind=smooth?'limit':id,v=amounts[kind]??.55,more={id:kind,on:true,...(smooth?{smooth}:{}),...(id==='eq8'?{gains:[3,0,-4,0,2,0,0,-6]}:{}),...(id==='duck'?{source:'k1'}:{})};
        const make=f=>song([lane('key',part(sounds.tone,8,8),[],{link:'k1'}),lane('fx',sounds.music,[f])]);
        const fixed=await bounce(make({...more,v}),-1,true);
        // The amount below the curve must not matter.
        const moving=await bounce(make({...more,v:id==='limit'||smooth?1:0,curve:flat(v)}),-1,true);
        out.push([id,error(fixed,moving)])}return out})()`);
    const worst = list.reduce((a, b) => b[1] > a[1] ? b : a);
    assert.ok(list.every(([, e]) => e < -50), JSON.stringify(list));
    return `${list.length} effects, largest error ${worst[1].toFixed(0)} dB (${worst[0]})`;
  });

  await check('volume and pan follow their points', async () => {
    const r = await E(`(async()=>{const x=song([lane('a',sounds.tone,[],{curves:{vol:[{s:0,v:1},{s:8,v:1},{s:16,v:.5},{s:24,v:.5},{s:24,v:1.5}],pan:[{s:0,v:-1},{s:16,v:-1},{s:16,v:1}]}})]);x.tracks.at(-1).vol=.5;
      const b=await bounce(x,-1,true),top=(at,ch)=>{let v=0;const a=b.getChannelData(ch);for(let i=Math.round((at-.002)*48000);i<(at+.002)*48000;i++)v=Math.max(v,Math.abs(a[i]));return v};
      return [top(.5,0),top(1.5,0),top(2.5,1),top(3.5,1),top(.5,1),top(3.5,0)]})()`);
    near(r.map((v, i) => 100 * (v - [.25, .1875, .125, .375, 0, 0][i])), .8, 'levels');
    return show(r);
  });

  const moving = `song([lane('a',sounds.music,[{id:'filter',v:.9,on:true,set:{type:0,res:.3},curve:[{s:2,v:.4},{s:20,v:.9},{s:20,v:.5},{s:30,v:.8}]},{id:'util',v:1,on:true,curve:[{s:0,v:1},{s:32,v:.3}]}],
    {curves:{vol:[{s:4,v:.2},{s:12,v:1},{s:12,v:.4},{s:28,v:1.2}],pan:[{s:0,v:-.8},{s:32,v:.8}]}})],[{id:'limit',v:.9,on:true,smooth:true,curve:[{s:0,v:1},{s:32,v:.55}]}])`;
  await check('playback in windows, after a seek and in a loop equals the export', async () => {
    const r = await E(`(async()=>{const x=${moving};x.master.curves={vol:[{s:0,v:1},{s:24,v:.6}]};
      const whole=await render(x,(c,x,g)=>schedule(c,x,g,0,64,0,true)),parts=await render(x,(c,x,g)=>pieces(c,x,g,0,64));
      const seek=await render(x,(c,x,g)=>pieces(c,x,g,9.5,64)),loop=await render(x,(c,x,g)=>{for(let k=0;k<3;k++)pieces(c,x,g,6,18,k*1.5)});
      const file=await bounce(x),c=new OfflineAudioContext(2,1,48000),d=graph(c,x,c.destination);
      return [error(whole,parts),error(whole,seek,1.4,3.9,9.5/8),error(loop,loop,2,3,1.5),error(whole,loop,.95,2.1,.75),error(file,whole,0,3.9,-d.delay)]})()`);
    assert.ok(r.every(v => v < -50), 'errors ' + show(r));
    return 'errors ' + show(r) + ' dB';
  });

  await check('curves stay on the grid next to compressors', async () => {
    const jumps = `(b,at)=>{const a=b.getChannelData(0),r=48000;let i=Math.round((at-.03)*r);while(i<a.length&&Math.abs(a[i])<.1)i++;return 1000*(i/r-at)}`;
    near(await E(`(async()=>{const jump=${jumps},step=[{s:0,v:0},{s:8,v:0},{s:8,v:1}],out=[];
      // The tone is held at the level it has after the compressor, so only the jump is measured.
      for(const [rack,master] of [[[],[]],[[fx('comp',.001)],[]],[[],[fx('comp',.001)]]]){
        const other=()=>lane('other',[],[fx('comp',.5)]);
        out.push(jump(await bounce(song([lane('a',sounds.tone,rack,{curves:{vol:step}}),other()],master),-1,true),1));
        out.push(jump(await bounce(song([lane('a',sounds.tone,[...rack,{id:'util',v:1,on:true,curve:step}]),other()],master),-1,true),1));
        const x=song([lane('a',sounds.tone,rack),other()],master);x.master.curves={vol:step};out.push(jump(await bounce(x,-1,true),1))}
      return out})()`), 1.2, 'offsets of 9 jumps');
  });

  await check('a point moved during playback is heard without a restart', async () => {
    const r = await E(`(async()=>{const x=song([lane('a',sounds.tone,[],{curves:{vol:flat(1)}})]);
      const b=await render(x,(c,x,g)=>{for(let s=0;s<8;s+=2)schedule(c,x,g,s,s+2,s/8,s===0,false,24);x.tracks.at(-1).curves={vol:flat(.25)};for(let s=8;s<24;s+=2)schedule(c,x,g,s,s+2,s/8,false,false,24)});
      return [level(b,1000,.2,.9),level(b,1000,2,2.9)]})()`);
    assert.ok(Math.abs(r[0] - r[1] - 12.04) < .1, show(r));
    return 'levels ' + show(r);
  });

  // ------------------------------------------------------------ sidechain
  await check('a sidechain follows any track, the same in the mix and in stems', async () => {
    const r = await E(`(async()=>{
      const make=(more={},rack=[])=>song([lane('key',[part(sounds.tone,8,4)],rack,{link:'k1',...more}),lane('pad',sounds.low,[{id:'duck',v:.8,on:true,source:'k1',set:{release:.1}}])]);
      const pad=b=>[level(b,50,.5,.9),level(b,50,1.1,1.4),level(b,50,2.2,2.8)],x=make(),n=x.tracks.length;
      const mix=await bounce(x,-1,true),key=await bounce(x,n-2,true),stem=await bounce(x,n-1,true),sum=new AudioBuffer({length:mix.length,numberOfChannels:2,sampleRate:48000});
      for(let c=0;c<2;c++){const s=sum.getChannelData(c),a=key.getChannelData(c),b=stem.getChannelData(c);for(let i=0;i<s.length;i++)s[i]=a[i]+b[i]}
      const free=make();free.tracks.at(-1).rack=[];const open=await bounce(free,n-1,true);
      const lost=make();delete lost.tracks.at(-1).rack[0].source;
      const late=make({},[fx('comp',.5)]),a=await bounce(late,n-1,true);
      return {on:pad(stem),muted:pad(await bounce(make({mute:true}),-1,true)),open:pad(open),sum:error(mix,sum),lost:error(open,await bounce(lost,n-1,true)),late:error(stem,a)}})()`);
    assert.ok(Math.abs(r.open[1] - r.on[1] - 14) < 1 && Math.abs(r.open[0] - r.on[0]) < .1 && Math.abs(r.open[2] - r.on[2]) < .3, 'ducked by the amount ' + JSON.stringify(r));
    assert.ok(Math.abs(r.muted[1] - r.on[1]) < .1, 'a muted track is a silent key ' + JSON.stringify(r));
    assert.ok(r.sum < -80 && r.lost < -100 && r.late < -60, JSON.stringify(r));
    return `ducked by ${(r.open[1] - r.on[1]).toFixed(1)} dB, stems against the mix ${r.sum.toFixed(0)} dB`;
  });

  await check('two tracks can duck each other', async () => {
    const r = await E(`(async()=>{const duck=source=>[{id:'duck',v:.5,on:true,source}];
      const b=await bounce(song([lane('a',sounds.tone,duck('b1'),{link:'a1'}),lane('b',sounds.tone,duck('a1'),{link:'b1'})]),-1,true);return [level(b,1000,1,2),peak(b)]})()`);
    assert.ok(r.every(Number.isFinite) && Math.abs(r[0] + 9.03) < .5, show(r));
  });

  // ------------------------------------------------------------ other effects
  await check('the de-esser lowers hiss and leaves the voice', async () => {
    const r = await E(`(async()=>{const get=async(v,vol)=>{const b=await bounce(song([lane('v',part(sounds.voice,0,32,{v:vol}),v?[{id:'deess',v,on:true,set:{freq:6000}}]:[])]),-1,true);
        return [level(b,7000,1.2,1.8),level(b,200,1.2,1.8),level(b,800,.2,.8)]};
      const out=[];for(const vol of [1,.1]){const a=await get(0,vol),b=await get(.8,vol);out.push(...a.map((v,i)=>v-b[i]))}return out})()`);
    assert.ok(r[0] > 6 && r[3] > 6 && [1, 2, 4, 5].every(i => Math.abs(r[i]) < .3) && Math.abs(r[0] - r[3]) < 1.5, show(r));
    return `hiss lower by ${r[0].toFixed(1)} dB, by ${r[3].toFixed(1)} dB in a take that is 20 dB quieter`;
  });

  await check('the expander lowers the pauses and keeps the loud part', async () => {
    const r = await E(`(async()=>{const get=async rack=>{const b=await bounce(song([lane('v',sounds.take,rack)]),-1,true);return [level(b,500,.1,.45),rms(b,1.5,3)]};
      const a=await get([]),b=await get([{id:'denoise',v:.9,on:true,set:{threshold:-40,release:.2}}]);return a.map((v,i)=>v-b[i])})()`);
    assert.ok(Math.abs(r[0]) < .1 && r[1] > 12, show(r));
    return `loud part ${r[0].toFixed(2)} dB, pause ${r[1].toFixed(1)} dB lower`;
  });

  await check('filter types, stereo width and mono bass', async () => {
    const r = await E(`(async()=>{const get=async(id,rack,hz,ch=0)=>level(await bounce(song([lane('v',id,rack)]),-1,true),hz,.5,1.5,ch);
      const cut=(type,v,res=0)=>[{id:'filter',v,on:true,set:{type,res}}],at=hz=>Math.log10(hz/20)/3,wide=set=>[{id:'util',v:1,on:true,set}];
      const dry=await get(sounds.tone,[],1000),out={};
      out.low=dry-await get(sounds.tone,cut(0,at(250)),1000);out.high=dry-await get(sounds.tone,cut(1,at(4000)),1000);
      out.pass=dry-await get(sounds.tone,cut(2,at(1000)),1000);out.peak=await get(sounds.tone,cut(0,at(1000),1),1000)-dry;
      const left=await get(sounds.left,[],1000);out.mono=[left-await get(sounds.left,wide({width:0}),1000),left-await get(sounds.left,wide({width:0}),1000,1)];
      out.bass=await get(sounds.low,[],50)-await get(sounds.low,wide({width:1,mono:200}),50);out.mid=left-await get(sounds.left,wide({width:1,mono:120}),1000);
      out.gain=await get(sounds.tone,[{id:'util',v:2,on:true}],1000)-dry;return out})()`);
    assert.ok(r.low > 20 && r.high > 20 && Math.abs(r.pass) < .2 && Math.abs(r.peak - 24) < .5, JSON.stringify(r));
    assert.ok(r.mono.every(v => Math.abs(v - 6.02) < .1) && r.bass > 18 && Math.abs(r.mid) < .3 && Math.abs(r.gain - 6.02) < .05, JSON.stringify(r));
  });

  await check('a mono track keeps its level and place in every new effect', async () => {
    const r = await E(`(async()=>{const dry=await bounce(song([lane('v',sounds.monoMusic)]),-1,true),out=[];
      for(const f of [{id:'duck',v:.8,source:'k1'},{id:'deess',v:0.0001},{id:'denoise',v:.0001},{id:'filter',v:1},{id:'util',v:1,set:{width:.2,mono:200}},{id:'double',v:.0001}]){
        const b=await bounce(song([lane('key',[],[],{link:'k1'}),lane('v',sounds.monoMusic,[{on:true,...f}])]),-1,true);
        out.push(level(dry,110,.5,1.5)-level(b,110,.5,1.5),level(b,110,.5,1.5)-level(b,110,.5,1.5,1))}
      return out})()`);
    assert.ok(r.every(v => Math.abs(v) < .05), show(r));
  });

  await check('the doubler is wide and does not feed itself', async () => {
    const r = await E(`(async()=>{const b=await bounce(song([lane('v',part(sounds.monoMusic,0,8),[{id:'double',v:.6,on:true,set:{time:20}}])]),-1,true),l=b.getChannelData(0),h=b.getChannelData(1);
      let side=0,all=0;for(let i=9600;i<43200;i++){side+=(l[i]-h[i])**2;all+=(l[i]+h[i])**2}return [10*Math.log10(side/all),rms(b,1.1,2)]})()`);
    assert.ok(r[0] > -25 && r[0] < -3 && r[1] < -150, show(r));
    return `side ${r[0].toFixed(1)} dB below the middle`;
  });

  // ------------------------------------------------------------ crossfade
  await check('a crossfade keeps the power, older overlaps only add up', async () => {
    const r = await E(`(async()=>{const make=(cross,from=0)=>song([lane('v',[part(sounds.noiseA,0,20),part(sounds.noiseB,12,16,cross?{cross}:{})])]);
      const x=make(true),old=make(false),b=await bounce(x,-1,true),o=await bounce(old,-1,true),sum=[];
      for(const n of old.tracks.at(-1).notes){const y=copy(old);y.tracks.at(-1).notes=[n];sum.push(await bounce(y,-1,true))}
      let apart=0;for(let i=0;i<o.length;i++)apart=Math.max(apart,Math.abs(o.getChannelData(0)[i]-sum[0].getChannelData(0)[i]-sum[1].getChannelData(0)[i]));
      const seek=await render(x,(c,x,g)=>pieces(c,x,g,15.5,64)),file=await render(x,(c,x,g)=>schedule(c,x,g,0,64,0,true));
      return {levels:[.5,1.45,1.6,1.75,1.95,2.2,2.4,3].map(t=>rms(b,t,t+.09)),old:rms(o,1.6,2.4),apart,seek:error(file,seek,1.95,3.4,15.5/8)}})()`);
    const mean = r.levels[0];
    assert.ok(r.levels.every(v => Math.abs(v - mean) < .4) && r.old - mean > 2.5 && r.apart < 1e-5 && r.seek < -45, JSON.stringify(r));
    return 'levels ' + show(r.levels);
  });

  // ------------------------------------------------------------ match EQ
  await check('the master equalizer comes closer to a reference in one step of undo', async () => {
    const r = await E(`(async()=>{
      // The reference is the same rhythm with less bass and more treble.
      const x=song([lane('a',part(sounds.beat,0,64))]),bright=copy(x);bright.master.rack=[{id:'eq',v:4,on:true},{id:'highpass',v:.17,on:true}];
      const reference=await bounce(bright,-1,true),target=bandLevels(reference);
      const wrong=async()=>{const own=bandLevels(await bounce(p,-1,true)),d=target.map((v,i)=>v-own[i]),m=d.toSorted((a,b)=>a-b)[4];return Math.hypot(...d.map(v=>v-m))};
      switchTo(x,[],false);tab='reference';refreshProject();await until(()=>document.querySelector('studio-reference input'));
      const pick=new DataTransfer(),input=document.querySelector('studio-reference input'),buttons=()=>document.querySelectorAll('studio-reference button');
      pick.items.add(new File([audioWav(reference)],'Reference.wav'));input.files=pick.files;input.dispatchEvent(new Event('change',{bubbles:true}));
      await until(()=>buttons().length===2,20000);
      const before=await wrong();buttons()[1].click();await until(()=>p.master.rack.length,20000);
      const after=await wrong(),rack=JSON.stringify(p.master.rack);recall();
      return {before,after,rack,left:p.master.rack.length}})()`);
    assert.ok(r.before > 4 && r.after < r.before * .5 && r.left === 0, JSON.stringify(r));
    return `error over eight bands ${r.before.toFixed(1)} dB before, ${r.after.toFixed(1)} dB after`;
  });

  // ------------------------------------------------------------ saving and the lane
  await check('saved and opened projects keep the new fields, older ones get none', async () => {
    const r = await E(`(async()=>{const x=${moving};x.tracks.push(lane('b',[part(sounds.noiseA),part(sounds.noiseB,28,16,{cross:true})],[{id:'duck',v:.5,on:true,set:{release:.4},source:'k1'}]),lane('c',sounds.tone,[],{link:'k1'}));
      const fields=y=>JSON.stringify([y.tracks.map(t=>[t.curves,t.link,t.rack,t.notes.map(n=>n.cross)]),y.master.rack,y.master.curves]);
      const again=await fromJSON(JSON.parse(await projectFile(x))),old=song([lane('a',sounds.tone,[fx('comp',.3),fx('eq8',1)])],[fx('limit',.9)]),same=await fromJSON(JSON.parse(await projectFile(old)));
      return [fields(x)===fields(again),fields(again).length,/"(curves?|link|set|source|cross)":/.test(JSON.stringify(projectData(same)))]})()`);
    assert.ok(r[0] && r[1] > 300 && !r[2], JSON.stringify(r));
  });

  const mouse = (type, x, y, buttons = 1) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
  const press = async key => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: { Delete: 46, ArrowUp: 38, ArrowRight: 39, Enter: 13 }[key] }); };
  const place = (s, v) => E(`(()=>{const r=document.querySelector('.au-box').getBoundingClientRect();return [r.left+${s}/64*r.width,r.top+(1.5-${v})/1.5*r.height]})()`);
  const points = () => E(`JSON.stringify((p.tracks.at(-1).curves?.vol??[]).map(q=>[q.s,+q.v.toFixed(2)]))`);
  const pause = ms => new Promise(r => setTimeout(r, ms));
  await check('the lane is edited with mouse and keyboard, undo takes back single steps', async () => {
    await E(`(async()=>{switchTo(song([lane('Vocal',sounds.tone)]),[],false);tab='studio';refreshProject();studio.actions.openAutomation(p.tracks.length-1,'vol');await until(()=>document.querySelector('.au-box'))})()`);
    const click = async (s, v) => { const at = await place(s, v); await mouse('mousePressed', ...at); await mouse('mouseReleased', ...at, 0); await pause(60); };
    await click(8, 1.2);
    await pause(400);
    await click(32, .3);
    const two = JSON.parse(await points());
    assert.ok(two.length === 2 && two[0][0] === 8 && Math.abs(two[0][1] - 1.2) < .02 && two[1][0] === 32, JSON.stringify(two));
    await pause(400);
    // Drag the first point over the second one: it stops there.
    const a = await place(8, 1.2), b = await place(20, .75), far = await place(50, .75);
    await mouse('mousePressed', ...a); await mouse('mouseMoved', ...b); await mouse('mouseMoved', ...far); await mouse('mouseMoved', ...b); await mouse('mouseReleased', ...b, 0);
    await pause(60);
    const moved = JSON.parse(await points());
    assert.ok(moved.length === 2 && moved[0][0] === 20 && Math.abs(moved[0][1] - .75) < .02, JSON.stringify(moved));
    await press('ArrowUp'); await pause(60);
    const up = JSON.parse(await points());
    assert.ok(up[0][0] === 20 && up[0][1] > moved[0][1], 'arrow ' + JSON.stringify([moved, up]));
    await pause(400);
    const c = await place(...moved[1]);
    for (let k = 0; k < 2; k++) { await mouse('mousePressed', ...c); await mouse('mouseReleased', ...c, 0); }
    await pause(60);
    assert.equal(JSON.parse(await points()).length, 1, 'a double click removes');
    await press('Delete'); await pause(60);
    assert.equal(await E(`'curves' in p.tracks.at(-1)`), false, 'the last point takes the field with it');
    await press('Enter'); await pause(60);
    assert.equal(JSON.parse(await points()).length, 1, 'Enter adds a point');
    for (const want of [0, 1, 2, 2, 2, 1, 0]) { await E(`recall()`); assert.equal(JSON.parse(await points()).length, want); }
  });

  await check('texts in both languages, a locked track is not changed', async () => {
    const r = await E(`(async()=>{const out=[];for(let k=0;k<2;k++){studio.actions.openAutomation(p.tracks.length-1,'pan');await until(()=>document.querySelector('.au-box'));
        out.push(document.querySelector('.modal,dialog,[role=dialog]')?.textContent+document.querySelector('.au-box').getAttribute('aria-label')+studio.actions.automationText(0,'pan',-.5));toggleLanguage()}
      const t=p.tracks.at(-1);t.lock=true;studio.actions.setAutomation(p.tracks.length-1,'vol',flat(1));const held=!t.curves;delete t.lock;return [out,held]})()`);
    const uk = r[0].find(s => /Крива/.test(s)), en = r[0].find(s => !/[а-яіїєґ]/i.test(s));
    assert.ok(uk && en && /Curve/.test(en) && /50% left/.test(en) && r[1], JSON.stringify(r));
  });
});
