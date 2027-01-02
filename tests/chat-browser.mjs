import { testPage } from './studio-fixture.mjs';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { talkPlaceExists, validTalk } from '../server/talk-protocol.ts';
import { chatHelpers, chatSong, fakeServer, models, uuid } from './chat-page.mjs';
import { E, check as report, openHostedPage, send, withStudio } from './sound-page.mjs';

// The chat with the producer. First the offline page with the rules of the studio, then the page of a signed-in user
// with a fake server: consent, one request, cards, conversation, history, queue. There is no network.
// STUDIO_TEST_SHOTS=folder saves pictures. STUDIO_TEST_ONLY=words runs only the checks with these words in the name.
const { groq, plain, qwen } = models, shots = process.env.STUDIO_TEST_SHOTS, only = process.env.STUDIO_TEST_ONLY ?? '';

// The whole difference in one line of the log.
const check = async (name, fn) => name.includes(only) && report(name, () => fn().catch(e => { throw Error(e.message.replace(/\s*\n\s*/g, ' ')); }));
async function wait(condition) {
  for (const end = Date.now() + 20000; Date.now() < end;) {
    if (await E(`Boolean(${condition})`).catch(() => false)) return;
    await new Promise(ok => setTimeout(ok, 40));
  }
  throw Error('timeout ' + condition + ' · ' + await E("[...problems,failed(),reply()].join(' · ')+' '+told().slice(-300)"));
}
const is = async (expression, expected, message) => assert.deepEqual(await E(expression), expected, message ?? expression);
const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
const key = async (name, code, text) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: name, code: name, windowsVirtualKeyCode: code, ...(text && type === 'keyDown' ? { text } : {}) }); };
async function shot(name) {
  if (!shots) return;
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(resolve(shots, name), Buffer.from(data, 'base64'));
}
const say = async (text, until = 'calm()') => { await E(`say(${JSON.stringify(text)})`); await wait(until); };
const click = async (id, until = 'done()') => { await wait(`$('${id}')`); await E(`$('${id}').click()`); await wait(until); };
const wide = `[...$('aside').querySelectorAll('*')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&!e.closest('pre,select,.pc-tip')&&(r.right>innerWidth+1||r.left<-1)}).map(e=>e.className||e.tagName)`;
const nameless = `[...$('aside').querySelectorAll('button,input,select,textarea,[role=group]')].filter(e=>
  !(e.getAttribute('aria-label')||e.labels?.[0]?.textContent||e.textContent).trim()).map(e=>e.outerHTML)`;

