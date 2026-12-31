import assert from 'node:assert/strict';
import { E, check, send, withStudio } from './sound-page.mjs';

// Decoded sounds take 23 MB a minute. They leave the memory with the project that needed them.
await withStudio(async () => {
  await E(`(()=>{
    window.MB=b=>b.length*b.numberOfChannels*4/2**20;
    window.held=()=>Object.keys(cache).filter(id=>id[0]==='u').length;
    // A minute of stereo that needs no file of that size.
    window.minute=async(name,seconds=60)=>{const b=new AudioBuffer({length:48000*seconds,sampleRate:48000,numberOfChannels:2});b.getChannelData(0).fill(.3);b.getChannelData(1).fill(.3);
      return addAsset(name+'.wav',new Uint8Array(audioWav(tone())),{buffer:b})};
    window.having=(...assets)=>song(assets.map((a,i)=>audio('A'+i,[{n:60,s:0,d:16,v:1,src:a.id,sync:false,shift:0}])));
  })()`);

  await check('closing a project frees its sounds', async () => {
    const before = await E(`(async()=>{const a=await minute('Close'),x=having(a);switchTo(x,[],false);await warm(p);
      window.watched=new WeakRef(await decoded.get(a.id));window.closedId=a.id;const n=[decoded.has(a.id),a.id in cache];closeProject();return n})()`);
    assert.deepEqual(before, [true, true]);
    assert.deepEqual(await E('[decoded.has(closedId),closedId in cache]'), [false, false]);
    // Nothing else holds the buffer: the browser can take the memory back.
    let left = true;
    for (let i = 0; left && i < 20; i++) { await new Promise(r => setTimeout(r, 200)); await send('HeapProfiler.collectGarbage'); left = await E('!!watched.deref()'); }
    assert.equal(left, false, 'the buffer is still in memory');
  });

  await check('a sound that the next project needs too is not read again', async () => {
    const r = await E(`(async()=>{const a=await minute('Both',5),b=await minute('One',5);switchTo(having(a,b),[],false);await warm(p);const was=cache[a.id];
      switchTo(having(a),[],false);return [cache[a.id]===was,b.id in cache]})()`);
    assert.deepEqual(r, [true, false]);
  });

  await check('a render goes on when its project is closed', async () => {
    const r = await E(`(async()=>{const make=()=>{const x=song([audio('Cuts',Array.from({length:40},(_,i)=>clip(loud,i*8,{d:4,from:.1,to:.4})))]);x.sections[0].bars=20;return x};
      const whole=await bounce(make()),x=make();switchTo(x,[],false);const own=OfflineAudioContext.prototype.suspend;let shut=false;
      OfflineAudioContext.prototype.suspend=function(at){return own.call(this,at).then(()=>{if(!shut){shut=true;closeProject()}})};
      try{const b=await bounce(x);let gap=0;const u=whole.getChannelData(0),v=b.getChannelData(0);for(let i=0;i<u.length;i++)gap=Math.max(gap,Math.abs(u[i]-v[i]));
        return [shut,loud.id in cache,peak(b)>.1,gap<1e-4]}finally{OfflineAudioContext.prototype.suspend=own}})()`);
    assert.deepEqual(r, [true, false, true, true]);
  });

  await check('songs played from the list of projects do not pile up', async () => {
    const r = await E(`(async()=>{closeProject();const ids=[];for(let i=0;i<14;i++){const a=await minute('List '+i);ids.push(a.id);await previewPart(having(a),0,16);await until(()=>playing);stop()}
      return [ids.filter(id=>id in cache||decoded.has(id)).length*MB({length:48000*60,numberOfChannels:2}),ids.at(-1) in cache]})()`);
    assert.ok(r[0] <= 300 && r[1], r.join());
    return r[0].toFixed(0) + ' MB after 14 songs of 23 MB';
  });

  await check('old versions of an edited clip do not pile up', async () => {
    const r = await E(`(async()=>{const a=await minute('Edit'),x=having(a);switchTo(x,[],false);
      for(let i=1;i<=14;i++){p.tracks.at(-1).notes[0].from=i/1000;await warm(p)}
      const all=[...processed.values()].reduce((n,b)=>n+MB(b),0);closeProject();return [all,[...processed.keys()].filter(k=>k.startsWith(a.id)).length]})()`);
    assert.ok(r[0] <= 257 && r[1] === 0, r.join());
    return r[0].toFixed(0) + ' MB after 14 edits, none after closing';
  });
});
console.log('PASS memory of sounds');
