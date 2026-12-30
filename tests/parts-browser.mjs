import { testPage } from './studio-fixture.mjs';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { E, check as report, send, withStudio } from './sound-page.mjs';

// The producer writes a part: three options, listening, one choice, the song step by step.
// First the offline page with the studio rules, then the signed-in page with a fake server.
// STUDIO_TEST_SLOW=4 makes the processor four times slower, STUDIO_TEST_SHOTS=folder saves pictures.
const model = 'groq/openai/gpt-oss-20b', noTask = 'groq/openai/gpt-oss-120b', paid = 'gpt-6.2-sol', qwen = 'qwen3:4b-instruct';
const slow = Number(process.env.STUDIO_TEST_SLOW) || 1, shots = process.env.STUDIO_TEST_SHOTS;

// The whole difference in one line of the log.
const check = (name, fn) => report(name, () => fn().catch(e => { throw Error(e.message.replace(/\s*\n\s*/g, ' ')); }));
async function wait(condition) {
  for (const end = Date.now() + 15000 * slow; Date.now() < end;) {
    if (await E(`Boolean(${condition})`).catch(() => false)) return;
    await new Promise(ok => setTimeout(ok, 40));
  }
  throw Error('timeout ' + condition + ' · ' + await E("problems.join('; ')+' '+($('partStatus')?.textContent??'no panel')"));
}
const is = async (expression, expected, message) => assert.deepEqual(await E(expression), expected, message ?? expression);
const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
async function shot(name) {
  if (!shots) return;
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(resolve(shots, name), Buffer.from(data, 'base64'));
}
async function click(expression) {
  const [x, y] = await E(`(()=>{const e=${expression};e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
  for (const type of ['mousePressed', 'mouseReleased'])
    await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 });
}
async function key(name, code, text) {
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: name, code: name, windowsVirtualKeyCode: code, ...(text && { text }) });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code: name, windowsVirtualKeyCode: code });
}

// Bars 1–4 intro, 5–12 verse, 13–32 a long chorus. Bass and chords are there from bar 5.
const helpers = `
  window.problems=[];
  addEventListener('error',e=>problems.push(e.message));addEventListener('unhandledrejection',e=>problems.push(String(e.reason)));
  window.fixture=()=>{const x=blankProject(32);
    x.sections=[{id:'i',start:0,bars:4,title:'<b>Intro'},{id:'v',start:4,bars:8},{id:'h',start:12,bars:20}];
    x.tracks[2].name='<i>"Keys" &';x.tracks[4].lock=true;
    x.tracks[1].notes=[{n:36,s:64,d:4,v:.8},{n:38,s:80,d:4,v:.8},{n:40,s:200,d:4,v:.8}];
    x.tracks[2].notes=[{n:60,s:64,d:16,v:.6}];return x};
  window.set=(id,value)=>{const e=$(id),type=e instanceof HTMLSelectElement?HTMLSelectElement:e instanceof HTMLTextAreaElement?HTMLTextAreaElement:HTMLInputElement;
    Object.getOwnPropertyDescriptor(type.prototype,'value').set.call(e,String(value));
    if(!(e instanceof HTMLSelectElement))e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))};
  window.panel=()=>$('partForm')?.closest('section');
  window.cards=()=>[...document.querySelectorAll('.partOption')];
  window.press=text=>{const b=[...panel().querySelectorAll('button')].find(b=>b.textContent===tr(text));if(!b)throw Error('no button '+text);b.click()};
  window.fields=()=>[$('part-role').value,$('part-track').value,$('part-from').value,$('part-to').value,producerParts.view().request.mode];
  window.now=()=>JSON.stringify(p);
  window.steps=()=>editHistory.past.length;
  window.listenFake=()=>{window.heard=[];window.realPreview??=previewPart;previewPart=(x,a,b)=>heard.push([JSON.stringify(x),a,b])};
  window.listenReal=()=>{previewPart=realPreview;delete window.realPreview};
  window.ready=()=>!!$('partSend')&&!producerParts.busy();0`;
const open = async (bar = 4, track = 3) => {
  await E(`switchTo(fixture(),[],false);coProducer.select('');coProducer.showParts();focusTrack(${track},${bar});producerParts.edit('role','drums');0`);
  await wait('ready()');
};
const ask = async () => { await E("$('partSend').click()"); await wait('ready()&&cards().length===3'); };

async function offline() {
  await check('the entry opens the form for the current section, without AI and without consent', async () => {
    await E("switchTo(fixture(),[],false);focusTrack(3,4)");
    await click("[...document.querySelectorAll('.creationTabs button')].find(b=>b.textContent===tr('Написати партію'))");
    await wait('ready()');
    await is("[fields(),$('partEngine').value,!!$('partConsent'),$('partSend').disabled]", [['drums', '1', '5', '12', 'add'], 'rules', false, false]);
    await is("[...document.querySelectorAll('.creationTabs [aria-pressed=true]')].map(b=>b.textContent)", ['Написати партію']);
    await is("[...$('partEngine').options].filter(o=>!o.disabled).map(o=>o.value)", ['rules'], 'no model works offline');
    await is("[...panel().querySelectorAll('.partPlaces button')].map(b=>b.textContent)",
      ['<b>Intro 1–4', 'Куплет 5–12', 'Приспів 13–28', 'Приспів 29–32'], 'a long section comes in pieces of 16 bars');
    await E('focusTrack(1,4)');
    await is("[$('part-from').value,$('part-to').value,panel().querySelector('.partPlaces .on').textContent]", ['5', '6', 'Вибраний кліп 5–6'], 'the selected clip comes first');
    await E("focusTrack(3,14)");
    await is('fields()', ['drums', '1', '13', '28', 'add']);
    await E("press('<b>Intro 1–4')");
    await is('fields()', ['drums', '1', '1', '4', 'add']);
  });

  await check('tracks and existing notes: only compatible unlocked tracks, new notes or a rewrite', async () => {
    await open();
    await E("set('part-role','atmosphere')");
    await is("[...$('part-track').options].map(o=>o.value)", ['new', '2', '3', '4'], 'the locked track is not offered');
    await is('fields()', ['atmosphere', 'new', '5', '12', 'add']);
    await E("p.tracks[3].notes=[{n:60,s:40,d:40,v:.5}];p.tracks[1].name='Bass <1>';refreshProject();set('part-role','bass')");
    await is("[...$('part-track').options].map(o=>o.textContent)", ['Нова доріжка', '2 · Bass <1> · переписати, нот: 2', '3 · <i>"Keys" & · переписати, нот: 1'],
      'a held note sounds into the bars, so nothing can be added there');
    await is("[fields(),!!$('partReplaced')]", [['bass', 'new', '5', '12', 'add'], false], 'a track with notes is not chosen by itself');
    await E("set('part-track','2')");
    await is("[fields(),$('partReplaced').textContent]", [['bass', '2', '5', '12', 'replace'], 'Вибраний варіант замінить наявні ноти доріжки в цих тактах: 2']);
    await ask();
    await is("$('partOptions').querySelector('.warn').textContent.endsWith(' 2')", true);
    await E("window.old=now();cards()[0].querySelector('.primary').click()");
    await wait('ready()&&steps()===1');
    await is("[p.tracks[1].notes.filter(n=>n.s>=192),p.tracks[1].notes.some(n=>n.s===64&&n.n===36&&n.v===.8),p.tracks.length]", [[{ n: 40, s: 200, d: 4, v: .8 }], false, 7], 'the rewrite stays inside the bars');
    await E('recall()');
    await is('now()===old', true);
    await E("focusTrack(1,4);press('Куплет 5–12')");
    await is('fields()', ['bass', '2', '5', '12', 'replace'], 'the selected track of this part is rewritten');
  });

  await check('rules make three different options for every part and every length', async () => {
    await open();
    const report = await E(`(async()=>{const out=[];for(const key of range(12))for(const role of partRoles)for(const where of ['new',''])for(const [from,to] of [[1,4],[5,5],[6,8],[13,28]]){p.key=key;p.groove=(key*5)%15;p.mode=key%2?'major':'minor';
      producerParts.edit('role',role);producerParts.setPlace(from,to);producerParts.edit('track',where);await producerParts.request();
      const o=producerParts.view().options,end=16*Math.min(4,to-from+1);
      out.push([role,from,to,[where,p.key,p.mode,p.groove,p.scheme,$('partStatus').textContent].join(),o?.rules,o&&new Set(o.items.map(i=>JSON.stringify(i.notes))).size,o&&new Set(o.items.map(i=>i.name)).size,
        !!o&&o.items.every(i=>i.notes.length&&i.notes.length<=96&&i.notes.every(n=>Number.isInteger(n.s)&&Number.isInteger(n.d)&&n.s>=0&&n.d>0&&n.s+n.d<=end))])}return out})()`);
    for (const [role, from, to, note, ...rest] of report) assert.deepEqual(rest, [true, 3, 3, true], [role, from, to, note].join(' '));
    await is('[steps(),p.tracks.length]', [0, 7], 'nothing changed');
    return report.length + ' requests';
  });

  await check('listening plays a copy with the song, before and after, and changes nothing', async () => {
    await open();
    await ask();
    await is("[$('partOptions').textContent.includes('без ШІ'),document.activeElement.id,cards().map(c=>c.querySelectorAll('svg path').length>0)]", [true, 'partOptions', [true, true, true]]);
    await shot('parts-options.png');
    await E("listenFake();window.old=now();window.shown=producerParts.view().options.items.map(o=>o.notes.length);press('Слухати без партії');cards().forEach(c=>c.querySelector('button').click())");
    await is("heard.map(([x,a,b])=>[a,b])", Array(4).fill([64, 192]));
    await is("[heard[0][0]===old,now()===old,steps()]", [true, true, 0]);
    // The phrase of four bars sounds twice in eight bars, the other tracks play too.
    await is("heard.slice(1).map(([x],i)=>{x=JSON.parse(x);return [x.tracks[0].notes.length===2*shown[i],x.tracks[1].notes.length]})", Array(3).fill([true, 3]));
    await E('listenReal()');
    await click("cards()[1].querySelector('button')");
    await wait('playing&&cursor>=64');
    await is('[now()===old,steps(),cards().length]', [true, 0, 3]);
    await E("cards()[1].querySelectorAll('button')[1].click()");
    await is('[playing,cursor]', [false, 64]);
  });

  await check('choosing changes the project once, undo returns exactly the old state, the next part is offered', async () => {
    await open();
    await ask();
    await E("window.old=now();window.wanted=producerParts.view().options.items[2].notes.length;cards()[2].querySelector('.primary').click()");
    await wait('ready()&&steps()===1');
    await is("[p.tracks[0].notes.length===2*wanted,cards().length,editorSelection.track,bar,$('partNext').textContent,document.activeElement.id]",
      [true, 0, 0, 4, 'Далі: Мелодія · Такти 5–12', 'partNext'], 'bass and chords are there, so the melody is next');
    await is("[$('producerOutcome').textContent.includes('1 · Барабани · Ноти'),$('producerOutcome').textContent.includes('нових: '+2*wanted),$('partStatus').textContent]",
      [true, true, ''], 'the shared report of what was done');
    await shot('parts-next.png');
    await E('recall()');
    await is("[now()===old,steps(),!!$('producerOutcome')]", [true, 0, false], 'the report of an undone part disappears');
    await E('recall(0,true)');
    await E("$('partNext').click()");
    await is("[fields(),cards().length,steps(),$('partStatus').textContent.startsWith('Підготовлено: Мелодія')]", [['lead', '4', '5', '12', 'add'], 0, 1, true], 'prepared, not sent');
  });

  await check('a rule bass follows the kicks that were chosen', async () => {
    await open(0);
    await E("p.tracks[0].notes=[0,6,10].map(s=>({n:36,s,d:1,v:.8}));p.sections[0].title='';refreshProject();set('part-role','bass');press('Вступ 1–4')");
    await ask();
    await is("producerParts.view().options.items.slice(0,2).map(o=>o.notes.filter(n=>n.s<16).map(n=>n.s)).every(s=>s[0]===0)", true);
    await is("[0,6,10].every(k=>producerParts.view().options.items[1].notes.some(n=>n.s===k))", true);
  });

  await check('rejected, changed and stale options are gone and nothing was changed', async () => {
    await open();
    await E('window.old=now()');
    await ask();
    await E("$('partReject').click()");
    await is("[cards().length,now()===old,steps(),$('partStatus').textContent,!!$('partNext')]", [0, true, 0, 'Відхилено без змін.', false]);
    await ask();
    await E("set('part-to','8')");
    await is("[cards().length,$('partStatus').textContent,$('part-to').value]", [0, 'Запит змінено. Підготуйте нові варіанти.', '8']);
    const stale = "[cards().length,/вже не діють/.test($('partStatus').textContent),$('partStatus').getAttribute('role')]";
    for (const change of ["commit('Темп',()=>{p.bpm=91})", "commit('Гучність',()=>{p.tracks[3].vol=.5},true)"]) {
      await open();
      await ask();
      await E(change);
      await is(stale, [0, true, 'alert'], change);
      await is('p.tracks[0].notes.length', 0);
    }
    // Options from a model cost a credit, so a click on another track or bar keeps them and their request.
    for (const move of ['focusTrack(2,4)', 'goBar(6)']) {
      await open();
      await ask();
      await E('window.asked=JSON.stringify(fields())');
      await E(move);
      await is("[cards().length,JSON.stringify(fields())===asked,$('partStatus').textContent]", [3, true, ''], move);
      await E("cards()[0].querySelector('.primary').click()");
      await wait('ready()&&steps()===1');
      await is("p.tracks[0].notes.length>0&&p.tracks[0].notes.every(n=>n.s>=64&&n.s<192)", true, move);
    }
    // A change without a revision is noticed when the option is chosen or played.
    for (const action of ["cards()[0].querySelector('.primary').click()", "cards()[0].querySelector('button').click()"]) {
      await open();
      await ask();
      await E(`listenFake();p.tracks[0].lock=true;${action};listenReal()`);
      await wait('ready()&&!cards().length');
      await is(`[${stale},heard.length,steps(),p.tracks[0].notes.length]`, [[0, true, 'alert'], 0, 0, 0], action);
    }
    await open();
    await ask();
    await E('switchTo(fixture(),[],false)');
    await is("[cards().length,p.tracks[0].notes.length]", [0, 0], 'another project');
  });

  await check('wrong bars give a clear message', async () => {
    await open();
    for (const [from, to] of [[1, 17], [6, 5], [0, 4], [30, 33]]) {
      await E(`producerParts.setPlace(${from},${to});producerParts.request()`);
      await is("[cards().length,$('partStatus').textContent]", [0, 'Виберіть від 1 до 16 тактів у межах проєкту'], from + '–' + to);
    }
    await E("producerParts.setPlace(6,12);set('part-from','')");
    await is("[$('partForm').checkValidity(),problems]", [true, []], 'an empty field returns to the selection');
  });

  await check('the song step by step: order, skipping, separate undo, stop', async () => {
    await open(0);
    await E("window.old=now();$('songStart').click()");
    const chips = i => `[...document.querySelectorAll('#songSteps li')[${i}].querySelectorAll('[role=listitem]')].map(e=>e.className)`;
    await is("[$('songSteps').querySelector('b').textContent,document.querySelectorAll('#songSteps li').length,fields(),cards().length,now()===old]",
      ['Пісня крок за кроком · 3 / 24', 4, ['drums', '1', '1', '4', 'add'], 0, true]);
    await is(chips(0), ['current', 'todo', 'todo', 'todo', 'todo', 'todo']);
    await is(chips(1), ['todo', 'done', 'done', 'todo', 'todo', 'todo'], 'what is in the song is not written again');
    await ask();
    await E("cards()[0].querySelector('.primary').click()");
    await wait('ready()&&steps()===1');
    await is("[$('partNext').textContent,cards().length]", ['Далі: Бас · Такти 1–4', 0]);
    await E("$('partNext').click()");
    await is('fields()', ['bass', '2', '1', '4', 'add']);
    await shot('parts-song.png');
    await ask();
    await E("window.middle=now();cards()[1].querySelector('.primary').click()");
    await wait('ready()&&steps()===2');
    await E("$('partNext').click();$('songSkip').click()");
    await is(chips(0), ['done', 'done', 'skipped', 'current', 'todo', 'todo']);
    await is("document.querySelector('#songSteps [aria-current=step]').textContent", '▸ Мелодія');
    await E('recall()');
    await is("[now()===middle,$('partNext').textContent]", [true, 'Далі: Бас · Такти 1–4'], 'an undone part is a step again');
    await E('recall()');
    await is('now()===old', true);
    await E("$('songStop').click()");
    await is("[!!$('songSteps'),!!$('songStart'),!!$('partNext'),now()===old]", [false, true, false, true]);
    // The last step.
    await E("$('songStart').click();for(let i=0;i<30&&!$('songSkip').disabled;i++)$('songSkip').click()");
    await is("[$('songSkip').disabled,!!$('partNext'),$('partStatus').textContent]", [true, false, 'Кроків більше немає.']);
  });

  await check('a part on a new track, also when the project is full', async () => {
    await open();
    await E("set('part-track','new')");
    await ask();
    await E("window.old=now();cards()[1].querySelector('.primary').click()");
    await wait('ready()&&steps()===1');
    await is("[p.tracks.length,p.tracks.at(-1).name,p.tracks.at(-1).kind,p.tracks.at(-1).inst,p.tracks[0].notes.length]", [8, 'Барабани', 0, 'drum', 0]);
    await E('recall()');
    await is('now()===old', true);
    await E("p.tracks.push(...Array.from({length:73},(_,i)=>({...track(3,'T'+i),lock:true})));refreshProject();set('part-track','new');$('partSend').click()");
    await wait('ready()');
    await is("[cards().length,$('partStatus').getAttribute('role')]", [0, 'alert']);
  });

  await check('both languages, names for a screen reader, the keyboard', async () => {
    await open();
    await E("p.tracks.forEach((t,i)=>t.name='T'+i);p.sections[0].title='Intro';refreshProject();$('songStart').click();set('part-role','lead');press('Intro 1–4')");
    await ask();
    const nameless = `[...panel().querySelectorAll('button,input,select,textarea,[role=img],[role=group]')].filter(e=>
      !(e.getAttribute('aria-label')||e.labels?.[0]?.textContent||e.textContent).trim()).map(e=>e.outerHTML)`;
    await is(nameless, []);
    await is("cards().map(c=>[...c.querySelectorAll('button')].every(b=>b.getAttribute('aria-label').startsWith(b.textContent)))", [true, true, true]);
    await is('panel().textContent.includes("undefined")', false);
    await E('toggleLanguage()');
    await ask();
    const english = await E("panel().textContent+[...panel().querySelectorAll('[aria-label],[title],[placeholder]')].map(e=>[e.ariaLabel,e.title,e.placeholder].join(' ')).join(' ')");
    assert.ok(!/[А-Яа-яІіЇїЄєҐґ]/.test(english.replace(/Trap|·/g, '')), 'English: ' + english.match(/.{0,30}[А-Яа-яІіЇїЄєҐґ].{0,30}/)?.[0]);
    assert.match(english, /Simple.*Listen.*Choose.*Song step by step.*More options/s);
    await E("$('partReject').click();$('songStop').click();toggleLanguage()");
    await ask();
    await E("listenFake();window.old=now();$('partOptions').focus()");
    for (const _ of [1, 2, 3]) await key('Tab', 9);
    await is("document.activeElement===cards()[0].querySelector('button')", true, 'listen without, stop, then the first option');
    await key('Enter', 13, '\r');
    await is('[heard.length,now()===old]', [1, true]);
    for (const _ of [1, 2]) await key('Tab', 9);
    await key('Enter', 13, '\r');
    await wait('ready()&&steps()===1');
    await E('listenReal()');
    await is('document.activeElement.id', 'partNext');
  });

  await check('the phone width', async () => {
    await size(390, 844);
    await open();
    await E('mobileOpen=true;refreshProject()');
    await ask();
    const wide = `[...$('aside').querySelectorAll('*')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&(r.right>innerWidth+1||r.left<-1)}).map(e=>e.className||e.tagName)`;
    await is(wide, []);
    await is("[$('talk').scrollWidth<=$('talk').clientWidth+1,document.documentElement.scrollWidth<=innerWidth]", [true, true]);
    await shot('parts-phone.png');
    await E("$('partReject').click();$('songStart').click();$('partForm').scrollIntoView()");
    await is(wide, []);
    await shot('parts-phone-form.png');
    await E('mobileOpen=false');
    await size(1440, 950);
  });

  await check('the other modes of the producer work after it', async () => {
    await open();
    await ask();
    await E("document.querySelector('.creationTabs button').click()");
    await is("[!!$('create-genre'),!!panel(),document.querySelector('.creationTabs button').ariaPressed]", [true, false, 'true']);
    await E("coProducer.showParts();document.querySelector('.creationTabs button:last-child').click()");
    await is("[!!$('studio-op'),!!panel()]", [true, false]);
    await E("coProducer.showParts();coProducer.setTask(false)");
    await is("[!!$('mixForm'),!!panel(),$('mixModel').value]", [true, false, 'rules']);
    await is('problems', []);
  });
}

// The page of a signed-in user. Every answer of the server comes from here, there is no network.
const server = `
  window.calls=[];window.reply={};window.version=1;
  window.quota={daily:8,remaining:8,reset:Date.now()+36e5,cost:1};
  window.plan={options:['simple','tense','tense'].map((feel,i)=>({feel,notes:[[0,[36,38,42][i],4,90],[8,[42,46,36][i],4,80]]}))};
  window.info=(id,provider,tasks)=>({id,provider,label:id,tasks,free:true,external:provider!=='ollama',consent:provider==='ollama'?true:'external-free-v1'});
  window.ai={provider:'free',reason:'',engines:[],models:['${model}','${noTask}','${qwen}'],
    modelInfo:[info('${model}','groq',['mix','blueprint','actions','parts']),info('${noTask}','groq',['mix','blueprint','actions']),info('${qwen}','ollama',['mix','parts'])]};
  window.fetch=async(url,options={})=>{
    const path=String(url).replace(/^.*\\/api\\//,''),body=options.body?JSON.parse(options.body):null;
    const json=(value,status=200)=>new Response(JSON.stringify(value),{status});
    if(path==='me')return json({id:7,name:'Tester',email:'t@studio.invalid',capacity:1e8,quota,ai});
    if(path==='projects'&&!body)return json([]);
    if(path.startsWith('projects'))return json({id:'00000000-0000-4000-8000-000000000001',name:body.project.name,version:path==='projects'?version:++version,bytes:10,updated:Date.now()});
    if(path==='library/revision')return json({version});
    if(path==='auth/providers')return json({});
    calls.push([path,body]);
    if(reply[path])return reply[path](body,json);
    if(path==='parts'){quota.remaining--;return json({token:'t'+calls.length,plan,model:body.model})}
    if(path==='parts/approve')return json({plan:body.plan});
    return json({error:'unexpected '+path},404);
  };`;

async function hosted(dir) {
  const page = resolve(dir, 'hosted.html');
  writeFileSync(page, testPage().replace(/<html/, '<html data-local').replace('<script', `<script>${server}</script><script`));
  await send('Page.navigate', { url: pathToFileURL(page).href });
  await wait("typeof hosted!=='undefined'&&hosted&&$('newLocal')");
  await E(helpers);
  const start = async (engine = model) => {
    await E(`window.reply={};window.calls=[];quota.remaining=8;localDesk.refresh()`);
    await E("switchTo(fixture());localDesk.flush()");
    await E(`coProducer.select('');coProducer.showParts();focusTrack(3,4);producerParts.edit('role','drums');producerParts.chooseEngine('${engine}')`);
    await wait(`ready()&&$('partEngine').value==='${engine}'`);
    await E('calls.length=0;window.old=now();0');
  };
  const send3 = async () => { await E("$('partConsent').click();$('partSend').click()"); await wait('ready()&&cards().length===3'); };

  await check('no request without consent, and the consent is honest', async () => {
    await start();
    await is("[$('partConsent').required,$('partConsent').checked,$('partSend').disabled]", [true, false, false]);
    await is(`[...$('partEngine').options].filter(o=>!o.disabled).map(o=>o.value).sort()`, [model, qwen, 'rules'].sort(), 'only models that can write parts');
    const text = await E("$('partConsent').parentElement.textContent");
    assert.match(text, /Groq.*ноти незаблокованих MIDI-доріжок \(такти 5–12\).*типи секцій, темп, тональність і ваше побажання.*Без назв, імен, текстів пісень та аудіо/);
    await E("$('partSend').click();producerParts.request(new FormData($('partForm')));producerParts.request()");
    await is('[calls.length,producerParts.busy()]', [0, false]);
    for (const change of ["set('partPrompt','тихо')", "set('part-role','bass')", "set('part-from','6')", "press('Куплет 5–12')", "producerParts.chooseEngine('" + qwen + "')"]) {
      await E("if(!$('partConsent').checked)$('partConsent').click()");
      await E(change);
      await is("$('partConsent').checked", false, 'cleared by ' + change);
    }
    await is('calls.length', 0);
  });

  await check('one request, the exact contract, one approval with the whole plan, one undo', async () => {
    await start();
    await E("set('partPrompt','  рідкі   удари ')");
    await E("$('partConsent').click();$('partSend').click();$('partSend').click()");
    await wait('ready()&&cards().length===3');
    await shot('parts-ai.png');
    await is("calls.map(([path,{request,...body}])=>[path,body,/^[0-9a-f-]{36}$/.test(request)])", [['parts', {
      id: '00000000-0000-4000-8000-000000000001', version: await E('localDesk.active().version'), model, consent: 'external-free-notes-v1', prompt: 'рідкі удари',
      part: { track: 1, role: 'drums', from: 5, to: 12, mode: 'add' } }, true]]);
    await is("[now()===old,steps(),$('partConsent').checked,localDesk.profile().quota.remaining,$('partSend').textContent]", [true, 0, false, 7, 'Ще варіанти · 1 кр.']);
    await is("cards().map(c=>c.getAttribute('aria-label'))", ['1. Простий', '2. Напружений', '3. Напружений'], 'the same feel twice');
    await E("cards()[1].querySelector('.primary').click()");
    await wait('ready()&&steps()===1');
    await is("[calls.length,calls[1][0],JSON.stringify(calls[1][1].plan)===JSON.stringify(plan),calls[1][1].token]", [2, 'parts/approve', true, 't1']);
    await is('p.tracks[0].notes.map(n=>[n.s,n.n,n.d])', [[64, 38, 4], [72, 46, 4], [128, 38, 4], [136, 46, 4]]);
    await E('recall()');
    await is('now()===old', true);
    await is('calls.length', 2, 'the next part is offered, not requested');
  });

  await check('more options ask again only with a new consent', async () => {
    await start();
    await send3();
    await E("$('partSend').click()");
    await is('[calls.length,cards().length]', [1, 3]);
    await E("plan.options[0].notes=[[1,39,2,70]];$('partConsent').click();$('partSend').click()");
    await wait('ready()&&calls.length===2&&cards().length===3');
    await is("[cards()[0].textContent.includes('Нот: 1'),now()===old]", [true, true]);
  });

  await check('a model that writes two good options still gives a choice', async () => {
    await start();
    await E("reply.parts=(b,json)=>json({token:'x',plan:{options:plan.options.slice(1)},model:b.model});$('partConsent').click();$('partSend').click()");
    await wait('ready()&&calls.length===1&&cards().length===2');
    await is('now()===old', true);
  });

  await check('a refusal, a wrong answer and a changed plan change nothing', async () => {
    const bad = [
      ["reply.parts=(b,json)=>json({error:'Помилка <b>'},503)", 'Помилка <b>'],
      ["reply.parts=(b,json)=>json({token:'x',plan:{options:[]},model:b.model})", 'Некоректні варіанти партії'],
      ["reply.parts=(b,json)=>json({token:'x',plan:{options:plan.options.map(o=>({...o,notes:[[0,100,1,90]]}))},model:b.model})", 'Некоректні варіанти партії'],
      ["reply.parts=(b,json)=>json({error:'Сервіс не надав план. Кредит повернено.'},502)", 'Сервіс не надав план. Кредит повернено.'],
      ["reply.parts=(b,json)=>json({token:'x',plan,model:'other'})", 'Неприпустимий план моделі.'],
      ["reply.parts=(b,json)=>{commit('Темп',()=>{p.bpm=77});window.old=now();return json({token:'x',plan,model:b.model})}", 'Проєкт змінився. Ці варіанти вже не діють, підготуйте нові.'],
    ];
    for (const [setup, message] of bad) {
      await start();
      await E(setup + ";window.before=0;$('partConsent').click();$('partSend').click()");
      await wait("ready()&&calls.length===1&&$('partStatus').textContent");
      await is("[cards().length,now()===old,$('partStatus').getAttribute('role')]", [0, true, 'alert'], setup);
      if (message) await is("$('partStatus').textContent", message);
    }
    for (const setup of ["reply['parts/approve']=(b,json)=>json({plan:{options:[...b.plan.options].reverse()}})", "reply['parts/approve']=(b,json)=>json({error:'Токен минув'},409)",
      "reply['parts/approve']=(b,json)=>{p.tracks[3].lock=true;window.old=now();return json({plan:b.plan})}"]) {
      await start();
      await send3();
      await E(setup + ";cards()[0].querySelector('.primary').click()");
      await wait("ready()&&!cards().length&&$('partStatus').textContent");
      await is("[now()===old,steps(),$('partStatus').getAttribute('role')]", [true, 0, 'alert'], setup);
    }
  });

  await check('another user, no credits, a lost engine', async () => {
    await start();
    await send3();
    await E('localDesk.profile().id=8;drawProducer()');
    await is('cards().length', 0);
    await start();
    await E("quota.remaining=0;localDesk.refresh()");
    await is("[$('partSend').disabled,$('partSend').textContent]", [true, 'Кредити вичерпано']);
    await start();
    await E("window.kept=ai.modelInfo[0].tasks;ai.modelInfo[0].tasks=['mix'];localDesk.refresh()");
    await is("[$('partSend').disabled,$('partEngine').value]", [true, model], 'no other engine takes over by itself');
    await E('producerParts.request(new Map([["consent","on"]]));ai.modelInfo[0].tasks=kept;0');
    await is('calls.length', 0);
  });

  await check('the shared model picker: descriptions, a locked model, the last model', async () => {
    await start();
    await E("ai.modelInfo[1].allowed=false;ai.models=ai.models.filter(m=>m!=='${noTask}');localDesk.refresh()".replace('${noTask}', noTask));
    await is(`(()=>{const o=[...$('partEngine').options].find(o=>o.value==='${noTask}');return [o.disabled,o.textContent.includes('🔒')]})()`, [true, true]);
    await is("[panel().querySelectorAll('.modelGuide [data-model]').length>1,panel().querySelector('.modelAbout').textContent.length>10]", [true, true]);
    await is("localStorage.getItem('us.model')", model);
    await send3();
    await is("$('partOptions').textContent.includes('GPT-OSS 20B')", true, 'the name of the model, not its id');
    await E("delete ai.modelInfo[1].allowed;ai.models.push('" + noTask + "');localDesk.refresh()");
  });

  await check('the consent values of the local and the paid model', async () => {
    await start(qwen);
    assert.match(await E("$('partConsent').parentElement.textContent"), /локальний запит/);
    await send3();
    await is('calls[0][1].consent', true);
    await E(`window.kept=ai;ai={provider:'openai',reason:'',models:['${paid}'],modelInfo:[{id:'${paid}',tasks:['parts']}]};localDesk.refresh()`);
    await start(paid);
    assert.match(await E("$('partConsent').parentElement.textContent"), /платний запит до OpenAI.*ноти незаблокованих/);
    await send3();
    await is('calls[0][1].consent', 'openai-paid-v1-notes');
    // The dedicated services do not list tasks. Of the local models only the larger one writes notes.
    await E("delete ai.modelInfo;localDesk.refresh()");
    await is("$('partSend').disabled", false);
    await E(`ai={provider:'ollama',reason:'',models:['qwen3:1.7b','${qwen}']};localDesk.refresh()`);
    await is("[$('partSend').disabled,[...$('partEngine').options].filter(o=>!o.disabled).map(o=>o.value)]", [true, ['rules', qwen]]);
    await E('ai=kept;localDesk.refresh()');
  });

  await check('the song step by step sends nothing by itself', async () => {
    await start();
    await E("$('songStart').click();$('songSkip').click()");
    await is("[calls.length,fields().slice(0,1),$('partConsent').checked]", [0, ['bass'], false]);
    await send3();
    await E("cards()[0].querySelector('.primary').click()");
    await wait('ready()&&steps()===1');
    await E("$('partNext').click()");
    await is("[calls.map(c=>c[0]),fields().slice(0,1),$('partConsent').checked]", [['parts', 'parts/approve'], ['chords'], false]);
    await is('problems', []);
  });
}

const dir = mkdtempSync(resolve('tests/chrome-'));
try {
  await withStudio(async () => {
    await send('Page.enable');
    if (slow > 1) await send('Emulation.setCPUThrottlingRate', { rate: slow });
    await size(1440, 950);
    await E(helpers);
    if (await E('language') !== 'uk') await E('toggleLanguage()');
    await offline();
    await hosted(dir);
  });
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