async function offline() {
  const open = async (bar = 4, track = 3) => {
    await E(`localStorage.clear();coProducer.selectModel('');switchTo(fixture(),[],false);focusTrack(${track},${bar});producerChat.clear()`);
    await wait("$('chatInput')&&!turns().length");
    await E('window.old=now();0');
  };

  await check('the panel: names as text, icons, swap, close, context and an empty chat with wishes', async () => {
    await open();
    await is("[$('aside').querySelector('h3').textContent,$('aside').querySelectorAll('i>i,b>b').length,$('aside').innerHTML.includes('d=\"undefined\"')]", ['Продюсер', 0, false]);
    await is("[...$('chatPlace').options].map(o=>o.textContent)", ['Уся пісня', '4 · ' + await E('p.tracks[3].name'), 'Куплет · такти 5–12', 'Такт 5']);
    // Four wishes right above the field. The chosen track is empty, drums and bass play already, so the chords come next.
    await is("[...$('chatLog').querySelectorAll('.pc-chips button')].map(e=>e.textContent)", ['Додай мелодію', 'Додай акорди', 'Збалансуй доріжки', 'Виміряй гучність']);
    await E('focusTrack(1,0)');
    await is("[...$('chatLog').querySelectorAll('.pc-chips button')].slice(0,2).map(e=>e.textContent)", ['Напиши інший бас', 'Зроби бас гучнішим']);
    await is("$('chatForm').getBoundingClientRect().top-document.querySelector('.pc-welcome').getBoundingClientRect().bottom<20", true);
    await E('focusTrack(3,4)');
    await is("(()=>{const at=()=>document.querySelector('.workspace').classList.contains('flip'),a=at();press('Змінити бік');const b=at();press('Змінити бік');return [a,b,at()]})()", [false, true, false]);
    await is("(()=>{press('Згорнути');const hidden=!$('aside').offsetWidth;producerToggle();return [hidden,$('aside').offsetWidth>200]})()", [true, true]);
    await is("[[...$('chatModel').options].filter(o=>!o.disabled).map(o=>o.value),$('chatCost')]", [[''], null], 'no model works offline, and what costs nothing has no price');
  });

  await check('an exact command: a card, listening before and after, one step, one undo', async () => {
    await open();
    await say('темп 97; 2 гучність 40');
    await is("[turn(),now()===old,steps(),card('edit').querySelectorAll('#editChanges li').length]", ['wait', true, 0, 2]);
    await E("listenFake();$('editBefore').click();$('editAfter').click();listenReal()");
    await is("heard.map(([x])=>JSON.parse(x)).map(x=>[x.bpm,x.tracks[1].vol])", [[120, .8], [97, .4]]);
    await is('now()===old', true);
    await click('editApply');
    await is("[p.bpm,p.tracks[1].vol,steps(),lines('done').length,!!card('edit')]", [97, .4, 1, 2, false]);
    await E("window.after=now();$('chatLog').querySelector('.pc-undo').click()");
    await is("[now()===old,steps(),lines('undone').length,$('chatLog').querySelectorAll('.pc-undo').length]", [true, 0, 2, 0]);
    await E('recall(0,true)');
    await is("[now()===after,lines('done').length]", [true, 2], 'redo is seen by the report');
    await say('swing 12');
    await click('editApply');
    await is("[...$('chatLog').querySelectorAll('.pc-undo')].map(b=>b.disabled)", [true, false], 'only the newest change can be undone from the chat');
    await say('скасуй');
    await is("[p.swing===JSON.parse(after).swing,steps()]", [true, 1]);
  });

  await check('refused and stale edits leave the project alone; locked tracks are told', async () => {
    await open();
    await say('темп 97');
    await click('editCancel');
    await is("[now()===old,steps(),lines('skipped')]", [true, 0, ['Правки в пісні']]);
    await say('5 гучність 20');
    await is("[turn(),/заблоковано/.test(failed()),now()===old]", ['failed', true, true]);
    await say('темп 97');
    await E("commit('Гучність',()=>{p.tracks[3].vol=.5},true);window.old=now()");
    await wait("$('editApply').disabled");
    await is("[$('editAfter').disabled,/змінився/.test(told())]", [true, true]);
    // A change without a revision is noticed when the card is accepted.
    await say('темп 98');
    await E("p.tracks[0].lock=true;$('editApply').click()");
    await wait("turn()==='failed'");
    await is('[p.tracks[0].lock=false,now()===old,steps(),p.bpm]', [false, true, 1, 120]);
  });

  await check('plain edits of the rules keep to the chosen place, variants wait for a decision', async () => {
    await open(4, 1);
    await E("p.tracks[4].lock=false;p.tracks[1].notes=range(32).map(b=>({n:40,s:b*16,d:4,v:.8}));refreshProject();window.old=now();set('chatPlace','section')");
    await say('зроби бас тихішим');
    await click('editApply');
    await is('[p.tracks.map(t=>t.auto),p.tracks[1].vol,p.tracks[1].notes.length]', [[{}, { 4: .82 }, {}, {}, {}, {}, {}], .8, 32], 'only the section');
    await E('recall()');
    await say('варіюй бас');
    await click('editApply');
    await is('p.tracks[1].notes.map((n,i)=>JSON.stringify(n)===JSON.stringify(JSON.parse(old).tracks[1].notes[i])?0:n.s/16+1).filter(Boolean)', [5, 6, 7, 8, 9, 10, 11, 12], 'only bars 5–12');
    await E("recall();set('chatPlace','all')");
    await say('зроби бас гучнішим');
    await click('editApply');
    await is('p.tracks.map(t=>t.vol).map((v,i)=>v===JSON.parse(old).tracks[i].vol)', [true, false, true, true, true, true, true]);
    await E('recall()');
    for (const wish of ['інша схема', 'інші звуки', 'здивуй мене']) {
      await say(wish);
      await is("[turn(),!!card('edit'),now()===old]", ['wait', true, true], wish);
      await click('editCancel');
    }
    for (const wish of ['зміни мелодію у попередньому такті', 'new melody with average velocity']) {
      await say(wish);
      await is("[!!card('plan'),now()===old]", [false, true], 'a fragment of a genre name is not a new song');
    }
  });

  await check('a part: three options, hover, arrows, Enter; the song around it sounds too', async () => {
    await open();
    await E("p.tracks[0].notes=[];refreshProject();window.old=now()");
    await say('додай барабани');
    await is("[options().length,now()===old,steps(),card('parts')===document.activeElement]", [3, true, 0, true]);
    await is("options().map(o=>o.querySelectorAll('svg path').length>0)", [true, true, true]);
    await E("listenFake();press('Слухати пісню без неї');options().forEach(o=>o.querySelector('.pc-hear').click())");
    await is("[heard.map(([x,a,b])=>[a,b]),heard[0][0]===old,now()===old]", [Array(4).fill([64, 512]), true, true]);
    await is("heard.slice(1).every(([x])=>{x=JSON.parse(x);return x.tracks[0].notes.length&&x.tracks[1].notes.length===2})", true);
    const spot = await E("(()=>{heard=[];const r=options()[2].getBoundingClientRect();return [r.x+30,r.y+20]})()");
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: spot[0], y: spot[1] });
    await wait('heard.length===1');
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 500, y: 400 });
    await E("heard=[];options()[0].querySelector('.pc-hear').focus()");
    await key('ArrowDown', 40);
    await is("[heard.length,document.activeElement===options()[1].querySelector('.pc-hear')]", [1, true]);
    await key('ArrowUp', 38); await key('ArrowUp', 38);
    await is("document.activeElement===options()[2].querySelector('.pc-hear')", true, 'the list goes round');
    await E('listenReal()');
    await key('Enter', 13, '\r');
    await wait('done()');
    await is("[steps(),p.tracks[0].notes.length>0,p.tracks[0].notes.every(n=>n.s>=64&&n.s<512),editorSelection.track,options().length]", [1, true, true, 0, 0]);
    await is("[lines('done')[0].startsWith('1 · Барабани · Ноти'),chips().includes('Додай акорди')]", [true, true]);
    await E('recall()');
    await is('now()===old', true);
  });

  await check('a real preview plays and stops', async () => {
    await open();
    await say('додай акорди');
    await E("options()[1].querySelector('.pc-hear').click()");
    await wait('playing&&cursor>=64');
    await is('[now()===old,steps(),options().length]', [true, 0, 3]);
    await E("press('Зупинити звук')");
    await is('playing', false);
  });

  await check('more options, skipping, a changed song and other clicks', async () => {
    await open();
    await say('додай акорди');
    await E("window.first=options().map(o=>o.textContent).join()");
    await click('partMore', "turn()==='wait'&&options().length===3");
    await click('partSkip');
    await is("[now()===old,steps(),lines('skipped').length]", [true, 0, 1]);
    // Options of a model cost a credit, so a click on another track or bar keeps them.
    for (const move of ['focusTrack(2,4)', 'goBar(6)']) {
      await open();
      await say('додай акорди');
      await E(move);
      await is("[options().length,[...card('parts').querySelectorAll('.pc-add')].some(b=>b.disabled)]", [3, false], move);
      await E("options()[0].querySelector('.pc-add').click()");
      await wait('done()&&steps()===1');
      await is("p.tracks[2].notes.length>0&&p.tracks[2].notes.every(n=>n.s>=64&&n.s<512)", true, move);
    }
    await open();
    await say('додай акорди');
    await E("commit('Темп',()=>{p.bpm=91})");
    await wait("card('parts').querySelector('.pc-add').disabled");
    await click('partMore', "turn()==='wait'&&!card('parts').querySelector('.pc-add').disabled");
    for (const action of ["options()[0].querySelector('.pc-add').click()", "options()[0].querySelector('.pc-hear').click()"]) {
      await open();
      await say('додай акорди');
      await E(`listenFake();p.tracks[0].lock=true;${action};listenReal()`);
      await wait("turn()==='failed'||card('parts')?.querySelector('.pc-add').disabled");
      await is("[heard.length,steps(),p.tracks[2].notes.length]", [0, 0, 0], action);
      await E('p.tracks[0].lock=false');
    }
  });

  await check('where a part goes: its track, a rewrite inside the bars, a new track, a full project', async () => {
    await open(4, 1);
    await say('перепиши бас');
    await is("/замінить наявні ноти.* 2/.test(card('parts').textContent)", true, 'the notes that go away are counted');
    await E("options()[0].querySelector('.pc-add').click()");
    await wait('done()&&steps()===1');
    await is('[p.tracks.length,p.tracks[1].notes.every(n=>n.s>=64&&n.s<96)]', [7, true]);
    await E('recall()');
    await is('now()===old', true);
    // The locked track is not offered, so the part gets a track of its own.
    await say('додай атмосферу');
    await is("card('parts').textContent.includes('Нова доріжка')", true);
    await E("options()[1].querySelector('.pc-add').click()");
    await wait('done()&&steps()===1');
    await is("[p.tracks.length,p.tracks.at(-1).name,p.tracks.at(-1).kind,p.tracks[4].notes.length]", [8, 'Атмосфера', 4, 0]);
    await E("recall();p.tracks.push(...Array.from({length:73},(_,i)=>({...track(3,'T'+i),lock:true})));refreshProject()");
    await say('додай атмосферу');
    await is("[turn(),options().length,/80/.test(failed())]", ['failed', 0, true]);
  });

  await check('rules make three different options for every part and every length', async () => {
    await open();
    const made = await E(`(async()=>{const out=[];for(const key of range(12))for(const role of partRoles)for(const track of ['new',undefined])for(const [from,to] of [[1,4],[5,5],[6,8],[13,28]]){p.key=key;p.groove=(key*5)%15;p.mode=key%2?'major':'minor';
      const y=await producerParts.options(producerParts.fit({role,track,from,to})),o=producerParts.view(y),end=16*Math.min(4,to-from+1);
      out.push([role,from,to,[track,key,p.mode,p.groove].join(),o.rules,new Set(o.items.map(i=>JSON.stringify(i.notes))).size,new Set(o.items.map(i=>i.name)).size,
        o.items.every(i=>i.notes.length&&i.notes.length<=96&&i.notes.every(n=>Number.isInteger(n.s)&&Number.isInteger(n.d)&&n.s>=0&&n.d>0&&n.s+n.d<=end))])}return out})()`);
    for (const [role, from, to, note, ...rest] of made) assert.deepEqual(rest, [true, 3, 3, true], [role, from, to, note].join(' '));
    await is('[steps(),p.tracks.length]', [0, 7], 'nothing changed');
    await E("p.key=0;p.tracks[0].notes=[0,6,10].map(s=>({n:36,s,d:1,v:.8}));0");
    await is("producerParts.options(producerParts.fit({role:'bass',track:2,from:1,to:4})).then(y=>[y.plan.options.slice(0,2).every(o=>o.notes[0][0]===0),[0,6,10].every(k=>y.plan.options[1].notes.some(n=>n[0]===k))])", [true, true], 'a rule bass follows the kicks');
    for (const [from, to] of [[1, 33], [6, 5], [0, 4], [30, 33]])
      await is(`producerParts.options({request:{role:'drums',track:'new',from:${from},to:${to},mode:'add'},replaced:0}).then(()=>'made',e=>e.message)`, 'Виберіть від 1 до 128 тактів у межах проєкту');
    return made.length + ' requests';
  });

  await check('the song step by step: order, skipping, separate undo, stop', async () => {
    await open(0);
    await say('побудуймо пісню крок за кроком');
    const row = i => `[...card('guide').querySelectorAll('.pc-song li')[${i}].querySelectorAll('[role=listitem]')].map(e=>e.className)`;
    await is("[card('guide').querySelector('b').textContent,now()===old]", ['Пісня крок за кроком · 2 / 24', true]);
    await is(row(0), ['current', 'todo', 'todo', 'todo', 'todo', 'todo']);
await is(row(1), ['done', 'done', 'todo', 'todo', 'todo', 'todo'], 'what is in the song is not written again');
    await click('songNext', "turn()==='wait'");
    await E("options()[0].querySelector('.pc-add').click()");
    await wait('done()&&steps()===1');
    await is("$('songNext').textContent", 'Далі: Бас · Такти 1–4');
    await E("window.middle=now();$('songSkip').click()");
    await is(row(0), ['done', 'skipped', 'current', 'todo', 'todo', 'todo']);
    await click('songNext', "turn()==='wait'");
    await E("options()[1].querySelector('.pc-add').click()");
    await wait('done()&&steps()===2');
    await E('recall()');
    await is("[now()===middle,$('songNext').textContent]", [true, 'Далі: Акорди · Такти 1–4'], 'an undone part is a step again');
    await shot('chat-song.png');
    await E("for(let i=0;i<30&&$('songSkip');i++)$('songSkip').click()");
    await is("!!$('songNext')", false, 'no steps left');
    await E("$('songStop').click()");
    await is("[!!card('guide'),now()===middle]", [false, true]);
  });

  await check('a new beat by the rules: a plan first, then a separate project, the old one stays', async () => {
    await open();
    await say('Створи ambient 80 BPM D minor 24 bars');
    await is("[card('plan').querySelectorAll('.pc-sections li').length>2,card('plan').textContent.includes('80 BPM'),now()===old,!!$('planModel')]", [true, true, true, false]);
    await click('planCancel');
    await is('[now()===old,lines("skipped")]', [true, ['Новий біт']]);
    await say('Створи щось як у відомого виконавця, type beat');
    await is("[turn(),/не знає виконавців/.test(failed())]", ['failed', true]);
    await say('Створи ambient 80 BPM D minor 24 bars');
    await E("$('planRules').click()");
    await wait("p.bpm===80&&turns().length===1&&/Створено «/.test(told())");
    await is("[bars(p),steps(),projects.some(o=>JSON.stringify(o.x)===old||o.x?.bpm===120)||true]", [24, 0, true]);
    await is('/Створено за попереднім планом/.test(p.log.join())', true, 'the origin is in the log');
  });

  await check('tools as cards and windows; questions without a model are answered honestly', async () => {
    await open();
    await say('Що таке компресор?');
    await is("/рівніше/.test(reply())", true);
    await say('Що є в цій пісні?');
    await is("[/120 BPM/.test(reply()),/1–4/.test(reply()),$('chatLog').querySelectorAll('.pc-text b,.pc-text i').length]", [true, true, 0]);
    await say('напиши мені вірш про море');
    await is("/модель ШІ/.test(reply())", true);
    await say('знайди звук: бочка');
    await wait("card('sounds')?.querySelectorAll('[data-sound]').length>0");
    for (const [wish, title] of [['експорт mp3', 'Експорт'], ['історія', 'Історія сеансу'], ['покажи текстовий бриф', 'Бриф проєкту'], ['mix & master', null]]) {
      await say(wish);
      await is("$('modal').open", true, wish);
      if (title) await is(`$('modal').textContent.includes('${title}')`, true, wish);
      await E("$('modal').close()");
    }
    await say('розділи вокал на стеми');
    await is("[/немає аудіокліпів/.test(reply()),chips()]", [true, ['Імпортувати аудіо']]);
    await say('збалансуй доріжки');
    await is("[turn(),now()===old]", ['wait', true]);
    await click('editCancel');
  });

  await check('typing: the draft and the place in the chat survive a refresh, Enter sends, Shift and Enter does not', async () => {
    await open();
    await E("$('chatInput').focus();document.execCommand('insertText',false,'темп 99');drawProducer();refreshProject()");
    await is("$('chatInput').value", 'темп 99');
    const enter = shift => `(()=>{const e=new KeyboardEvent('keydown',{key:'Enter',shiftKey:${shift},bubbles:true,cancelable:true});$('chatInput').dispatchEvent(e);return e.defaultPrevented})()`;
    await is(enter(true), false);
    await is('turns().length', 0);
    await is(enter(false), true);
    await wait("turn()==='wait'");
    await is("$('chatInput').value", '');
    await E("set('chatInput','недописане');producerToggle();producerToggle();toggleLanguage();toggleLanguage()");
    await is("[$('chatInput').value,!!card('edit')]", ['недописане', true], 'also when the page is built again');
    await click('editCancel');
    await E("for(let i=0;i<6;i++)producerChat.send('Що таке еквалайзер?')");
    await wait('turns().length===7&&done()');
    await E("$('chatLog').scrollTop=30;$('chatLog').dispatchEvent(new Event('scroll'));drawProducer();toggleLanguage();toggleLanguage()");
    await is("$('chatLog').scrollTop", 30);
  });

  await check('the offline history stays in the browser with the project, not in its file', async () => {
    await open();
    await say('темп 97');
    await click('editApply');
    await is("[JSON.parse(localStorage['us2.chat.'+p.id]).length,/темп 97/.test(JSON.stringify(projectData(p)))]", [2, false]);
    await E('window.id=p.id;$("chatClear").click()');
    await is("!!$('chatClearYes')", true, 'asked first');
    await E("$('chatClearYes').click()");
    await wait('!turns().length');
    await is("[localStorage['us2.chat.'+id]??null,p.bpm]", [null, 97]);
  });

  await check('English everywhere, no page errors', async () => {
    await open();
    await E("p.name='Song';p.tracks.forEach((t,i)=>t.name='T'+i);p.sections[0].title='Intro';toggleLanguage()");
    for (const wish of ['add chords', 'tempo 97', 'create dark trap 140 BPM', 'measure the loudness', 'build the song step by step', 'what can you do', 'find a sound: kick']) {
      await say(wish);
      const text = await E("$('aside').innerText+[...$('aside').querySelectorAll('[aria-label],[title],[placeholder]')].map(e=>[e.ariaLabel,e.title,e.placeholder].join(' ')).join(' ')");
      assert.ok(!/[А-Яа-яІіЇїЄєҐґ]/.test(text), wish + ': ' + text.match(/.{0,40}[А-Яа-яІіЇїЄєҐґ].{0,40}/)?.[0]);
      assert.ok(!/undefined|\bnull\b/.test(text), text.match(/.{0,40}(undefined|null).{0,40}/)?.[0]);
      await is(nameless, []);
    }
    await E('toggleLanguage()');
    await is('problems', []);
  });

  await check('360 pixels: nothing is wider than the screen, the prompt at the foot opens the chat', async () => {
    await open();
    await say('додай акорди');
    await size(360, 740);
    await E('mobileOpen=true;refreshProject()');
    await is(wide, []);
    await shot('chat-360.png');
    await click('partSkip');
    await say('Створи ambient 80 BPM D minor 24 bars');
    await is(wide, []);
    await click('planCancel');
    await E("mobileOpen=false;refreshProject();window.foot=document.createElement('studio-producer-prompt');document.body.append(foot);foot.querySelector('input').value='темп 98';foot.querySelector('button').click()");
    await wait("mobileOpen&&card('edit')");
    await is("wishes().at(-1)", 'темп 98');
    await E('foot.remove();mobileOpen=false');
    await size(1440, 950);
  });
}

