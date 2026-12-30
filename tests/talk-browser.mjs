import { testPage } from './studio-fixture.mjs';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { talkPlaceExists, validTalk } from '../server/talk-protocol.ts';
import { E, check as report, send, withStudio } from './sound-page.mjs';

// The conversation with a model: the last requests go along with the next one, the chosen place, "start over",
// the next step as a button. The page of a signed-in user with a fake server, there is no network.
// STUDIO_TEST_SHOTS=folder saves pictures.
const model = 'groq/openai/gpt-oss-20b', plain = 'groq/openai/gpt-oss-120b', qwen = 'qwen3:4b-instruct';
const shots = process.env.STUDIO_TEST_SHOTS;

// The whole difference in one line of the log.
const check = (name, fn) => report(name, () => fn().catch(e => { throw Error(e.message.replace(/\s*\n\s*/g, ' ')); }));
async function wait(condition) {
  for (const end = Date.now() + 15000; Date.now() < end;) {
    if (await E(`Boolean(${condition})`).catch(() => false)) return;
    await new Promise(ok => setTimeout(ok, 40));
  }
  throw Error('timeout ' + condition + ' · ' + await E("problems.join('; ')+' '+($('studio-status')??$('partStatus')??$('producerStatus'))?.textContent"));
}
const is = async (expression, expected, message) => assert.deepEqual(await E(expression), expected, message ?? expression);
const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
async function shot(name, element) {
  if (!shots) return;
  if (element) await E(`${element}.scrollIntoView({block:'center'})`);
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(resolve(shots, name), Buffer.from(data, 'base64'));
}

// Every answer of the server comes from here. An approval must name exactly the conversation that was sent.
const server = `
  window.calls=[];window.saved=[];window.reply={};window.version=1;window.kept={};
  window.quota={daily:8,remaining:8,reset:Date.now()+36e5,cost:1};
  window.gain=(track,value,skipped=[])=>({actions:[{op:'mix',track,field:'gain',value}],skipped});
  window.usual=()=>({actions:gain(2,65),mix:{edits:[{index:2,action:'gain',value:50}]},
    parts:{options:['simple','groovy','busy'].map((feel,i)=>({feel,notes:[[0,[60,62,64][i],4,90],[8,[64,60,62][i],4,80]]}))}});
  window.engine=(id,provider,tasks)=>({id,provider,label:id,tasks,free:true,external:provider!=='ollama',consent:provider==='ollama'?true:'external-free-v1'});
  window.ai={provider:'free',reason:'',engines:[],models:['${model}','${plain}','${qwen}'],
    modelInfo:[engine('${model}','groq',['mix','blueprint','actions','parts']),engine('${plain}','groq',['blueprint','actions']),engine('${qwen}','ollama',['mix','parts'])]};
  window.fetch=async(url,options={})=>{
    const path=String(url).replace(/^.*\\/api\\//,''),body=options.body?JSON.parse(options.body):null;
    const json=(value,status=200)=>new Response(JSON.stringify(value),{status});
    if(path==='me')return json({id:7,name:'Tester',email:'t@studio.invalid',capacity:1e8,quota,ai});
    if(path==='projects'&&!body)return json([]);
    if(path.startsWith('projects')){
      const {project}=body;saved.push(options.body);
      return json({id:'00000000-0000-4000-8000-000000000001',name:project.name,bpm:project.bpm,bars:bars(project),tracks:project.tracks.length,version:path==='projects'?version:++version,bytes:10,updated:Date.now()});
    }
    if(path==='library/revision')return json({version});
    if(path==='auth/providers')return json({});
    calls.push([path,body,JSON.parse(JSON.stringify({tracks:p.tracks.map(t=>({lock:!!t.lock})),sections:p.sections}))]);
    if(reply[path])return reply[path](body,json);
    if(['actions','mix','parts'].includes(path)){
      const token='t'+calls.length;quota.remaining--;kept[token]=JSON.stringify(body.context);
      return json({token,plan:next[path],model:body.model});
    }
    if(path.endsWith('/approve'))return kept[body.token]===JSON.stringify(body.context)?json({plan:body.plan}):json({error:'another conversation'},409);
    return json({error:'unexpected '+path},404);
  };`;

