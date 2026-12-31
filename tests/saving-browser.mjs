import { testPage, testFile } from './studio-fixture.mjs';
// Real Chrome tabs that share one IndexedDB (offline page) or one account (server).
// Usage: node tests/saving-browser.mjs
import { CHROME_PATH as chromeExe } from './chrome.mjs';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { studio } from '../server/main.ts';

const dir = mkdtempSync(resolve('tests/chrome-'));
const app = studio({standalone:testPage(), file: resolve(dir, 'saving.sqlite') });
app.listen(0, '127.0.0.1');
await once(app, 'listening');
const origin = `http://127.0.0.1:${app.address().port}/`;
const offline = pathToFileURL(testFile(dir)).href;
const chrome = spawn(chromeExe, ['--headless=new', '--remote-debugging-pipe', '--no-first-run', '--disable-sync',
  '--disable-background-networking', '--disable-component-update', '--disable-extensions', '--no-proxy-server',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--mute-audio',
  '--user-data-dir=' + resolve(dir, 'profile'), 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
const pending = new Map(), errors = [];
let seq = 0, stream = '';
chrome.stdio[4].setEncoding('utf8').on('data', chunk => {
  stream += chunk;
  const parts = stream.split('\0');
  stream = parts.pop();
  for (const part of parts) {
    const m = JSON.parse(part);
    if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description);
  }
});
const send = (method, params = {}, sessionId) => new Promise((ok, no) => {
  const id = ++seq, timer = setTimeout(() => no(Error('timeout ' + method)), 20000);
  pending.set(id, m => { clearTimeout(timer); m.error ? no(Error(m.error.message)) : ok(m.result); });
  chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
});
async function tab(url, ready, browserContextId) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const call = (method, params) => send(method, params, sessionId);
  async function E(expression) {
    const r = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }
  async function wait(condition, ms = 9000) {
    for (const end = Date.now() + ms; Date.now() < end;) {
      if (await E(`Boolean(${condition})`).catch(() => false)) return;
      await new Promise(done => setTimeout(done, 40));
    }
    throw Error(`timeout ${condition}\n` + await E('document.body.innerText.slice(0,400)'));
  }
  const close = () => send('Target.closeTarget', { targetId });
  await call('Runtime.enable');
  // Without the limit Chrome reports every body in full, and megabytes of audio keep this process busy for seconds.
  await call('Network.enable', { maxPostDataSize: 1024 });
  await call('Page.navigate', { url });
  await wait(ready);
  return { E, wait, call, close };
}

// --- Offline page ---
const home = "document.readyState==='complete' && typeof tab!=='undefined' && tab==='projects' && $('newLocal')";
const settled = 'Promise.all([...offlineWrites])';
const rows = t => t.E("request(store('music').getAll()).then(a=>a.map(({id,x,history,removed})=>({id,name:x.name,bpm:x.bpm,notes:x.tracks[3].notes.length,removed:!!removed,ids:[...new Set([x.id,...history.map(h=>h.x.id)])]})))");
const open = (t, id) => t.E(`openProject(projects.findIndex(o=>o.id===${JSON.stringify(id)}));p.id`);
const edit = (t, change) => t.E(`commit('test',()=>{${change}},true)`);
const note = 'p.tracks[3].notes.push({n:60,s:p.tracks[3].notes.length,d:1,v:.8})';

