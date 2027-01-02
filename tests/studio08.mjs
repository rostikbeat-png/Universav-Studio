import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';

const blank=`bars(p)===16 && p.sections.length===1 && p.sections[0].plain &&
  p.tracks.every(t=>!t.notes.length&&!t.takes.length&&!t.regions?.length) &&
  !projectData(p).assets.length && !playing && !previewNode && !document.querySelector('.region')`;
export async function checkHostedDesk(E,wait) {
  assert.ok(await E(blank));
  const state=`Promise.all([localDesk.api('projects'),localDesk.api('me').then(u=>u.quota),Promise.resolve(JSON.stringify(p))])`;
  const before=await E(state);
  assert.equal(before[0].length,1);
  // The library is closed at the first start.
  await E(`$('browserToggle').click();$('browserToggle').click();$('browserToggle').click();producerToggle();producerToggle();
    $('language').click();$('language').click();document.querySelector('.soundItem button').click()`);
  await wait(`previewNode`);
  await E('stopSound();localDesk.flush()');
  assert.deepEqual(await E(state),before);
  assert.ok(await E(blank));
  console.log('PASS hosted blank, preview, panel and language: unchanged rows, versions, quota and project');
}
export async function checkDesk(E,send,wait,size) {
  mkdirSync('evidence',{recursive:true});
  const shot=async name=>{
    await E(`document.fonts.ready.then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))))`);
    const {data}=await send('Page.captureScreenshot',{format:'png'});
    writeFileSync(`evidence/${name}.png`,Buffer.from(data,'base64'));
  };
  const mouse=async(type,x,y)=>send('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
  const point=selector=>E(`(()=>{const b=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return [b.x+b.width/2,b.y+b.height/2]})()`);
  const click=async selector=>{
    const [x,y]=await point(selector);
    await mouse('mousePressed',x,y);await mouse('mouseReleased',x,y);
  };
  await size(1366,768);
  await E(`navTo('templates')`);
  assert.ok(await E(`${blank} && tab==='studio' && typeof templates==='undefined' && typeof openDemo==='undefined' &&
    !document.querySelector('[data-nav="templates"],.gallery,#demo') && !/Шаблони|Templates/.test($('app').innerText)`));
  await shot('blank-1366');
  assert.ok(await E(`!$('editor').offsetHeight`),'the editor is closed until something is opened in it');
  for(const [w,h] of [[1366,768],[1920,1080]]) {
    await size(w,h);
    const dims=await E(`panelState='both';refreshProject();[$('arr').clientWidth,$('arr').clientHeight,$('roll').clientHeight,$('label0').offsetWidth,
      document.querySelectorAll('.label:not(#label0)').length,document.querySelector('.transport').scrollWidth-document.querySelector('.transport').clientWidth]`);
    console.log(w,'arrangement w/h, roll h, header w, tracks, tools overflow',dims);
    assert.ok(dims[0]>=(w-56)*.54 && dims[1]>=330 && dims[2]>=100 && dims[5]<=0);
  }
  const beforeSplit=await E('JSON.stringify([p,editHistory.past,documentStore.revision,cursor])');
  const splitStart=await E('split');
  const [vx,vy]=await point('#resizer');
  await mouse('mousePressed',vx,vy);await mouse('mouseMoved',vx,vy-90);await mouse('mouseReleased',vx,vy-90);
  assert.ok((await point('#resizer'))[1]<vy-65,'vertical splitter changes actual pane height');
  assert.ok(await E(`Math.abs(pref('split8',0)-split)<.001 && $('arr').clientHeight>100 && $('roll').clientHeight>100`),'split preference and usable panes');
  const [ax,ay]=await point('#resizer');
  await mouse('mousePressed',ax,ay);await mouse('mouseMoved',ax,vy);await mouse('mouseReleased',ax,vy);
  assert.ok(Math.abs((await E('split'))-splitStart)<.02);
  assert.equal(await E('JSON.stringify([p,editHistory.past,documentStore.revision,cursor])'),beforeSplit,'view-only resize');
  assert.ok(await E("!$('browser')"),'the library is closed at the first start');
  await click('#browserToggle');
  for(const selector of ['.leftGrip','.grip:not(.leftGrip)']) {
    const [x,y]=await point(selector);
    await mouse('mousePressed',x,y);await mouse('mouseMoved',x+40,y);await mouse('mouseReleased',x+40,y);
    const [afterX,afterY]=await point(selector);
    assert.ok(Math.abs(afterX-x)>15,JSON.stringify({selector,x,y,afterX,afterY}));
  }
  // Inline gain/pan are real model controls, survive a redraw and undo together with track edits.
  const gain=await E('p.tracks[0].vol');
  await E(`$('vol0').value='.63';$('vol0').dispatchEvent(new Event('change'));$('pan0').value='-.25';$('pan0').dispatchEvent(new Event('change'));refreshProject()`);
  assert.deepEqual(await E('[p.tracks[0].vol,p.tracks[0].pan,+$("vol0").value,+$("pan0").value]'),[.63,-.25,.63,-.25]);
  await E('recall();recall()');
  assert.deepEqual(await E('[p.tracks[0].vol,p.tracks[0].pan]'),[gain,0]);
  await click('#emptyMidi');
  assert.ok(await E(`!current().notes.length&&current().regions[0].bars===4`));
  await click('.barNo[data-bar="2"]');
  assert.deepEqual(await E("[bar,document.querySelector('#ribbon .here').textContent]"),[2,'3']);
  await click('#splitRegion');
  await click('#copyRegion');
  assert.deepEqual(await E('current().regions.map(r=>r.bars)'),[2,2,2]);
  await click('#deleteRegion');
  assert.equal(await E('current().regions.length'),2);
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'z',code:'KeyZ',modifiers:2});
  assert.equal(await E('current().regions.length'),3);
  assert.ok(await E(`fromJSON(JSON.parse(projectFile(p))).then(x=>x.tracks[3].regions.length===3)`));
  await E(`$('soundSearch').value='piano';$('soundSearch').dispatchEvent(new Event('input'))`);
  assert.ok(await E(`(()=>{
    const item=document.querySelector('.soundItem'), dataTransfer=new DataTransfer();
    item.dispatchEvent(new DragEvent('dragstart',{bubbles:true,dataTransfer}));
    return soundFilter==='piano' && dataTransfer.getData('application/x-studio-sound')===item.dataset.id;
  })()`));
  await click('.soundItem button:nth-child(3)');
  assert.equal(await E("current().inst"),"sample");
  await E(`newTrack("audio","Input")`);
  await click('.soundItem button:last-child');
  await wait(`current().notes.length===1 && $('clips')`);
  await E(`newTrack('synth','MIDI');navTo('projects');document.querySelector('#newLocal').click()`);
  assert.ok(await E(blank));
  await E(`soundFilter='';commit('Synthetic fixture',()=>{
    p.name='Signal test';
    for (const [i,t] of p.tracks.entries()) if(i<6) {
      for (let b=i%3;b<16;b++) if((b+i)%5!==0)
        t.notes.push({n:i===0?36:i===5?42:60+i,s:b*16+3,d:4,v:.62});
    }
  });focusTrack(6,0);place(PACK[0].id)`);
  await E(`focusTrack(3,0);$('arr').scrollTop=0;refreshProject()`);
  await shot('fixture-1920');
  await size(1366,768);
  await E(`refreshProject()`);
  assert.ok(await E(`(()=>{const n=document.querySelector('.mnote').getBoundingClientRect(),
    g=$('roll').getBoundingClientRect(), bottom=document.querySelector('.vLane').getBoundingClientRect();
    return n.top>=g.top && n.bottom<=bottom.top+1})()`),'pitch stays visible after resizing from 1920 to 1366');
  await shot('fixture-1366');
  await click('#browserToggle');
  await click('.producerToggle');
  await click('.dockClose');
  assert.ok(await E(`!$('browser')&&!$('aside').offsetWidth&&!$('editor').offsetWidth&&$('arr').clientWidth>1270`));
  await shot('collapsed-1366');
  await E(`setPanel('top');toggleBrowser();producerToggle();window.snapshot08=JSON.stringify(p)`);
  await size(390,844);
  await E(`refreshProject()`);
  await shot('mobile-390');
  await click('.menuToggle');
  await wait(`document.querySelector('#browserToggle').getBoundingClientRect().left>=0`);
  await new Promise(done=>setTimeout(done,300));
  await click('#browserToggle');
  assert.ok(await E(`drawer && $('browser').offsetWidth>200`));
  await shot('drawer-390');
  await click('#browser .square:last-child');
  await click('.producerToggle');
  assert.ok(await E(`$('aside').offsetWidth>200 && document.body.scrollWidth<=390`));
  await E(`producerToggle()`);
  assert.ok(await E(`JSON.stringify(p)===snapshot08`));
  console.log('PASS isolated offline first run, retired route, clips, browser, resizing, mobile drawers');
}