// Bars 1–4 intro, 5–12 verse, 13–32 chorus. Drums and bass play from bar 5, track 5 is locked.
const helpers = `
  window.problems=[];
  addEventListener('error',e=>problems.push((e.error?.stack??e.message).split('\\n').slice(0,5).join(' ')));addEventListener('unhandledrejection',e=>problems.push(String(e.reason)));
  window.fixture=()=>{const x=blankProject(32);
    x.sections=[{id:'i',start:0,bars:4,title:'<b>Intro'},{id:'v',start:4,bars:8},{id:'h',start:12,bars:20}];
    x.tracks[1].name='<i>Bass "1"';x.tracks[1].vol=.8;x.tracks[4].lock=true;
    x.tracks[0].notes=[{n:36,s:64,d:1,v:.8}];
    x.tracks[1].notes=[{n:36,s:64,d:4,v:.8},{n:38,s:80,d:4,v:.8}];return x};
  window.set=(id,value)=>{const e=$(id),type=e instanceof HTMLSelectElement?HTMLSelectElement:e instanceof HTMLTextAreaElement?HTMLTextAreaElement:HTMLInputElement;
    Object.getOwnPropertyDescriptor(type.prototype,'value').set.call(e,String(value));
    if(!(e instanceof HTMLSelectElement))e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))};
  // Forms of the three tasks have other names for the same things.
  window.form={tools:['studio-command','studio-consent','studio-send'],mix:['mixPrompt','mixConsent','mixSend'],parts:['partPrompt','partConsent','partSend']};
  window.here=()=>$('studioForm')?'tools':$('partForm')?'parts':'mix';
  window.text=()=>$(form[here()][0]);window.consent=()=>$(form[here()][1]);
  window.send=()=>$(form[here()][2]).click();
  window.told=()=>($('studio-status')??$('partStatus')??$('producerStatus')).textContent;
  window.terms=()=>consent().parentElement.textContent;
  window.now=()=>JSON.stringify(p);
  window.steps=()=>editHistory.past.length;
  window.turns=()=>[...document.querySelectorAll('#talkTurns li')].map(li=>[li.querySelector('span').textContent,li.querySelector('small').textContent]);
  window.offered=()=>[...document.querySelectorAll('#producerSteps button')].map(b=>b.textContent);
  window.press=text=>{const b=[...$('aside').querySelectorAll('button')].find(b=>b.textContent===tr(text));if(!b)throw Error('no button '+text);b.click()};
  window.idle=()=>!!text()&&!text().disabled&&!producerParts.busy();0`;
const song = async () => {
  await E('window.reply={};window.next=usual();quota.remaining=8;localDesk.refresh()');
  await E("switchTo(fixture());focusTrack(1,4);localDesk.flush()");
};
// A fresh project with one of the three forms and a model.
async function open(task = 'tools', engine = model) {
  await song();
  await go(task, engine);
  await E('calls.length=0;saved.length=0;0');
}
async function go(task, engine = model) {
  await E({
    tools: `coProducer.select('');coProducer.showStudio();coProducer.chooseStudioEngine('${engine}')`,
    mix: `coProducer.select('${engine}',false)`,
    parts: `coProducer.select('');coProducer.showParts();producerParts.edit('role','chords');producerParts.chooseEngine('${engine}')`,
  }[task]);
  await wait(`here()==='${task}'&&!!consent()&&idle()`);
}
async function ask(wish) {
  await E(`set(text().id,${JSON.stringify(wish)});consent().click();send()`);
  await wait("idle()&&($('studio-approve')||$('mixApprove')||$('partOptions'))");
}
async function accept() {
  await E("window.old=steps();($('studio-approve')??$('mixApprove')??$('partOptions').querySelector('.partOption .primary')).click()");
  await wait('idle()&&steps()===old+1');
}
const last = async path => { const list = await E('calls'); return list.filter(c => c[0] === path).at(-1)[1]; };
const said = (asked, result) => ({ asked, result });

