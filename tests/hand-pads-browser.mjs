import assert from 'node:assert/strict';
import { E, check, send, withStudio } from './sound-page.mjs';

// Six pads over an empty project: what is played sounds, comes back with the loop and becomes notes only after "Keep it".
await withStudio(async () => {
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await E(`(()=>{
    window.wait=ms=>new Promise(r=>setTimeout(r,ms));window.errors=[];addEventListener('error',e=>errors.push(e.message));
    window.strip=()=>document.querySelector('.tp');
    window.fresh=async()=>{stop();switchTo(blankProject(8),[],false);p.bpm=240;tab='studio';panelState='both';refreshProject();await wait(60)};
    window.hit=async(id,ms=40)=>{studio.actions.pressPad(id);await wait(ms);studio.actions.releasePad(id)};
    // Waits until the loop is at this step, in this pass.
    window.at=async s=>{for(const end=performance.now()+9000;performance.now()<end;){const now=live?.position();if(now>=s&&now<s+1.5)return;await wait(3)}throw Error('never at '+s)};
    window.notes=()=>studio.actions.padsView().pads.map(x=>x.notes.map(n=>n.s).join()).join('|');
    window.middle=q=>{const r=document.querySelector(q).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]};
  })()`);

  await check('the pads stand over an empty project only, and can be put away', async () => {
    assert.deepEqual(await E(`(async()=>{await fresh();const out=[!!strip(),strip().querySelectorAll('.tp-key:enabled').length,!!$('padsKeep')];
      commit('one',()=>{p.tracks[3].notes.push({n:60,s:0,d:2,v:.8})});await wait(30);out.push(!!strip());recall();await wait(30);out.push(!!strip());
      $('padsHide').click();await wait(30);out.push(!!strip());refreshProject();out.push(!!strip());await fresh();out.push(!!strip());
      switchTo(create(0,7),[],false);await wait(30);out.push(!!strip());return out})()`), [true, 6, false, false, true, false, false, true, false]);
  });

  await check('a mouse starts the loop, the kick is its first beat and comes back without the click', async () => {
    await E('fresh()');
    const before = await E('JSON.stringify(p)'), [x, y] = await E("middle('[data-pad=kick]')");
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    assert.equal(await E("document.querySelector('[data-pad=kick]').classList.contains('on')"), true, 'the pad is down');
    await E("until(()=>$('trialLine'))");
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    const r = await E(`(async()=>{const ear=context().createAnalyser(),data=new Float32Array(2048);ear.fftSize=2048;live.meter.connect(ear);
      const loud=async(from,to)=>{let top=0;await at(from);while(live.position()<to&&live.position()>=from-1){ear.getFloatTimeDomainData(data);for(const v of data)top=Math.max(top,Math.abs(v));await wait(8)}return top};
      const first=await loud(32,38);await at(62);const back=await loud(0,5),quiet=await loud(32,38);
      let off=0;for(const end=performance.now()+600;performance.now()<end;){await new Promise(r=>requestAnimationFrame(r));off=Math.max(off,Math.abs(new DOMMatrix(getComputedStyle($('trialLine')).transform).m41/$('trialLine').offsetWidth-live.position()/64))}
      return {first,back,quiet,off,notes:notes(),on:document.querySelectorAll('.tp-key.on').length,loop,drawn:document.querySelectorAll('.tp-lane i').length}})()`);
    const text = JSON.stringify(r);
    assert.ok(r.first > .01 && r.back > .05 && r.quiet < .003, 'a click in the first pass, the kick in the second, silence between: ' + text);
    assert.ok(r.off < .02, 'the line is where the sound is: ' + text);
    assert.deepEqual([r.notes, r.on, r.loop, r.drawn], ['0|||||', 0, false, 1], text);
    assert.equal(await E('JSON.stringify(p)'), before, 'the project has not changed');
    await E('stop()');
  });

  await check('a small beat is kept as notes in four tracks, in one step', async () => {
    const r = await E(`(async()=>{await fresh();await hit('kick');await until(()=>$('trialLine'));
      for(const [s,id,ms] of [[8,'snare'],[16,'chord',300],[24,'hat'],[32,'bass',300],[40,'melody'],[48,'melody']]){await at(s);await hit(id,ms)}
      await at(56);const out={notes:notes(),past:editHistory.past.length,empty:p.tracks.every(t=>!t.notes.length)};
      $('padsKeep').click();await wait(30);out.playing=playing;out.kept=p.tracks.slice(0,4).map(t=>t.notes.map(n=>n.s).join());out.clips=p.tracks.map(t=>(t.regions??[]).map(r=>r.start+'+'+r.bars).join()).join('|');
      out.extra=p.tracks.some(t=>t.notes.some(n=>'lap' in n));out.steps=editHistory.past.length-out.past;out.strip=!!strip();out.track=editorSelection?.track??0;
      const bass=p.tracks[1].notes[0],chord=p.tracks[2].notes.map(n=>n.n);out.tone=[bass.n%12,chord.map(n=>n%12).sort((a,b)=>a-b).join()];
      recall();await wait(30);out.undone=[p.tracks.every(t=>!t.notes.length),!!strip(),notes()];return out})()`);
    const text = JSON.stringify(r);
    assert.deepEqual([r.notes, r.empty, r.playing, r.extra, r.steps, r.strip], ['0|8|24|32|16,16,16|40,48', true, false, false, 1, false], text);
    assert.deepEqual([r.kept, r.clips], [['0,8,24', '32', '16,16,16', '40,48'], '0+4|0+4|0+4|0+4|||'], text);
    // C major: the second bar has G, the third one begins with A.
    assert.deepEqual(r.tone, [9, '2,7,11'], text);
    assert.deepEqual(r.undone, [true, true, '|||||'], text);
  });

  await check('the keys 1 to 6 play, a text field and shortcuts keep their digits', async () => {
    const r = await E(`(async()=>{await fresh();const key=(type,code,target=document.body,extra={})=>target.dispatchEvent(new KeyboardEvent(type,{code,key:code.slice(-1),bubbles:true,cancelable:true,...extra}));
      const out=[];key('keydown','Digit4',$('chatInput'));key('keydown','Digit4',document.body,{ctrlKey:true});out.push(playing||document.querySelectorAll('.tp-key.on').length);
      key('keydown','Digit4');await until(()=>document.querySelector('.tp-key.on'));out.push(document.querySelector('.tp-key.on').dataset.pad);await until(()=>$('trialLine'));await wait(60);key('keyup','Digit4');await wait(30);out.push(notes(),document.querySelectorAll('.tp-key.on').length);
      // What was played stays after a stop and sounds from the first pass of the next loop on.
      stop();await wait(30);out.push(notes(),!!$('trialLine'));await hit('hat');await until(()=>live?.takes);out.push(live.takes[3].notes.map(n=>n.lap).join());
      $('padsClear').click();await wait(30);out.push(notes(),playing,!!$('padsKeep'));$('padsHide').click();await wait(30);out.push(playing,!!strip());return out})()`);
    assert.deepEqual(r, [0, 'bass', '|||0||', 0, '|||0||', false, '-1', '|||||', true, false, false, false], JSON.stringify(r));
  });

  await check('English, every width', async () => {
    await E('(async()=>{await fresh();toggleLanguage()})()');
    for (const width of [360, 390, 768, 1024, 1440]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
      if (width < 640) {
        assert.equal(await E("(async()=>{panelState='both';refreshProject();await wait(60);return strip().offsetHeight})()"), 0, 'no place beside the notes at ' + width);
        await E("panelState='top';refreshProject()");
      } else await E("panelState='both';refreshProject()");
      const r = await E(`(async()=>{await wait(60);const s=strip(),b=s.getBoundingClientRect();return [/[а-яіїєґ]/i.test(s.textContent),b.left>=0&&b.right<=innerWidth,s.scrollWidth<=s.clientWidth,
        [...s.querySelectorAll('.tp-key b')].every(e=>e.scrollWidth<=e.clientWidth+1&&e.offsetHeight<22),document.querySelector('.arr').clientHeight>200]})()`);
      assert.deepEqual(r, [false, true, true, true, true], 'at ' + width + ' ' + r);
    }
  });
  assert.deepEqual(await E('errors'), []);
});