async function reload(send,wait) {
  await send('Page.reload');
  await wait(`document.readyState==='complete' && document.documentElement.lang==='en' && window.previousDocument===undefined && $('language')`);
}

export async function checkAuth(E,send,wait,size) {
  assert.equal(await E('document.documentElement.lang'),'uk');
  await E(`$('mode').click();$('access').elements.name.value='Студія';$('language').click()`);
  await wait(`$('googleHint').textContent.includes('redirect URL') && !$('apple')`);
  assert.ok(await E(`$('access').elements.name.value==='Студія' && $('mode').textContent.includes('Sign in') &&
    $('google').textContent==='Continue with Google'`),'registration form switch');
  await size(320,640);
  const languageGeometry=await E(`(()=>{const r=$('language').getBoundingClientRect(),s=document.querySelector('.hm-access').getBoundingClientRect(),row=$('language').parentElement.getBoundingClientRect();return {right:r.right,width:r.width,innerWidth,left:r.left,top:r.top,bottom:r.bottom,text:$('language').textContent,section:{left:s.left,right:s.right,width:s.width},row:{left:row.left,right:row.right,width:row.width}}})()`);
  assert.ok(languageGeometry.right<=languageGeometry.innerWidth,JSON.stringify(languageGeometry));
  await size(1440,950);
  await E('window.previousDocument=true');
  await reload(send,wait);
  await wait(`$('googleHint')?.textContent.includes('redirect URL')`);
  assert.equal(await E('document.title'),'Universal Studio 0.18 · Local');
  assert.equal(await E(`document.querySelector('.hm-access h2').textContent`),'Sign in to Studio');
}