async function twoOfflineTabs() {
  const a = await tab(offline, home);
  const id = await a.E(`(async()=>{switchTo(blankProject(8));p.name='Song';save();await ${settled};return p.id})()`);
  const b = await tab(offline, home);
  await open(b, id);
  await edit(a, note);
  await a.E(settled);
  // Three quick edits in the stale tab must become one copy with all of them.
  await b.E(`commit('t',()=>{p.bpm=91},true);commit('t',()=>{p.bpm=92},true);commit('t',()=>{p.bpm=93},true)`);
  await b.E(settled);
  let all = await rows(b);
  const original = all.find(r => r.id === id), copy = all.find(r => r.id !== id);
  assert.equal(original.notes, 1, 'the edit of the first tab survives');
  assert.equal(original.bpm, 120);
  assert.equal(all.length, 2, 'both versions are stored');
  assert.deepEqual([copy.bpm, copy.notes, copy.name], [93, 0, 'Song · копія']);
  assert.deepEqual(copy.ids, [copy.id], 'undo snapshots belong to the copy');
  assert.deepEqual(await b.E("[p.id,documentStore.active,$('save').textContent]"), [copy.id, true, 'Збережено']);
  console.log('PASS offline tabs: a stale edit is kept as a copy, the stored project is not overwritten');

  const text = () => b.E("$('saveNotice')?.innerText");
  assert.match(await text(), /змінено в іншій вкладці/);
  assert.match(await text(), /Обидві версії збережено/);
  assert.ok((await text()).includes('«Song»') && (await text()).includes('«Song · копія»'));
  assert.equal(await b.E("$('saveNotice').getAttribute('role')"), 'alert');
  assert.ok(await b.E("document.querySelector('.projectTitle').textContent.includes('Song · копія')"));
  await b.E('toggleLanguage()');
  assert.match(await text(), /changed in another tab/);
  assert.match(await text(), /Both versions are saved/);
  await b.E('toggleLanguage()');
  await b.E("$('saveNotice').querySelector('button').click()");
  assert.ok(await b.E("!$('saveNotice')"));
  console.log('PASS conflict message in Ukrainian and English, stays until closed');

  // Both tabs go on without another conflict, also after undo and redo.
  await b.E(`recall();recall(undefined,true);${settled}`);
  await edit(b, 'p.bpm=99');
  await edit(a, note);
  await Promise.all([a.E(settled), b.E(settled)]);
  all = await rows(a);
  assert.equal(all.length, 2);
  assert.equal(all.find(r => r.id === id).notes, 2);
  assert.equal(all.find(r => r.id === copy.id).bpm, 99);
  assert.ok(await a.E("!$('saveNotice')") && await b.E("!$('saveNotice')"));
  console.log('PASS both tabs continue on their own projects, undo keeps the new identity');

  // A tab without unsaved work takes the newer version when the user returns to it.
  await open(b, id);
  await b.wait("p.tracks[3].notes.length===2");
  await edit(a, note);
  await a.E(settled);
  await b.E("window.dispatchEvent(new Event('focus'))");
  await b.wait("p.tracks[3].notes.length===3");
  await edit(b, 'p.bpm=88');
  await b.E(settled);
  all = await rows(b);
  assert.deepEqual([all.length, all.find(r => r.id === id).bpm, all.find(r => r.id === id).notes], [2, 88, 3]);
  console.log('PASS an idle tab picks up the newer version on focus');

  // Undo in tab A after B saved: also a conflict, never an overwrite.
  await a.E(`recall();${settled}`);
  all = await rows(a);
  assert.deepEqual([all.length, all.find(r => r.id === id).bpm], [3, 88]);
  await a.close();
  await b.close();
}

