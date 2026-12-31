import { testPage, testFile } from './studio-fixture.mjs';
import { CHROME_PATH as chromeExe } from './chrome.mjs';
import { spawn } from 'node:child_process';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import { studio } from '../server/main.ts';
import { openai,freeEngine } from '../server/provider.ts';
import {fixture,model,owner,plan,blueprint} from './ai-fixture.mjs';
import {checkAuth,checkEditor,checkOffline,checkDesk,checkHostedDesk} from './studio08.mjs';
import {checkCreation} from './creation-workflow.mjs';
import {checkCoProducerTools,checkCoProducerGPT} from './coproducer-ui.mjs';
import {checkTimeline} from './timeline-browser.mjs';
import {checkDialogs,checkHostedTrash} from './dialogs-browser.mjs';
import {checkAccountDialogs,checkOfflineDialogs} from './account-dialogs.mjs';
import {checkStartPage,checkPeople} from './home-browser.mjs';
import {checkEditorPanes} from './editor-panes.mjs';
import {checkMastering} from './mastering-browser.mjs';
import {checkAudioTools} from './audio-tools.mjs';
import {checkFreeEngineUI,checkFreeGuestUI,checkFreePartUI,partOptions} from './free-engine-ui.mjs';
import {checkOnlineHosted,checkOnlineOffline} from './online-browser.mjs';

const dir = mkdtempSync(resolve('tests/chrome-'));
const file = resolve(dir,'browser.sqlite');
let requests = [];
const app = studio({standalone:testPage(),file,env:{STUDIO_AI_OWNER_EMAIL:owner},provider:async input=>{
  requests.push(input.model);
  return JSON.stringify(plan);
}});
app.listen(0,'127.0.0.1');
await once(app,'listening');
const origin = `http://127.0.0.1:${app.address().port}`;
const testOrigins = new Set([origin]);
const chrome = spawn(chromeExe,[
  '--headless=new','--remote-debugging-pipe','--no-first-run','--disable-sync',
  '--disable-background-networking','--disable-component-update','--disable-default-apps',
  '--disable-extensions','--disable-breakpad','--disable-crash-reporter','--no-proxy-server',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--mute-audio',
  '--autoplay-policy=no-user-gesture-required','--user-data-dir='+resolve(dir,'profile'),'about:blank'
],{stdio:['ignore','ignore','pipe','pipe','pipe'],env:{...process.env,TMP:dir,TEMP:dir}});
const pending = new Map(), errors = [];
let seq = 0, stream = '', sessionId;
chrome.stdio[4].setEncoding('utf8').on('data',chunk=>{
  stream += chunk;
  const parts = stream.split('\0');
  stream = parts.pop();
  for (const part of parts) {
    const m = JSON.parse(part);
    if (m.id) pending.get(m.id)?.(m);
    if (m.method === 'Page.javascriptDialogOpening') {
      const message = 'Unexpected browser dialog: '+m.params.type;
      errors.push(message);
      console.error(message);
    }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description);
    if (m.method === 'Network.requestWillBeSent' && /^https?:/.test(m.params.request.url) &&
      !testOrigins.has(new URL(m.params.request.url).origin)) errors.push('external request');
  }
});
chrome.on('exit',code=>{if(code)console.error('Chrome exited',code)});
chrome.stderr.on('data',data=>{if(process.env.STUDIO_TEST_TRACE)process.stderr.write(data);});
function send(method,params={}) {
  const id = ++seq;
  return new Promise((ok,no)=>{
    const timeout = setTimeout(()=>{
      pending.delete(id);
      const expression = params.expression ?? '';
      const detail = /password/i.test(expression) ? '[login]' : expression.slice(0,300);
      no(Error('timeout '+method+' #'+id+' '+detail));
    },45000);
    pending.set(id,m=>{
      clearTimeout(timeout);
      pending.delete(id);
      m.error ? no(Error(m.error.message)) : ok(m.result);
    });
    chrome.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');
  });
}
async function E(expression) {
  const r = await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true,userGesture:true});
  if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
