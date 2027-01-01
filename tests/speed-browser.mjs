import assert from 'node:assert/strict';
import { E, check, send, withStudio } from './sound-page.mjs';

// Speed of one edit in a large project: 24 tracks and 11,500 notes in a normal desktop window.
// CPU_SLOWDOWN=2 makes Chrome imitate a computer that is twice as slow.
const LIMIT = 50, slowdown = Number(process.env.CPU_SLOWDOWN) || 1;

// Script and layout of one edit, without painting. Sorted, so [5] is the median of 11.
const measure = kind => E(`(async()=>{
  const times=[];
  for(let k=0;k<11;k++){
    const start=performance.now();
    ${{
      note: "commit('Note',()=>{p.tracks[3].notes[k%50].v=.3+k%7/10})",
      slider: "commit('Fader',()=>{p.tracks[3].vol=.3+k%7/10},true)",
      undo: 'recall()',
      track: 'focusTrack(3+k%5,k%8)',
      zoom: 'zoomTime(k%2?1.25:.8)',
    }[kind]};
    document.body.getBoundingClientRect();
    times.push(performance.now()-start);
    // Like a person who looks at the result. The offline save finishes in this pause.
    await new Promise(r=>setTimeout(r,300));
  }
  return times.sort((a,b)=>a-b);
})()`);

