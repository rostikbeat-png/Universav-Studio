import assert from 'node:assert/strict';

export async function checkEditorPanes(E, wait) {
  await E(`switchTo(blankProject(16)); panelState='both'; refreshProject(); current().notes.push({s:0,n:60,d:2,v:.8}); pickOnly(0); editor()`);
  assert.ok(await E(`$('field').querySelectorAll('.pitchRow').length===128 &&
    document.querySelectorAll('.pkey').length===128 && document.querySelector('.vStem.picked')!==null`));
  await E("document.querySelector('.noteEdit').click()");
  assert.ok(await E("document.querySelector('#modal h2').textContent.endsWith('C4')"),'note dialog shows pitch');
  await E(`$('pv').value=73;
    document.querySelector('studio-note-settings .primary').click()`);
  assert.equal(await E('current().notes[0].v'),73/127);
  await E(`$('undo').click(); document.querySelectorAll('.editorTop .tabs button')[3].click()`);
  assert.equal(await E('current().notes[0].v'),.8);
  assert.ok(await E(`(()=>{
    const input=$('words'), before=documentStore.revision;
    input.value='line <test>';
    input.dispatchEvent(new Event('input',{bubbles:true}));
    if (documentStore.revision!==before) return false;
    input.dispatchEvent(new Event('change',{bubbles:true}));
    return documentStore.revision===before+1 && p.lyrics[0]===input.value;
  })()`));
  await E(`$('undo').click(); document.querySelectorAll('.editorTop .tabs button')[2].click();
    $('addFx').value='eq8'; $('addFx').nextElementSibling.click()`);
  assert.ok(await E(`(()=>{
    const bands=document.querySelectorAll('.eqBands input'), before=documentStore.revision;
    if (bands.length!==8 || bands[0].getAttribute('aria-label')!=='60 Hz') return false;
    bands[0].value='3.5';
    bands[0].dispatchEvent(new Event('input',{bubbles:true}));
    if (documentStore.revision!==before || bands[0].nextElementSibling.value!=='3.5') return false;
    bands[0].dispatchEvent(new Event('change',{bubbles:true}));
    return documentStore.revision===before+1 && current().rack[0].gains.join()==='3.5,0,0,0,0,0,0,0';
  })()`),'eight EQ bands, live output, single commit');
  await E(`$('undo').click(); current().lock=true; document.querySelector('studio-effects .card button').click()`);
  assert.ok(await E(`current().rack[0].on && !current().rack[0].gains`),'locked track rejects bypass');
  await E(`current().lock=false; $('undo').click(); focusTrack(0,0);
    document.querySelector('.editorTop .tabs button').click(); document.querySelector('.drow .st5').click()`);
  assert.ok(await E(`current().notes[0].s===5 && current().notes[0].n===36 &&
    document.querySelector('.drow .st5.hit.picked').getAttribute('aria-pressed')==='true'`));
  await E(`document.querySelector('.drow .st5').click()`);
  assert.equal(await E('current().notes.length'),0);
  await E(`$('undo').click(); p.tracks[6].notes.push({src:pool('Піаніно')[0].id,n:60,s:0,d:4,v:.7});
    focusTrack(6,0)`);
  await wait(`document.querySelector('.clipWave svg path')`);
  await E(`const durationInput=$('clips').querySelectorAll('input[type=number]')[1];
    durationInput.value='12'; durationInput.dispatchEvent(new Event('change',{bubbles:true}))`);
  assert.ok(await E(`current().notes[0].sync && current().notes[0].d===12`));
  await E(`$('undo').click(); document.querySelector('#clips summary').click();
    document.querySelectorAll('#clips details button')[1].click()`);
  await wait(`$('marker')`);
  assert.ok(await E(`current().notes[0].d===4 && $('pads').querySelectorAll('button').length===10`));
  await E(`$('marker').value=String(slices[1]/2); $('marker').parentNode.nextElementSibling.click()`);
  assert.equal(await E(`$('pads').querySelectorAll('button').length`),11);
  assert.ok(await E(`(()=>{
    const before=[tab,pane,bar,scope,panelState];
    editorNavigation.tab='library';
    editorNavigation.pane='fx';
    editorNavigation.bar=7;
    editorNavigation.scope='track';
    editorNavigation.panelState='bottom';
    const aliases=[tab,pane,bar,scope,panelState];
    editorNavigation.update({tab:before[0],pane:before[1],bar:before[2],scope:before[3],panelState:before[4]});
    return aliases.join('|')==='library|fx|7|track|bottom';
  })()`),'navigation store publishes to legacy aliases');
  console.log('PASS editor tabs, notes, lyrics, locked FX, eight EQ bands, drum hits, clip duration and slice markers');
}
