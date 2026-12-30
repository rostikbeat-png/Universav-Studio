import assert from 'node:assert/strict';

export async function checkTimeline(E, send, wait, size) {
  await size(1440, 950);
  await E(`switchTo(blankProject(16)); panelState='top'; zoom=1; clipMode='';
    p.tracks[0].notes=[{n:36,s:0,d:1,v:.7},{n:38,s:16,d:1,v:.6}];
    p.tracks[6].notes=[{src:pool('Піаніно')[0].id,n:60,s:0,d:12,v:.7}];
    customCycle=[2,4]; loop=true; loopMode='range'; refreshProject()`);
  assert.deepEqual(await E("Array.from(document.querySelectorAll('#ribbon .inRange'), b=>b.textContent)"),['2','3','4']);
  const mouse = (type,x,y,extra={}) => send('Input.dispatchMouseEvent',{
    type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1,...extra,
  });
  async function gesture(index, distance, offset=.25, extra={}, atOnce='0') {
    const [x,y,width] = await E(`(()=>{
      const strip=document.querySelector('[data-track="${index}"] .strip');
      const clip=strip.querySelector('.region');
      clip.scrollIntoView({block:'nearest',inline:'nearest'});
      const r=clip.getBoundingClientRect(), w=strip.clientWidth/bars(p);
      return [r.left+w*${offset},r.top+r.height/2,w];
    })()`);
    await mouse('mousePressed',x,y,extra);
    if (distance) await mouse('mouseMoved',x+width*distance,y,extra);
    await Promise.all([mouse('mouseReleased',x+width*distance,y,extra), E(atOnce)]);
  }
  await gesture(0,2);
  assert.deepEqual(await E('p.tracks[0].notes.map(n=>n.s)'),[32,48],'drag MIDI by two bars');
  // A button pressed in the same moment as the end of a drag works, also on a slow computer.
  await E('recall()');
  await gesture(0,2,.25,{},"document.querySelectorAll('.racktop [aria-pressed]')[1].click()");
  assert.deepEqual(await E('[clipMode,p.tracks[0].notes[0].s]'),['mute',32],'a drag does not swallow the next button');
  await E('recall()');
  await gesture(0,0);
  assert.ok(await E("clipMode==='mute' && p.tracks[0].notes.every(n=>n.muted) && document.querySelector('[data-track=\"0\"] .region.off')!==null"));
  await E("recall();document.querySelector('.racktop [aria-pressed]').click()");
  await gesture(0,0,1.25);
  assert.deepEqual(await E('p.tracks[0].regions.map(r=>r.bars)'),[1,1],'cut using the clicked bar');
  await E("recall();document.querySelector('.racktop [aria-pressed]').click()");
  await wait("document.querySelector('[data-wave] svg path')");
  await gesture(6,.5);
  assert.equal(await E('p.tracks[6].notes[0].s'),8,'audio drag snaps to steps');
  // The clip stays in the page after a drag. The click that follows must not change the selection.
  const place = index => E(`[p.tracks[${index}].notes.map(n=>n.s),bar,editorSelection.track,editorSelection.clip]`);
  await E('recall()');
  await gesture(6,3,.6);
  assert.deepEqual(await place(6),[[48],3,6,0],'the bar follows the start of a moved audio clip');
  await E('recall()');
  await gesture(6,3,.6,{modifiers:2});
  assert.deepEqual(await place(6),[[0,48],3,6,1],'a copy of an audio clip is selected');
  await E('recall()');
  await gesture(0,3,1.2,{modifiers:2});
  assert.deepEqual(await place(0),[[0,16,48,64],3,0,0],'the bar follows a copy of a MIDI clip');
  await E('recall()');
  await gesture(6,0,.6);
  assert.deepEqual(await place(6),[[0],0,6,0],'the next real click works');
  const [x,y] = await E(`(()=>{const r=document.querySelector('[data-track="2"] .trackPick').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
  for (const clickCount of [1,2]) for (const type of ['mousePressed','mouseReleased']) await mouse(type,x,y,{clickCount});
  assert.deepEqual(await E("[editorSelection.track,$('modal').open]"),[2,true],'a double click on a track name opens its options');
  await E("$('modal').close()");
  const click = async selector => {
    const [x,y] = await E(`(()=>{const r=document.querySelector('${selector}').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
    for (const type of ['mousePressed','mouseReleased']) await mouse(type,x,y);
  };
  // The button changes by itself, no redraw of the page follows.
  await E(`autoFollow=true;refreshProject();
    window.followButton=[...document.querySelectorAll('.rail button')].find(b=>b.title===tr('Слідкувати за курсором')||b.ariaLabel===tr('Слідкувати за курсором'));
    followButton.dataset.test='follow';0`);
  for (const on of [false,true,false,true]) {
    await click('[data-test=follow]');
    assert.deepEqual(await E("[autoFollow,followButton.isConnected,followButton.classList.contains('on')]"),[on,true,on],'the follow button shows its state');
  }
  // Something redraws the page while a tempo is half typed: the value is kept and nothing breaks.
  for (const [redraw,label] of [['refreshProject()','Темп'],["commit('Async',()=>{p.tracks[1].vol=.33})",'Async'],['toggleBrowser()','Темп']]) {
    await E("switchTo(p,[],false);p.bpm=120;refreshProject()");
    await click('#bpm');
    await E("$('bpm').select()");
    for (const text of '97') await send('Input.dispatchKeyEvent',{type:'char',text,unmodifiedText:text,key:text});
    assert.deepEqual(await E("[document.activeElement.id,$('bpm').value,p.bpm]"),['bpm','97',120]);
    assert.deepEqual(await E(`(()=>{let error='';try{${redraw}}catch(e){error=e.message}
      return [error,p.bpm,$('bpm').value,document.querySelectorAll('#app > studio-transport').length,editHistory.past.some(e=>e.label===tr('${label}'))]})()`),['',97,'97',1,true],redraw);
  }
  await E("p.tracks[6].lock=true;refreshProject()");
  await gesture(6,1);
  assert.equal(await E('p.tracks[6].notes[0].s'),0,'locked audio stays put');
  console.log('PASS timeline range, MIDI and audio drag, clip mute, split, undo and lock, one selection after a drag, follow button, half typed tempo');
}