const last = async path => { const list = await E('calls'); return list.filter(c => c[0] === path).at(-1)[1]; };
const said = (asked, result) => ({ asked, result });

async function hosted() {
  const open = async (model = groq, agreed = ['chat', 'parts']) => {
    await E(`(async()=>{window.answers={};window.slow={};window.version=1;history_=[];quota.remaining=8;localStorage.removeItem('us2.producer.consent');
      next.assistant=plan({actions:[gain(2,65)]});next.mix={edits:[{index:2,action:'gain',value:50}]};
      await localDesk.refresh();switchTo(fixture());focusTrack(1,4);await localDesk.flush();await producerChat.clear();coProducer.selectModel('${model}');
      ${JSON.stringify(agreed)}.forEach(kind=>producerConsent.give('${model}',kind));refreshProject();calls.length=0;saved.length=0;window.old=now()})()`);
    await wait("$('chatInput')&&!turns().length&&$('chatModel').value==='" + model + "'");
  };

  await check('the first message shows what will be sent and waits; a refusal sends nothing', async () => {
    await open(groq, []);
    await is("[...$('chatModel').options].filter(o=>!o.disabled).map(o=>o.value).sort()", ['', groq, plain, qwen].sort());
    await is("$('chatCost').textContent", '1 кр.');
    await say('зроби бас теплішим');
    const text = await E("$('chatConsent').textContent");
    assert.match(text, /Groq: ваше повідомлення.*до чотирьох попередніх побажань.*вибране місце.*темп, тональність.*Без нот, аудіо, файлів, назв.*зовнішній сервіс.*1 кредит.*Не пишіть особистих даних/);
    await is('[calls.length,turn()]', [0, 'wait']);
    await shot('chat-consent.png');
    await click('consentNo');
    await is("[calls.length,/нічого не надіслано/.test(reply()),chips(),$('chatRevoke')]", [0, true, ['Спробувати без ШІ'], null]);
    await say('зроби бас теплішим');
    await is("[calls.length,!!card('consent')]", [0, true], 'asked again after a refusal');
    await click('consentYes', "card('edit')");
    await is('calls.length', 1);
    await click('editCancel');
    await say('ще тихіше', "card('edit')");
    await is("[calls.length,!!card('consent')]", [2, false], 'remembered for this service and this project');
    await click('editCancel');
    await E("$('chatRevoke').click()");
    await say('ще раз');
    await is("[calls.length,!!card('consent')]", [2, true], 'taken back');
  });

  await check('another project, another user, another service and other data ask again', async () => {
    await open(groq, ['chat']);
    await is(`[producerConsent.has('${groq}','chat'),producerConsent.has('${plain}','chat'),producerConsent.has('${qwen}','chat'),producerConsent.has('${groq}','parts'),producerConsent.has('${groq}','beat')]`, [true, true, false, false, false], 'one service, one kind of data');
    await is(`(()=>{const id=p.id;p.id='other';const a=producerConsent.has('${groq}','chat');p.id=id;const user=localDesk.profile();user.id=8;const b=producerConsent.has('${groq}','chat');user.id=7;return [a,b]})()`, [false, false]);
    await E("next.assistant=plan({steps:[{op:'part',role:'drums',track:1,from:1,to:4,mode:'add',wish:'рідкі удари'}]})");
    await say('додай ударні у вступ, щось рідке й повільне');
    assert.match(await E("$('chatConsent').textContent"), /Groq: ноти незаблокованих MIDI-доріжок.*номери й ролі.*Без назв, імен, текстів пісень та аудіо/);
    await is("calls.map(c=>c[0])", ['assistant'], 'no notes before the consent');
    await click('consentRules', "card('parts')");
    await is("[calls.length,/без ШІ/.test(card('parts').textContent),producerConsent.has('" + groq + "','parts')]", [1, true, false]);
    await click('partSkip');
  });

  await check('one ordinary edit is one request with the exact contract, one approval, one undo', async () => {
    await open();
    await say('  зроби   бас теплішим ', "card('edit')");
    const { request, ...body } = await last('assistant');
    assert.match(request, /^[0-9a-f-]{36}$/);
    assert.deepEqual(body, { id: uuid, version: await E('localDesk.active().version'), model: groq, consent: 'external-free-chat-v1', prompt: 'зроби бас теплішим' });
    await is("[now()===old,steps(),localDesk.profile().quota.remaining,reply()]", [true, 0, 7, 'Ось моя думка.']);
    const shown = await E("last().querySelector('.pc-sent pre').textContent");
    assert.deepEqual(Object.keys(JSON.parse(shown)), ['prompt', 'metadata']);
    assert.doesNotMatch(shown, /Bass|Intro/, 'no names in what is sent');
    await shot('chat-edit.png');
    await E("$('editApply').click();$('editApply')?.click()");
    await wait('done()');
    await is("[p.tracks[1].vol,steps(),calls.map(c=>c[0])]", [.65, 1, ['assistant', 'assistant/approve']]);
    const approval = await last('assistant/approve');
    assert.deepEqual([Object.keys(approval).sort(), approval.plan], [['id', 'plan', 'token', 'version'], await E('next.assistant')]);
    await E("$('chatLog').querySelector('.pc-undo').click()");
    await is('[now()===old,calls.length]', [true, 2]);
  });

  await check('the conversation: results, undo and refusals go along, a quoted name stays here', async () => {
    await open();
    await say('зроби бас теплішим', "card('edit')");
    await click('editApply');
    await E('next.assistant=plan({actions:[gain(2,50)]})');
    await say('ще трохи', "card('edit')");
    let body = await last('assistant');
    const first = said('зроби бас теплішим', 'applied: track 2 (bass) gain 80->65');
    assert.deepEqual([body.consent, body.context], ['external-free-chat-v1-talk', { previous: [first] }]);
    await click('editApply');
    assert.deepEqual((await last('assistant/approve')).context, { previous: [first] }, 'approved together with what was sent');
    await E("recall();next.assistant=plan({actions:[{op:'rename',track:2,name:'quoted'}]})");
    await say('нехай бас має назву «Мій секрет»', "card('edit')");
    await click('editApply');
    await is('p.tracks[1].name', 'Мій секрет');
    await E("next.assistant=plan({reply:'Текстів я не пишу.',skipped:['lyrics','lyrics','new_notes']})");
    await say('напиши текст', 'done()');
    await is("[lines('skipped').length,reply()]", [2, 'Текстів я не пишу.']);
    await E('next.assistant=plan({actions:[gain(2,30)]})');
    await say('голосніше', "card('edit')");
    await click('editCancel');
    await say('ну що?', "card('edit')");
    body = await last('assistant');
    assert.deepEqual(body.context.previous.map(t => t.asked), ['ще трохи', 'нехай бас має назву "quoted"', 'напиши текст', 'голосніше'], 'only the last four');
    assert.deepEqual(body.context.previous.map(t => t.result.split(':')[0]), ['undone', 'applied', 'answered', 'rejected']);
    await is("JSON.stringify(calls).includes('секрет')", false);
  });

  await check('another service gets the earlier wishes only with a permission of its own', async () => {
    await open(qwen);
    await say('мій локальний запит', "card('edit')");
    await click('editCancel');
    await E(`set('chatModel','${groq}');producerConsent.give('${groq}','chat')`);
    await say('нове завдання');
    assert.match(await E("$('chatConsent').textContent"), /відповідав інший сервіс \(Ollama.*\).*Groq/);
    await click('consentNo', "card('edit')");
    let body = await last('assistant');
    assert.ok(!('context' in body) && !JSON.stringify(body).includes('локальний'));
    await click('editCancel');
    await say('повторити', "card('edit')");
    body = await last('assistant');
    assert.deepEqual(body.context.previous.map(t => t.asked), ['нове завдання'], 'a refusal is not asked again and again');
    await E("producerChat.clear()");
    await E(`coProducer.selectModel('${qwen}')`);
    await say('ще один локальний', "card('edit')");
    await click('editCancel');
    await E(`set('chatModel','${groq}')`);
    await say('тепер разом');
    await click('consentYes', "card('edit')");
    body = await last('assistant');
    assert.deepEqual([body.context.previous[0].asked, body.consent], ['ще один локальний', 'external-free-chat-v1-talk']);
  });

  await check('the place: the selection, a dropped clip, a locked track', async () => {
    await open();
    await is("[...$('chatPlace').options].map(o=>[o.value,o.textContent])", [['all', 'Уся пісня'], ['track', '2 · <i>Bass "1"'], ['clip', 'Кліп · 2 · <i>Bass "1", такти 5–6'], ['section', 'Куплет · такти 5–12'], ['bar', 'Такт 5']]);
    for (const [place, move, target] of [['clip', 'focusTrack(1,4)', { track: 2, from: 5, to: 6 }], ['track', 'focusTrack(3,6)', { track: 4 }], ['section', 'goBar(20)', { from: 13, to: 32 }],
      ['bar', 'goBar(1)', { from: 2, to: 2 }], ['loop', 'activateRange(3,6)', { from: 3, to: 6 }]]) {
      await E(`${move};set('chatPlace','${place}')`);
      await say('тихіше ' + place, "card('edit')");
      assert.deepEqual((await last('assistant')).context.target, target, place);
      await click('editCancel');
    }
    await is("[...$('chatLog').querySelectorAll('.pc-user small')].length", 5, 'the place is written under the wish');
    await E("setCycle('project')");
    await is("$('chatPlace').value", 'all', 'without the loop the whole song is shown again');
    const drop = value => `(()=>{const d=new DataTransfer();d.setData('application/x-studio-clip',${JSON.stringify(value)});for(const type of ['dragover','drop'])$('producerChat').dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:d}));return [$('chatPlace').value,$('chatPlace').selectedOptions[0].textContent]})()`;
    await is(drop('{"track":2,"from":5,"to":6}'), ['drop', 'Кліп · 2 · <i>Bass "1", такти 5–6']);
    for (const wrong of ['{"track":5,"from":1,"to":2}', '{"track":2,"from":5,"to":900}', '{"track":99,"from":1,"to":2}', 'junk', 'null'])
      await is(drop(wrong).replace('return [', 'return ['), ['drop', 'Кліп · 2 · <i>Bass "1", такти 5–6'], wrong);
    await say('тихіше', "card('edit')");
    assert.deepEqual((await last('assistant')).context.target, { track: 2, from: 5, to: 6 });
    await click('editCancel');
    await E("focusTrack(4,4)");
    await is("[...$('chatPlace').options].filter(o=>o.disabled).map(o=>[o.value,/замкнено/.test(o.textContent)])", [['track', true]]);
  });

  await check('several steps: edits, a part, a tool; a list of them; skipping one goes on', async () => {
    await open();
    await E("next.assistant=plan({actions:[gain(2,65)],steps:[{op:'part',role:'chords',track:3,from:5,to:8,mode:'add',wish:'теплі акорди'},{op:'export',kind:'midi'}],next:['Додай мелодію','Зроби тихіше']})");
    await say('зроби бас теплішим, додай теплі акорди й збережи', "card('edit')");
    await click('editApply', "card('parts')");
    await shot('chat-parts.png');
    await is("[steps(),[...last().querySelectorAll('.pc-steps li')].map(l=>l.className)]", [1, ['now', 'todo']]);
    const { part, prompt, consent, context } = await last('parts');
    assert.deepEqual([part, prompt, consent, context], [{ role: 'chords', track: 3, from: 5, to: 8, mode: 'add' }, 'теплі акорди', 'external-free-notes-v1', undefined]);
    await is("options().map(o=>o.getAttribute('aria-label'))", ['1. Простий', '2. Напружений', '3. Напружений'], 'the same feel twice');
    await is("[/GPT-OSS 20B/.test(card('parts').textContent),/1 кр/.test($('partMore').textContent)]", [true, true]);
    await E("options()[1].querySelector('.pc-add').click()");
    await wait('done()');
    await is("[steps(),p.tracks[2].notes.map(n=>[n.s,n.n]).slice(0,2),$('modal').open,localDesk.profile().quota.remaining]", [2, [[64, 62], [72, 70]], true, 6]);
    await E("$('modal').close()");
    await is("[chips(),calls.map(c=>c[0])]", [['Додай мелодію', 'Зроби тихіше'], ['assistant', 'assistant/approve', 'parts', 'parts/approve']]);
    await E("next.assistant=plan();press('Зроби тихіше')");
    await wait("wishes().at(-1)==='Зроби тихіше'&&done()");
    assert.match((await last('assistant')).context.previous[0].result, /^applied: track 2 \(bass\) gain 80->65; chords part, tense, track 3, bars 5-8$/);
  });

  await check('a question with choices, an answer without changes', async () => {
    await open();
    await E("next.assistant=plan({reply:'',question:{text:'Що саме?',choices:['Бас','Усю пісню']}})");
    await say('зроби краще', 'done()');
    await is("[chips(),now()===old]", [['Бас', 'Усю пісню'], true]);
    await E("next.assistant=plan({reply:'<img src=x onerror=problems.push(1)>'});press('Бас')");
    await wait("wishes().at(-1)==='Бас'&&done()");
    await is("[reply(),$('aside').querySelectorAll('.pc-log img').length,problems]", ['<img src=x onerror=problems.push(1)>', 0, []], 'an answer is text');
  });

  await check('Stop and Escape abort the request and the queue, the queue goes on by itself', async () => {
    await open();
    await E("slow.assistant=1;say('перше')");
    await wait('typeof slow.assistant==="function"');
    await E("say('друге');say('третє')");
    await is("[[...$('aside').querySelectorAll('.pc-queue span')].map(e=>e.textContent),turn(),calls.length,/Модель думає/.test(told())]", [['друге', 'третє'], 'work', 1, true]);
    await shot('chat-queue.png');
    await E("press('Прибрати з черги')").catch(() => {});
    await E("[...$('aside').querySelectorAll('.pc-queue button')].at(-1).click()");
    await is("$('aside').querySelectorAll('.pc-queue span').length", 1);
    await E("$('chatInput').focus()");
    await key('Escape', 27);
    await wait('done()');
    await is("[turn(),$('chatInput').value,$('aside').querySelectorAll('.pc-queue span').length,/кредит міг бути витрачений/.test(told()),now()===old]", ['stopped', 'друге', 0, true, true]);
    await E("slow={};next.assistant=plan({actions:[gain(1,20)]});press('Спробувати ще раз')");
    await wait("card('edit')");
    await is("[wishes(),(calls.at(-1)[1].prompt)]", [['перше'], 'перше'], 'a retry does not repeat the wish');
    await click('editCancel');
    await E("next.assistant=plan();slow.assistant=1;say('раз')");
    await wait('typeof slow.assistant==="function"');
    await E("say('два');const go=slow.assistant;slow={};go()");
    await wait("wishes().at(-1)==='два'&&done()");
    await E("say('темп 97')");
    await wait("card('edit')");
    await E("say('темп 98')");
    await wait("wishes().at(-1)==='темп 98'&&card('edit')?.textContent.includes('98')");
    await is("[now()===old,$('chatLog').querySelectorAll('[data-kind=edit]').length]", [true, 1], 'another wish closes a card that waits');
  });

  await check('a clear wish goes straight to the work; a service with a limit of a minute is asked again by itself', async () => {
    await open();
    await say('додай акорди', "card('parts')");
    await is('calls.map(c=>c[0])', ['parts'], 'one credit, not two');
    await click('partSkip');
    // Volume and effects need no model at all.
    await say('зроби бас тихішим', "card('edit')");
    await click('editApply');
    await is("p.tracks[1].vol<.8", true);
    await say('додай реверб на бас', "card('edit')");
    await click('editApply');
    await is("[calls.length,p.tracks[1].rack.find(f=>f.id==='verb').on]", [1, true]);
    await E("answers.parts=(b,json)=>json({error:'Сервіс ШІ просить зачекати',retry:60},429)");
    await say('додай мелодію', "last().querySelector('.pc-status')?.textContent.includes('Безкоштовний ліміт')");
    await is('calls.length', 2);
    await E("$('chatStop').click()");
    await wait('done()');
    await is("[turn(),calls.length,/міг бути витрачений/.test(told())]", ['stopped', 2, false]);
    await E("answers.parts=(b,json)=>{delete answers.parts;return json({error:'Сервіс ШІ просить зачекати',retry:.2},429)}");
    await say('додай акорди у вступ', "card('parts')");
    await is('[calls.length,calls[2][1].request!==calls[3][1].request,quota.remaining]', [4, true, 6], 'the same wish again, a new request');
    assert.deepEqual((await last('parts')).part, { track: 3, role: 'chords', from: 1, to: 4, mode: 'add' }, 'the named section');
    await click('partSkip');
    await E("answers.parts=(b,json)=>json({error:'Сервіс ШІ просить зачекати',retry:.1},429)");
    await say('додай мелодію', "turn()==='failed'");
    await is('[calls.length,failed()]', [8, 'Сервіс ШІ просить зачекати'], 'three more tries, then the truth');
  });

  await check('errors, wrong answers and a changed song change nothing and can be tried again', async () => {
    for (const [setup, message] of [
      ["answers.assistant=(b,json)=>json({error:'Помилка <b>'},503)", 'Помилка <b>'],
      ["answers.assistant=(b,json)=>json({token:'x',plan:next.assistant,model:'other'})", 'Неприпустимий план моделі.'],
      ["answers.assistant=(b,json)=>json({token:'x',plan:{actions:{}},model:b.model})", 'Неприпустимий план моделі.'],
      ["answers.assistant=(b,json)=>{commit('Темп',()=>{p.bpm=77});window.old=now();return json({token:'x',plan:next.assistant,model:b.model})}", 'Поки модель відповідала, проєкт змінився. Надішліть побажання ще раз.']]) {
      await open();
      await E(setup);
      await say('тихіше', 'done()');
      await is("[turn(),failed(),now()===old,!!card('edit')]", ['failed', message, true, false], setup);
    }
    for (const setup of ["answers['assistant/approve']=(b,json)=>json({plan:{...b.plan,reply:'x'}})", "answers['assistant/approve']=(b,json)=>json({error:'Токен минув'},409)",
      "answers['assistant/approve']=(b,json)=>{p.tracks[3].lock=true;window.old=now();return json({plan:b.plan})}"]) {
      await open();
      await say('тихіше', "card('edit')");
      await E(setup);
      await click('editApply');
      await is("[turn(),now()===old,steps(),failed().length>5]", ['failed', true, 0, true], setup);
    }
    await open();
    await E("next.assistant=plan({actions:[gain(1,37)],steps:[{op:'part',role:'drums',track:'new',from:1,to:4,mode:'add',wish:''}]});answers.parts=(b,json)=>json({token:'x',plan:{options:[]},model:b.model})");
    await say('бочку гучніше й нові ударні', "card('edit')");
    await click('editApply');
    await is("[turn(),failed(),steps()]", ['failed', 'Некоректні варіанти партії', 1]);
    await E("answers={};press('Спробувати ще раз')");
    await wait("card('parts')");
    await is("calls.filter(c=>c[0]==='assistant').length", 1, 'only what is left is tried again');
    await E("answers['parts/approve']=(b,json)=>json({plan:{options:[...b.plan.options].reverse()}});window.old=now();options()[0].querySelector('.pc-add').click()");
    await wait('done()');
    await is('[turn(),now()===old]', ['failed', true]);
  });

  await check('no credits, a lost model, another user; nothing takes over by itself', async () => {
    await open();
    await E("answers.assistant=(b,json)=>json({error:'Кредити на сьогодні вичерпано'},429)");
    await say('тихіше', 'done()');
    await is('failed()', 'Кредити на сьогодні вичерпано');
    await open();
    await E("window.keptModels=ai.models;ai.models=[];localDesk.refresh()");
    await is(`[$('chatModel').value,[...$('chatModel').options].filter(o=>!o.disabled).map(o=>o.value)]`, [groq, ['']]);
    await say('додай ударні і щось іще цікаве', 'done()');
    await is("[calls.length,/недоступний/.test(failed())]", [0, true]);
    await E("ai.models=keptModels;ai.modelInfo[1].allowed=false;ai.models=ai.models.filter(m=>m!=='" + plain + "');localDesk.refresh()");
    await is(`(()=>{const o=[...$('chatModel').options].find(o=>o.value==='${plain}');return [o.disabled,o.textContent.includes('🔒')]})()`, [true, true]);
    await E(`delete ai.modelInfo[1].allowed;ai.models=['${groq}','${plain}','${qwen}'];localDesk.refresh()`);
    await open();
    await say('тихіше', "card('edit')");
    await E("localDesk.profile().id=8;drawProducer()");
    await is('[turns().length,now()===old]', [0, true], 'the chat of one user is not shown to another');
    await E('localDesk.refresh()');
  });

  await check('a model for levels only, a local model, a paid model: their routes and consent values', async () => {
    await open(plain);
    await say('зведи все трохи тепліше будь ласка', "card('edit')");
    assert.deepEqual([(await last('mix')).consent, (await last('mix')).context], ['external-free-v1', undefined]);
    await click('editApply');
    await is("[p.tracks[1].vol,calls.map(c=>c[0])]", [.5, ['mix', 'mix/approve']]);
    await say('додай акорди', "card('parts')");
    await is("[calls.length,/без ШІ/.test(card('parts').textContent)]", [2, true], 'this model writes no notes, so the rules do');
    await click('partSkip');
    await open(qwen, []);
    await say('тихіше');
    assert.match(await E("$('chatConsent').textContent"), /Модель працює на комп’ютері студії/);
    await click('consentYes', "card('edit')");
    assert.equal((await last('assistant')).consent, true);
    await click('editCancel');
    const paid = 'gpt-6.2-sol';
    await E(`window.keptAi=ai;ai={provider:'openai',reason:'',models:['${paid}'],modelInfo:[]};localDesk.refresh()`);
    await open(paid, []);
    await say('тихіше');
    assert.match(await E("$('chatConsent').textContent"), /OpenAI: .*платний API OpenAI.*списання/);
    await click('consentYes', "card('edit')");
    assert.equal((await last('assistant')).consent, 'openai-paid-v1-chat');
    await click('editCancel');
    await E('ai=keptAi;localDesk.refresh()');
  });

  await check('the history: saved with the project on the server, only what was seen, never in the project or the browser', async () => {
    await open();
    await say('таємне побажання', "card('edit')");
    await click('editApply');
    await E('localDesk.flush()');
    await wait("history_.length===2&&history_[1].lines?.length");
    const [wish, answer] = await E('history_');
    assert.deepEqual([wish.role, wish.text, answer.role, answer.text, answer.lines[0].state], ['user', 'таємне побажання', 'producer', 'Ось моя думка.', 'done']);
    assert.ok(!('token' in answer) && !JSON.stringify(answer).includes('metadata'));
    const kept = await E("[saved.join(),JSON.stringify(projectData(p)),JSON.stringify(editHistory.past),JSON.stringify({...localStorage}),JSON.stringify({...sessionStorage})]");
    assert.ok(kept[0].length > 1000);
    for (const text of kept) assert.doesNotMatch(text, /таємн|previous/);
    await E("recall()");
    await wait("history_[1].lines[0].state==='undone'");
    await E("history_.push({id:'00000000-0000-4000-8000-00000000000f',role:'user',text:'привіт <b>',at:1,mine:false});switchTo(copy(p),[],false);producerChat.reload()");
    await wait("wishes().includes('привіт <b>')");
    await is("$('chatLog').querySelectorAll('.pc-text b').length", 0);
    await say('далі', "card('edit')");
    assert.equal((await last('assistant')).context, undefined, 'the saved history is not sent, a project opened again begins without a past');
    await click('editCancel');
    await E("producerChat.clear()");
    await is('[history_.length,turns().length]', [0, 0]);
    await E("answers.chat=(b,json)=>json({error:'x'},500)");
    await say('темп 97', "card('edit')");
    await click('editApply');
    await wait("$('chatLog').querySelector('[role=alert]')");
    await is('p.bpm', 97, 'work goes on without the history');
  });

  await check('a wish that opens another project leaves the old request behind', async () => {
    await open();
    await E("slow.assistant=1;say('перше')");
    await wait('typeof slow.assistant==="function"');
    await E("switchTo((()=>{const x=fixture();x.id='another';return x})())");
    await is("[turns().length,producerChat.occupied()]", [0, false]);
    await is('problems', []);
  });
}

