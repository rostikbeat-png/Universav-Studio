import assert from 'node:assert/strict';

// Invoke in the existing isolated CDP runner after the hosted blank/preview checks.
// This module mocks catalog transport, not production user state or external providers.
export async function checkOnlineHosted(E,wait,size) {
  await E(`(()=>{
    const saved={p,sel:editorSelection.track,bar,tab,pane,history:editHistory.past,future:editHistory.future,rev:documentStore.revision,focused:editorSelection.note,clipIndex:editorSelection.clip,masterEdit,saveState,soundMode,onlineSource,
      onlineStates:copy(onlineStates),bankIds:new Set(Object.keys(bank)),language,schedule:localDesk.schedule,fetch:window.fetch};
    const model={id:'fixture-one',name:'Piano <img src=x onerror=alert(1)>',source:'vcsl',creator:'Example <creator>',license:'CC0',licenseUrl:'https://creativecommons.org/publicdomain/zero/1.0/',sourceUrl:'https://example.invalid/samples/one',category:'Piano',duration:1,n:60,format:'wav',size:88244,available:true};
    const b=new AudioBuffer({length:44100,sampleRate:44100,numberOfChannels:1});
    b.getChannelData(0)[20]=.25;
    const wav=audioWav(b),fixture={saved,model,wav,calls:[],hold:null,pending:false,fail:false};
    window.onlineFixture=fixture;
    localDesk.schedule=()=>{}; // verify UI mutation/exports without writes to the shared test session
    documentStore.open(blankProject());editorSelection.track=3;bar=0;tab='studio';soundMode='local';refreshProject();
    window.fetch=async (url,options)=>{
      if(!['/api/sounds/search','/api/sounds/audio'].includes(url))return saved.fetch(url,options);
      const body=JSON.parse(options.body);fixture.calls.push({url,body,method:options.method,headers:options.headers});
      if(fixture.fail)return new Response('{"error":"fixture"}',{status:429});
      if(url.endsWith('/search')) {
        const item={...model,source:body.source,id:body.page===2?'fixture-two':model.id,sourceUrl:'https://example.invalid/samples/'+(body.page===2?'two':'one'),available:body.source!=='openverse'};
        if(body.q==='empty')return Response.json({items:[],page:1,pages:1,total:0});
        return Response.json({items:[item,{...item,id:'unsafe',sourceUrl:'javascript:alert(1)'},{...item,id:'copyright',license:'BY-NC'}],page:body.page,pages:2,total:2});
      }
      if(fixture.hold){fixture.pending=true;await fixture.hold;fixture.pending=false;}
      return new Response(wav,{headers:{'Content-Type':'audio/wav','Content-Length':String(wav.byteLength)}});
    };
  })()`);
  try {
    await E(`document.querySelector('[data-sound-mode="online"]').click();$('remoteSearch').value='piano';$('remoteSearch').dispatchEvent(new Event('input',{bubbles:true}));`);
    assert.equal(await E('onlineFixture.calls.length'),0);
    await E(`$('language').click();navTo('library')`);
    assert.equal(await E(`$('remoteSearch').value`),'piano');
    assert.equal(await E('onlineFixture.calls.length'),0);
    await E(`document.querySelector('.onlineSearch').requestSubmit()`);
    await wait(`onlineState().done && !onlineState().busy`);
    assert.ok(await E(`document.querySelectorAll('.remoteSound').length===1 && !document.querySelector('.remoteSound img')`));
    assert.ok(await E(`document.querySelector('.remoteSound b').textContent.includes('<img') && Array.from(document.querySelectorAll('.remoteSound a')).every(a=>a.protocol==='https:')`));
    assert.deepEqual(await E(`onlineFixture.calls[0].body`),{q:'piano',source:'vcsl',page:1});
    assert.ok(await E(`onlineFixture.calls[0].headers['X-Studio-User']===localDesk.profile().id && onlineFixture.calls[0].method==='POST'`));
    const before=await E(`JSON.stringify([p,editHistory.past,documentStore.revision,Object.keys(bank),localDesk.profile().quota])`);
    await E(`document.querySelector('.remotePreview').click()`);
    await wait(`!!previewNode && !onlinePreview?.loading`);
    await E('stopSound()');
    assert.equal(await E(`JSON.stringify([p,editHistory.past,documentStore.revision,Object.keys(bank),localDesk.profile().quota])`),before);
    await E(`document.querySelector('#remotePages button:last-child').click()`);
    await wait('onlineState().page===2');
    await E(`navTo('studio');$('language').click()`);
    assert.equal(await E('onlineState().page'),2);
    await E(`document.querySelector('#remotePages button').click()`);
    await wait('onlineState().page===1');
    await E(`selectOnlineSource('openverse');$('remoteSearch').value='rain';$('remoteSearch').dispatchEvent(new Event('input'));document.querySelector('.onlineSearch').requestSubmit()`);
    await wait('onlineState().done');
    assert.ok(await E(`Array.from(document.querySelectorAll('.remoteActions button')).every(b=>b.disabled)`));
    await E(`selectOnlineSource('vcsl');onlineFixture.fail=true;searchOnlineSounds(1,true)`);
    assert.ok(await E(`document.querySelector('[role="alert"]')?.textContent.length>0`));
    await E(`onlineFixture.fail=false;onlineState().draft='empty';searchOnlineSounds(1,true)`);
    assert.ok(await E(`onlineState().total===0 && !document.querySelector('.remoteSound')`));
    await E(`onlineState().draft='piano';searchOnlineSounds(1,true)`);
    // Cancel a delayed audition: no stale audio, bank entry or transaction.
    await E(`onlineFixture.hold=new Promise(r=>onlineFixture.release=r);void previewOnlineSound(0);`);
    await wait('onlineFixture.pending');
    await E(`stopSound();onlineFixture.release();onlineFixture.hold=null`);
    await wait('!onlineFixture.pending');
    assert.ok(await E(`!previewNode && !onlinePreview`));
    // A previously locked destination may not trigger a download.
    const requestCount=await E('onlineFixture.calls.length');
    await E(`current().lock=true;importOnlineSound(0,false);current().lock=false`);
    assert.equal(await E('onlineFixture.calls.length'),requestCount);
    // Capture the original audio track and bar even when the selection changes.
    await E(`editorSelection.track=p.tracks.findIndex(t=>t.inst==='audio');bar=3;window.fixtureTrack=current();onlineFixture.hold=new Promise(r=>onlineFixture.release=r);void importOnlineSound(0,false);`);
    await wait('onlineFixture.pending');
    await E(`editorSelection.track=3;bar=1;onlineFixture.release();onlineFixture.hold=null`);
    await wait(`!onlineImporting && fixtureTrack.notes.length===1`);
    assert.ok(await E(`fixtureTrack.notes[0].s===48 && !!bank[fixtureTrack.notes[0].src].audio && bank[fixtureTrack.notes[0].src].online.license==='CC0 1.0'`));
    assert.equal(await E(`projectData(p).assets.length`),1);
    const imports=await E(`onlineFixture.calls.filter(c=>c.url.endsWith('/audio')).length`);
    await E(`editorSelection.track=3;importOnlineSound(0,true)`);
    assert.equal(await E(`onlineFixture.calls.filter(c=>c.url.endsWith('/audio')).length`),imports);
    assert.ok(await E(`p.tracks[3].sample===fixtureTrack.notes[0].src && projectData(p).assets.length===1`));
    assert.ok(await E(`(async()=>{const x=await fromJSON(JSON.parse(projectFile(p)));const a=projectData(x).assets[0];return a.online.creator==='Example <creator>'&&credit(a).includes('https://example.invalid/samples/one')&&(await decode(a.id)).duration===1})()`));
    // A late download must not apply after the project changes.
    await E(`document.querySelector('#remotePages button:last-child').click()`);
    await wait('onlineState().page===2');
    await E(`editorSelection.track=3;onlineFixture.hold=new Promise(r=>onlineFixture.release=r);void importOnlineSound(0,false)`);
    await wait('onlineFixture.pending');
    await E(`commit('Test change',()=>p.name='Changed while downloading');onlineFixture.release();onlineFixture.hold=null`);
    await wait('!onlineImporting');
    assert.equal(await E('projectData(p).assets.length'),1);
    // The producer panel: a local search sends nothing, only its own button asks the catalogue.
    await E(`navTo('studio');side=true;refreshProject();coProducer.showStudio();coProducer.chooseStudio('find-sound');onlineFixture.calls.length=0;
      $('find-text').value='тихе піаніно';$('find-text').dispatchEvent(new Event('input',{bubbles:true}));$('find-send').click()`);
    await wait(`$('find-cards') && !$('find-send').disabled`);
    assert.equal(await E('onlineFixture.calls.length'),0);
    assert.match(await E(`$('find-online').textContent`),/: piano$/);
    await E(`$('find-online').click()`);
    await wait(`document.querySelector('.foundOnline .remoteSound')`);
    assert.deepEqual(await E('onlineFixture.calls.map(c=>c.body)'),[{q:'piano',source:'vcsl',page:1}]);
    assert.ok(await E(`document.querySelector('.foundOnline .remoteCredit').textContent.includes('CC0 1.0') && document.querySelectorAll('.foundOnline .remoteCredit a').length===2`));
    await E(`coProducer.select('')`);
    if(size){await size(390,844);await E(`navTo('library')`);assert.ok(await E(`$('main').scrollWidth<=$('main').clientWidth+1`));await size(1440,950);}
    console.log('PASS online library: explicit search, pagination, safe metadata, CC0/source-only, rate limit, preview isolation/cancellation, locked/stale targets, dedup and offline-ready project assets');
  } finally {
    await E(`(()=>{const s=onlineFixture.saved;stop();const ids=Object.keys(bank).filter(id=>!s.bankIds.has(id));for(const id of ids){delete bank[id];decoded.delete(id)}
      documentStore.open(s.p,s.history,s.future);
      ({sel:editorSelection.track,bar,tab,pane,focused:editorSelection.note,clipIndex:editorSelection.clip,masterEdit,saveState,soundMode,onlineSource,language}=s);
      Object.assign(onlineStates,s.onlineStates);localDesk.schedule=s.schedule;window.fetch=s.fetch;document.documentElement.lang=language;refreshProject();delete window.onlineFixture;delete window.fixtureTrack;})()`);
  }
}
export async function checkOnlineOffline(E) {
  await E(`navTo('library');setSoundMode('online')`);
  assert.ok(await E(`!!document.querySelector('.onlineOffline')&&!$('remoteSearch')&&document.querySelector('.onlineOffline').innerText.includes('Start-Local.cmd')`));
  await E(`document.querySelector('.onlineOffline button').click()`);
  assert.ok(await E(`soundMode==='local'&&PACK.length===559&&$('list')`));
  assert.ok(await E(`(()=>{
    const input=document.querySelector('studio-sound-filters input[type=search]');
    const first=()=>document.querySelector('#list [data-sound]')?.dataset.sound;
    const id=first();
    document.querySelector('#list .row button:last-child').click();
    if(!id || !first() || first()===id)return false;
    input.focus();
    input.value='__missing_sound_018__';
    input.dispatchEvent(new Event('input',{bubbles:true}));
    if(first() || document.activeElement!==input || page!==0)return false;
    input.value='';
    input.dispatchEvent(new Event('input',{bubbles:true}));
    return first()===id && document.querySelectorAll('#list .card').length===24;
  })()`));
  await E(`navTo('studio')`);
  console.log('PASS offline library fallback: no online request and 559 built-in sounds retained');
}