export async function checkEditor(E,send,wait) {
  assert.ok(await E(`$('play').title.includes('Play') && $('save').textContent==='Saved locally' &&
    $('chatModel').options[0].text.includes('Studio rules') && document.querySelector('.tabs').innerText.includes('Piano roll')`),'English editor');
  await E(`window.previousDocument=true`);
  await reload(send,wait);
  await wait(`document.querySelector('.hm-open')`);
  assert.ok(await E(`$('newLocal').textContent.includes('New project') && $('account').textContent.includes('Tester')`));
  assert.ok(await E(`$('projectSearch').value='missing <&>'; $('projectSearch').dispatchEvent(new Event('input'));
    $('language').click();$('language').click();
    $('projectSearch').value==='missing <&>' && !document.querySelector('.hm-open') && $('main').innerText.includes('No results')`));
  await E(`$('projectSearch').value='';$('projectSearch').dispatchEvent(new Event('input'))`);
  await E(`document.querySelector('.hm-open').click()`);
  await wait(`$('arr')`);
  await checkProjectHome(E,send,wait);
  await E(`window.originalProject=JSON.stringify(p);$('language').focus();window.beforeSpace=token`);
  for (const type of ['keyDown','keyUp'])
    await send('Input.dispatchKeyEvent',{type,key:' ',code:'Space',windowsVirtualKeyCode:32});
  assert.ok(await E(`language==='uk' && !playing && token===beforeSpace`),'native Space on language button');
  assert.ok(await E(`originalProject===JSON.stringify(p) && $('play').title.includes('Грати') &&
    $('save').textContent.includes('Збережено') && sectionNames.v==='Куплет'`),'unchanged project');
  console.log('PASS bilingual auth, hosted reload, dashboard, editor and language-only switch');
}
export async function checkOffline(E,send,wait,size) {
  await E(`coProducer.selectModel('');$('language').click();window.previousDocument=true`);
  // Reloading during the last Undo opens a blocking beforeunload confirmation.
  await wait('offlineWrites.size===0');
  assert.equal(await E('offlineFailures.size'),0,'offline save failed before reload');
  const mix = '[p.id,p.tracks.map(t=>[t.vol,t.pan])]';
  const savedMix = await E(mix);
  await reload(send,wait);
  await wait(`$('newLocal') && !$('play') && document.querySelector('.hm-open')`);
  await E(`document.querySelector('.hm-open').click()`);
  await wait(`$('play') && $('save').textContent==='Saved'`);
  assert.deepEqual(await E(mix),savedMix,'reopening restores the project and the undone mix');
  assert.equal(await E('document.title'),'Universal Studio 0.18 · Offline');
  assert.ok(await E(`(()=>{
    const name=p.name;
    document.querySelector('.projectTitle').click();
    $('pname').value='  Transport <test>  ';
    $('pname').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));
    if (p.name!=='Transport <test>' || document.querySelector('.projectTitle test')) return false;
    $('undo').click();
    if (p.name!==name || $('redo').disabled) return false;
    $('redo').click();
    if (p.name!=='Transport <test>') return false;
    $('undo').click();
    return p.name===name;
  })()`),'rename, undo and redo from transport');
  assert.ok(await E(`(()=>{
    const original=[loop,metro];
    $('loop').click(); $('metro').click();
    const reflected=[loop,metro].every((v,i)=>v!==original[i] &&
      $(['loop','metro'][i]).getAttribute('aria-pressed')===String(v));
    for (const code of ['KeyL','KeyM']) {
      document.body.dispatchEvent(new KeyboardEvent('keydown',{code,bubbles:true}));
    }
    return reflected && loop===original[0] && metro===original[1] &&
      [loop,metro].every((v,i)=>$(['loop','metro'][i]).classList.contains('on')===v);
  })()`),'loop and metronome buttons and shortcuts');
  assert.ok(await E(`(()=>{
    const before=JSON.stringify(p), input=$('bpm'), initial=p.bpm, version=documentStore.revision;
    const target=initial===128 ? 129 : 128;
    input.value='';
    for (const digit of String(target)) {
      input.value+=digit;
      input.dispatchEvent(new Event('input',{bubbles:true}));
    }
    if (p.bpm!==initial || documentStore.revision!==version) return false;
    input.dispatchEvent(new Event('change',{bubbles:true}));
    if (p.bpm!==target || documentStore.revision!==version+1) return false;
    const tone=document.querySelector('select.tonal');
    const key=(p.key+1)%12, mode=p.mode==='major'?'minor':'major';
    tone.value=key+'-'+mode;
    tone.dispatchEvent(new Event('change',{bubbles:true}));
    if (p.key!==key || p.mode!==mode) return false;
    $('undo').click();
    $('undo').click();
    if (JSON.stringify(p)!==before) return false;
    const clock=$('position'), play=$('play');
    transportUI(.5,.25);
    return clock===$('position') && play===$('play') &&
      // The part of each bar that is hidden.
      ['level','levelR'].map(k=>parseFloat($(k).style.clipPath.split(' ')[1])).every((v,i)=>Math.abs(v-[11.1,22.3][i])<.3);
  })()`),'tempo commits once, key and tempo undo, stereo meters preserve transport nodes');
  assert.ok(await E(`(()=>{
    const actions=studio.actions, original=actions.homeView, host=document.createElement('studio-home');
    try {
      const view=original(), row={...view.rows[0],id:'fixture',name:'<test>',lanes:[[1,'110011']],shared:true,role:'listener',ownerName:'A <img>'};
      actions.homeView=()=>({...view,rows:[row]});
      document.body.append(host);
      return host.querySelector('.hm-open b').innerHTML==='&lt;test&gt;' && !host.querySelector('img') &&
        host.querySelectorAll('.hm-map rect').length===2 && host.querySelector('.hm-state').textContent.includes('A <img> · Listener') &&
        Array.from(host.querySelectorAll('[role=menuitem]'),b=>b.dataset.do).join()==='open,preview,copy,json,share,leave';
    } finally { host.remove(); actions.homeView=original; }
  })()`),'a card shows names as text, a shared project cannot be renamed or deleted');
  assert.ok(await E(`(()=>{
    const before=JSON.stringify(p);
    commit('Earlier <test>',()=>p.name='Earlier fixture');
    commit('Later',()=>p.name='Later fixture');
    navTo('projects');
    const panel=document.querySelector('.hm-history');
    panel.open=true;
    const rows=panel.querySelectorAll('.row .grow');
    if(rows[0].textContent!=='Later' || rows[1].textContent!=='Earlier <test>' ||
       !panel.querySelector('details > .pre').textContent.includes('Earlier <test>'))return false;
    rows[1].nextElementSibling.click();
    navTo('studio');
    return JSON.stringify(p)===before;
  })()`),'restore the requested history entry across reversed display order');
  await E(`commit("Test",()=>{p.name='User title';p.tracks[0].name='Студія <img>';p.lyrics[0]='Зберегти'});
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call($('chatInput'),'Приспів <img>');$('chatInput').dispatchEvent(new Event('input',{bubbles:true}));$('language').click();$('language').click()`);
  assert.ok(await E(`document.querySelector('.projectTitle').textContent==='User title' &&
    document.querySelector('.trackPick').title==='Студія <img>' && !document.querySelector('#app img') &&
    $('chatInput').value==='Приспів <img>' && p.lyrics[0]==='Зберегти'`),'user content');
  await E(`exportsPanel()`);
  assert.match(await E(`$('modal').innerText`),/Check mix/);
  await E(`$('modal').close();navTo('library')`);
  assert.ok(await E(`$('main').innerText.includes('Sound library') && $('list').innerText.includes('Kick')`));
}

