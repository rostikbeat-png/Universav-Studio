import assert from 'node:assert/strict';
import { E, check, send, withStudio } from './sound-page.mjs';

// The look of tracks in a real browser: every kind of track has its own colour, names and notes can be read,
// a wave shows the sound at the place where it is heard, and the mixer in the head of a track shows what is set.
// The dock and the mixer below have the colour of the track too.
await withStudio(async () => {
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 950, deviceScaleFactor: 1, mobile: false });
  await E(`(async()=>{
    const pen=new OffscreenCanvas(1,1).getContext('2d',{willReadFrequently:true});
    // A colour as the screen shows it, over black.
    window.rgb=color=>{pen.fillStyle='#000';pen.fillRect(0,0,1,1);pen.fillStyle=color;pen.fillRect(0,0,1,1);return [...pen.getImageData(0,0,1,1).data].slice(0,3)};
    const light=c=>{const [r,g,b]=rgb(c).map(v=>(v/=255)<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b};
    window.contrast=(a,b)=>{const [x,y]=[light(a),light(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05)};
    window.css=(e,name)=>getComputedStyle(e)[name];
    window.rows=()=>[...document.querySelectorAll('.trackRow[data-track]')];
    window.wait=ms=>new Promise(r=>setTimeout(r,ms));
    // Colours change softly. A slow computer needs longer, so wait for the end of every change and not for a time.
    window.settled=async()=>{await wait(50);await Promise.all(document.getAnimations().filter(a=>a instanceof CSSTransition).map(a=>a.finished.catch(()=>{})))};
    window.show=async x=>{switchTo(x,[],true);tab='studio';panelState='top';refreshProject();await wait(500)};
  })()`);

  await check('eight kinds of tracks have eight colours, names and notes can be read', async () => {
    const r = await E(`(async()=>{
      const x=blankProject(4);x.sections=[{id:'i',start:0,bars:4,section:'Intro'}];
      x.tracks.forEach(t=>{t.notes=t.inst==='audio'?[clip(loud,0)]:[0,8,16].map(s=>({s,n:60+s,d:4,v:.8}))});x.tracks.push(audio('Take',[clip(loud,0)]));
      await show(x);
      return rows().map(row=>{const clip=row.querySelector('.region'),head=clip.querySelector('.clipHead');
        return {kind:p.tracks[+row.dataset.track].kind,body:rgb(css(clip,'backgroundColor')).join(),mark:rgb(css(clip,'color')).join(),
          note:contrast(css(clip,'color'),css(clip,'backgroundColor')),name:contrast(css(head,'color'),css(head,'backgroundColor')),
          line:contrast(css($('playline'),'backgroundColor'),css(clip,'backgroundColor'))}})})()`);
    assert.deepEqual(r.map(t => t.kind), [0, 1, 2, 3, 4, 5, 6, 7]);
    for (const part of ['body', 'mark']) assert.equal(new Set(r.map(t => t[part])).size, 8, part + ': ' + r.map(t => t[part]).join(' '));
    const least = part => Math.min(...r.map(t => t[part]));
    assert.ok(least('note') > 4.5 && least('name') > 4.5 && least('line') > 4.5, JSON.stringify(r));
    return `the least contrast: notes ${least('note').toFixed(1)}, names ${least('name').toFixed(1)}, playhead ${least('line').toFixed(1)}`;
  });

  await check('a clip that does not sound is grey', async () => {
    const r = await E(`(async()=>{
      const look=()=>rows().slice(0,3).map(row=>{const c=row.querySelector('.region');return Math.max(...['color','backgroundColor'].map(k=>{const v=rgb(css(c,k));return Math.max(...v)-Math.min(...v)}))});
      const before=look();commit('Mute',()=>{p.tracks[0].mute=true;p.tracks[1].notes.forEach(n=>{n.muted=true})});await settled();const muted=look();
      commit('Solo',()=>{p.tracks[0].mute=false;p.tracks[1].solo=true});await settled();const solo=look();recall();recall();await settled();
      return {before,muted,solo}})()`);
    assert.ok(r.before.every(v => v > 40), 'colour: ' + r.before);
    assert.ok(r.muted[0] < 20 && r.muted[1] < 20 && r.muted[2] > 40, 'a muted track and a muted clip: ' + r.muted);
    assert.ok(r.solo[0] < 20 && r.solo[2] < 20, 'the others during a solo: ' + r.solo);
  });

  await check('the wave shows a sound where it is heard, at any zoom', async () => {
    const r = await E(`(async()=>{
      // Two seconds with one click at 1.5 s. The clip is four seconds long, so the click is at 3/8 of it.
      const b=new AudioBuffer({length:48000,sampleRate:24000,numberOfChannels:1});b.getChannelData(0)[36000]=.8;
      const click=await addAsset('Click.wav',new Uint8Array(audioWav(b))),out=[];
      await show(song([audio('Take',[{n:60,s:0,d:32,v:1,src:click.id}])]));
      for(const z of [.3,1,3]){zoom=z;refreshProject();await wait(300);
        const e=rows().at(-1).querySelector('.region'),paths=[...e.querySelectorAll('svg path')],[,,width]=e.querySelector('svg').getAttribute('viewBox').split(' ').map(Number);
        const inside=(part,y)=>paths.some(q=>q.isPointInFill(new DOMPoint(part*width,y))),found=[];
        for(let i=0;i<4000;i++)if(inside((i+.5)/4000,-60))found.push((i+.5)/4000);
        out.push({from:found[0],to:found.at(-1),below:inside(.375,60),quiet:inside(.2,0),after:inside(.6,0),name:e.querySelector('.clipHead').textContent,pixels:e.clientWidth})}
      return out})()`);
    for (const { from, to, below, quiet, after, name, pixels } of r) {
      assert.ok(from > .375 - 3 / pixels && to < .375 + 3 / pixels, `the click is at ${from}-${to} in ${pixels} px`);
      assert.deepEqual([below, quiet, after, name], [false, true, false, 'Click'], 'only the upper half, a line in silence, nothing after the sound, a name without the file type');
    }
    return r.map(q => q.pixels + ' px').join(', ');
  });

  await check('fades and crossfades are drawn, a missing recording says so', async () => {
    const r = await E(`(async()=>{
      const curves=e=>e.querySelectorAll('path[fill=none]').length;
      await show(song([audio('Take',[clip(loud,0,{fadeIn:.4,fadeOut:.3}),clip(loud,16),clip(loud,20,{cross:true}),{...clip(loud,40),src:'gone'}])]));zoom=3;refreshProject();await wait(300);
      const [a,b,c,d]=rows().at(-1).querySelectorAll('.region');
      return {fades:[a,b,c].map(curves),cross:[a,b,c].map(e=>e.classList.contains('cross')),part:c.style.getPropertyValue('--cross'),
        image:css(c,'backgroundImage').startsWith('linear-gradient'),gone:d.textContent===tr('Немає запису')}})()`);
    assert.deepEqual(r, { fades: [2, 1, 1], cross: [false, false, true], part: '50%', image: true, gone: true }, JSON.stringify(r));
  });

  const mouse = (type, x, y, clickCount = 1) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount });
  const middle = selector => E(`(()=>{const r=document.querySelector('${selector}').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
  const click = async (selector, count = 1) => {
    const [x, y] = await middle(selector);
    for (let i = 1; i <= count; i++) { await mouse('mousePressed', x, y, i); await mouse('mouseReleased', x, y, i); }
  };
  const field = id => `.valueField:has(#${id})`;
  const drag = async (id, by) => {
    const [x, y] = await middle(field(id));
    await mouse('mousePressed', x, y);
    for (let i = 1; i <= 5; i++) await mouse('mouseMoved', x + by * i / 5, y);
    const during = await E(`[p.tracks[2].vol,p.tracks[2].pan,document.querySelector('${field(id)} b').textContent]`);
    await mouse('mouseReleased', x + by, y);
    return during;
  };
  // The input, the words on the field and the words for a screen reader.
  const shown = id => E(`(()=>{const e=$('${id}');return [e.valueAsNumber,e.parentElement.querySelector('b').textContent,e.getAttribute('aria-valuetext')]})()`);

  await check('the head of a track can be read, its number and S show what sounds', async () => {
    await E(`(async()=>{
      const x=blankProject(4);x.tracks.push(audio('Take',[clip(loud,0)]));x.tracks.forEach(t=>t.rack=[limiter()]);await show(x);
      window.heads=async()=>{await settled();return rows().map(row=>{const e=q=>row.querySelector(q),pair=(q,under=q)=>contrast(css(e(q),'color'),css(e(under),'backgroundColor'));
        return {quiet:e('.label').classList.contains('quiet'),block:rgb(css(e('.trackPick'),'backgroundColor')),number:rgb(css(e('.laneNumber'),'backgroundColor')).join(),pressed:e('.laneNumber').ariaPressed,
          least:Math.min(pair('.laneTitle','.trackPick'),pair('.trackPick small','.trackPick'),pair('.laneNumber'),pair('.laneSolo'),pair('.fxCapsule'),pair('.valueField'),pair('.valueField','.valueField i'))}})}})()`);
    const before = await E('heads()');
    await click('[data-track="0"] .laneNumber');
    const muted = await E('heads().then(h=>[p.tracks[0].mute,h])');
    await click('[data-track="0"] .laneNumber');
    await click('[data-track="2"] .laneSolo');
    const solo = await E('heads().then(h=>[p.tracks[2].solo,h])');
    await click('[data-track="2"] .laneSolo');
    const colourful = ({ block }) => Math.max(...block) - Math.min(...block) > 30;
    assert.ok(before.slice(0, 7).every(colourful) && new Set(before.map(t => t.block.join())).size === 8 && before.every(t => !t.quiet), JSON.stringify(before));
    assert.ok(muted[0] && muted[1][0].quiet && !colourful(muted[1][0]) && muted[1][0].pressed === 'true' && muted[1][0].number !== before[0].number, JSON.stringify(muted[1][0]));
    assert.ok(muted[1].slice(1).every(t => !t.quiet && t.pressed === 'false'), 'only one track is off');
    assert.deepEqual([solo[0], solo[1].map(t => t.quiet)], [true, [true, true, false, true, true, true, true, true]]);
    assert.ok(solo[1].every((t, i) => (i === 2) === (t.number === before[0].number) && t.pressed === 'false'), 'a number is lit only while its track sounds');
    const least = Math.min(...[before, muted[1], solo[1]].flat().map(t => t.least));
    assert.ok(least > 4.5, 'contrast ' + least);
    return 'the least contrast ' + least.toFixed(1);
  });

  await check('volume and pan are dragged in the head, and the words follow every change', async () => {
    await E(`(()=>{commit('Start',()=>Object.assign(p.tracks[2],{vol:.5,pan:0}));window.steps=()=>editHistory.past.length})()`);
    const start = await E('steps()');
    await click(field('vol2'));
    assert.deepEqual([await shown('vol2'), await E('steps()')], [[.5, '-6.0 dB', '-6.0 dB'], start], 'a click does not move the value');
    assert.deepEqual(await drag('vol2', 30), [.5, 0, '-2.3 dB'], 'the project waits for the end of the drag');
    assert.deepEqual([await shown('vol2'), await E('[p.tracks[2].vol,steps()]')], [[.77, '-2.3 dB', '-2.3 dB'], [.77, start + 1]], 'one drag is one step of the history');
    await E('recall();wait(50)');
    assert.deepEqual(await shown('vol2'), [.5, '-6.0 dB', '-6.0 dB'], 'undo');
    await drag('pan2', -15);
    assert.deepEqual(await shown('pan2'), [-.2, 'L20', 'L20']);
    const bar = await E(`(()=>{const f=document.querySelector('${field('pan2')}').getBoundingClientRect(),b=document.querySelector('${field('pan2')} i').getBoundingClientRect();return [b.left-f.left,b.right-f.left].map(v=>Math.round(20*v/f.width)/20)})()`);
    assert.deepEqual(bar, [.4, .5], 'the bar goes from the middle to the left');
    await click(field('pan2'), 2);
    await click(field('vol2'), 2);
    assert.deepEqual([await shown('pan2'), await shown('vol2')], [[0, 'C', 'C'], [.7, '-3.1 dB', '-3.1 dB']], 'a double click');
    await E(`$('vol2').focus()`);
    for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
    assert.deepEqual([await shown('vol2'), await E('p.tracks[2].vol')], [[.71, '-3.0 dB', '-3.0 dB'], .71], 'the keyboard');
    await E(`studio.actions.adjust(2,'vol',.25);studio.actions.adjust(2,'pan',.5);wait(50)`);
    assert.deepEqual([await shown('vol2'), await shown('pan2')], [[.25, '-12.0 dB', '-12.0 dB'], [.5, 'R50', 'R50']], 'the mixer');
    await E(`commit('Lock',()=>{p.tracks[2].lock=true});wait(50)`);
    await drag('vol2', 40);
    assert.deepEqual([await shown('vol2'), await E('p.tracks[2].vol')], [[.25, '-12.0 dB', '-12.0 dB'], .25], 'a locked track');
  });

  await check('an edit of a note writes nothing in the heads of tracks, a new volume only in one', async () => {
    const r = await E(`(async()=>{
      // React sets the name and the type of every field again. The browser does not draw them.
      const writes=async run=>{const seen=[],o=new MutationObserver(list=>{for(const m of list){const head=m.target.closest('.label');if(head&&!['name','type'].includes(m.attributeName))seen.push(head.parentElement.dataset.track)}});
        o.observe(document.querySelector('studio-timeline'),{subtree:true,childList:true,attributes:true});run();await wait(60);o.disconnect();return [...new Set(seen)].join()};
      await show(blankProject(4));
      return [await writes(()=>commit('Note',()=>{p.tracks[3].notes=[{s:0,n:64,d:4,v:.5}]})),await writes(()=>commit('Volume',()=>{p.tracks[3].vol=.42})),$('vol3').parentElement.textContent,$('vol3').getAttribute('aria-valuetext')]})()`);
    assert.deepEqual(r, ['', '3', '-7.5 dB', '-7.5 dB']);
  });

  const press = async (key, code, number, modifiers = 0) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: number, modifiers }); };
  // The song begins when its sounds are ready.
  const sounds = on => E(`(async()=>{for(let i=0;i<60&&playing!==${on};i++)await wait(25);return playing===${on}})()`);
  await check('after a fader was moved, Space plays, undo takes it back, the arrows stay with the fader', async () => {
    await E(`(async()=>{commit('Start',()=>{Object.assign(p.tracks[2],{vol:.5,pan:0,lock:false});p.tracks[2].notes=[{s:0,n:60,d:4,v:.8}]});panelState='both';pane='notes';focusTrack(2,0);refreshProject();await wait(200)})()`);
    for (const where of ['head', 'dock']) {
      if (where === 'head') await drag('vol2', 30);
      else {
        const [x, y] = await middle('.dockVolume input');
        await mouse('mousePressed', x, y); await mouse('mouseMoved', x + 20, y); await mouse('mouseReleased', x + 20, y);
      }
      assert.ok(await E(`document.activeElement.type==='range'&&p.tracks[2].vol>.5`), where + ': the fader was moved and has the focus');
      await press(' ', 'Space', 32);
      assert.ok(await sounds(true), where + ': Space plays');
      await press(' ', 'Space', 32);
      assert.ok(await sounds(false), where + ': Space stops');
      await press('z', 'KeyZ', 90, 2);
      assert.deepEqual([await E('[p.tracks[2].vol,document.querySelector(".dockVolume input").valueAsNumber]'), await shown('vol2')], [[.5, .5], [.5, '-6.0 dB', '-6.0 dB']], where + ': undo');
    }
    await E(`pickOnly(0);$('vol2').focus()`);
    await press('ArrowRight', 'ArrowRight', 39);
    assert.deepEqual(await E('[p.tracks[2].vol,p.tracks[2].notes[0].s]'), [.51, 0], 'an arrow moves the fader, not the selected note');
  });

  await check('after a choice from a list with the mouse Space plays, with the keyboard the list keeps the focus', async () => {
    // The number of bars that the piano roll shows.
    await E(`window.list=()=>[...document.querySelectorAll('#editor select')].find(e=>e.getAttribute('aria-label')===tr('Видимі такти'));
      pane='notes';focusTrack(2,0);refreshProject();document.activeElement.blur();0`);
    const state = () => E(`(async()=>{await wait(150);return [list().selectedIndex,document.activeElement===list()]})()`), [first] = await state();
    const [x, y] = await E(`(()=>{const r=list().getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
    const turn = first ? ['ArrowUp', 'ArrowUp', 38] : ['ArrowDown', 'ArrowDown', 40], back = first ? ['ArrowDown', 'ArrowDown', 40] : ['ArrowUp', 'ArrowUp', 38];
    await mouse('mousePressed', x, y); await mouse('mouseReleased', x, y);
    await press(...turn); await press('Enter', 'Enter', 13);
    assert.deepEqual(await state(), [first ? first - 1 : 1, false], 'chosen with the mouse');
    await press(' ', 'Space', 32);
    assert.ok(await sounds(true), 'Space plays');
    await press(' ', 'Space', 32);
    assert.ok(await sounds(false), 'Space stops');
    await E(`list().focus()`);
    await press(...back);
    assert.deepEqual(await state(), [first, true], 'chosen with the keyboard');
  });

  await check('the dock and the mixer have the colour of the track', async () => {
    const r = await E(`(async()=>{
      const x=blankProject(4);x.tracks.forEach(t=>{t.notes=t.inst==='audio'?[clip(loud,0)]:[0,4,8].map(s=>({s,n:t.inst==='drum'?36+s/2:60+s,d:4,v:90/127}))});await show(x);
      const near=(a,b)=>{const [p,q]=[a,b].map(rgb);return Math.max(...p.map((v,i)=>Math.abs(v-q[i])))<4},out=[];
      panelState='both';
      for(let i=0;i<7;i++){pane='notes';focusTrack(i,0);refreshProject();await wait(150);await settled();
        const row=rows()[i],tone=css(row.querySelector('.region'),'color'),editor=$('editor'),note=editor.querySelector('.mnote'),pad=editor.querySelector('.pad.hit'),wave=editor.querySelector('.clipWave');
        // A note is as strong as its velocity: what is seen is the colour over the black page.
        const seen=note&&rgb(css(note,'backgroundColor')).map(v=>Math.round(v*css(note,'opacity'))).join();
        out.push({name:near(css(editor.querySelector('.dockName'),'color'),tone),part:note?near(css(note,'backgroundColor'),tone):pad?near(css(pad,'borderColor'),tone):near(css(wave,'color'),css(row.querySelector('.trackPick svg'),'color')),
          read:contrast(css(editor.querySelector('.dockName'),'color'),css(editor,'backgroundColor')),text:note?contrast(css(note,'color'),'rgb('+seen+')'):9})}
      commit('Mix',()=>{p.tracks[1].solo=true;p.tracks[2].lock=true});pane='mix';refreshProject();await wait(250);await settled();
      const channels=[...document.querySelectorAll('#mix .channel:not(.master)')],head=i=>css(channels[i].querySelector('b'),'backgroundColor');
      return {out,same:channels.map((c,i)=>near(head(i),css(rows()[i].querySelector('.trackPick'),'backgroundColor'))),quiet:channels.map(c=>c.classList.contains('quiet')),grey:Math.max(...rgb(head(0)))-Math.min(...rgb(head(0))),
        least:Math.min(...channels.map((c,i)=>contrast(css(c.querySelector('b'),'color'),head(i)))),inside:channels.every(c=>[...c.children].every(e=>e.getBoundingClientRect().bottom<=c.getBoundingClientRect().bottom+.5))}})()`);
    assert.ok(r.out.every(t => t.name && t.part && t.read > 4.5 && t.text > 4.5), JSON.stringify(r.out));
    assert.deepEqual([r.same, r.quiet, r.inside], [Array(7).fill(true), [true, false, true, true, true, true, true], true], JSON.stringify(r));
    assert.ok(r.grey < 20 && r.least > 4.5, JSON.stringify(r));
    await click('#mix .channel:nth-child(1) .laneNumber');
    await click('#mix .channel:nth-child(2) .laneSolo');
    assert.deepEqual(await E('[p.tracks[0].mute,p.tracks[1].solo]'), [true, false], 'the switches of the mixer');
    await E(`(()=>{const e=document.querySelector('#mix .channel:nth-child(4) .valueField input');e.value='-.5';e.dispatchEvent(new Event('change',{bubbles:true}))})();wait(50)`);
    assert.deepEqual([await E('p.tracks[3].pan'), await shown('pan3')], [-.5, [-.5, 'L50', 'L50']], 'the head follows a pan in the mixer');
    return 'the least contrast: names ' + Math.min(r.least, ...r.out.map(t => t.read)).toFixed(1) + ', letters on notes ' + Math.min(...r.out.map(t => t.text)).toFixed(1);
  });

  await check('three heights of tracks: everything in the head fits, the selected track stays in its place', async () => {
    await E(`(async()=>{const x=blankProject(8);for(let i=0;i<17;i++)x.tracks.push(audio('Take '+i,[clip(loud,i)]));await show(x);p.tracks[9].rack=[limiter()];focusTrack(9,0);refreshProject();
      $('arr').scrollTop=6*96;await wait(200)})()`);
    const look = () => E(`(async()=>{await wait(200);const out=e=>{const r=e.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom]},row=rows()[9],head=row.querySelector('.label'),box=out(head);
      const seen=[...head.querySelectorAll('button,.valueField,.laneTitle,small')].filter(e=>{const s=css(e,'visibility'),r=e.getBoundingClientRect();return r.width&&s!=='hidden'&&+css(e,'opacity')>.1});
      const bad=seen.filter(e=>{const r=out(e);return r[0]<box[0]-1||r[1]<box[1]-1||r[2]>box[2]+1||r[3]>box[3]+1}).map(e=>e.className||e.tagName);
      // No two controls of the mixer lie on each other.
      const mix=seen.filter(e=>e.closest('.laneMix')&&!e.closest('.valueField b')).map(out);
      mix.forEach((a,i)=>mix.slice(i+1).forEach(b=>{if(Math.min(a[2],b[2])-Math.max(a[0],b[0])>1&&Math.min(a[3],b[3])-Math.max(a[1],b[1])>1)bad.push('overlap')}));
      return {height:Math.round(row.getBoundingClientRect().height),top:Math.round(row.getBoundingClientRect().top),bad,controls:mix.length,name:row.querySelector('.laneTitle').textContent,
        clip:Math.round(row.querySelector('.region').getBoundingClientRect().height),title:document.querySelector('.laneSize').title,kept:localStorage.getItem('us2.laneHeight')}})()`);
    const start = await look(), seen = [];
    for (let i = 0; i < 3; i++) { await click('.laneSize'); await mouse('mouseMoved', 5, 5); seen.push(await look()); }
    const all = [start, ...seen], name = JSON.stringify(all);
    assert.deepEqual(all.map(s => s.height), [96, 168, 48, 96], name);
    assert.deepEqual(all.map(s => s.bad), [[], [], [], []], name);
    assert.deepEqual(all.map(s => s.controls), [6, 6, 4, 6], name);
    assert.ok(all.every(s => Math.abs(s.top - start.top) <= 1), 'the selected track moved: ' + name);
    assert.deepEqual(seen.map(s => s.kept), ['"high"', '"low"', '"medium"'], name);
    assert.equal(new Set(seen.map(s => s.title)).size, 3, 'the button says which height it is: ' + name);
    return all.map(s => s.height).join(', ') + ' px';
  });

  await check('the letters on notes of the piano roll stand in the middle, also in a low window', async () => {
    const all = [];
    for (const [width, height] of [[1440, 950], [1366, 768]]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      all.push(await E(`(async()=>{const x=blankProject(4);x.tracks[3].notes=[{s:0,n:61,d:4,v:.8}];await show(x);panelState='both';pane='notes';focusTrack(3,0);refreshProject();await wait(150);
        const note=document.querySelector('.mnote'),words=document.createRange();words.selectNodeContents(note.querySelector('span'));const [a,b]=[note,words].map(e=>e.getBoundingClientRect());
        return [a.height,(b.top+b.bottom-a.top-a.bottom)/2]})()`));
    }
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 950, deviceScaleFactor: 1, mobile: false });
    assert.ok(all.every(([, off]) => Math.abs(off) <= 1), 'height of the note and distance from its middle: ' + JSON.stringify(all));
    return 'notes of ' + all.map(([height]) => height).join(' and ') + ' px';
  });

  await check('the notes that sound and their keys are lit, also with swing and for keys played by hand', async () => {
    const r = await E(`(async()=>{
      // A note, a chord, a note on an odd step that the swing moves, a muted note and a very short one.
      const x=blankProject(2),notes=[[0,60,3],[4,64,2],[4,67,4],[9,62,2],[10,70,2,true],[13,65,.1]];x.bpm=100;x.swing=.4;x.tracks[3].notes=notes.map(([s,n,d,muted])=>({s,n,d,v:.8,muted}));
      await show(x);panelState='both';pane='notes';focusTrack(3,0);refreshProject();await wait(200);
      const names=q=>[...document.querySelectorAll(q+'[data-now]')].map(e=>e.dataset.sound.split('-')[1]).sort().join(),seen=[],lit=()=>names('.mnote')+'|'+names('.pkey');
      const wanted=step=>{const on=notes.map(([s,n,d,muted],i)=>{const from=s+(s%2?.4:0);return !muted&&step>=from&&step<from+Math.max(1,d)?[i,n]:null}).filter(Boolean);return [0,1].map(k=>on.map(a=>String(a[k])).sort().join()).join('|')};
      await play(p,0);const wrong=[];
      for(const end=performance.now()+4000;playing&&cursor<16&&performance.now()<end;){await new Promise(r=>requestAnimationFrame(r));const now=lit();
        // The page is drawn a moment after the position has changed: .3 of a step is 45 ms here.
        if(now!==wanted(cursor)&&now!==wanted(cursor-.3))wrong.push(cursor.toFixed(2)+': '+now+' instead of '+wanted(cursor));if(seen.at(-1)!==now)seen.push(now)}
      stop();const after=lit();
      p.tracks[3].mute=true;await play(p,0);await wait(300);const muted=lit();stop();p.tracks[3].mute=false;
      return {wrong,seen,after,muted}})()`);
    assert.deepEqual([r.wrong, r.after, r.muted], [[], '|', '|'], JSON.stringify(r));
    assert.deepEqual(r.seen.filter(s => s !== '|'), ['0|60', '1,2|64,67', '2|67', '3|62', '5|65']);
    const names = () => E(`[...document.querySelectorAll('.pkey[data-now]')].map(e=>e.textContent)`);
    await E(`document.querySelector('#editor .dockPlay button').click()`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', text: 'a', windowsVirtualKeyCode: 65 });
    const held = await names();
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 });
    assert.ok(held.length === 1 && /^C\d/.test(held[0]), 'the key that is held: ' + held);
    assert.deepEqual(await names(), [], 'after it');
    await E(`document.querySelector('#editor .dockPlay button').click()`);
  });

  await check('meters show the sound at once, fall evenly, keep the highest level and come to rest', async () => {
    const r = await E(`(async()=>{
      // One second of a tone: -6 dB on the first track, above 0 dB on the second. The last track sounds longer and is out of sight.
      const x=song([audio('Half',[clip(loud,0)]),audio('Over',[clip(loud,0)])]),first=0;x.tracks=[...x.tracks.slice(-2),...x.tracks.slice(0,-2),audio('Far',[0,8,16,24].map(s=>clip(loud,s)))];
      x.tracks[0].vol=.5/.9;x.tracks[1].vol=1.3;x.tracks.at(-1).vol=.5/.9;await show(x);panelState='both';pane='mix';refreshProject();await wait(200);
      const hidden=e=>parseFloat(getComputedStyle(e).clipPath.slice(6)),place=e=>1-hidden(e)/100,mark=e=>{const m=new DOMMatrix(getComputedStyle(e.nextElementSibling).transform);return 1-m.m42/e.offsetHeight};
      const look=i=>{const a=$('meter'+i),b=$('mixLevel'+i);return [place(a),place(b),mark(b),b.nextElementSibling.classList.contains('over')]};
      const before=look(first);await play(p,0);
      for(let i=0;i<80&&cursor<5;i++)await wait(10);
      const during=look(first),over=look(first+1);
      // The tone ends at step 8. Look at the fall twice, .2 s apart by the clock of the page.
      for(let i=0;i<150&&cursor<10;i++)await wait(10);
      const one=[performance.now(),...look(first)];await wait(200);const two=[performance.now(),...look(first)];
      const far=x.tracks.length-1,unseen=look(far);$('meter'+far).scrollIntoView();await wait(150);const found=look(far).slice(0,2);$('arr').scrollTop=0;await wait(100);
      const levels=[...document.querySelectorAll('#level,#levelR')].map(e=>getComputedStyle(e).clipPath);
      stop();let rest=null;const ended=performance.now();
      while(rest===null&&performance.now()-ended<6000){await wait(50);if(p.tracks.every((_,i)=>look(i).slice(0,3).every(v=>v<.01)&&!look(i)[3]))rest=performance.now()-ended}
      // The last part of a percent takes one or two frames more. After that nothing is written.
      await wait(100);let writes=0;const o=new MutationObserver(l=>{writes+=l.length});o.observe(document.body,{subtree:true,attributes:true});await wait(200);o.disconnect();
      // Leave the studio while the meters are still falling.
      const errors=[],note=e=>{errors.push(e.message)};addEventListener('error',note);
      await play(p,0);for(let i=0;i<80&&cursor<5;i++)await wait(10);const loudest=look(first)[0];stop();navTo('projects');await wait(300);
      const left=!$('play');navTo('studio');await wait(300);removeEventListener('error',note);
      return {errors,loudest,left,before,during,over,rate:(one[1]-two[1])/((two[0]-one[0])/1000),kept:[one[3],two[3]],unseen,found,levels,rest,writes}})()`);
    const text = JSON.stringify(r), near = (value, wanted, by) => assert.ok(Math.abs(value - wanted) < by, value + ' instead of ' + wanted + ': ' + text);
    for (const value of r.before.slice(0, 3)) near(value, 0, .01);
    for (const value of r.during.slice(0, 3)) near(value, 1 - 6.02 / 54, .02);
    assert.deepEqual([r.during[3], r.over[3]], [false, true], 'only the loud track is over 0 dB: ' + text);
    near(r.rate, 30 / 54, .12);
    for (const value of r.unseen.slice(0, 3)) near(value, 0, .01);
    near(r.found[0], 1 - 6.02 / 54, .02);
    near(r.found[1], 0, .01);
    assert.equal(r.kept[0], r.kept[1], 'the mark stays: ' + text);
    assert.ok(r.levels.every(v => /^inset\(0(px)? /.test(v)), text);
    assert.ok(r.rest !== null && r.rest < 4500 && r.writes === 0, text);
    assert.deepEqual([r.errors, r.left, r.loudest > .5], [[], true, true], 'the home page opens while the meters fall: ' + text);
    return 'at rest ' + (r.rest / 1000).toFixed(1) + ' s after the stop';
  });

  await check('the two toolbars under the tracks never lie on each other, also with a long name', async () => {
    const gaps = [];
    await E(`(async()=>{const x=blankProject(128);x.tracks[1].name='The longest name of a track';x.tracks[1].notes=[{s:0,n:60,d:4,v:.8}];await show(x);focusTrack(1,0)})()`);
    for (const width of [1440, 1200, 1060, 900, 780, 390]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 850, deviceScaleFactor: 1, mobile: width < 740 });
      const r = await E(`(async()=>{await wait(150);const box=e=>e.getBoundingClientRect(),all=box(document.querySelector('.upper')),bars=['.clipBar','.viewTools'].map(q=>document.querySelector(q)),
        seen=bars.flatMap(e=>[...e.querySelectorAll('button')]).filter(e=>e.offsetWidth).map(box),name=document.querySelector('.clipBarName').offsetWidth;
        return {gap:Math.round(box(bars[1]).left-box(bars[0]).right),inside:seen.every((r,i)=>r.width>=30&&r.left>=all.left&&r.right<=all.right&&(!i||r.left>=seen[i-1].right)),buttons:seen.length,name}})()`);
      // The name is either long enough to be read or not there.
      assert.ok(r.gap >= 8 && r.inside && r.buttons === (width < 740 ? 9 : 11) && (!r.name || r.name >= 60), width + ' px: ' + JSON.stringify(r));
      gaps.push(r.gap);
    }
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 950, deviceScaleFactor: 1, mobile: false });
    return 'gaps of ' + gaps.join(', ') + ' px';
  });

  await check('the map of a project on the home page has the colours of its tracks', async () => {
    const r = await E(`(async()=>{
      // Brightness aside: the map is a little darker than the track, the colour is the same.
      const hue=c=>{const [r,g,b]=rgb(c),top=Math.max(r,g,b),d=top-Math.min(r,g,b);return d?(60*(top===r?(g-b)/d:top===g?2+(b-r)/d:4+(r-g)/d)+360)%360:-1};
      const x=blankProject(8);x.id='map';x.name='Map';x.tracks.push(audio('Take',[]));
      x.tracks.forEach((t,i)=>{t.notes=t.inst==='audio'?[clip(loud,i*16)]:[{s:i*16,n:60,d:16,v:.8}]});
      await show(x);commit('Test',()=>{});await save();
      const tracks=rows().map(row=>hue(css(row.querySelector('.region'),'color')));
      navTo('projects');await wait(300);
      const map=document.querySelector('.hm-card[data-id="map"] .hm-map');
      const lanes=[...map.querySelectorAll('g')].map(g=>({hue:hue(css(g.querySelector('rect'),'fill')),from:+g.querySelector('rect').getAttribute('x')}));
      navTo('studio');await wait(200);return {tracks,lanes}})()`);
    assert.equal(r.lanes.length, 8, JSON.stringify(r));
    r.lanes.forEach((lane, i) => {
      const off = Math.abs(lane.hue - r.tracks[i]);
      assert.ok(Math.min(off, 360 - off) < 8, 'track ' + (i + 1) + ': ' + JSON.stringify(r));
      assert.equal(lane.from, i * 64 + 1, 'the place of its clip');
    });
  });

  await check('a head fits in every window, and its buttons are large enough for a finger', async () => {
    const sizes = [];
    for (const [width, height, least] of [[1440, 950, 20], [1366, 768, 20], [1060, 768, 20], [780, 768, 20], [390, 844, 24]]) {
      // A phone draws the scroll bars over the page, so they take no place.
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 740 });
      const r = await E(`(async()=>{
        p.tracks[0].name='Lead vocal double';p.tracks[3].lock=true;panelState='top';focusTrack(6,0);refreshProject();await wait(300);const out=[];
        for(const row of rows()){const box=row.querySelector('.label').getBoundingClientRect(),seen=[...row.querySelectorAll('.label :is(button,.valueField,.tinyLevel)')].filter(e=>e.offsetWidth).map(e=>[e,e.getBoundingClientRect()]);
          for(const [e,r] of seen){const what=row.dataset.track+' '+(e.className||e.tagName);if(r.left<box.left-.5||r.right>box.right+.5||r.top<box.top-.5||r.bottom>box.bottom+.5)out.push(what+' sticks out');
            if(!e.matches('.tinyLevel,.trackPick')){if(r.height<${least})out.push(what+' is '+r.height+' px high');
              for(const [q,s] of seen)if(q!==e&&!q.matches('.trackPick')&&r.left<s.right-.5&&s.left<r.right-.5&&r.top<s.bottom-.5&&s.top<r.bottom-.5)out.push(what+' lies on '+q.className)}}
          for(const q of ['.laneNumber','.laneSolo','.trackPick'])if(!seen.some(([e])=>e.matches(q)))out.push(row.dataset.track+' has no '+q)}
        return {out,width:rows()[0].querySelector('.label').offsetWidth,name:rows()[1].querySelector('.laneTitle').scrollWidth<=rows()[1].querySelector('.laneTitle').clientWidth}})()`);
      assert.deepEqual([r.out, r.name], [[], true], width + ' px: ' + r.out.join('; '));
      // The whole channel of the mixer is seen without scrolling down.
      const mixer = await E(`(async()=>{panelState='both';pane='mix';refreshProject();await wait(200);const body=$('body').getBoundingClientRect(),last=document.querySelectorAll('#mix :is(.channel,.mixOut) :is(button,.valueField)');
        return [$('body').scrollHeight-$('body').clientHeight,[...last].filter(e=>e.getBoundingClientRect().bottom>body.bottom).map(e=>e.className)]})()`);
      assert.deepEqual(mixer, [0, []], width + ' px: the mixer');
      // Every number beside a meter stands at its level, and they do not touch each other or anything else.
      const scale = await E(`[...document.querySelectorAll('#mix .channel')].flatMap(c=>{const out=[],meter=c.querySelector('.tinyLevel').getBoundingClientRect(),
        seen=[...c.querySelectorAll('.meterScale span')].filter(e=>e.offsetWidth),boxes=seen.map(e=>e.getBoundingClientRect()),others=[...c.querySelectorAll('button,.valueField,.tinyLevel,output,input[type=range]')].map(e=>e.getBoundingClientRect());
        if(seen.length<4||seen[0].textContent!=='0')out.push('numbers: '+seen.map(e=>e.textContent));
        boxes.forEach((b,i)=>{const n=seen[i].textContent,y=(b.top+b.bottom)/2,off=y-meter.top-meter.height*n/54;
          if(Math.abs(off)>1)out.push(n+' is '+off.toFixed(1)+' px off');if(i&&y-(boxes[i-1].top+boxes[i-1].bottom)/2<9.5)out.push(n+' touches the number above');
          // The digits are 8 px high. At least 2 px are free around them.
          if(others.some(o=>b.left<o.right&&o.left<b.right&&y-6<o.bottom&&o.top<y+6))out.push(n+' lies on something')});
        return out})`);
      assert.deepEqual(scale, [], width + ' px: the numbers of the meters');
      sizes.push(r.width);
    }
    return 'heads of ' + sizes.join(', ') + ' px';
  });
});