async function wait(condition) {
  const end = Date.now()+12000;
  while (Date.now()<end) {
    if (errors.length) throw Error(errors.join('\n'));
    try {
      if (await E(`Boolean(${condition})`)) return;
    } catch (error) {
      // The execution context can disappear during navigation. A stalled CDP call is fatal.
      if (error.message.startsWith('timeout ')) throw error;
    }
    await new Promise(ok=>setTimeout(ok,60));
  }
  throw Error('timeout '+condition+' open='+await E('document.querySelector(".hm-open b")?.textContent')+' body='+await E('document.body.innerText.slice(0,350)'));
}
async function checkHelp() {
  const initial = await E('language');
  await E(`window.helpSubscriptions=0;window.originalSubscribe=studio.subscribe;
    studio.subscribe=fn=>{
      const remove=originalSubscribe(fn);helpSubscriptions++;
      return ()=>{helpSubscriptions--;remove()};
    };`);
  try {
    for (const lang of ['uk','en']) {
      if (await E('language')!==lang) await E('toggleLanguage()');
      for (let i=0;i<2;i++) {
        await E("refreshProject()");
        await wait("helpSubscriptions>=0");
        await E("helpSubscriptionsBaseline=helpSubscriptions;document.querySelector('.helpBtn').click()");
        await wait("document.querySelectorAll('studio-help-dialog .ac-keys kbd').length===11");
        assert.ok(await E(`$('modal').open && $('modal').querySelector('h2').textContent===tr('Робота у студії')
          && $('modal').querySelector('.ac-help').innerText.includes(language==='en'?'Toggle clip mute':'Вимкнути або увімкнути кліп')
          && $('modal').querySelector('.ac-help > small').innerText.includes(hosted?'SQLite':tr('Автономно · сховище браузера'))`));
        await E("$('modal').querySelector('button').click()");
        assert.ok(await E("!$('modal').open"));
        await wait("helpSubscriptions===helpSubscriptionsBaseline && !document.querySelector('studio-help-dialog')");
      }
    }
  } finally {
    await E("studio.subscribe=originalSubscribe;delete window.originalSubscribe;delete window.helpSubscriptions");
    if (await E('language')!==initial) await E('toggleLanguage()');
  }
  console.log('PASS React guide in both languages, reopen and unsubscribe');
}
async function size(width,height) {
  await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
}
try {
  const {targetId} = await send('Target.createTarget',{url:'about:blank'});
  sessionId = (await send('Target.attachToTarget',{targetId,flatten:true})).sessionId;
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Network.enable');
  await size(1440,950);
  for (const [result,message] of [
    ['failed','Не вдалося завершити вхід через Google'],
    ['collision','Увійдіть попереднім способом або виберіть інший обліковий запис']
  ]) {
    await send('Page.navigate',{url:origin+'/#auth-'+result});
    await wait(`document.querySelector('#authError[role="alert"]')?.offsetHeight > 0 &&
      document.body.innerText.includes(${JSON.stringify(message)}) && !location.hash`);
    await send('Page.navigate',{url:'about:blank'});
    await wait(`location.href === 'about:blank'`);
  }
  await send('Page.navigate',{url:origin+'/'});
  await wait(`document.querySelector('#mode')`);
  await wait(`$('googleHint').textContent.includes('OAuth')`);
  assert.ok(await E(`$('google').disabled && $('google').offsetWidth>0 && !$('apple') && !$('appleHint')`));
  await checkStartPage(E,size);
  await checkAuth(E,send,wait,size);
  const password = randomBytes(20).toString('hex');
  const login = `$('access').elements.email.value='a@studio.invalid';
    $('access').elements.password.value='${password}';$('access').requestSubmit()`;
  await E(`$('mode').click();$('access').elements.name.value='Tester';${login}`);
  await wait(`document.querySelector('#newLocal')`);
  await checkHelp();
  await send('Page.navigate',{url:'about:blank'});
  await wait(`location.href === 'about:blank'`);
  await send('Page.navigate',{url:origin+'/#auth-ok'});
  await wait(`document.querySelector('#newLocal') && !location.hash`);
  await E(`$('newLocal').click();localDesk.flush()`);
  await checkEditor(E,send,wait);
  await checkHostedDesk(E,wait);
  await checkAccountDialogs(E,wait);
  await checkOnlineHosted(E,wait,size);
  await checkCreation(E,wait);
  await checkCoProducerTools(E,wait);
  assert.ok(await E(`Array.from($('mixModel').options).slice(2).every(o=>o.disabled)`));
  assert.ok(await E(`!$('mixModel').querySelector('option[value^="gpt-"]')`));
  assert.equal(await E(`document.querySelectorAll('.trackPick').length`),7);
  await E(`commit('Test',()=>p.bpm=117);recall();recall(0,true);localDesk.flush()`);
  assert.equal(await E('p.bpm'),117);
  await E(`(async()=>{
    const buf=new AudioBuffer({length:4410,sampleRate:44100,numberOfChannels:1});
    buf.getChannelData(0)[20]=.25;
    const file=new File([audioWav(buf)],'impulse.wav');
    await importFiles({files:[file]});
    await localDesk.flush();
  })()`);
  assert.equal(await E(`JSON.parse(projectFile(p)).assets.length`),1);
  await E(`localDesk.analyze()`);
  assert.match(await E(`$('modal').innerText`),/1 з 8/);
  await E(`$('modal').close();navTo('projects')`);
  assert.equal(await E(`document.querySelectorAll('.hm-card[data-id]').length`),1);
  await E(`document.querySelector('.hm-more').click();document.querySelector('.hm-menu:popover-open [data-do=rename]').click();
    $('listedName').value='Impulse session';$('listedName').form.requestSubmit()`);
  await wait(`document.querySelector('.hm-open b').textContent==='Impulse session'`);
  await size(390,844);
  assert.ok(await E(`!$('modal').open && $('main').scrollWidth<=$('main').clientWidth+1`));
  await size(1440,950);
  await E(`$('account').click()`);
  await wait(`$('logout')`);
  await E(`$('logout').click()`);
  await wait(`document.querySelector('#access')`);
  await E(login);
  await wait(`document.querySelector('.hm-open')`);
  await E(`document.querySelector('.hm-open').click()`);
  await wait(`document.querySelector('#arr')`);
  assert.deepEqual(await E(`[p.name,p.bpm,p.tracks.length,JSON.parse(projectFile(p)).assets.length]`),['Impulse session',117,8,1]);
  assert.ok(await E(`decode(p.tracks.at(-1).notes[0].src).then(b=>b.duration>.09)`));
  assert.equal(await E(`(async()=>{
    const original=download, before=copy(p.sections), previousNotes=p.tracks[3].notes;
    try {
      p.sections=[{id:'v',start:0,bars:1}];
      p.tracks[3].notes=[{n:64,s:0,d:1,v:.5}];
      exportsPanel();
      const panel=document.querySelector('studio-export-dialog'), later=()=>new Promise(ok=>setTimeout(ok,60));
      if(!panel || $('wavBits').value!=='24' || $('exportName').value!==p.name)return 'dialog fields';
      const downloads=[];
      download=(name,data)=>downloads.push({name,data});
      const save=async kind=>{panel.querySelector('[value='+kind+']').click();await later();$('exportFile').click();await later()};
      await save('midi');
      await save('json');
      if(downloads[0].name!==p.name+'.mid'||!readMidi(downloads[0].data).out.some(t=>t.notes.some(n=>n.n===64))||
         downloads[1].name!==p.name+'.json'||downloads[1].data!==projectFile(p))return 'MIDI and JSON files';
      p.tracks[3].notes=previousNotes;
      const files=[], names=[], steps=[], step=(text,done,total)=>steps.push([done,total]);
      download=(name,data)=>{names.push(name);files.push(data)};
      const sounding=p.tracks.flatMap((t,i)=>t.notes.length?[i]:[]), all=[...sounding,...sounding];
      const mix=await exportFiles({kind:'wav',tracks:null,bits:16,name:'Mix'},step);
      if(!(mix.peak<0&&mix.lufs<0&&mix.duration>1&&mix.clip===0))return 'mix measurement '+JSON.stringify(mix);
      await exportFiles({kind:'wav',tracks:all.slice(0,2),bits:16,name:'Song'},step);
      const archive=fflate.unzipSync(files[1]);
      if(names.join()!=='Mix.wav,Song-Stems.zip'||steps.at(-1).join()!=='2,2')return 'stems';
      if(await exportFiles({kind:'wav',tracks:null,bits:16,name:'Late'},step,()=>false)!==null||names.length!==2)return 'a closed dialog';
      for(const depth of [24,32]){
        await exportFiles({kind:'wav',tracks:null,bits:depth,name:''},step);
        const wav=files.at(-1),v=new DataView(wav);
        if(names.at(-1)!==p.name+'.wav'||v.getUint16(34,true)!==depth||v.getUint16(20,true)!==(depth===32?3:1))return 'WAV format';
        const decoded=await context().decodeAudioData(wav.slice(0));
        if(!decoded.getChannelData(0).some(v=>Math.abs(v)>0.001))return 'WAV sound';
      }
      return new DataView(files[0]).getUint32(0)===0x52494646 &&
        new Int16Array(files[0],44).some(v=>v!==0) &&
        Object.keys(archive).some(n=>n.endsWith('.wav')&&archive[n].length>44) &&
        !!archive['Credits.txt'];
    } finally {download=original;p.tracks[3].notes=previousNotes;p.sections=before;$('modal').close()}
  })()`),true,'export dialog');
  await E(`$('masterBtn').click()`);
  assert.ok(await E(`document.querySelectorAll('.channel').length>=8`));
  await E(`$('play').click()`);
  await wait("playing && cursor>0 && $('play').getAttribute('aria-pressed')==='true'");
  await E("$('play').click()");
  assert.ok(await E("!playing && cursor>0 && $('play').getAttribute('aria-pressed')==='false'"));
  await E(`$('transportStop').click(); $('rewind').click();document.querySelectorAll('.armTrack')[1].click();focusTrack(3,1);
    window.silentBus=context().createMediaStreamDestination();
    window.silence=context().createConstantSource();
    silence.offset.value=0;silence.connect(silentBus);silence.start();
    navigator.mediaDevices.getUserMedia=async()=>silentBus.stream;
    $('recordTake').click()`);
  await wait(`rec.state==='recording' && cursor>21`);
  assert.ok(await E("$('recordTake').classList.contains('on')"));
  await E("$('transportStop').click()");
  await wait(`p.tracks.some(t=>t.takes.length===1)`);
  assert.equal(await E('p.tracks[7].takes.length'),1);
  await E(`silence.stop();localDesk.flush()`);
  assert.equal(await E(`projectData(p).assets.length`),2);
  await E(`stop();navTo('projects');window.confirm=()=>true;document.querySelector('.hm-card [data-do=trash]').click()`);
  await wait(`!document.querySelector('.hm-card[data-id]')`);
  await checkHostedTrash(E,wait);
  await E(`(async()=>{await importFiles({files:[new File([${JSON.stringify(readFileSync('tests/More.json','utf8'))}],'compat.json')]});focusTrack(2,0);await localDesk.flush()})()`);
  assert.deepEqual(await E(`[bars(p),p.tracks.length,projectData(p).assets.length]`),[56,10,8]);
  await E(`pane='fx';editor();fxPreset(1);localDesk.flush()`);
  assert.ok(await E(`current().rack.length>1`));
  
  console.log('PASS Chrome disabled providers, password signup/login, save/rename, undo/redo, WAV import/reopen/render, stem ZIP, silent MediaRecorder, report, mixer, transport, delete, demo, FX');
  await checkPeople(E,send,wait,size);
  await send('Network.setCookie',{url:origin+'/api',path:'/api',httpOnly:true,name:'us05',value:fixture(file).slice(5)});
  await send('Page.navigate',{url:origin+'/'});
  await wait(`$('newLocal') && localDesk.profile().email==='${owner}'`);
  await E(`$('newLocal').click();localDesk.flush()`);
  const initial = await E('JSON.stringify(p.tracks)');
  await E(`$('mixModel').value='${model}';$('mixModel').dispatchEvent(new Event('change'))`);
  await E(`$('mixPrompt').value='<img onerror=alert(1)>'; $('mixPrompt').dispatchEvent(new Event('input')); $('mixSend').click()`);
  assert.equal(requests.length,0);
  const submit = `$('mixConsent').click();$('mixSend').click()`;
  await E(submit);
  await wait(`$('mixReject') && !$('mixReject').disabled`);
  assert.ok(await E(`$('mixPrompt').value.startsWith('<img') && !document.querySelector('.mixDesk img')`));
  await E(`$('mixReject').click()`);
  assert.equal(await E('JSON.stringify(p.tracks)'),initial);
  await E(submit);
  await wait(`$('mixApprove') && !$('mixApprove').disabled`);
  await E(`$('mixApprove').click()`);
  await wait(`p.tracks[0].vol===.37 && p.tracks[1].pan===-.21 && p.tracks[2].mute`);
  await E(`recall(); localDesk.flush()`);
  assert.equal(await E('JSON.stringify(p.tracks)'),initial);
  await E(`recall(0,true);localDesk.flush()`);
  assert.equal(await E('p.tracks[0].vol'),.37);
  assert.deepEqual(requests,[model,model]);
  console.log('PASS Chrome CoProducer selector, consent, escaped prompt, reject, approve, undo/redo');
  const qfile=resolve(dir,'qwen.sqlite');
  const qapp=studio({standalone:testPage(),file:qfile,env:{STUDIO_AI_OWNER_EMAIL:owner},provider:Object.assign(
    async input=>JSON.stringify(input.original?blueprint:plan),{installed:async()=>['qwen3:1.7b']})});
  qapp.listen(0,'127.0.0.1');
  await once(qapp,'listening');
  try {
    const url=`http://127.0.0.1:${qapp.address().port}`;
    testOrigins.add(url);
    await send('Network.setCookie',{url:url+'/api',path:'/api',httpOnly:true,name:'us05',value:fixture(qfile).slice(5)});
    await send('Page.navigate',{url:url+'/'});
    await wait(`location.origin==='${url}' && $('newLocal')`);
    await E(`$('newLocal').click();localDesk.flush()`);
    const beforePlan=await E(`JSON.stringify(p)`), oldRow=await E("localDesk.active()"), oldData=await E("localDesk.api('projects/'+localDesk.active().id)");
    assert.deepEqual(await E(`Array.from($('mixModel').options).slice(2).filter(o=>!o.disabled).map(o=>o.value)`),['qwen3:1.7b']);
    await E(`$('mixModel').value='qwen3:1.7b';$('mixModel').dispatchEvent(new Event('change'));
      $('mixTask').value='original';$('mixTask').dispatchEvent(new Event('change'));
      $('mixPrompt').value='ambient 80 BPM D minor 24 bars';$('mixPrompt').dispatchEvent(new Event('input'));
      ${submit}`);
    await wait(`$('mixApprove') && !$('mixApprove').disabled`);
    assert.ok(await E(`!$('mixBefore') && $('mixApprove').textContent.includes('новий')`));
    assert.ok(await E(`document.querySelector('.mixDesk .bubble').textContent.includes('D мінор') &&
      document.querySelector('.mixDesk .bubble').textContent.includes('Низька · Атмосфера')`));
    assert.ok(await E(`$('mixConsent').checked=true;$('language').click();
      !$('mixConsent').checked && $('mixPrompt').value==='ambient 80 BPM D minor 24 bars' &&
      document.querySelector('.mixDesk .bubble').textContent.includes('High · Bass')`));
    await E(`$('language').click()`);
    assert.equal(await E(`localDesk.api('projects').then(rows=>rows.length)`),1);
    // Keep producer setup, approval and persistence real; skip note generation.
    await E(`compose=x=>{
      window.originalArgs=[x.style,x.bpm,x.key,x.mode,bars(x)];
      x.name='Silent fixture';
    };$('mixApprove').click()`);
    await wait(`document.querySelector('.mixDesk')?.textContent.includes('Silent fixture')`);
    assert.deepEqual(await E('originalArgs'),[14,80,2,'minor',24]);
    assert.equal(await E(`localDesk.api('projects').then(rows=>rows.length)`),2);
    assert.equal(await E('p.name'),'Silent fixture');
    assert.equal(await E("p.id===localDesk.active().id"),true);
    assert.notEqual(await E("p.id"),oldRow.id);
    assert.deepEqual(await E("localDesk.api('projects/"+oldRow.id+"')"),oldData);
    await E("commit('Fixture edit',()=>p.bpm=82);localDesk.flush()");
    assert.equal(await E("localDesk.api('projects').then(rows=>rows.length)"),2);
    console.log('PASS Chrome installed Qwen selector, blueprint preview, auto-open and no duplicate on edit, old intact');
  } finally { qapp.close(); qapp.closeAllConnections(); await once(qapp,'close'); }
  const gfile=resolve(dir,'gpt.sqlite');
  const env={STUDIO_AI_OWNER_EMAIL:owner,STUDIO_AI_PROVIDER:'openai',STUDIO_OPENAI_PAID:'1',
    STUDIO_OPENAI_API_KEY:'fake-only',STUDIO_OPENAI_MODELS:'gpt-6.2-sol',
    STUDIO_OPENAI_ACCESS:'verified-google',STUDIO_OPENAI_GLOBAL_DAILY_LIMIT:'4'};
  let sent=0;
  const gapp=studio({standalone:testPage(),file:gfile,env,daily:20,provider:openai(env,async(_url,options)=>{
    sent++;
    const body=JSON.parse(options.body);
    assert.ok(!options.body.includes('Secret'),'a quoted name stays in the browser');
    const named=JSON.parse(body.input).prompt.includes('"quoted"') ? [{op:'rename',track:'project',name:'quoted'}] : [];
    const result=body.text.format.name==='studio_actions' ? {actions:[{op:'tempo',value:128},...named],skipped:['time_signature']} : plan;
    return Response.json({model:'gpt-6.2-sol',status:'completed',output:[{
      type:'message',role:'assistant',status:'completed',content:[{type:'output_text',text:JSON.stringify(result)}]}]});
  })});
  gapp.listen(0,'127.0.0.1');
  await once(gapp,'listening');
  try {
    const url=`http://127.0.0.1:${gapp.address().port}`;
    testOrigins.add(url);
    await send('Network.setCookie',{url:url+'/api',path:'/api',httpOnly:true,name:'us05',value:fixture(gfile,'guest@studio.invalid').slice(5)});
    await send('Page.navigate',{url:url+'/'});
    await wait(`location.origin==='${url}' && $('newLocal')`);
    await E(`$('newLocal').click();localDesk.flush()`);
    assert.equal(await E('localDesk.profile().quota.daily'),8);
    assert.equal(await E('localDesk.profile().ai.access'),'verified-google');
    assert.equal(await E('localDesk.profile().ai.sharedRemaining'),4);
    assert.ok(await E(`document.querySelector('.mixSelect').textContent.includes('4 / 4')`));
    assert.deepEqual(await E(`Array.from($('mixModel').options).slice(2).filter(o=>!o.disabled).map(o=>o.value)`),['gpt-6.2-sol']);
    await E(`coProducer.select('gpt-6.2-sol',true)`);
    assert.ok(await E(`$('mixConsent').parentElement.textContent.includes('без даних проєкту')`));
    await E(`coProducer.select('gpt-6.2-sol');$('mixPrompt').value='lower first channel';$('mixSend').click()`);
    assert.ok(await E(`$('mixConsent').required && !$('mixConsent').checked && $('mixConsent').parentElement.textContent.includes('платний запит')`));
    assert.equal(sent,0);
    await E(submit);
    await wait(`$('mixApprove') && !$('mixApprove').disabled`);
    assert.equal(sent,1);
    assert.ok(await E(`!$('mixConsent').checked`));
    console.log('PASS Chrome GPT allow-list, paid consent, mock preview and quota cap');
    await checkCoProducerGPT(E,wait);
    assert.equal(sent,2);
    assert.equal(await E('localDesk.profile().ai.sharedRemaining'),2);
    assert.equal(await E('localDesk.profile().quota.remaining'),6);
    console.log('PASS verified non-owner Google account GPT models, personal quota and shared cap UI');
  } finally { gapp.close(); gapp.closeAllConnections(); await once(gapp,'close'); }
  const ffile=resolve(dir,'free.sqlite');
  const fenv={STUDIO_AI_PROVIDER:'free',STUDIO_FREE_ACCESS:'verified-google',STUDIO_FREE_GLOBAL_DAILY_LIMIT:'10',
    STUDIO_AI_PORT:'11555',STUDIO_OPENROUTER_API_KEY:'synthetic-only',STUDIO_AI_OWNER_EMAIL:owner};
  let freeCalls=0;
  const fapp=studio({standalone:testPage(),file:ffile,env:fenv,provider:freeEngine(fenv,async(url,o)=>{
    freeCalls++;
    assert.equal(url,'https://openrouter.ai/api/v1/chat/completions');
    const req=JSON.parse(o.body), kind=req.response_format.json_schema.name;
    assert.equal(req.model,'openrouter/free');assert.equal(req.provider.allow_fallbacks,false);
    const result=kind==='studio_blueprint'?blueprint:kind==='studio_actions'?{actions:[{op:'tempo',value:128}],skipped:['time_signature']}:kind==='studio_parts'?partOptions:plan;
    assert.ok(kind!=='studio_parts'||!/PRIVATE/.test(o.body));
    return Response.json({model:'openrouter/free',usage:{cost:0},choices:[{finish_reason:'stop',message:{role:'assistant',content:JSON.stringify(result)}}]});
  })});
  fapp.listen(0,'127.0.0.1');await once(fapp,'listening');
  try{
    const url='http://127.0.0.1:'+fapp.address().port;testOrigins.add(url);
    await send('Network.setCookie',{url:url+'/api',path:'/api',httpOnly:true,name:'us05',value:fixture(ffile).slice(5)});
    await send('Page.navigate',{url:url+'/'});
    await wait("location.origin==='"+url+"' && $('newLocal')");
    await E("$('newLocal').click();localDesk.flush()");
    await checkFreeEngineUI(E,wait);
    assert.equal(freeCalls,3);
    await checkFreePartUI(E,wait);
    assert.equal(freeCalls,4);
    await E("window.previousPage=true");
    await send('Network.setCookie',{url:url+'/api',path:'/api',httpOnly:true,name:'us05',value:fixture(ffile,'freeguest@studio.invalid').slice(5)});
    await send('Page.reload');
    await wait("!window.previousPage && $('newLocal')");
    await E("$('newLocal').click();localDesk.flush()");
    await checkFreeGuestUI(E,wait);
    assert.equal(freeCalls,4);
  }finally{fapp.close(); fapp.closeAllConnections();await once(fapp,'close');}
  await send('Page.navigate',{url:pathToFileURL(testFile(dir)).href});
  await wait(`location.protocol==='file:' && $('newLocal') && !$('play')`);
  await E(`$('newLocal').click()`);
  await wait(`$('play')`);
  await checkDesk(E,send,wait,size);
  await checkHelp();
  for (const [w,h] of [[320,640],[390,844],[740,768],[1051,780],[1280,720],[1440,950]]) {
    await size(w,h);
    const off = await E(`refreshProject(); Array.from(document.querySelectorAll('header,.transport,#app,.workspace,.desk,.readout,.transportCore,.editorTop')).filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>[el.className,el.scrollWidth-el.clientWidth])`);
    assert.deepEqual(off,[],`overflow ${w}: ${JSON.stringify(off)}`);
  }
  assert.ok(await E(`readMidi(midi(p)).out.length>0 && $('roll')!==null`));
  await E(`document.querySelector('.editorTop>.square:last-child').click()`);
  assert.ok(await E(`panelState==='bottom'&&$('arr').clientHeight===0`));
  const [x,y,index,step] = await E(`(()=>{
    const note=document.querySelector('.mnote'), b=note.getBoundingClientRect();
    return [b.x+b.width/2-3,b.y+b.height/2,+note.dataset.index,$('field').clientWidth/(rollB-rollA)]
  })()`);
  const before = await E(`current().notes[${index}]`);
  await send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',buttons:1,clickCount:1});
  for(let i=1;i<=6;i++)
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:x+step*i/3,y:y-3*i,button:'left',buttons:1});
  await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:x+2*step,y:y-18,button:'left',clickCount:1});
  const moved = await E(`current().notes[${index}]`);
  assert.equal(moved.s,before.s+2);
  assert.equal(moved.n,before.n+1);
  await E(`recall();coProducer.select('');ask('Бас не дерев’яний')`);
  assert.ok(await E(`!!proposal && !config.on`));
  const idx = await E('p.tracks.findIndex(t=>!t.lock)+1');
  await E(`coProducer.select('rules'); $('mixPrompt').value='${idx} gain 43; ${idx} pan -15'; $('mixSend').click()`);
  await wait(`$('mixApprove')`);
  await E(`$('mixApprove').click()`);
  assert.equal(await E(`p.tracks[${idx-1}].vol`),.43);
  // Exercise a slow offline Undo even on a fast disk. Only delay this one real write.
  await E(`(async()=>{
    await Promise.all([...offlineWrites]);
    const write = projectRows.write;
    projectRows.write = async row => {
      projectRows.write = write;
      await new Promise(resolve=>setTimeout(resolve,350));
      return write(row);
    };
  })()`);
  await E(`recall(); $('mixPrompt').value='${idx} gain 38'; $('mixSend').click()`);
  await wait(`$('mixApprove')`);
  await E(`p.tracks[${idx-1}].lock=true; $('mixApprove').click()`);
  assert.ok(await E(`!$('mixApprove') && document.querySelector('.mixDesk').textContent.includes('змінився')`));
  await checkOffline(E,send,wait,size);
  await checkOnlineOffline(E);
  await checkAudioTools(E,send,wait,size);
  await checkMastering(E);
  await E("coProducer.setTask(true);window.oldOffline=p.id;window.oldCompose=compose;compose=x=>{x.name='Offline silent create fixture'};window.oldCount=projects.length;$('mixPrompt').value='ambient 80 BPM D minor 24 bars';$('mixPrompt').dispatchEvent(new Event('input'));$('mixSend').click()");
  await wait("$('mixApprove')&&!$('mixApprove').disabled");
  await E("$('mixApprove').click()");
  await wait("p.name==='Offline silent create fixture'&&p.id!==oldOffline&&document.querySelector('.postCreate')");
  assert.ok(await E("tab==='studio'&&projects.length===oldCount+1&&projects.some(o=>o.id===oldOffline)&&projects.some(o=>o.id===p.id)"));
  await E("compose=oldCompose");
  console.log('PASS offline approved project auto-open, previous retained, one new row');
  await checkEditorPanes(E,wait);
  await checkTimeline(E,send,wait,size);
  await checkDialogs(E,send,wait);
  await checkOfflineDialogs(E);
  assert.deepEqual(errors,[]);
  console.log('PASS offline startup, MIDI round trip, piano roll drag, panel expansion, rules, six responsive layouts');
} finally {
  const closed = once(chrome,'exit');
  if (chrome.exitCode===null) {
    chrome.stdio[3].write(JSON.stringify({id:++seq,method:'Browser.close'})+'\0');
    const kill = setTimeout(()=>chrome.kill(),3000);
    await closed;
    clearTimeout(kill);
  }
  app.close(); app.closeAllConnections();
  await once(app,'close');
  rmSync(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200});
}
