import assert from 'node:assert/strict';

export async function checkTimeline(E, send, wait, size) {
  await size(1440, 950);
  await E(`switchTo(blankProject(16)); panelState='top'; zoom=1; clipMode='';
    p.tracks[0].notes=[{n:36,s:0,d:1,v:.7},{n:38,s:16,d:1,v:.6}];
    p.tracks[6].notes=[{src:pool('Піаніно')[0].id,n:60,s:0,d:12,v:.7}];
    customCycle=[2,4]; loop=true; loopMode='range'; render()`);
  assert.deepEqual(await E("Array.from(document.querySelectorAll('#ribbon .inRange'), b=>b.textContent)"),['2','3','4']);
  const mouse = (type,x,y) => send('Input.dispatchMouseEvent',{
    type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1,
  });
  async function gesture(index, distance, offset=.25) {
    const [x,y,width] = await E(`(()=>{
      const strip=document.querySelector('[data-track="${index}"] .strip');
      const clip=strip.querySelector('.region');
      clip.scrollIntoView({block:'nearest',inline:'nearest'});
      const r=clip.getBoundingClientRect(), w=strip.clientWidth/bars(p);
      return [r.left+w*${offset},r.top+r.height/2,w];
    })()`);
    await mouse('mousePressed',x,y);
    if (distance) await mouse('mouseMoved',x+width*distance,y);
    await mouse('mouseReleased',x+width*distance,y);
  }
  await gesture(0,2);
  assert.deepEqual(await E('p.tracks[0].notes.map(n=>n.s)'),[32,48],'drag MIDI by two bars');
  await E("recall();document.querySelectorAll('.racktop [aria-pressed]')[1].click()");
  await gesture(0,0);
  assert.ok(await E("clipMode==='mute' && p.tracks[0].notes.every(n=>n.muted) && document.querySelector('[data-track=\"0\"] .region.off')!==null"));
  await E("recall();document.querySelector('.racktop [aria-pressed]').click()");
  await gesture(0,0,1.25);
  assert.deepEqual(await E('p.tracks[0].regions.map(r=>r.bars)'),[1,1],'cut using the clicked bar');
  await E("recall();document.querySelector('.racktop [aria-pressed]').click()");
  await wait("document.querySelector('[data-wave] svg path')");
  await gesture(6,.5);
  assert.equal(await E('p.tracks[6].notes[0].s'),8,'audio drag snaps to steps');
  await E("recall();p.tracks[6].lock=true;render()");
  await gesture(6,1);
  assert.equal(await E('p.tracks[6].notes[0].s'),0,'locked audio stays put');
  console.log('PASS timeline range, MIDI and audio drag, clip mute, split, undo and lock');
}
