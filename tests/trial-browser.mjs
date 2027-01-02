import assert from 'node:assert/strict';
import { E, check, send, withStudio } from './sound-page.mjs';

// An option of the producer is tried on: while it is heard it stands as a ghost at its place in the timeline, and the
// project does not change. After "Add" the new clip opens there.
await withStudio(async () => {
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 950, deviceScaleFactor: 1, mobile: false });
  await E(`(()=>{
    window.wait=ms=>new Promise(r=>setTimeout(r,ms));
    window.card=()=>document.querySelector('.pc-card[data-kind=parts]');
    window.option=i=>card().querySelectorAll('.pc-option')[i];
    window.ghosts=()=>[...document.querySelectorAll('.ghostClip')];
    window.saved=()=>JSON.stringify(p);
    window.box=e=>{const r=e.getBoundingClientRect();return [r.left,r.top,r.width,r.height].map(Math.round)};
    // A beat in bars 1 to 4. The bass has a track with two notes or no track at all.
    window.start=async bass=>{const x=blankProject(8);x.bpm=140;x.sections=[{id:'v',start:0,bars:8,section:'Verse'}];
      x.tracks[0].notes=Array.from({length:32},(_,i)=>({s:4*i,n:i%4===2?38:i%2?42:36,d:1,v:.8}));if(bass)x.tracks[1].notes=[{s:0,n:36,d:4,v:.8},{s:64,n:41,d:4,v:.8}];else x.tracks.splice(1,1);
      switchTo(x,[],true);tab='studio';panelState='top';refreshProject();if(!$('chatInput'))producerToggle();await wait(200)};
    window.ask=async text=>{producerChat.send(text);await until(()=>card()&&!card().querySelector('.pc-hear').disabled);await wait(50)};
    window.hear=async i=>{option(i).querySelector('.pc-hear').click();await until(()=>playing&&live)};
    window.end=()=>{producerChat.stop();stop()};
  })()`);

  await check('an option that is heard stands as a ghost on a new row, the project stays as it is', async () => {
    const r = await E(`(async()=>{
      await start(false);await ask(tr('Додай бас')==='Додай бас'&&language!=='en'?'додай бас':'add bass');
      const before=saved(),clips=document.querySelectorAll('.region').length,rows=document.querySelectorAll('.trackRow[data-track]').length,quiet=ghosts().length;
      await hear(1);await wait(300);
      const g=ghosts()[0],row=g.closest('.trackRow'),ribbon=box($('ribbon')),name=option(1).querySelector('b').textContent.replace(/^2\\. /,'');
      const out={quiet,count:ghosts().length,own:row.className,last:row===row.parentElement.querySelector('.trackRow:last-of-type'),text:g.textContent,wanted:tr('Приміряю')+' · '+name,
        place:box(g),ribbon,notes:studio.actions.timelineTracks().ghost.notes.length,heard:live.x.tracks.at(-1).notes.length,same:saved()===before,
        clips:document.querySelectorAll('.region').length===clips&&document.querySelectorAll('.trackRow[data-track]').length===rows,on:[0,1,2].map(i=>option(i).classList.contains('on')),
        seen:g.getBoundingClientRect().bottom<=$('arr').getBoundingClientRect().bottom};
      // The line of the card goes through its phrase of four bars, and the part strikes the playhead on its own row.
      const line=()=>new DOMMatrix(getComputedStyle($('trialLine')).transform).m41/$('trialLine').offsetWidth,off=[];let bright=0;
      for(const until=performance.now()+2500;performance.now()<until;){await new Promise(r=>requestAnimationFrame(r));const place=live.position()/64%1,d=Math.abs(line()-place);off.push(Math.min(d,1-d));bright=Math.max(bright,+getComputedStyle([...document.querySelectorAll('.strike')].at(-1)).opacity)}
      out.off=Math.max(...off.slice(2));out.bright=bright;out.marks=document.querySelectorAll('.strike').length-rows;
      await hear(2);out.next=[0,1,2].map(i=>option(i).classList.contains('on'));out.one=ghosts().length;
      stop();out.after=[ghosts().length,document.querySelectorAll('.ghostRow,#trialLine,.pc-option.on').length,document.querySelectorAll('.strike').length-rows];out.still=saved()===before;end();return out})()`);
    const text = JSON.stringify(r);
    assert.deepEqual([r.quiet, r.count, r.own, r.text, r.same, r.clips, r.on], [0, 1, 'trackRow ghostRow', r.wanted, true, true, [false, true, false]], text);
    assert.ok(r.notes > 0 && r.notes === r.heard, text);
    assert.ok(Math.abs(r.place[0] - r.ribbon[0]) <= 2 && Math.abs(r.place[2] - r.ribbon[2]) <= 3, 'over all eight bars: ' + text);
    assert.ok(r.seen, 'the new row can be seen: ' + text);
    // A frame of 60 ms is .01 of four bars.
    assert.ok(r.off < .05, 'the line in the card: ' + r.off);
    assert.ok(r.bright > .3 && r.marks === 1, 'the part strikes the playhead: ' + text);
    assert.deepEqual([r.next, r.one, r.after, r.still], [[false, false, true], 1, [0, 0, 0], true], text);
  });

  await check('a part that would be replaced is covered by the ghost, without the part nothing is covered', async () => {
    const r = await E(`(async()=>{
      await start(true);focusTrack(1,0);await ask(language==='en'?'write bass in bars 1-4':'напиши бас у такти 1-4');const before=saved();
      await hear(0);await wait(200);const g=ghosts()[0],row=g?.closest('.trackRow'),clip=box(row.querySelector('.region')),out={lane:row.dataset.track,ghost:box(g),clip,rows:document.querySelectorAll('.ghostRow').length};
      card().querySelector('#partBefore').click();await until(()=>playing&&live);await wait(250);
      out.without=[ghosts().length,document.querySelectorAll('.pc-option.on').length,document.querySelectorAll('.region[data-now]').length];stop();out.same=saved()===before;end();return out})()`);
    const text = JSON.stringify(r);
    assert.deepEqual([r.lane, r.rows, r.same], ['1', 0, true], text);
    assert.ok([0, 1, 3].every(i => Math.abs(r.ghost[i] - r.clip[i]) <= 1), text);
    assert.deepEqual(r.without, [0, 0, 2], 'the song as it is, with lit clips: ' + text);
  });

  await check('the added part opens from left to right at the place of the ghost', async () => {
    const r = await E(`(async()=>{
      const out=[];
      for(const calm of [false,true]){
        const real=matchMedia;if(calm)window.matchMedia=q=>q.includes('reduced-motion')?{matches:true}:real(q);
        await start(false);await ask(language==='en'?'add bass':'додай бас');await hear(0);await wait(150);const ghost=box(ghosts()[0]),old=document.querySelectorAll('.trackRow[data-track]').length;
        option(0).querySelector('.pc-add').click();await until(()=>p.tracks[1].notes.length||p.tracks.length>old);
        const clip=[...document.querySelectorAll('.trackRow[data-track] .region')].filter(e=>+e.closest('.trackRow').dataset.track>0)[0],moves=clip.getAnimations().filter(a=>a.effect.getKeyframes().some(k=>k.clipPath)).length;
        await wait(600);out.push({calm,ghost,clip:box(clip),moves,end:getComputedStyle(clip).clipPath,ghosts:ghosts().length});window.matchMedia=real}
      return out})()`);
    const text = JSON.stringify(r);
    assert.deepEqual(r.map(t => [t.moves, t.end, t.ghosts]), [[1, 'none', 0], [0, 'none', 0]], text);
    for (const { ghost, clip } of r) assert.ok([0, 2].every(i => Math.abs(ghost[i] - clip[i]) <= 1), text);
  });
});