export async function checkProjectHome(E,send,wait){
  const before=await E(`(async()=>{await localDesk.flush();return {id:localDesk.active().id, x:JSON.stringify(p),rows:await localDesk.api('projects')}})()`);
  assert.equal(before.rows.length,1);
  // Real home is a different screen, not an old editor under a project list.
  await E(`document.querySelector('[data-nav="projects"]').click()`);
  assert.ok(await E(`tab==='projects' && documentStore.active && $('newLocal') && !$('play') && !$('chatModel') && !$('arr') && !!document.querySelector('.homeReturn')`));
  await E("$('account').click()");
  await wait("document.querySelector('[data-tab=usage]')");
  await E("document.querySelector('[data-tab=usage]').click()");
  await wait("$('modal').querySelector('.ac-meter progress')");
  assert.ok(await E(`(()=>{
    const storage=$('modal').querySelector('.ac-meter progress'), quota=$('modal').querySelector('.ac-credits progress');
    const own=localDesk.rows().filter(row=>!row.shared);
    return storage.value===own.reduce((sum,row)=>sum+row.bytes,0) &&
      storage.max===localDesk.profile().capacity && quota.value===localDesk.profile().quota.remaining;
  })()`),'owned storage and credits');
  await E("document.querySelector('[data-tab=profile]').click()");
  await wait("$('logout')");
  assert.ok(await E("$('modal').innerText.includes(localDesk.profile().email)"),'account identity');
  await E("$('modal').close()");
  assert.ok(await E(`(()=>{
    const actions=studio.actions, original=actions.homeView, rescue=actions.rescueProject;
    const calls=[], page=document.createElement('studio-home');
    try {
      actions.homeView=()=>({...original(), listState:'error',
        pending:[{id:'one',name:'A'}, {id:'two',name:'B <img>'}]});
      actions.rescueProject=(id, discard)=>calls.push([id,discard]);
      document.body.append(page);
      const buttons=page.querySelectorAll('.hm-notice button');
      buttons[2].click();
      buttons[1].click();
      return !!page.querySelector('.hm-notice[role=alert]') && !page.querySelector('img') &&
        JSON.stringify(calls)===JSON.stringify([['two',false],['one',true]]);
    } finally { page.remove(); actions.homeView=original; actions.rescueProject=rescue; }
  })()`),'unsaved actions target stable project IDs');
  const {data}=await send('Page.captureScreenshot',{format:'png'});
  mkdirSync('evidence',{recursive:true});
  writeFileSync('evidence/project-home-hosted.png',Buffer.from(data,'base64'));
  await E(`document.querySelector('.homeReturn').click()`);
  assert.equal(await E('JSON.stringify(p)'),before.x);
  // Make a harmless isolated fixture edit and immediately request a new project.
  await E(`commit('autosave fixture',()=>p.bpm=127);navTo('projects');$('newLocal').click()`);
  await wait(`$('arr') && p.bpm===120 && p.tracks.every(t=>!t.notes.length)`);
  await E('localDesk.flush()');
  const current=await E(`(async()=>({id:localDesk.active().id,rows:await localDesk.api('projects'),old:await localDesk.api('projects/${before.id}')}))()`);
  assert.notEqual(current.id,before.id);
  assert.equal(current.rows.length,2);
  assert.equal(current.old.project.bpm,127);
  // Both projects are present on dashboard, and selecting old restores actual data.
  await E("navTo('projects')");
  await wait("document.querySelectorAll('.hm-card[data-id]').length===2");
  await E(`$('projectSort').value='bpm';$('projectSort').dispatchEvent(new Event('change',{bubbles:true}));studio.actions.switchProjectView()`);
  assert.ok(await E("$('shelf').classList.contains('hm-rows')"));
  await E('studio.actions.switchProjectView()');
  assert.deepEqual(await E("[$('shelf').classList.contains('hm-rows'),$('shelf').firstElementChild.contains($('newLocal')),document.querySelector('.hm-card[data-id]').dataset.id]"),
    [false,true,before.id],'the new project is the first card, then the list in the chosen order');
  await E("document.querySelector('.hm-open').click()");
  await wait("tab==='studio' && p.bpm===127");
  assert.equal(await E('p.bpm'),127);
  await E(`commit('restore fixture',()=>p.bpm=JSON.parse(${JSON.stringify(before.x)}).bpm);localDesk.flush()`);
  // Delete only the newly created disposable fixture to preserve original test sequence.
  await E(`navTo('projects');window.confirm=()=>true;localDesk.trash('${current.id}')`);
  await wait(`document.querySelectorAll('.hm-card[data-id]').length===1`);
  // Page reload lands on the home screen and does not create/open another draft.
  await E('window.previousDocument=true');
  await reload(send,wait);
  await wait(`$('newLocal') && !$('play') && !documentStore.active && document.querySelector('.hm-open')`);
  assert.ok(await E(`!document.querySelector('.homeReturn') && p.tracks.every(t=>!t.notes.length) && !document.querySelector('.transport')`));
  assert.equal(await E(`localDesk.api('projects').then(rows=>rows.length)`),1);
  for(const [w,h] of [[320,640],[390,844],[1440,950]]){
    await send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false});
    assert.ok(await E(`$('main').scrollWidth<=$('main').clientWidth+1&&$('newLocal').getBoundingClientRect().right<=innerWidth`),'home viewport '+w);
  }
  await E(`document.querySelector('.hm-open').click()`);
  await wait(`$('arr') && documentStore.active`);
  assert.equal(await E('localDesk.active().id'),before.id);
  // The home screen has no hidden transport keyboard trigger.
  await E(`navTo('projects');window.homeCursor=cursor`);
  for(const type of ['keyDown','keyUp'])await send('Input.dispatchKeyEvent',{type,key:' ',code:'Space',windowsVirtualKeyCode:32});
  assert.ok(await E('!playing && cursor===homeCursor'));
  await E(`document.querySelector('.homeReturn').click()`);
  console.log('PASS project home, no auto-open/auto-save, new blank separation, pending autosave on switch, resume, saved selection, 320/390/1440 layouts');
}