await withStudio(async () => {
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 950, deviceScaleFactor: 1, mobile: false });
  const open = (tracks, notes) => E(`(async()=>{
    const x=blankProject(64);
    while(x.tracks.length<${tracks})x.tracks.push(track(x.tracks.length%5,'T'+x.tracks.length,x.tracks.length%5?'synth':'drum'));
    x.tracks.forEach((t,i)=>{if(t.inst==='audio')t.inst='synth';
      t.notes=Array.from({length:Math.ceil(${notes}/${tracks})},(_,k)=>({n:36+(k*7+i)%48,s:k*1024/Math.ceil(${notes}/${tracks}),d:1,v:.7}))});
    switchTo(x,[],true);panelState='both';tab='studio';editorSelection.track=3;pane='notes';refreshProject();
    await new Promise(r=>setTimeout(r,1500));
  })()`);
  await open(24, 11500);
  if (slowdown > 1) await send('Emulation.setCPUThrottlingRate', { rate: slowdown });

  await check('the test project is as large as the goal says', async () => {
    const [tracks, notes, shapes] = await E(`[p.tracks.length,p.tracks.reduce((n,t)=>n+t.notes.length,0),document.querySelectorAll('studio-timeline svg path').length]`);
    assert.ok(tracks === 24 && notes >= 11500 && shapes >= 24, [tracks, notes, shapes].join());
    return tracks + ' tracks, ' + notes + ' notes';
  });

  const fast = (kind, title) => check(title + ' is under ' + LIMIT + ' ms', async () => {
    const times = await measure(kind), text = `median ${times[5].toFixed(1)} ms, from ${times[0].toFixed(1)} to ${times[10].toFixed(1)} ms`;
    assert.ok(times[5] < LIMIT, text);
    return text;
  });
  for (const [kind, title] of [['note', 'one note edit'], ['slider', 'one fader step'], ['undo', 'one undo'], ['track', 'choosing a track'], ['zoom', 'one zoom step']])
    await fast(kind, title);

  await check('undo entries and the saved row share the tracks that did not change', async () => {
    const shared = await E(`(()=>{
      commit('Note',()=>{p.tracks[3].notes[0].v=.11});commit('Note',()=>{p.tracks[3].notes[0].v=.22});
      const entries=editHistory.past.slice(-2).map(e=>e.x.tracks),row=editHistory.forSave(p),saved=row.history.at(-1).x.tracks;
      const same=(a,b)=>a.filter((t,i)=>t===b[i]).length;
      return [same(...entries),same(saved,row.x.tracks)];
    })()`);
    assert.deepEqual(shared, [23, 23]);
    return '23 of 24';
  });

  await check('previews show every note at its place, overlapping notes stay visible', async () => {
    const r = await E(`(async()=>{
      const before=p,x=blankProject(4);x.sections=[{id:'i',start:0,bars:4,section:'Intro'}];x.tracks[3]=track(3,'A','synth');x.tracks[4]=track(3,'B','synth');
      const notes=[[0,60,8,.2],[32,72,16,.2],[48,48,4,.4]].map(([s,n,d,v])=>({s,n,d,v}));
      x.tracks[3].regions=[{start:0,bars:4}];x.tracks[4].regions=[{start:0,bars:4}];x.tracks[3].notes=notes;x.tracks[4].notes=[0,1,2].map(k=>({s:k*2,n:60,d:8,v:.2}));
      switchTo(x,[],true);panelState='both';await new Promise(r=>setTimeout(r,200));
      const paths=i=>[...document.querySelectorAll('[data-track="'+i+'"] .region svg path')];
      // Is this point (in units of the preview) covered, and how strongly?
      const at=(i,x,y)=>paths(i).filter(e=>e.isPointInFill(new DOMPoint(x,y))).map(e=>+e.getAttribute('opacity'));
      // 25 pitches share 32 units, a note takes .8 of its row. Two corners and the middle are inside, every side ends there.
      const hit=notes.map(({s,n,d})=>{const left=160*s/64,right=left+160*(d-.12)/64,y=2+1.28*(72-n)+.128,middle=(left+right)/2;
        return [at(3,left+.05,y+.05),at(3,right-.05,y+.97),at(3,middle,y+.5),at(3,left-.1,y+.5),at(3,right+.1,y+.5),at(3,middle,y-.1),at(3,middle,y+1.1)]});
      const result={hit,overlap:[2,7,12,22,28].map(x=>at(4,x,17).length)};
      switchTo(before,[],true);panelState='both';await new Promise(r=>setTimeout(r,500));
      return result})()`);
    assert.deepEqual(r.hit, [.7, .7, .9].map(v => [[v], [v], [v], [], [], [], []]), 'position, size, force, square corners: ' + JSON.stringify(r));
    assert.deepEqual(r.overlap, [1, 2, 3, 2, 1], 'overlapping notes add up');
  });

  await check('icons keep their size, another project or language rebuilds the page', async () => {
    const r = await E(`(()=>{
      const sizes=[16,20,16,32].map(n=>{const e=document.createElement('div');studio.actions.mountIcon(e,'play',n);return e.querySelector('svg').getAttribute('width')});
      const header=()=>document.querySelector('#app > .frame'),out=[];let last=header();
      for(const step of [()=>refreshProject(),()=>{p.id=p.id+'x';refreshProject()},()=>toggleLanguage(),()=>toggleLanguage()]){step();out.push(last===header());last=header()}
      p.id=p.id.slice(0,-1);refreshProject();
      return {sizes,out}})()`);
    assert.deepEqual(r, { sizes: ['16', '20', '16', '32'], out: [true, false, false, false] });
  });

  await check('a timeline and a transport updated in place equal rebuilt ones', async () => {
    const result = await E(`(async()=>{
      const wait=ms=>new Promise(r=>setTimeout(r,ms));
      const bar=()=>document.querySelector('studio-transport');
      const view=()=>picture(document.querySelector('studio-timeline'))+picture(bar());
      const drag=(id,v)=>{const e=$(id);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))};
      const steps={
        note:()=>commit('Note',()=>{p.tracks[3].notes[5].n=90;p.tracks[3].notes.splice(8,3)}),
        mute:()=>commit('Mute',()=>{p.tracks[2].mute=true;p.tracks[4].solo=true}),
        lock:()=>commit('Lock',()=>{p.tracks[5].lock=true}),
        drag:()=>{drag('vol6',.4);drag('pan6',-.5);refreshProject()},
        refused:()=>{$('vol6').value=1;$('vol6').title='x';refreshProject()},
        data:()=>commit('Mix',()=>{p.tracks[7].vol=.2;p.tracks[7].rack=[limiter()]}),
        select:()=>focusTrack(9,12),
        rename:()=>commit('Name',()=>{p.tracks[1].name='<b>Name</b>';p.tracks[1].inst='bell'}),
        audio:()=>commit('Audio',()=>{p.tracks.push(audio('Take',[clip(pulse,0),clip(loud,32)]))}),
        wave:()=>commit('Reverse',()=>{Object.assign(p.tracks.at(-1).notes[1],{from:.2,to:.4,d:2})}),
        remove:()=>commit('Remove',()=>{p.tracks.splice(2,1)}),
        reorder:()=>commit('Order',()=>{p.tracks.unshift(p.tracks.pop())}),
        bars:()=>commit('Sections',()=>{p.sections.at(-1).bars=40}),
        tempo:()=>commit('Tempo',()=>{p.bpm=90}),
        typed:()=>{$('bpm').focus();$('bpm').value=97;$('bpm').dispatchEvent(new Event('change',{bubbles:true}))},
        range:()=>{$('bpm').value=999;$('bpm').dispatchEvent(new Event('change',{bubbles:true}))},
        tone:()=>{const e=bar().querySelector('select');e.value='4-major';e.dispatchEvent(new Event('change',{bubbles:true}))},
        title:()=>commit('Title',()=>{p.name='<i>Song</i>'}),
        buttons:()=>{toggleLoop();$('metro').click();refreshProject()},
        saved:()=>{status('Збережено');saveState='Збереження…';refreshProject()},
        producer:()=>{producerToggle();producerToggle();refreshProject()},
        mode:()=>{clipMode='cut';refreshProject()},
        zoom:()=>zoomTime(1.25),
        cycle:()=>setCycle('bar'),
        follow:()=>{document.querySelector('.rail .square.on')?.click();refreshProject()},
        undo:()=>{recall();recall();recall()},
        language:()=>toggleLanguage(),
      };
      const bad=[];let kept=0,bars=0;
      for(const [name,step] of Object.entries(steps)){
        const before=document.querySelector('studio-timeline'),top=bar();
        step();await wait(150);
        if(before===document.querySelector('studio-timeline'))kept++;
        if(top===bar())bars++;
        const updated=view();
        studioFrame='';refreshProject();await wait(150);
        const rebuilt=view();
        if(updated===rebuilt)continue;
        const at=[...rebuilt].findIndex((c,i)=>c!==updated[i]);
        bad.push(name+': '+updated.slice(at-60,at+60)+' | '+rebuilt.slice(at-60,at+60));
      }
      return {bad,kept,bars,all:Object.keys(steps).length};
    })()`);
    assert.equal(result.bad.length, 0, result.bad.join(' || ').replaceAll('\n', ' '));
    assert.ok(result.kept >= 24, 'kept only ' + result.kept);
    assert.equal(result.bars, result.kept, 'the transport stays whenever the timeline does');
    return result.kept + ' of ' + result.all + ' steps kept the timeline';
  });

  await check('a half typed tempo is saved once and survives a rename from another tab', async () => {
    const r = await E(`(()=>{
      const input=$('bpm'),past=()=>editHistory.past.length,out=[];
      commit('Tempo',()=>{p.bpm=100});
      input.focus();input.select();document.execCommand('insertText',false,'123');
      refreshIdentity();out.push(input.value,document.activeElement===input,p.bpm);
      const before=past();refreshProject();
      out.push(p.bpm,$('bpm').value,$('bpm')===input,past()-before);
      recall();out.push(p.bpm,input.value);
      return out})()`);
    assert.deepEqual(r, ['123', true, 100, 123, '123', true, 1, 100, '100']);
  });

  await open(60, 59000);
  await fast('note', 'one note edit with 60 tracks and 59,000 notes');
  await fast('undo', 'one undo with 60 tracks and 59,000 notes');
});