async function staleList() {
  const a = await tab(offline, home), b = await tab(offline, home);
  const id = await a.E(`(async()=>{switchTo(blankProject(8));p.name='List';save();await ${settled};return p.id})()`);
  const c = await tab(offline, home);
  const act = (t, name, value) => t.E(`(async()=>{window.confirm=()=>true;if(tab!=='projects')navTo('projects');
    await projectAction(${JSON.stringify(id)},'${name}'${value ? `,${JSON.stringify(value)}` : ''})})()`);
  const row = async () => (await rows(a)).find(r => r.id === id);
  await edit(a, note);
  await a.E(settled);
  // The chat stays with the project in the trash and goes away only with the project itself.
  const messages = () => a.E(`JSON.parse(localStorage['us2.chat.${id}']??'null')?.map(m=>m.text)??null`);
  const say = "((chat,m)=>{chat.messages.push(m);producerHistory.save(chat,m)})";
  await a.E(`localStorage['us2.chat.other']='[]';${say}(producerHistory.open(),{id:'m1',role:'user',text:'Wish',at:1})`);
  await act(c, 'rename', 'Renamed');
  assert.deepEqual([(await row()).name, (await row()).notes], ['Renamed', 1], 'rename keeps the newer notes');
  await act(c, 'trash');
  assert.deepEqual([(await row()).removed, (await row()).notes], [true, 1], 'trash keeps the newer notes');
  // Tab A still has the project open. Its edit must not pull the project out of the trash.
  await edit(a, 'p.bpm=77');
  await a.E(settled);
  assert.equal((await row()).removed, true);
  assert.equal((await rows(a)).filter(r => r.bpm === 77).length, 1);
  assert.match(await a.E("$('saveNotice').innerText"), /кошик/);
  // Restored in one tab, purged from the outdated trash list of another.
  const bin = (t, button) => t.E(`(async()=>{window.confirm=()=>true;await showSection('trash');
    document.querySelector('.hm-trashRow[data-id="${id}"] [data-do=${button}]').click()})()`);
  await b.E("location.reload()");
  await b.wait(home + ' && archived.length');
  await bin(c, 'restore');
  await c.wait(`!document.querySelector('.hm-trashRow[data-id="${id}"]')`);
  await bin(b, 'purge');
  await b.wait("$('toast').textContent.includes('Проєкт уже відновлено')");
  assert.equal((await row())?.removed, false, 'a restored project is not purged by a stale list');
  assert.deepEqual(await messages(), ['Wish'], 'a project that was not deleted keeps its chat');
  await act(c, 'trash');
  assert.deepEqual(await messages(), ['Wish']);
  // Tab C has read the chat before. An answer that comes late must not bring it back.
  await c.E(`window.kept=(()=>{const now=p.id;p.id='${id}';try{return producerHistory.open()}finally{p.id=now}})()`);
  assert.equal(await c.E('kept.messages.length'), 1);
  await bin(c, 'purge');
  await c.wait(`!document.querySelector('.hm-trashRow[data-id="${id}"]')`);
  assert.equal(await row(), undefined);
  assert.equal(await messages(), null, 'the chat is deleted together with the project');
  await c.E(`${say}(kept,{id:'m2',role:'producer',text:'Late',at:2})`);
  assert.deepEqual([await messages(), await a.E("localStorage['us2.chat.other']")], [null, '[]']);
  await Promise.all([a.close(), b.close(), c.close()]);
  console.log('PASS rename, trash, restore and purge from a stale project list');
}

async function oldRowsAndStorage() {
  // Rows saved before this version have no stamp.
  const a = await tab(offline, home);
  await a.E(`(async()=>{const x=blankProject(8);x.name='Old';const t=store('music','readwrite');
    t.put({id:x.id,x,history:[],updated:5});await new Promise(ok=>t.transaction.oncomplete=ok);window.oldId=x.id})()`);
  const id = await a.E('oldId');
  const b = await tab(offline, home), c = await tab(offline, home);
  await open(b, id);
  await open(c, id);
  await edit(b, note);
  await b.E(settled);
  await edit(c, 'p.bpm=66');
  await c.E(settled);
  const all = (await rows(a)).filter(r => r.name.startsWith('Old'));
  assert.deepEqual(all.map(r => [r.bpm, r.notes]).sort(), [[120, 1], [66, 0]].sort());
  console.log('PASS projects saved by earlier versions are protected too');

  const storage = (persisted, granted) => a.E(`(async()=>{let asked=0;storageAsked=false; // a new session

    Object.defineProperty(navigator,'storage',{configurable:true,value:{persisted:async()=>${persisted},persist:async()=>{asked++;return ${granted}}}});
    if(tab!=='projects')navTo('projects');
    await checkStorage(true);return [asked,$('storageNote').innerText]})()`);
  let [asked, text] = await storage(false, false);
  assert.equal(asked, 1);
  assert.match(text, /може очистити/);
  await a.E('toggleLanguage()');
  assert.match(await a.E("$('storageNote').innerText"), /may clear/);
  await a.E('toggleLanguage()');
  [asked, text] = await storage(false, true);
  assert.match(text, /постійне/i);
  [asked] = await storage(true, true);
  assert.equal(asked, 0, 'no second request when storage is already persistent');
  await a.E("Object.defineProperty(navigator,'storage',{configurable:true,value:undefined});checkStorage(true)");
  assert.match(await a.E("$('storageNote').innerText"), /може очистити/);
  await Promise.all([a.close(), b.close(), c.close()]);
  console.log('PASS persistent storage request, both answers and an unsupported browser');
}

// --- Server ---
const list = t => t.E("fetch('/api/projects').then(r=>r.json())");
const stored = (t, id) => t.E(`fetch('/api/projects/${id}').then(r=>r.json())`);
const saved = "saveState==='Збережено · локально'";
const signedIn = "typeof localDesk!=='undefined' && localDesk.profile?.() && tab==='projects'";

