import assert from 'node:assert/strict';
import { E, check, send, withStudio } from './sound-page.mjs';

// The open pane of the lower editor stays in the page after an edit. After every step here
// it must equal a new one, and it must still be the same element.
const mouse = (type, x, y, buttons = 1) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });
const middle = selector => E(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:'center'});
  const b=e.getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]})()`);
async function drag(selector, dx, dy, end = 'mouseReleased') {
  const [x, y] = await middle(selector);
  await mouse('mousePressed', x, y);
  await mouse('mouseMoved', x + dx / 2, y + dy / 2);
  await mouse('mouseMoved', x + dx, y + dy);
  if (end) await mouse(end, x + dx, y + dy, 0);
}
const click = selector => drag(selector, 0, 0);

async function compare(steps) {
  const bad = [];
  for (const [name, step, kept = true] of steps) {
    await E('window.before=$("body").firstChild;0');
    await (typeof step === 'string' ? E(step + ';0') : step());
    const problem = await E(`(async()=>{
      await new Promise(r=>setTimeout(r,40));
      const same=before===$('body').firstChild,updated=picture($('editor'));
      studioFrame='';refreshProject();await new Promise(r=>setTimeout(r,40));
      const rebuilt=picture($('editor')),at=[...rebuilt].findIndex((c,i)=>c!==updated[i]);
      return (same===${kept}?'':'kept '+same+' ')+(updated===rebuilt?'':updated.slice(Math.max(0,at-60),at+60)+' | '+rebuilt.slice(Math.max(0,at-60),at+60));
    })()`);
    if (problem) bad.push(name + ': ' + problem);
  }
  assert.equal(bad.length, 0, bad.join(' || ').replaceAll('\n', ' '));
  return steps.length + ' steps';
}
const type = (selector, value) => `{const e=document.querySelector(${JSON.stringify(selector)});e.focus();e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))}`;
const press = selector => `document.querySelector(${JSON.stringify(selector)}).click()`;
const notes = () => E('JSON.stringify(current().notes)');

await withStudio(async () => {
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 950, deviceScaleFactor: 1, mobile: false });
  await E(`(async()=>{
    const x=song([]);x.sections=[{id:'i',start:0,bars:8,section:'Intro'},{id:'v',start:8,bars:4}];
    x.tracks[3].inst='synth';x.tracks[3].notes=[[0,60],[8,64],[16,67],[70,62]].map(([s,n])=>({s,n,d:4,v:.7}));
    x.tracks[0].notes=[0,4,8,12].map(s=>({s,n:36,d:1,v:.8}));
    x.tracks[3].rack=[fx('eq',2),fx('verb',.3)];x.tracks.push(audio('Take',[clip(pulse,0),clip(loud,16)]));
    switchTo(x,[],true);panelState='both';tab='studio';pane='notes';focusTrack(3,0);toggleBrowser();await new Promise(r=>setTimeout(r,300))})()`);

  await check('the sound list stays through edits and is new when a sound comes or goes', async () => {
    await E("{const e=$('soundSearch');e.value='pizz';e.dispatchEvent(new Event('input',{bubbles:true}))}$('sounds').scrollTop=200;window.list=$('sounds');0");
    const list = () => E("[$('sounds')===list,$('soundSearch').value,$('sounds').scrollTop,document.querySelector('#browser .destination').textContent]");
    const before = await list();
    assert.deepEqual(before.slice(0, 3), [true, 'pizz', 200]);
    for (const [step, place] of [["noteClick(72,4)", '4 · '], ["recall()", '4 · '], ["commit('Name',()=>{current().name='<b>Bell</b>'})", '4 · <b>Bell</b>'], ["recall()", '4 · '],
      ["focusTrack(4,0)", '5 · '], ["focusTrack(3,0)", '4 · ']]) {
      await E(step + ';0');
      const after = await list();
      assert.deepEqual(after.slice(0, 3), [true, 'pizz', 200], step);
      assert.ok(after[3].startsWith(place), after[3]);
    }
    const shown = await E("picture($('browser'))");
    await E("studioFrame='';refreshProject();0");
    assert.equal(await E("picture($('browser'))"), shown, 'the same as a new one');
    await E("{const e=$('soundSearch');e.value='of mine';e.dispatchEvent(new Event('input',{bubbles:true}))}0");
    assert.equal(await E("document.querySelectorAll('#sounds .soundItem').length"), 0);
    await E("addAsset('A pizz of mine.wav',new Uint8Array(audioWav(tone()))).then(()=>refreshProject())");
    assert.equal(await E("document.querySelectorAll('#sounds .soundItem').length"), 1);
    await E("window.added=Object.keys(bank).at(-1);delete bank[added];refreshProject();0");
    assert.equal(await E("document.querySelectorAll('#sounds .soundItem').length"), 0, 'a sound that went');
    await E("soundFilter='';studioFrame='';refreshProject();0");
  });

  await check('piano roll', () => compare([
    ['add', "noteClick(72,4)"],
    ['click a note', () => click('#field [data-index="1"]')],
    ['drag', () => drag('#field [data-index="1"]', 60, -36)],
    ['resize', () => drag('#field [data-index="2"] i', 50, 0)],
    ['force', () => drag('.vGrid [data-index="0"]', 0, -20)],
    ['outside', () => drag('#field [data-index="0"]', -900, 0)],
    ['undo', 'recall();recall()'],
    ['redo', 'recall(0,true)'],
    ['typed force', type('.noteTools input[type=number]', '33')],
    ['too much force', type('.noteTools input[type=number]', '999') + 'refreshProject()'],
    ['length', type('.noteTools label:nth-of-type(3) input', '2.5')],
    ['swing', type('.noteTools input[type=range]', '.3')],
    ['swing undo', 'recall()'],
    ['refused', "current().lock=true;$('body').querySelector('input[type=range]').value=.4;" + type('.noteTools input[type=number]', '10') + "refreshProject();current().lock=false"],
    ['key', "commit('Key',()=>{p.key=5;p.mode='major'})"],
    ['next bars', 'goBar(5)'],
    ['zoom', type('.noteTools select', '8')],
    ['zoom back', type('.noteTools select', '4')],
    ['delete', "pickOnly(0);editPick()"],
    ['name', "commit('Name',()=>{current().name='<b>Lead</b>';current().kind=4})"],
    ['other track', 'focusTrack(4,0)', false],
    ['language', 'toggleLanguage();toggleLanguage();focusTrack(3,0)', false],
  ]));

  await check('a drag that is stopped leaves the notes as they were', async () => {
    const before = await notes(), look = () => E("picture($('field'))"), first = await look();
    for (const stop of ['refreshProject()', "$('field').onpointercancel()"]) {
      await drag('#field [data-index="1"]', 60, -36, null);
      assert.notEqual(await look(), first, 'the drag is visible');
      await E(stop + ';editorSelection.clearNotes();refreshProject()');
      await mouse('mouseMoved', 700, 700);
      await mouse('mouseReleased', 700, 700, 0);
      assert.equal(await look(), first, stop);
      assert.equal(await notes(), before, stop);
    }
  });

  await check('the roll keeps its place and a half typed value is saved once', async () => {
    const r = await E(`(()=>{
      const roll=$('roll');roll.scrollTop=400;pickOnly(0);refreshProject();
      const at=roll.scrollTop,input=document.querySelector('.noteTools input[type=number]'),past=editHistory.past.length;
      input.focus();input.select();document.execCommand('insertText',false,'55');
      refreshProject();
      return [at,$('roll')===roll,roll.scrollTop,Math.round(current().notes[0].v*127),editHistory.past.length-past,document.querySelector('.noteTools input[type=number]').value];
    })()`);
    assert.deepEqual(r, [400, true, 400, 55, 1, '55']);
  });

  await E('focusTrack(0,0)');
  await check('drum grid', () => compare([
    ['add', () => click('.drow:nth-child(2) .st3')],
    ['remove', () => click('.drow:nth-child(1) .st4')],
    ['undo', 'recall()'],
    ['new row', "commit('Kit',()=>{current().notes.push({s:2,n:51,d:1,v:.4})})"],
    ['next bar', 'goBar(1)'],
    ['step', "goBar(0);cursor=6;transportUI();commit('Force',()=>{current().notes[0].v=.2})"],
  ]));
  await check('the playing step moves through the pads after an edit', async () => {
    const r = await E(`(()=>{const seen=[],now=()=>[...new Set([...document.querySelectorAll('.pad.now')].map(e=>[...e.classList].find(c=>/^st\\d/.test(c))))].join();
      // As commitNotes does it while the music plays.
      playing=true;
      for(const step of [3,3,4]){cursor=step;commit('Force',()=>{current().notes[0].v=.1*step},true);refreshProject();seen.push(now())}
      playing=false;transportUI();refreshProject();seen.push(now());return seen})()`);
    assert.equal(r.join('|'), 'st3|st3|st4|');
  });

  await E("focusTrack(3,0);pane='fx';refreshProject()");
  await check('effects', () => compare([
    ['slider', type('#body .card input[type=range]', '-6')],
    ['undo slider', 'recall()'],
    ['toggle', press('#body .card button')],
    ['move', "fxMove(0,1)"],
    ['add', type('#addFx', 'delay') + "document.querySelector('#addFx+button').click()"],
    ['remove', 'fxMove(1,0)'],
    ['preset', 'fxPreset(1)'],
    ['instrument', "studio.actions.setInstrument('inst','bell')"],
    ['undo instrument', 'recall()'],
    ['wave', "studio.actions.setInstrument('wave','square')"],
    ['undo wave', 'recall()'],
    ['refused', "current().lock=true;" + type('#body .card input[type=range]', '3') + 'refreshProject();current().lock=false'],
    ['section', 'goBar(9)'],
    ['master', "studio.actions.fxChannel(true)", false],
    ['master preset', 'fxPreset(0)'],
    ['track', "studio.actions.fxChannel(false)", false],
  ]));

  await E("pane='mix';refreshProject()");
  await check('mixer', () => compare([
    ['fader', type('#mix .fader input', '.4')],
    ['undo fader', 'recall()'],
    ['pan', type('#mix .channel .valueField input', '-.5')],
    ['timeline fader', "studio.actions.adjustLane(2,'vol',.25)"],
    ['mute', "flip(1,'mute')"],
    ['refused', "p.tracks[0].lock=true;" + type('#mix .fader input', '1.2') + 'p.tracks[0].lock=false;refreshProject()'],
    ['master', type('#mix .master .fader input', '.7')],
    ['remove a track', "commit('Remove',()=>{p.tracks.splice(5,1)})"],
    ['undo remove', 'recall()'],
    ['data', "commit('Data',()=>{p.tracks[2].vol=.123;p.tracks[2].name='<i>Bass</i>'})"],
  ]));

  await E("pane='lyrics';focusTrack(3,0)");
  await check('lyrics', () => compare([
    ['typed', type('#words', 'one\ntwo')],
    ['undo', 'recall()'],
    ['hook', 'hookIdea()'],
    ['section', type('#body select', '8')],
    ['data', "commit('Text',()=>{p.lyrics[8]='<b>three</b>'})"],
  ]));

  await check('audio pane is always new, tabs still work', () => compare([
    ['audio', 'focusTrack(p.tracks.length-1,0)', false],
    ['clip', "clipEdit('fadeIn',.02)", false],
    ['mix', "studio.actions.openPane('mix');transportUI()", false],
    ['same tab', "studio.actions.openPane('mix')"],
    ['notes', 'focusTrack(3,0);studio.actions.openPane("notes")', false],
  ]));

  await check('side panels: zoom leaves them alone, another track or bar updates the producer and the target of a sound', async () => {
    await E("pane='notes';focusTrack(3,0);if(!side)producerToggle();if(!$('browser'))toggleBrowser()");
    // The chat stays the same element after every step, only its list of places follows the selection.
    const steps = [
      'zoomTime(1.25)', 'fitTimeline()',
      "studio.actions.clipMode('cut');studio.actions.clipMode('cut')",
      'studio.actions.armLane(2)',
      "pickOnly(0);noteClick(0,0,0)",
      'current().lock=true;adjust(3,"vol",1);current().lock=false',
      'goBar(9)', 'focusTrack(p.tracks.length-1,0,1)', 'focusTrack(0,2)',
      'studio.actions.laneEffects(4,true)', "customCycle=[1,3];setCycle('range')",
      "setCycle('all')",
      "commit('Name',()=>{current().name='<b>Pad</b>'})", 'recall()',
    ];
    for (const step of steps) {
      const r = await E(`(()=>{
        const look=()=>[$('browser'),$('aside')].map(picture),parts=()=>[$('sounds'),$('chatLog')];
        $('sounds').scrollTop=30;$('chatLog').scrollTop=20;
        const old=parts(),places=()=>parts().map(e=>e.scrollTop).join(),place=places();${step};
        const same=parts().map((e,i)=>e===old[i]),stayed=place===places(),now=look();
        studioFrame='';refreshProject();return [same,now.map((x,i)=>x===look()[i]),stayed];
      })()`);
      assert.equal(JSON.stringify(r), JSON.stringify([[true, true], [true, true], true]), step + JSON.stringify(r));
    }
    return steps.length + ' steps';
  });

  await check('the audio clock can advance without painting and stop cancels pending frames', async () => {
    const result = await E(`(async () => {
      const request = window.requestAnimationFrame, cancel = window.cancelAnimationFrame;
      const pending = new Map();
      let count = 0;
      try {
        window.requestAnimationFrame = paint => { pending.set(++count, paint); return count; };
        window.cancelAnimationFrame = id => pending.delete(id);
        cursor = 0;
        await play(blankProject(16), 0);
        const initial = $('position').textContent;
        await until(() => cursor > 2);
        const held = [playing, $('position').textContent === initial, pending.size];
        const [id, paint] = pending.entries().next().value;
        pending.delete(id);
        paint();
        const painted = [$('position').textContent !== initial, $('play').ariaPressed];
        await until(() => pending.size > 0);
        stop(false);
        return [held, painted, pending.size, $('play').ariaPressed];
      } finally {
        stop();
        window.requestAnimationFrame = request;
        window.cancelAnimationFrame = cancel;
      }
    })()`);
    assert.deepEqual(result, [[true, true, 1], [true, 'true'], 0, 'false']);
  });

  // The browser leads the lines on its own, so a chosen moment of its animation shows the place without waiting for it.
  await E(`window.step=()=>{const r=$('ribbon').getBoundingClientRect(),x=id=>$(id).getBoundingClientRect(),f=x('field');
      return [(x('playline').left+1-r.left)/r.width*16*bars(p),(x('playhead').left+6-r.left)/r.width*16*bars(p),rollA+(x('needle').left-f.left)/f.width*(rollB-rollA)].map(s=>+s.toFixed(1))};
    window.lines=()=>['playline','playhead','needle'].map(id=>$(id).getAnimations()[0]);
    window.after=steps=>steps.map(n=>{lines().forEach(a=>{a.currentTime=n*unit(p)*1000});return step()});0`);
  await check('three lines go with the song in steps, wait for the first sound and turn back in a loop', async () => {
    const r = await E(`(async()=>{
      const x=blankProject(8);x.bpm=240;x.sections=[{id:'i',start:0,bars:8,section:'Intro'}];switchTo(x,[],false);tab='studio';panelState='both';pane='notes';loop=false;focusTrack(3,0);
      try{
        await play(p,5,64);await until(()=>lines()[0]);const song=after([-2,0,10,40,900]);
        zoomTime(3);const zoomed=after([10]);
        stop();loop=true;
        await play(p,20,32,16);await until(()=>lines()[0]);const turns=after([-2,0,5,11,13,29]);
        // The position turns back as well. It began at 20.
        await until(()=>cursor<19);return [song,zoomed,turns];
      }finally{stop();loop=false}})()`);
    const all = steps => steps.map(s => [s, s, s]);
    assert.deepEqual(r, [all([5, 5, 15, 45, 64]), all([15]), all([20, 20, 25, 31, 17, 17])], JSON.stringify(r));
  });

  await check('one movement lasts for the whole song and keeps to the audio clock', async () => {
    const r = await E(`(async()=>{
      try{
        await play(p,0);await until(()=>lines()[0]);
        const first=lines(),apart=()=>Math.abs(lines()[0].startTime/1000-heardAt(context(),live.when+live.bus.delay));
        await until(()=>cursor>3);await until(()=>apart()<.02);
        const kept=lines().every((a,i)=>a===first[i]&&a.playState==='running');
        // As if the headphones had changed: the line must not go on from the old moment.
        lines().forEach(a=>{a.startTime-=400});await until(()=>apart()<.02);
        return kept;
      }finally{stop()}})()`);
    assert.equal(r, true);
  });

  await check('a pause leaves the line sharp where the sound was cut, also when the timer is late', async () => {
    const [late, places, moving, sharp] = await E(`(async()=>{
      try{
        await play(p,0);await until(()=>cursor>2);clearInterval(clock);const seen=cursor;await new Promise(r=>setTimeout(r,300));
        studio.actions.togglePlay();
        return [(cursor-seen)*unit(p),step().map(s=>Math.abs(s-cursor)*unit(p)),['playline','playhead','needle'].filter(id=>$(id).getAnimations().length),
          ['playline','playhead','needle'].map(id=>$(id).style.transform).every(t=>/^translateX\\(\\d+px\\)$/.test(t))];
      }finally{stop()}})()`);
    assert.ok(late > .25, 'the timer was ' + late + ' s late');
    assert.ok(places.every(v => v < .05), 'place against the position: ' + places);
    assert.deepEqual([moving, sharp], [[], true]);
  });

  await check('the line stands where the sound is heard, also after effects that look ahead', async () => {
    const r = await E(`(async()=>{
      // A burst on the third beat goes through six compressors, so it leaves the mix 36 ms later than it was scheduled.
      const x=song([audio('Burst',[clip(loud,8)],Array.from({length:6},()=>fx('comp',.5)))]);switchTo(x,[],false);tab='studio';panelState='both';focusTrack(x.tracks.length-1,0);
      try{
        await play(p,0);const c=context(),ear=c.createAnalyser(),data=new Float32Array(ear.fftSize=32768),off=[];live.meter.connect(ear);
        await until(()=>cursor>10);
        for(let i=0;i<9;i++){
          // The first loud frame in what has left the mix, then the same frame on the clock of the page.
          ear.getFloatTimeDomainData(data);const seen=c.currentTime,at=data.findIndex(v=>Math.abs(v)>.05);if(at<0)throw Error('the burst was not found');
          const moment=heardAt(c,seen-(data.length-at)/c.sampleRate)*1000;
          off.push(moment-($('playline').getAnimations()[0].startTime+8*unit(p)*1000));await new Promise(r=>setTimeout(r,23))}
        return {delay:live.bus.delay*1000,off:off.sort((a,b)=>a-b)[4]};
      }finally{stop()}})()`);
    assert.ok(r.delay > 30, JSON.stringify(r));
    assert.ok(Math.abs(r.off) < 15, 'the sound against the line, ms: ' + JSON.stringify(r));
    return r.off.toFixed(1) + ' ms with a mix that is ' + r.delay.toFixed(0) + ' ms late';
  });

  await check('live scheduling sees moved notes, swing, boundary trims and held notes on loop restart', async () => {
    const result = await E(`(async () => {
      const originalVoice = voice, originalSchedule = schedule;
      const x = blankProject(8);
      x.swing = .25;
      x.tracks[3].notes = Array.from({length: 24}, (_, k) => ({n: 60, s: 48 + k, d: 1, v: .6}));
      x.tracks[3].notes.push({n: 64, s: 2, d: 8, v: .7});
      switchTo(x, [], false);
      focusTrack(3, 0);
      let lookup;
      const calls = [];
      try {
        schedule = (...args) => { lookup = args[9]; return originalSchedule(...args); };
        voice = (c, t, n, at, bus, u, x, nodes, offset) => calls.push([n.n, n.d, at, offset]);
        await play(p, 0, 64, 0);
        if (!lookup) throw Error('live scheduler did not use the index');
        const strips = p.tracks.map((t, i) => i === 3 ? {auto:{gain:{setValueAtTime(){}}},wait:0} : null);
        const probe = (start, end, first = false) => {
          calls.length = 0;
          originalSchedule(null, p, {aligned:0, strips}, start, end, 1, first, false, 8, lookup);
          return calls.slice();
        };
        const before = probe(7.25, 7.5);
        commitNotes('move during playback', () => {current().notes[0].s = 7});
        const early = probe(7, 7.25);
        const moved = probe(7.25, 7.5);
        const resumed = probe(4, 4.5, true);
        return [playing, before, early, moved, resumed, unit(p)];
      } finally {
        schedule = originalSchedule;
        voice = originalVoice;
        stop();
      }
    })()`);
    const u = result[5];
    assert.deepEqual(result, [true, [], [], [[60, .75, 1, 0]], [[64, 6, 1, 2 * u]], u]);
  });
});