async function conversation() {
  await check('the first request is as before: no conversation, the usual consent, nothing extra on the page', async () => {
    await open();
    await is("[$('talkTarget').value,turns(),!!$('talkForget'),consent().required,consent().checked]", ['all', [], false, true, false]);
    const terms = await E('terms()');
    assert.match(terms, /Groq.*Не вводьте особисті дані та посилання\.$/);
    assert.doesNotMatch(terms, /попередні|місце/);
    await ask('зроби бас тихішим');
    const { request, ...body } = await last('actions');
    assert.match(request, /^[0-9a-f-]{36}$/);
    assert.deepEqual(body, { id: '00000000-0000-4000-8000-000000000001', version: await E('localDesk.active().version'), model, consent: 'external-free-v1', prompt: 'зроби бас тихішим' });
    await accept();
    assert.deepEqual(Object.keys(await last('actions/approve')).sort(), ['id', 'plan', 'token', 'version']);
  });

  await check('the second request carries the first one and its result, with a consent that says so', async () => {
    await is('[turns(),text().value,consent().checked]', [[['зроби бас тихішим', 'застосовано']], '', false]);
    assert.match(await E('terms()'), /Groq.*Також надсилаються ваші попередні запити в цій розмові \(1\) і що після них змінилося\..*Не вводьте особисті дані/);
    await is("[$('talkData').open,JSON.parse($('talkData').querySelector('pre').textContent)]",
      [false, { previous: [said('зроби бас тихішим', 'applied: track 2 (bass) gain 80->65')] }], 'what is sent can be read');
    await shot('talk-tools.png', "$('talkTurns')");
    await E('next.actions=gain(2,50)');
    await ask('  ще   трохи ');
    const body = await last('actions'), context = { previous: [said('зроби бас тихішим', 'applied: track 2 (bass) gain 80->65')] };
    assert.deepEqual([body.prompt, body.consent, body.context], ['ще трохи', 'external-free-v1-talk', context]);
    await is('turns()', [['зроби бас тихішим', 'застосовано'], ['ще трохи', 'не застосовано']], 'the open plan is known as not applied');
    await accept();
    assert.deepEqual((await last('actions/approve')).context, context, 'approved together with what was sent');
    await is('[p.tracks[1].vol,turns().map(t=>t[1])]', [.5, ['застосовано', 'застосовано']]);
  });

  await check('undo, redo, a refusal and an impossible wish are known to the next request', async () => {
    await E('recall()');
    await is('turns().map(t=>t[1])', ['застосовано', 'скасовано']);
    await E('recall(0,true)');
    await is('turns().map(t=>t[1])', ['застосовано', 'застосовано']);
    await E('recall(0)');
    await is('turns().map(t=>t[1])', ['скасовано', 'скасовано'], 'several steps back at once');
    await ask('зроби голосніше');
    await E("$('studio-reject').click()");
    await is("[turns().at(-1),told()]", [['зроби голосніше', 'відхилено'], 'Відхилено без змін.']);
    await E("next.actions={actions:[],skipped:['lyrics','lyrics','new_notes']};window.kept0=now()");
    await E("set('studio-command','напиши текст');consent().click();send()");
    await wait("idle()&&turns().length===4");
    await is("[turns().at(-1),now()===kept0]", [['напиши текст', 'не вдалося виконати'], true]);
    await E('next=usual()');
    await ask('ще раз');
    assert.deepEqual((await last('actions')).context.previous.map(t => t.result),
      ['undone: track 2 (bass) gain 80->65', 'undone: track 2 (bass) gain 65->50', 'rejected: track 2 (bass) gain 80->50', 'not possible: lyrics; new_notes']);
    await is('turns().map(t=>t[0])', ['ще трохи', 'зроби голосніше', 'напиши текст', 'ще раз'], 'only the last four');
  });

  await check('the three tasks share one conversation, a name in quotes stays in the browser', async () => {
    await open();
    await E("next.actions={actions:[{op:'rename',track:2,name:'quoted'}],skipped:[]}");
    await ask('назви доріжку 2 «Мій секрет»');
    await accept();
    await is("[p.tracks[1].name,turns()]", ['Мій секрет', [['назви доріжку 2 "quoted"', 'застосовано']]]);
    await go('parts');
    await is("[turns().length,!!$('talkTarget')]", [1, false], 'the part form has its own bars and track');
    assert.match(await E('terms()'), /ноти незаблокованих MIDI-доріжок \(такти .*Також надсилаються ваші попередні запити в цій розмові \(1\)/);
    await ask('теплі');
    const { part, context, consent } = await last('parts'), first = said('назви доріжку 2 "quoted"', 'applied: rename track 2 (bass)');
    assert.deepEqual([part.role, context, consent], ['chords', { previous: [first] }, 'external-free-notes-v1-talk']);
    await accept();
    await is('turns().at(-1)', ['теплі', 'застосовано']);
    await go('mix');
    await ask('вирівняй');
    const mix = await last('mix'), second = said('теплі', `applied: chords part, simple, track ${part.track}, bars ${part.from}-${part.to}`);
    assert.deepEqual([mix.context, mix.consent], [{ previous: [first, second] }, 'external-free-v1-talk']);
    await E("$('mixReject').click()");
    await is('turns().at(-1)', ['вирівняй', 'відхилено']);
    await ask('ще раз');
    await accept();
    assert.deepEqual((await last('mix/approve')).context.previous.map(t => t.result.split(':')[0]), ['applied', 'applied', 'rejected']);
    await is("[JSON.stringify(calls).includes('секрет'),p.tracks[1].vol]", [false, .5]);
  });

  await check('another service gets previous requests only after separate consent for this request', async () => {
    for (const [task, path] of [['mix','mix'], ['tools','actions'], ['parts','parts']]) {
      await open('mix', qwen);
      await ask('мій локальний запит');
      await E("$('mixReject').click()");
      await go(task);
      if (task === 'tools') await E("set('talkTarget','track')");
      await is("[$('talkShare')?.checked,consent().checked,terms().includes('попередні')]", [false,false,false]);
      assert.match(await E("$('talkShare').parentElement.textContent"), /Groq/);
      await is("$('talkData').textContent.includes('мій локальний запит')", false);
      if (task === 'tools') {
        await shot('talk-consent.png', "$('talkShare')");
        await E("$('talkShare').click();toggleLanguage()");
        await is("$('talkShare').checked", false);
        assert.match(await E("$('talkShare').parentElement.textContent"), /For this request.*Groq/);
        await E("toggleLanguage()");
      }
      await ask('нове завдання');
      const body = await last(path);
      assert.deepEqual(body.context, task === 'tools' ? {target:{track:2}} : undefined);
      assert.ok(!JSON.stringify(body).includes('мій локальний запит'));
      await accept();
      assert.deepEqual((await last(path + '/approve')).context, body.context);
      await is("$('talkShare').checked", false);
      await E("next.actions=gain(1,20);next.mix.edits[0].value=20;next.parts.options[0].notes[0][1]=70;set(text().id,'повторити');$('talkShare').click()");
      await is("[$('talkData').textContent.includes('мій локальний запит'),consent().checked]", [true,false]);
      await E("consent().click();send()");
      await wait("idle()&&($('studio-approve')||$('mixApprove')||$('partOptions'))");
      const shared = await last(path);
      assert.deepEqual(shared.context.previous[0], said('мій локальний запит','rejected: track 2 (bass) gain 80->50'));
      assert.match(shared.consent, /-talk$/);
      await is("$('talkShare').checked", false, 'one request only');
      await accept();
      assert.deepEqual((await last(path + '/approve')).context, shared.context);
    }
  });

  await check('rules without a model stay out of the conversation', async () => {
    await open();
    await E("coProducer.chooseStudioEngine('local');set('studio-command','2 gain 40');send()");
    await wait("$('studio-approve')");
    await E("$('studio-approve').click()");
    await wait('idle()&&steps()===1');
    await is("[!!$('talkTarget'),turns()]", [false, []]);
    await E(`coProducer.chooseStudioEngine('${model}')`);
    await is("[$('talkTarget').value,turns(),calls.length]", ['all', [], 0]);
  });
}

async function places() {
  await check('the place follows the selection in the editor and is sent with the request', async () => {
    await open();
    const options = "[...$('talkTarget').options].map(o=>[o.value,o.textContent])";
    await is(options, [['all', 'Уся пісня'], ['track', 'Доріжка 2 · <i>Bass "1"'], ['section', 'Куплет · такти 5–12'], ['bar', 'Такт 5'], ['clip', 'Вибраний кліп · доріжка 2, такти 5–6']]);
    await E('consent().click()');
    await E("set('talkTarget','clip')");
    await is('consent().checked', false, 'another place needs another consent');
    assert.match(await E('terms()'), /Також надсилається вибране місце \(доріжка 2, такти 5–6\)\./);
    await shot('talk-place.png', "$('studio-consent')");
    await ask('тихіше');
    const { context, consent } = await last('actions');
    assert.deepEqual([context, consent], [{ target: { track: 2, from: 5, to: 6 } }, 'external-free-v1-talk']);
    await accept();
    assert.deepEqual((await last('actions/approve')).context, context);
    for (const [place, move, target] of [['track', 'focusTrack(3,6)', { track: 4 }], ['section', 'goBar(20)', { from: 13, to: 32 }], ['bar', 'goBar(1)', { from: 2, to: 2 }],
      ['loop', 'activateRange(3,6)', { from: 3, to: 6 }]]) {
      await E(`${move};set('talkTarget','${place}');next.actions=gain(1,40+calls.length)`);
      await ask('ще');
      assert.deepEqual((await last('actions')).context.target, target, place);
    }
    await E("setCycle('project')");
    await is(`[$('talkTarget').value,${options}.some(o=>o[0]==='loop')]`, ['all', false], 'without the loop the whole song is shown again');
  });

  await check('a locked track cannot be chosen, bars can; a changed place drops the open plan', async () => {
    await open();
    await E('focusTrack(4,4)');
    await is("[...$('talkTarget').options].filter(o=>o.disabled).map(o=>[o.value,/замкнено/.test(o.textContent)])", [['track', true]]);
    await E("focusTrack(1,4);set('talkTarget','track');p.tracks[1].lock=true;refreshProject()");
    await is("[$('talkTarget').value,terms().includes('місце')]", ['all', false]);
    await E('p.tracks[1].lock=false;refreshProject()');
    await ask('тихіше');
    await E("window.before=now();set('talkTarget','section')");
    await is("[!!$('studio-approve'),turns(),now()===before]", [false, [['тихіше', 'не застосовано']], true]);
    await go('mix');
    await is("[...$('talkTarget').options].map(o=>o.value)", ['all', 'track'], 'faders move whole tracks');
    await E("set('talkTarget','track')");
    await ask('тихіше');
    assert.deepEqual((await last('mix')).context.target, { track: 2 });
    await E("set('talkTarget','all')");
    await is("[!!$('mixApprove'),told()]", [false, 'Місце змінено. Підготуйте новий план.']);
  });
}

async function limits() {
  await check('start over: nothing of the past is sent, in every form', async () => {
    for (const task of ['tools', 'mix', 'parts']) {
      await open(task);
      await ask('перше');
      await E("window.before=now()");
      if (task !== 'parts') await E("set('talkTarget','track')");
      await E("$('talkForget').click()");
      await is("[turns(),!!$('talkForget'),$('talkTarget')?.value??'all',told(),document.activeElement===text(),now()===before]",
        [[], false, 'all', 'Почато нову розмову. Попередні запити більше не надсилаються.', true, true], task);
      await ask('друге');
      const body = (await E('calls')).at(-1)[1];
      assert.deepEqual([body.context, body.consent], [undefined, task === 'parts' ? 'external-free-notes-v1' : 'external-free-v1'], task);
    }
  });

  await check('another project, the same project opened again and another user begin without a past', async () => {
    for (const leave of ['switchTo(fixture())', 'switchTo(copy(p))', 'closeProject();switchTo(copy(p))', 'localDesk.profile().id=8;drawProducer()']) {
      await open();
      await ask('перше');
      await is('turns().length', 1);
      await E(leave);
      await is("[turns(),$('talkTarget')?.value??'all']", [[], 'all'], leave);
    }
    await E('localDesk.refresh()');
  });

  await check('nothing of the conversation is saved: not in the project, not in the browser, not in the history', async () => {
    await open();
    await ask('таємне побажання');
    await accept();
    await E("next.actions=gain(2,30)");
    await ask('ще таємніше');
    await accept();
    await E('localDesk.flush()');
    const kept = await E("[saved.join(),JSON.stringify(projectData(p)),JSON.stringify(editHistory.past),JSON.stringify({...localStorage}),JSON.stringify({...sessionStorage})]");
    assert.ok(kept[0].length > 1000);
    for (const text of kept) assert.doesNotMatch(text, /таємн|previous|applied/);
  });

  await check('only what the form shows is sent', async () => {
    await open();
    await ask('перше');
    // The conversation changed without a new look at the form.
    await E("set('studio-command','друге');consent().click();document.querySelector('[name=talk]').value='';window.count=calls.length;send()");
    await wait('idle()');
    await is("[calls.length===count,told(),consent().checked,text().value]", [true, 'Місце або останні запити змінилися. Перевірте згоду й надішліть ще раз.', false, 'друге']);
    await ask('друге');
    assert.equal((await last('actions')).context.previous.length, 1);
  });

  await check('a song with very many tracks sends no past and says why', async () => {
    await open();
    await E("p.tracks.push(...Array.from({length:60},(_,i)=>track(3,'T'+i)));localDesk.schedule();localDesk.flush()");
    await E("next.actions=gain(1,33)");
    await ask('перше');
    await is("[turns(),/не вміщаються разом із цією піснею/.test($('aside').textContent),!!$('talkForget'),/попередні/.test(terms())]", [[], true, true, false]);
    await ask('друге');
    assert.equal((await last('actions')).context, undefined);
    await go('parts');
    await is('turns().length', 2, 'a part has a limit of its own');
  });

  await check('a refused conversation shows the message of the server and changes nothing', async () => {
    const messages = ['Попередні запити не вдалося прочитати. Натисніть «Почати спочатку» й надішліть ще раз.',
      'Вибраної доріжки або тактів уже немає чи доріжку заблоковано. Виберіть інше місце.',
      'Проєкт завеликий, щоб надсилати ще й попередні запити. Натисніть «Почати спочатку» й надішліть ще раз.'];
    const source = readFileSync('server/ai.ts', 'utf8');
    await open();
    await ask('перше');
    for (const message of messages) {
      assert.ok(source.includes(message), message);
      await E(`window.before=now();reply.actions=(b,json)=>json({error:${JSON.stringify(message)}},400);set('studio-command','друге');consent().click();send()`);
      await wait(`idle()&&told()===${JSON.stringify(message)}`);
      await is("[turns().length,now()===before]", [1, true]);
      await E('language="en"');
      assert.ok(!/[а-яіїєґ]/i.test(await E(`tr(${JSON.stringify(message)})`)), message);
      await E('language="uk"');
    }
  });
}

async function nextStep() {
  await check('after a change the next step is a button that prepares and never sends', async () => {
    await open();
    await is('offered()', []);
    await ask('тихіше');
    await is('offered()', [], 'not before the change');
    await accept();
    await is('offered()', ['Додати акорди', 'Збалансувати мікс'], 'drums and bass are there');
    await shot('talk-steps.png', "$('producerSteps')");
    await E("window.count=calls.length;window.before=now();press('Додати акорди')");
    await is("[here(),$('part-role').value,$('part-from').value,$('part-to').value,$('partEngine').value,consent().checked,document.activeElement.id]",
      ['parts', 'chords', '5', '6', model, false, 'partPrompt']);
    assert.match(await E('told()'), /^Підготовлено: Акорди · Такти 5–6\. Перевірте запит/);
    await is('[calls.length===count,now()===before]', [true, true]);
    await ask('теплі');
    await accept();
    await is("[$('partNext').textContent,offered()]", ['Далі: Мелодія · Такти 5–6', ['Збалансувати мікс']], 'the next part has its own button there');
    await E("window.count=calls.length;window.before=now();press('Збалансувати мікс')");
    await is("[here(),$('mixModel').value,text().value,consent().checked,$('talkTarget').value,document.activeElement===text()]",
      ['mix', model, 'Збалансуй гучність і панораму доріжок, щоб усе було чутно.', false, 'all', true]);
    await is('[calls.length===count,now()===before,turns().length]', [true, true, 2]);
    await E("consent().click();send()");
    await wait("$('mixApprove')&&!$('mixApprove').disabled");
    await accept();
    await is('offered()', ['Додати мелодію', 'Виміряти гучність'], 'the balance is done');
    await E("press('Виміряти гучність')");
    await is("[$('studio-op').value,!!$('level-send'),document.activeElement.id]", ['measure', true, 'level-scope']);
    await is('problems', []);
  });

  await check('no steps after an undo, no other model than the one in use, no two buttons for the same part', async () => {
    await open();
    await ask('тихіше');
    await accept();
    await E('recall()');
    await is("[offered(),!!$('producerOutcome')]", [[], false]);
    // This model cannot balance the mix, and no other one takes over.
    await open('tools', plain);
    await ask('тихіше');
    await accept();
    await is('offered()', ['Додати акорди', 'Виміряти гучність']);
    await open('parts');
    await E("$('songStart').click();next.parts.options.forEach((o,i)=>o.notes=[[0,36,1,90],[4+i,38,1,90]])");
    await is("$('part-role').value", 'drums');
    await ask('рідкі удари');
    await accept();
    await is("[!!$('partNext'),offered()]", [true, []], 'the song step by step leads itself');
  });
}

async function looks() {
  const nameless = `[...$('aside').querySelectorAll('button,input:not([type=hidden]),select,textarea,[role=group]')].filter(e=>
    !(e.getAttribute('aria-label')||e.labels?.[0]?.textContent||e.textContent).trim()).map(e=>e.outerHTML)`;
  const english = "$('aside').textContent+[...$('aside').querySelectorAll('[aria-label],[title],[placeholder]')].map(e=>[e.ariaLabel,e.title,e.placeholder].join(' ')).join(' ')";
  await check('a wish is shown as text, both languages, names for a screen reader', async () => {
    for (const task of ['tools', 'mix', 'parts']) {
      await open(task);
      // Track names are project data. Use neutral names before computing the report.
      await E("p.tracks.forEach((t,i)=>t.name='T'+i);refreshProject()");
      await ask('<img src=x onerror=problems.push(1)>');
      await accept();
      if (task !== 'parts') await E("set('talkTarget','track')");
      await is("[turns()[0][0],$('aside').querySelectorAll('.mixDesk img').length,problems]", ['<img src=x onerror=problems.push(1)>', 0, []]);
      await is(nameless, []);
      await E("consent().click();toggleLanguage()");
      await is('[turns()[0][1],consent().checked]', ['applied', false], 'another language needs another look');
      const text = await E(english);
      assert.ok(!/[А-Яа-яІіЇїЄєҐґ]/.test(text), 'English: ' + text.match(/.{0,40}[А-Яа-яІіЇїЄєҐґ].{0,40}/)?.[0]);
      assert.ok(!/undefined|null/.test(text), text.match(/.{0,40}(undefined|null).{0,40}/)?.[0]);
      assert.match(text, /Your earlier requests in this conversation \(1\) and what changed after them are sent too\./);
      if (task !== 'parts') assert.match(text, /The chosen place \(track 2\) is sent too\./);
      await E('toggleLanguage()');
    }
  });

  await check('the phone width', async () => {
    await size(390, 844);
    for (const task of ['tools', 'mix', 'parts']) {
      await open(task);
      for (const wish of ['дуже довге побажання '.repeat(12).trim(), 'безпробілів'.repeat(17)]) { await ask(wish); await accept(); await E('next.actions=gain(1,20);next.mix.edits[0].value=20;next.parts.options[0].notes[0][1]=70'); }
      await E("mobileOpen=true;refreshProject();$('talkData').open=true");
      await is(`[...$('aside').querySelectorAll('*')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&(r.right>innerWidth+1||r.left<-1)}).map(e=>e.className||e.tagName)`, [], task);
      await is("[$('talk').scrollWidth<=$('talk').clientWidth+1,document.documentElement.scrollWidth<=innerWidth]", [true, true], task);
      await shot(`talk-phone-${task}.png`, "$('talkTurns')");
      await E('mobileOpen=false');
    }
    await size(1440, 950);
  });
}

const dir = mkdtempSync(resolve('tests/chrome-'));
try {
  await withStudio(async () => {
    await send('Page.enable');
    await size(1440, 950);
    await check('the offline page has no conversation and offers a step that works there', async () => {
      await E(helpers);
      if (await E('language') !== 'uk') await E('toggleLanguage()');
      await E("switchTo(fixture(),[],false);focusTrack(1,4);coProducer.select('');coProducer.showStudio();set('studio-command','2 gain 40');send()");
      await wait("$('studio-approve')");
      await E("$('studio-approve').click()");
      await wait('steps()===1');
      await is("[!!$('talkTarget'),turns(),offered()]", [false, [], ['Додати акорди', 'Виміряти гучність']]);
      await E("press('Додати акорди')");
      await is("[here(),$('part-role').value,$('partEngine').value,steps()]", ['parts', 'chords', 'rules', 1]);
    });
    const page = resolve(dir, 'hosted.html');
    writeFileSync(page, testPage().replace(/<html/, '<html data-local').replace('<script', `<script>${server}</script><script`));
    await send('Page.navigate', { url: pathToFileURL(page).href });
    await wait("typeof hosted!=='undefined'&&hosted&&$('newLocal')");
    await E(helpers);
    const sent = [];
    for (const group of [conversation, places, limits, nextStep, looks]) {
      await E('window.allCalls??=[];if(!calls.push.kept){const push=calls.push;calls.push=(...a)=>{allCalls.push(...a);return push.apply(calls,a)};calls.push.kept=1}0');
      await group();
      sent.push(...await E('allCalls.splice(0)'));
    }
    await check('the real server would take every conversation that the page sent', async () => {
      const talks = sent.filter(([path, body]) => body.context && !path.endsWith('/approve'));
      for (const [task, { context }, project] of talks) {
        assert.ok(validTalk(context, task), task + ' ' + JSON.stringify(context));
        assert.ok(!context.target || talkPlaceExists(project, context.target), JSON.stringify(context.target));
      }
      assert.ok(talks.length > 20 && ['actions', 'mix', 'parts'].every(task => talks.some(t => t[0] === task)));
      return talks.length + ' requests';
    });
    await check('no errors on the page', () => is('problems', []));
  });
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