async function server() {
  const a = await tab(origin, "$('access')");
  await a.E(`fetch('/api/register',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({name:'Tester',email:'tabs@studio.invalid',password:'two-tabs-password'})}).then(()=>{setTimeout(()=>location.reload())})`);
  await a.wait(signedIn);
  await a.E('localDesk.newProject()');
  await a.wait(saved);
  const id = await a.E('localDesk.active().id');
  const b = await tab(origin, signedIn);
  // Without the idle refresh the second tab stays on the old version.
  await b.E(`localDesk.open('${id}')`);
  await a.E(`commit('a',()=>{${note}},true);localDesk.flush()`);
  await b.E("commit('b',()=>{p.bpm=91},true);localDesk.flush()");
  await b.wait(saved + " && $('saveNotice')");
  let all = await list(a);
  assert.equal(all.length, 2);
  const copy = all.find(r => r.id !== id);
  const first = (await stored(a, id)).project, second = (await stored(a, copy.id)).project;
  assert.deepEqual([first.bpm, first.tracks[3].notes.length], [120, 1]);
  assert.deepEqual([second.bpm, second.tracks[3].notes.length], [91, 0]);
  assert.match(second.name, / · копія$/);
  assert.match(await b.E("$('saveNotice').innerText"), /Обидві версії збережено/);
  assert.equal(await b.E('localDesk.active().id'), copy.id);
  await b.E("commit('b',()=>{p.bpm=94},true);localDesk.flush()");
  await a.E(`commit('a',()=>{${note}},true);localDesk.flush()`);
  assert.equal((await list(a)).length, 2);
  assert.equal((await stored(a, copy.id)).project.bpm, 94);
  assert.equal((await stored(a, id)).project.tracks[3].notes.length, 2);
  await b.close();
  console.log('PASS server version conflict: both versions stored, both tabs continue');

  // Connection lost: nothing is sent, then the browser reports it is back. No new edit.
  const network = on => a.call('Network.emulateNetworkConditions', { offline: !on, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await network(false);
  await a.E("commit('off',()=>{p.bpm=101},true);localDesk.flush().catch(()=>{})");
  assert.equal(await a.E('saveState'), 'Не збережено · повторюю спробу');
  assert.equal(await a.E("(language='en',tr(saveState))"), 'Unsaved · retrying');
  await a.E("language='uk'");
  await network(true);
  await a.wait(saved);
  assert.equal((await stored(a, id)).project.bpm, 101);
  console.log('PASS autosave after the connection returns, without a new edit');

  // Server unreachable without an online event: the timer repeats the request.
  await a.E(`window.realFetch=fetch;window.puts=0;window.failures=2;
    window.fetch=(u,o)=>{if(o?.method==='PUT'||o?.method==='POST'&&u==='/api/projects'){puts++;if(failures-->0)return Promise.reject(TypeError('Failed to fetch'))}return realFetch(u,o)};
    commit('off',()=>{p.bpm=102},true)`);
  await a.wait('puts===3 && ' + saved, 15000);
  assert.equal((await stored(a, id)).project.bpm, 102);
  console.log('PASS timed retries while the server is unreachable');

  // The server saved the change but the answer was lost. This is not a conflict.
  const lost = method => a.E(`window.lose=1;window.fetch=async(u,o)=>{const r=await realFetch(u,o);
    if(o?.method==='${method}'&&/^.api.projects(.[0-9a-f-]+)?$/.test(u)&&lose-->0)throw TypeError('Failed to fetch');return r}`);
  await lost('PUT');
  await a.E("commit('lost',()=>{p.bpm=103},true);localDesk.flush().catch(()=>{})");
  await a.E("commit('lost',()=>{p.bpm=104},true)");
  await a.wait(saved);
  assert.equal((await list(a)).length, 2);
  assert.equal((await stored(a, id)).project.bpm, 104);
  assert.ok(await a.E("!$('saveNotice')"));
  await a.E(`window.step=0;window.fetch=async(u,o)=>{if(o?.method!=='PUT')return realFetch(u,o);
    step++;if(step===1){await realFetch(u,o);throw TypeError('Failed to fetch')}if(step===2)throw TypeError('Failed to fetch');return realFetch(u,o)}`);
  for (const bpm of [107, 108, 109]) await a.E(`commit('lost',()=>{p.bpm=${bpm}},true);localDesk.flush().catch(()=>{})`);
  await a.wait(saved);
  assert.equal((await stored(a, id)).project.bpm, 109);
  assert.equal((await list(a)).length, 2, 'several lost requests are still our own');
  await lost('POST');
  await a.E("navTo('projects');localDesk.newProject().catch(()=>{})");
  await a.E("commit('new',()=>{p.bpm=105},true)");
  await a.wait(saved + ' && localDesk.active()');
  all = await list(a);
  assert.equal(all.length, 3, 'a repeated create does not make a second project');
  assert.equal((await stored(a, await a.E('localDesk.active().id'))).project.bpm, 105);
  console.log('PASS lost answers: no false conflict and no duplicate project');
  return a;
}

// Runs after the other tabs are closed: returning to a tab also makes one attempt.
async function permanentError(a) {
  await a.E(`window.puts=0;window.fetch=(u,o)=>{if(o?.method==='PUT'){puts++;
    return Promise.resolve(new Response('{"error":"limit"}',{status:413}))}return realFetch(u,o)};commit('big',()=>{p.bpm=106},true)`);
  await a.wait("saveState==='Не збережено · експортуйте JSON'");
  await new Promise(done => setTimeout(done, 3000));
  assert.equal(await a.E('puts'), 1);
  await a.E("window.fetch=realFetch;localDesk.flush()");
  assert.equal(await a.E('saveState'), 'Збережено · локально');
  await a.close();
  console.log('PASS a permanent error stops the retries and keeps the change');
}

// Hold a real server reply while the editor still shows version 1. In the
// audio case also hold the upload until open() has received version 2.
async function editsDuringOpen() {
  const a = await tab(origin, signedIn);
  const b = await tab(origin, signedIn);
  const results = [];
  try {
    await b.E("window.editorIdle=()=>false");
    for (const audio of [false, true]) {
      await a.E('localDesk.newProject()');
      const id = await a.E('localDesk.active().id');
      await b.E(`localDesk.open('${id}')`);
      await a.E("commit('tempo',()=>{p.bpm=123},true);localDesk.flush()");
      await b.E('localDesk.reloadRows()');
      const before = (await list(a)).map(r => r.id);
      await b.E(`(async()=>{
        const url='/api/projects/${id}', original=fetch;
        let hold=true;
        const reply=new Promise(done=>window.releaseReply=done);
        const upload=new Promise(done=>window.releaseUpload=done);
        window.replyHeld=window.uploadHeld=false;
        window.fetch=async (u,o)=>{
          if(u===url && o?.method==='GET' && hold){
            hold=false;
            const response=await original(u,o);
            window.replyHeld=true;
            await reply;
            return response;
          }
          if(o?.body instanceof Uint8Array){window.uploadHeld=true;await upload}
          return original(u,o);
        };
        window.restoreFetch=()=>{window.fetch=original};
        window.opening=localDesk.open('${id}');
      })()`);
      await b.wait('window.replyHeld');
      if (audio) {
        await b.E(`(async()=>{
          const buffer=new AudioBuffer({length:4410,numberOfChannels:1,sampleRate:44100});
          buffer.getChannelData(0)[7]=.5;
          const asset=await addAsset('during-open.wav',new Uint8Array(audioWav(buffer,16)));
          commit('sound',()=>{p.tracks[6].notes.push({s:0,d:1,n:60,v:1,src:asset.id})},true);
          window.uploading=localDesk.flush();
        })()`);
        await b.wait('window.uploadHeld');
        await b.E('releaseReply();setTimeout(releaseUpload,0);Promise.all([uploading,opening])');
      } else {
        await b.E(`commit('note',()=>{${note}},true);releaseReply();opening`);
      }
      await b.E('restoreFetch();localDesk.flush()');
      const added = (await list(a)).filter(r => !before.includes(r.id));
      const original = (await stored(a,id)).project;
      const copy = added.length === 1 && (await stored(a,added[0].id)).project;
      results.push([original.bpm, original.tracks[3].notes.length, original.assets.length,
        added.length, copy && copy.bpm, copy && copy.tracks[3].notes.length,
        copy && copy.assets.length, await b.E('p.bpm')]);
      if (audio && copy?.assets?.length) {
        const file = await a.E(`localDesk.exportFile('${added[0].id}').then(JSON.parse)`);
        assert.equal(file.tracks[6].notes[0].src, file.assets[0].id);
        assert.ok(file.assets[0].audio.length > 1000);
      }
    }
    assert.deepEqual(results, [[123,0,0,1,120,1,0,123],[123,0,0,1,120,0,1,123]],
      'opening version 2 preserves the original and the edit of version 1 in separate projects');
    console.log('PASS edits during open: pending note and sound upload survive in conflict copies');
  } finally {
    await b.close();
    await a.close();
  }
}

// The first undo needs one upload. A second undo before the first reply
// introduces another part that has also disappeared from the server.
async function successiveUndos() {
  const t = await tab(origin, signedIn);
  try {
    await t.E(`(async()=>{
      await localDesk.newProject();
      for (let i=0; i<2; ++i) {
        const w=new AudioBuffer({length:4410,numberOfChannels:1,sampleRate:44100});
        w.getChannelData(0)[i]=.75;
        const asset=await addAsset('undo-'+i+'.wav',new Uint8Array(audioWav(w,16)));
        commit('add',()=>p.tracks[6].notes.push({s:i*4,n:60,d:4,v:1,src:asset.id}),true);
      }
      await localDesk.flush();
      for (let i=0; i<2; ++i) {
        commit('remove',()=>p.tracks[6].notes.pop(),true);
        await localDesk.flush();
      }
      const original=fetch;
      window.missingCount=0;
      window.resends=0;
      window.fetch=async (u,o)=>{
        if(o?.body instanceof Uint8Array) resends++;
        const response=await original(u,o);
        if(response.status===410 && ++missingCount===1){
          // A second undo supersedes the first snapshot before its 410 arrives.
          recall();
          await new Promise(done=>setTimeout(done,800));
        }
        return response;
      };
      recall();
      await localDesk.flush().catch(()=>{});
    })()`);
    assert.equal(await t.E('missingCount'), 2);
    await t.wait(saved, 12000);
    assert.deepEqual(await t.E('[missingCount,resends]'), [2,2]);
    const project = (await stored(t,await t.E('localDesk.active().id'))).project;
    assert.equal(project.assets.length, 2);
    assert.deepEqual(project.tracks[6].notes.map(n=>n.src).sort(),project.assets.map(a=>a.id).sort());
    console.log('PASS two undos during upload: both missing sounds are saved without another edit');
  } finally { await t.close(); }
}

// The first revision points to a sound that disappears just before the GET.
// Fetch fresh metadata and audio, without briefly reporting revoked access.
async function removedDuringRefresh() {
  const a = await tab(origin, signedIn);
  await a.E('localDesk.newProject()');
  const id = await a.E('localDesk.active().id');
  const b = await tab(origin, signedIn);
  try {
    await b.E(`localDesk.open('${id}')`);
    await b.E(`window.editorIdle=()=>false;
      window.held=false;
      const resume=new Promise(done=>window.finishGet=done), real=fetch;
      window.fetch=async (u,o)=>{
        if(u.startsWith('/api/projects/${id}/audio/')&&!held){held=true;await resume}
        return real(u,o);
      }`);
    await a.E(`(async()=>{
      const w=new AudioBuffer({length:4410,numberOfChannels:1,sampleRate:44100});
      w.getChannelData(0)[11]=.5;
      const asset=await addAsset('gone.wav',new Uint8Array(audioWav(w,16)));
      commit('audio',()=>p.tracks[6].notes.push({s:0,n:60,d:4,v:1,src:asset.id}),true);
      await localDesk.flush();
    })()`);
    await b.E('window.editorIdle=()=>true;window.refreshing=localDesk.checkRevision();void 0');
    await b.wait('window.held');
    await a.E("commit('replace',()=>{p.bpm=107;p.tracks[6].notes=[]},true);localDesk.flush()");
    await b.E('finishGet();refreshing');
    assert.deepEqual(await b.E('[localDesk.active().version,p.bpm,p.tracks[6].notes.length,' + saved + ']'),
      [3,107,0,true], 'one idle refresh recovers when the sound was removed in the other tab');
    console.log('PASS idle refresh recovers when audio disappears between requests');
  } finally { await b.close(); await a.close(); }
}

// Audio is stored beside the project in parts, see server/audio.ts.
async function audioBesideProject() {
  const a = await tab(origin, signedIn);
  await a.E(`window.sent=[];window.gone=0;window.realFetch=fetch;window.fetch=(u,o)=>{
    if(o?.body instanceof Uint8Array){sent.push(u);if(gone-->0)return Promise.reject(TypeError('Failed to fetch'))}
    return realFetch(u,o)}`);
  // 44 s of stereo WAV: 7.4 MiB, so three parts. The connection breaks at one of them.
  await a.E(`(async()=>{await localDesk.newProject();
    const b=new AudioBuffer({length:44*44100,numberOfChannels:2,sampleRate:44100});
    for(let c=0;c<2;c++){const d=b.getChannelData(c);for(let i=0;i<d.length;i++)d[i]=Math.sin(i*(c+1)/50)*.4}
    window.wav=new Uint8Array(audioWav(b,16));window.sound=await addAsset('take.wav',wav);
    const f=window.fetch;window.fetch=(u,o)=>{if(o?.body instanceof Uint8Array&&sent.length===1)gone=1;return f(u,o)};
    commit('audio',()=>{const t=track(6,'Take','audio');t.notes=[{s:0,d:32,n:60,v:1,src:sound.id,sync:false,shift:0}];p.tracks.push(t)},true);
    await localDesk.flush().catch(()=>{});})()`);
  assert.equal(await a.E('saveState'), 'Не збережено · повторюю спробу');
  await a.wait(saved);
  assert.equal(await a.E('sent.length'), 4, 'only the part that did not arrive is sent again');
  const id = await a.E('localDesk.active().id'), n = await a.E('p.tracks.length-1');
  const parts = async t => (await stored(t, id)).project.assets.map(x => [x.parts?.length, 'audio' in x]);
  assert.deepEqual(await parts(a), [[3, false]]);
  assert.ok((await list(a)).find(r => r.id === id).bytes > 7 * 1048576);
  await a.E("commit('x',()=>{p.bpm=97},true);localDesk.flush()");
  assert.equal(await a.E('sent.length'), 4, 'an edit without new audio sends no audio');
  console.log('PASS server audio: sent in parts, continues after a lost connection, not sent again on edits');

  const b = await tab(origin, signedIn);
  await b.E(`localDesk.open('${id}')`);
  const same = t => t.E(`(async()=>{const a=bank[p.tracks[${n}].notes[0].src],u=bytes(a.audio);
    const h=new Uint8Array(await crypto.subtle.digest('SHA-256',u));return [u.length,'parts' in a,(await decode(a.id)).duration,h.join()]})()`);
  const wav = await a.E("(async()=>[wav.length,false,44,new Uint8Array(await crypto.subtle.digest('SHA-256',wav)).join()])()");
  assert.deepEqual(await same(b), wav);
  const file = await b.E(`(async()=>{const x=JSON.parse(await localDesk.exportFile('${id}'));const y=await fromJSON(x);
    return [x.assets.length,x.assets[0].parts===undefined,bytes(bank[y.tracks[${n}].notes[0].src].audio).length]})()`);
  assert.deepEqual(file, [1, true, wav[0]]);
  console.log('PASS server audio: another tab gets the same bytes, the JSON file contains the audio');

  // The server forgets audio that left the project. Undo has to bring it back.
  // Only the sound that is missing there is sent, not the other one.
  await b.E(`(async()=>{const w=new AudioBuffer({length:4410,numberOfChannels:1,sampleRate:44100});
    window.click=await addAsset('click.wav',new Uint8Array(audioWav(w,16)));
    commit('click',()=>{const t=track(7,'Click','audio');t.notes=[{s:0,d:4,n:60,v:1,src:click.id,sync:false,shift:0}];p.tracks.push(t)},true);
    await localDesk.flush()})()`);
  assert.deepEqual(await parts(b), [[3, false], [1, false]]);
  await b.E("commit('cut',()=>{p.tracks.at(-1).notes=[]},true);localDesk.flush()");
  assert.deepEqual(await parts(b), [[3, false]]);
  await b.E(`window.sent=[];window.realFetch=fetch;window.fetch=(u,o)=>{if(o?.body instanceof Uint8Array)sent.push(o.body.length);return realFetch(u,o)};
    recall();localDesk.flush()`);
  await b.wait(saved);
  assert.deepEqual(await parts(b), [[3, false], [1, false]]);
  assert.ok(await b.E('sent.length===1&&sent[0]===bytes(click.audio).length'));
  console.log('PASS server audio: undo after a save sends the audio again');

  // A project from before: audio inside the JSON. It opens, stays as it is, and moves on an edit.
  const old = await b.E(`(async()=>{const x=blankProject(8);x.name='Old audio';const t=track(6,'Take','audio');
    t.notes=[{s:0,d:4,n:60,v:1,src:'uoldtake1',sync:false,shift:0}];x.tracks.push(t);
    const w=new AudioBuffer({length:4410,numberOfChannels:1,sampleRate:44100});
    x.assets=[{id:'uoldtake1',cat:'Власні',name:'old.wav',n:60,bpm:0,audio:b64(new Uint8Array(audioWav(w,16)))}];
    window.oldAudio=x.assets[0].audio;
    return (await localDesk.api('projects','POST',{project:x})).id})()`);
  await b.E(`localDesk.reloadRows().then(()=>localDesk.open('${old}'))`);
  assert.ok(await b.E('bank.uoldtake1.audio===oldAudio'));
  let row = await stored(b, old);
  assert.deepEqual([row.version, row.project.assets[0].audio.length > 0], [1, true]);
  await b.E("commit('x',()=>{p.bpm=93},true);localDesk.flush()");
  row = await stored(b, old);
  assert.deepEqual([row.project.bpm, row.project.assets[0].parts.length, 'audio' in row.project.assets[0]], [93, 1, false]);
  assert.ok(await b.E('bank.uoldtake1.audio===oldAudio'));
  console.log('PASS old server project: opens unchanged, its audio moves out of the JSON on the next edit');

  // Another account edits the shared project at the same time as its owner. The copy after the
  // conflict belongs to that account, so the audio has to move there too.
  const { browserContextId } = await send('Target.createBrowserContext');
  const c = await tab(origin, "$('access')", browserContextId);
  await c.E(`fetch('/api/register',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({name:'Editor',email:'editor@studio.invalid',password:'two-tabs-password'})}).then(()=>{setTimeout(()=>location.reload())})`);
  await c.wait(signedIn);
  await b.E(`localDesk.api('library/invite','POST',{id:'${old}',email:'editor@studio.invalid'})`);
  await c.E(`localDesk.reloadRows().then(()=>localDesk.open('${old}'))`);
  const heard = t => t.E("(async()=>bytes(bank.uoldtake1.audio).length+' '+(await decode('uoldtake1')).duration)()");
  assert.equal(await heard(c), '17684 0.1');
  await b.E("commit('x',()=>{p.bpm=94},true);localDesk.flush()");
  await c.E("commit('y',()=>{p.bpm=141},true);localDesk.flush()");
  await c.wait(saved + " && $('saveNotice')");
  const mine = await c.E('localDesk.active().id');
  assert.notEqual(mine, old);
  const own = (await stored(c, mine)).project;
  assert.deepEqual([own.bpm, own.assets.map(x => [x.id, x.parts.length])], [141, [['uoldtake1', 1]]]);
  assert.deepEqual((await stored(b, old)).project.bpm, 94);
  // The owner removes the shared project for good. The copy still has its sound.
  await b.E(`window.confirm=()=>true;localDesk.reloadRows().then(()=>localDesk.trash('${old}')).then(()=>localDesk.api('library/purge','POST',{id:'${old}'}))`);
  const d = await tab(origin, signedIn, browserContextId);
  await d.E(`localDesk.open('${mine}')`);
  assert.equal(await heard(d), '17684 0.1');
  await Promise.all([a.close(), b.close(), c.close(), d.close()]);
  console.log('PASS shared project: the copy after a conflict keeps its audio in the account of the editor');
}

try {
  const [, a] = await Promise.all([twoOfflineTabs().then(staleList).then(oldRowsAndStorage), server()]);
  await permanentError(a);
  await audioBesideProject();
  await editsDuringOpen();
  await removedDuringRefresh();
  await successiveUndos();
  assert.deepEqual(errors, []);
} finally {
  const closed = once(chrome, 'exit');
  chrome.kill();
  await closed;
  app.close(); app.closeAllConnections();
  await once(app, 'close');
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch {}
}