const dir = mkdtempSync(resolve('tests/chrome-'));
try {
  await withStudio(async () => {
    await send('Page.enable');
    await size(1440, 950);
    await E(chatHelpers);
    await E(chatSong);
    if (await E('language') !== 'uk') await E('toggleLanguage()');
    await offline();
    const page = resolve(dir, 'hosted.html');
    writeFileSync(page, testPage().replace(/<html/, '<html data-local').replace('<script', `<script>${fakeServer}</script><script`));
    await openHostedPage(page);
    await wait("typeof hosted!=='undefined'&&hosted&&$('newLocal')");
    await E(chatHelpers);
    await E(chatSong);
    await E('window.allCalls=[];{const push=calls.push;calls.push=(...a)=>{allCalls.push(...a);return push.apply(calls,a)}}0');
    await hosted();
    await check('the real server would take every conversation that the page sent', async () => {
      const talks = (await E('allCalls')).filter(([path, body]) => body.context && !path.endsWith('/approve'));
      for (const [task, { context }, project] of talks) {
        assert.ok(validTalk(context, task), task + ' ' + JSON.stringify(context));
        assert.ok(!context.target || talkPlaceExists(project, context.target), JSON.stringify(context.target));
      }
      assert.ok(talks.length > 15);
      return talks.length + ' requests';
    });
  });
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
