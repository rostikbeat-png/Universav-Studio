import assert from 'node:assert/strict';
import { E, check, send, withStudio } from './sound-page.mjs';

// The song moves the page: clips light up while the playhead is inside them, notes strike the playhead, the icons of
// tracks answer them and Play beats with the kick.
await withStudio(async () => {
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 950, deviceScaleFactor: 1, mobile: false });
  await E(`(()=>{
    window.wait=ms=>new Promise(r=>setTimeout(r,ms));
    window.rows=()=>[...document.querySelectorAll('.trackRow[data-track]')];
    window.marks=()=>[...document.querySelectorAll('.strike')];
    window.lit=()=>rows().map(row=>[...row.querySelectorAll('.region')].map((e,i)=>'now' in e.dataset?i:-1).filter(i=>i>=0).join()).join('|');
    window.icons=()=>rows().map(row=>row.querySelector('.trackPick svg'));
    window.light=e=>+getComputedStyle(e).opacity;
    window.size=e=>{const m=getComputedStyle(e).transform;return m==='none'?1:new DOMMatrix(m).a};
    window.show=async x=>{switchTo(x,[],true);tab='studio';panelState='top';refreshProject();await wait(300)};
    window.notes=list=>list.map(([s,n,v=.8,muted])=>({s,n,d:1,v,muted}));
    // What 'look' sees right after every change of the page, and the place that is heard then. So a busy computer that
    // draws few frames gives fewer looks and not wrong ones.
    window.watch=async(look,until)=>{const seen=[],o=new MutationObserver(()=>{if(playing&&live)seen.push([live.position(),look()])});
      for(const e of [document.querySelector('.upper'),$('play')])o.observe(e,{subtree:true,attributes:true,attributeFilter:['style','data-now']});
      await play(p,0);for(const end=performance.now()+9000;playing&&live.position()<until&&performance.now()<end;)await wait(20);o.disconnect();return seen};
  })()`);

  await check('a clip is lit while the playhead is inside it, clips that do not sound and a stop give no light', async () => {
    const r = await E(`(async()=>{
      // Bars of 1.2 s. Two clips with a free bar between them, one over all bars, a muted track, two audio clips.
      const x=blankProject(4);x.bpm=200;x.sections=[{id:'i',start:0,bars:4,section:'Intro'}];x.tracks[1].notes=notes([[0,40],[32,40]]);x.tracks[2].notes=notes([[0,60],[16,60],[32,60],[48,60]]);x.tracks[3].notes=notes([[0,70]]);x.tracks[3].mute=true;
      x.tracks.push(audio('Take',[clip(loud,4,{d:8}),clip(loud,20,{d:8})]));await show(x);
      const color=i=>getComputedStyle(rows()[i].querySelector('.region')).backgroundColor,dark=[1,2,3].map(color);let bright;
      const seen=await watch(()=>{bright??=cursor>8?[1,2,3].map(color):undefined;return lit()},40),order=[];for(const [,now] of seen)if(order.at(-1)!==now)order.push(now);
      // The look comes up to 15 ms after the change.
      const inside=(at,from,to)=>at>=from&&at<to,wanted=at=>['',inside(at,0,16)?'0':inside(at,32,48)?'1':'',inside(at,0,64)?'0':'',inside(at,0,16)?'0':'','','','',inside(at,4,12)?'0':inside(at,20,28)?'1':''].join('|');
      const wrong=seen.filter(([at,now])=>now!==wanted(at)&&now!==wanted(at-.2)).map(([at,now])=>at.toFixed(2)+': '+now);
      await play(p,0);await until(()=>lit()===wanted(1));const during=lit();stop();return {wrong,order,dark,bright,during,after:lit()}})()`);
    assert.deepEqual([r.wrong, r.after], [[], '|||||||'], JSON.stringify(r));
    assert.deepEqual(r.order.filter(now => /\d/.test(now)).length, 7, 'every clip has its turn: ' + r.order.join('   '));
    assert.ok(r.dark[0] !== r.bright[0] && r.dark[1] !== r.bright[1], 'a lit clip is brighter: ' + JSON.stringify(r));
    assert.equal(r.dark[2], r.bright[2], 'the clip of a muted track stays grey');
  });

  await check('names and notes on lit clips can be read', async () => {
    const least = await E(`(async()=>{
      const pen=new OffscreenCanvas(1,1).getContext('2d',{willReadFrequently:true}),rgb=c=>{pen.fillStyle='#000';pen.fillRect(0,0,1,1);pen.fillStyle=c;pen.fillRect(0,0,1,1);return [...pen.getImageData(0,0,1,1).data].slice(0,3)};
      const light=c=>{const [r,g,b]=rgb(c).map(v=>(v/=255)<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b},contrast=(a,b)=>{const [x,y]=[light(a),light(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05)};
      const x=blankProject(4);x.tracks.forEach(t=>{t.notes=t.inst==='audio'?[clip(loud,0)]:notes([[0,60]])});x.tracks.push(audio('Take',[clip(loud,0)]));await show(x);
      return rows().map(row=>{const e=row.querySelector('.region'),head=e.querySelector('.clipHead'),css=getComputedStyle(e);e.dataset.now='';
        const found=[contrast(css.color,css.backgroundColor),contrast(getComputedStyle(head).color,getComputedStyle(head).backgroundColor),contrast(getComputedStyle($('playline')).backgroundColor,css.backgroundColor)];delete e.dataset.now;return found})})()`);
    const lowest = [0, 1, 2].map(i => Math.min(...least.map(t => t[i])));
    assert.ok(lowest[0] > 4.5 && lowest[1] > 4.5 && lowest[2] > 3, JSON.stringify(least));
    return `the least contrast: notes ${lowest[0].toFixed(1)}, names ${lowest[1].toFixed(1)}, playhead ${lowest[2].toFixed(1)}`;
  });

  await check('notes strike the playhead on their own track, loud ones brighter, Play beats only with the kick', async () => {
    const r = await E(`(async()=>{
      // A step is 125 ms. Kick at 0 and 16, hat at 8 and 24, soft and loud notes, a muted one at 20.
      const x=blankProject(2);x.bpm=120;x.tracks[0].notes=notes([[0,36],[8,42],[16,36],[24,42]]);x.tracks[2].notes=notes([[4,60,.1],[12,60,1],[20,60,1,true],[28,60,1]]);
      x.tracks.push(audio('Take',[clip(loud,10)]));await show(x);const parts=()=>[...marks(),...icons(),$('play')].map(picture).join(),before=parts();
      const seen=await watch(()=>[...[0,2,7].map(i=>[light(marks()[i]),size(icons()[i])]),size($('play')),light(marks()[3])],31);stop();await wait(50);
      return {seen,same:parts()===before}})()`);
    // The looks from a note to the next one. A light burns 200 ms, and a note that was drawn late burns a little longer.
    const burns = (pick, hits) => hits.map(s => r.seen.filter(([at, look]) => at >= s - .15 && at < s + 3.8 && pick(look)).map(([at, look]) => [at, pick(look)]));
    const most = (pick, hits) => Math.max(0, ...burns(pick, hits).flat().map(([, value]) => value));
    const stray = (pick, hits) => r.seen.filter(([at, look]) => pick(look) && !burns(pick, hits).some(b => b.length && at >= b[0][0] && at < b[0][0] + 1.8)).map(([at]) => at);
    const grown = lane => look => look[lane][1] - 1, beat = look => look[3] - 1;
    for (const [lane, hits] of [[0, [0, 8, 16, 24]], [1, [4, 12, 28]], [2, [10]]]) {
      for (const hit of hits) assert.ok(most(look => look[lane][0], [hit]) > .15 && most(grown(lane), [hit]) > .05, `lane ${lane}, step ${hit}`);
      assert.deepEqual([stray(look => look[lane][0], hits), stray(grown(lane), hits)], [[], []], 'nothing between the notes of lane ' + lane);
    }
    assert.ok(most(look => look[1][0], [4]) < .43 && most(look => look[1][0], [12, 28]) > .5, 'a loud note is brighter');
    for (const hit of [0, 16]) assert.ok(most(beat, [hit]) > .01, 'Play beats with the kick');
    assert.deepEqual(stray(beat, [0, 16]), [], 'and with nothing else');
    assert.deepEqual(stray(look => look[4], []), [], 'an empty track stays dark');
    assert.ok(r.same, 'after a stop the page looks as before');
    return r.seen.length + ' looks';
  });

  await check('in a loop the first note strikes in every lap, a count-in gives no light', async () => {
    const r = await E(`(async()=>{
      const x=blankProject(1);x.bpm=240;x.tracks[2].notes=notes([[0,60]]);await show(x);loop=true;const list=[];await play(p,0,16,0);for(const end=performance.now()+3600;performance.now()<end;){await new Promise(r=>requestAnimationFrame(r));list.push(light(marks()[2]))}
      stop();loop=false;let hits=0;list.forEach((v,i)=>{if(v>0&&!(list[i-1]>0))hits++});
      // Four beats of a quarter of a second before the first note.
      await play(p,0,16,null,false,16);const wait0=performance.now(),early=[];while(performance.now()-wait0<800){await new Promise(r=>requestAnimationFrame(r));early.push(light(marks()[2]))}stop();
      return {hits,early:Math.max(...early)}})()`);
    assert.ok(r.hits === 3 || r.hits === 4, 'laps of a second in 3.6 s: ' + JSON.stringify(r));
    assert.equal(r.early, 0, 'the count-in');
  });

  await check('the lights lie on their tracks at every height, with an open curve and when the timeline is drawn again during the song', async () => {
    const r = await E(`(async()=>{
      const x=blankProject(4);x.tracks[1].notes=notes([[0,40]]);await show(x);focusTrack(1,0);
      const off=()=>Math.max(...rows().flatMap((row,i)=>{const a=row.getBoundingClientRect(),b=marks()[i].getBoundingClientRect();return [Math.abs(a.top-b.top),Math.abs(a.height-b.height)]})),out=[];
      for(const curve of [0,1]){if(curve)studio.actions.toggleCurve();for(let i=0;i<3;i++){document.querySelector('.laneSize').click();await wait(60);out.push(off())}}studio.actions.toggleCurve();
      await play(p,0);await until(()=>lit()==='|0|||||');const before=lit();focusTrack(2,0);zoomTime(1.25);await until(()=>lit()==='|0|||||');const now=lit();
      // An edit stops the song.
      commit('Less',()=>{p.tracks.splice(3,1)});await wait(60);return {out,before,now,after:lit(),count:[marks().length,rows().length]}})()`);
    assert.ok(r.out.every(v => v <= .5), 'pixels from the track: ' + r.out);
    assert.deepEqual([r.before, r.now, r.after, r.count], ['|0|||||', '|0|||||', '|||||', [6, 6]], JSON.stringify(r));
  });

  await check('with reduced motion clips are lit and nothing moves', async () => {
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    const seen = await E(`(async()=>{const x=blankProject(1);x.bpm=240;x.tracks[0].notes=notes([[0,36],[4,36],[8,36]]);await show(x);
      const seen=await watch(()=>[light(marks()[0]),size(icons()[0]),size($('play')),lit()],12);stop();return seen})()`);
    await send('Emulation.setEmulatedMedia', { features: [] });
    assert.deepEqual([0, 1, 2].map(i => Math.max(...seen.map(([, look]) => look[i]))), [0, 1, 1]);
    assert.ok(seen.some(([, look]) => look[3].startsWith('0')), 'the clip is lit');
  });
});
