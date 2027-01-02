import { testPage } from './studio-fixture.mjs';
import assert from 'node:assert/strict';
import { writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { chatHelpers } from './chat-page.mjs';
import { E, check as report, send, withStudio, openHostedPage } from './sound-page.mjs';

// The model writes a whole beat: plan, consent, three requests one after another, listening, a new project.
// The server is a fake in the page, there is no network. STUDIO_TEST_SHOTS=folder saves pictures.
const model = 'groq/openai/gpt-oss-120b', router = 'openrouter/free', plain = 'groq/openai/gpt-oss-20b';
const shots = process.env.STUDIO_TEST_SHOTS;
const check = (name, fn) => report(name, () => fn().catch(e => { throw Error(e.message.replace(/\s*\n\s*/g, ' ')); }));
async function wait(condition) {
  for (const end = Date.now() + 15000; Date.now() < end;) {
    if (await E(`Boolean(${condition})`).catch(() => false)) return;
    await new Promise(ok => setTimeout(ok, 40));
  }
  throw Error('timeout ' + condition + ' · ' + await E("problems.join('; ')+' '+($('aside')?.innerText??'').slice(-600)"));
}
const is = async (expression, expected, why) => assert.deepEqual(await E(expression), expected, why ?? expression);
async function shot(name) {
  if (!shots) return;
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(resolve(shots, name), Buffer.from(data, 'base64'));
}

const server = `
  window.calls=[];window.reply={};window.saved=[];
  window.quota={daily:8,remaining:8,reset:Date.now()+36e5,cost:1};
  window.plan={genre:'dark trap',tempo:142,key:'A',mode:'minor',bars:32,intro:{energy:'low',focus:'atmosphere'},main:{energy:'high',focus:'bass'},outro:{energy:'medium',focus:'lead'}};
  window.notes={drums:36,percussion:42,bass:33,chords:57,lead:72,atmosphere:60};window.lift=0;
  window.tones={drums:{sound:'boombap',swing:50},bass:{sound:'reese',drive:50},lead:{sound:'flute'}};
  window.parts=step=>[['drums','percussion'],['bass','chords'],['lead','atmosphere']][step].map(role=>({role,tone:{...beatTone(role,'drill'),...tones[role]},sections:['verse','hook'],
    verse:[[lift,notes[role],4,100]],hook:[[lift,notes[role],4,120],[32,notes[role],8,90]],fill:[[0,notes[role],2,110]],bridge:'verse'}));
  window.info=(id,provider,tasks)=>({id,provider,label:id,tasks,free:true,external:true,consent:'external-free-v1'});
  window.ai={provider:'free',reason:'',engines:[],models:['${model}','${router}','${plain}'],modelInfo:[
    info('${model}','groq',['mix','blueprint','actions','parts','beat']),info('${router}','openrouter',['mix','blueprint','beat']),info('${plain}','groq',['mix','blueprint'])]};
  window.fetch=async(url,options={})=>{
    const path=String(url).replace(/^.*\\/api\\//,''),body=options.body?JSON.parse(options.body):null;
    const json=(value,status=200)=>new Response(JSON.stringify(value),{status});
    if(path==='me')return json({id:7,name:'Tester',email:'t@studio.invalid',capacity:1e8,quota,ai});
    if(path==='projects'&&!body)return json([]);
    if(path==='projects'&&reply.projects)return reply.projects(body,json);
    if(path.startsWith('projects')){if(path==='projects')saved.push(body.project);
      return json({id:'00000000-0000-4000-8000-'+String(saved.length).padStart(12,'0'),name:body.project.name,version:(window.version=(window.version||0)+1),bytes:10,updated:Date.now()});}
    if(path==='library/revision')return json({version:1});
    if(path==='auth/providers')return json({});
    if(path.endsWith('/chat'))return json(body?{id:body.message?.id}:{messages:[]});
    calls.push([path,body]);
    if(reply[path])return reply[path](body,json);
    if(path==='blueprint'){quota.remaining--;return json({token:'t',plan,model:body.model,...(window.article?{article}:{})})}
    if(path==='blueprint/approve')return json({plan:body.plan});
    if(path==='reference')return json({found:{title:'Travis Scott',text:'His sound is dark & <b>heavy</b>.'}});
    if(path==='beat'){quota.remaining--;return json({model:body.model,parts:parts(body.beat.step)})}
    return json({error:'unexpected '+path},404);
  };`;
const helpers = `
  window.heard=[];window.realPreview=previewPart;window.fakePreview=(x,a,b)=>heard.push([x.tracks.map(t=>t.notes.length),a,b]);previewPart=fakePreview;
  window.rows=()=>[...document.querySelectorAll('.beatMap > div:not(.beatMapLine)')];
  window.maps=()=>rows().map(e=>e.querySelectorAll('svg path').length?1:0);
  // The three requests as the small picture shows them, two rows each. The list of steps says the same when it is there.
  window.kinds=()=>{const at=rows().map(e=>e.className),steps=[[0,5],[1,2],[3,4]].map(([a,b])=>at[a]===at[b]?at[a]:at[a]+' and '+at[b]),
    list=[...document.querySelectorAll('.beatSteps li')].map(e=>e.className);return list.length&&list.join()!==steps.join()?{steps,list}:steps};0`;

const dir = mkdtempSync(resolve('tests/chrome-'));
try {
  await withStudio(async () => {
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 950, deviceScaleFactor: 1, mobile: false });
    await check('the offline page offers only the studio rules', async () => {
      // Keep the first real write in flight long enough to exercise the navigation guard.
      await E(`{
        const write = projectRows.write;
        projectRows.write = async row => {
          projectRows.write = write;
          await new Promise(resolve => setTimeout(resolve, 350));
          return write(row);
        };
      }`);
      await E(chatHelpers);
      await E("switchTo(blankProject(16));tab='studio';side=true;refreshProject();say('створи trap 140 BPM')");
      await wait("$('planRules')");
      await is("[!!$('planModel'),$('planRules').className]", [false, 'primary']);
      await E("$('planCancel').click()");
      await wait('done()');
    });
    const page = resolve(dir, 'hosted.html');
    writeFileSync(page, testPage().replace(/<html/, '<html data-local').replace('<script', `<script>${server}</script><script`));
    await openHostedPage(page);
    await wait("typeof hosted!=='undefined'&&hosted&&$('newLocal')");
    await E(chatHelpers);
    await E(helpers);
    if (await E('language') !== 'uk') await E('toggleLanguage()');
    // A plan for this wish. The project that is open has notes of its own.
    const open = async (engine = router) => {
      await E("$('beatReject')?.click();window.reply={};calls.length=heard.length=problems.length=0;lift=0;quota.remaining=8;localDesk.refresh()");
      await E("{const x=blankProject(16);x.name='My song';x.tracks[3].notes=[{n:60,s:0,d:4,v:.7}];switchTo(x);tab='studio';side=true;refreshProject()};localDesk.flush()");
      await E(`coProducer.selectModel('${engine}');producerConsent.revoke();producerConsent.give('${engine}','chat');say('зроби біт у стилі Travis Scott')`);
      await wait("$('planRules')&&!$('planRules').disabled");
      await E("window.before=[JSON.stringify(p),documentStore.revision,saved.length];0");
    };
    const same = () => is("[JSON.stringify(p)===before[0],documentStore.revision===before[1],saved.length===before[2]]", [true, true, true], 'the open project and the list of projects stay as they were');
    const begin = async () => { await E("$('planModel').click()"); await wait("$('consentYes')"); await E("$('consentYes').click()"); await wait("$('beatCard')"); };

    await check('the plan offers both ways, and the consent says what leaves the computer', async () => {
      await open();
      await is("[$('planModel').textContent,$('planRules').textContent]", ['Модель напише ноти · 3 кр.', 'Швидка версія без ШІ']);
      await shot('beat-plan.png');
      await E("$('planModel').click()");
      await wait("$('chatConsent')");
      assert.match(await E("$('chatConsent').textContent"),
        /3 зовнішні запити безкоштовного рівня API OpenRouter.*3 кредити.*Написати ще раз.*опис треку, план .* ноти та вибрані звуки, які модель уже написала.*Дані ваших проєктів не передаються\. Платні моделі не підставляються/);
      await shot('beat-consent.png');
      await E("$('consentNo').click()");
      await wait("$('planRules')");
      await is("[calls.length,producerBeat.busy(),producerConsent.has('" + router + "','beat')]", [1, false, false], 'nothing without the consent, the plan is still here');
      await same();
    });

    await check('three requests with the earlier notes, a beat to hear, one new project', async () => {
      await open();
      await begin();
      await wait("$('beatSave')");
      await is("calls.map(([path])=>path)", ['blueprint', 'beat', 'beat', 'beat']);
      await is("calls.slice(1).map(([,{request,...b}])=>[Object.keys(b).sort().join(),b.model,b.consent,b.prompt,b.beat.step,b.beat.written.map(w=>w.role).join(),JSON.stringify(b.beat.plan)===JSON.stringify(plan)])",
        ['', 'drums,percussion', 'drums,percussion,bass,chords'].map((roles, step) =>
          ['beat,consent,model,prompt', router, 'external-free-beat-v2', 'зроби біт у стилі Travis Scott 64 bars', step, roles, true]));
      await is("new Set(calls.slice(1).map(c=>c[1].request)).size", 3);
      await is("[kinds(),quota.remaining]", [['done', 'done', 'done'], 4]);
      await is("maps()", [1, 1, 1, 1, 1, 1], 'every part has its notes in the small picture');
      await is("(()=>{const a=$('chatLog').getBoundingClientRect();return [document.querySelector('.beatMap'),$('beatListen')].map(e=>{const r=e.getBoundingClientRect();return r.top>=a.top&&r.bottom<=a.bottom})})()",
        [true, true], 'a finished beat is shown from its first line');
      const moves = "getComputedStyle(document.querySelector('.beatMap svg').parentElement).animationName";
      await is(moves, 'beat-in', 'new notes draw themselves in');
      await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
      await is(moves, 'none', 'not for those who asked for less motion');
      await send('Emulation.setEmulatedMedia', { features: [] });
      await is("[...document.querySelectorAll('.beatSounds')].map(e=>e.textContent)",
        ['Звуки: Набір бум-беп · Кабаса і тамбурин', 'Звуки: Різ-бас · Піаніно', 'Звуки: Флейта · М’який пад']);
      await shot('beat-ready.png');
      await same();
      await E("$('beatListen').click();[...document.querySelectorAll('.beatListen button')].at(-1).click()");
      await is("[heard.map(h=>[h[1],h[2]]),heard.every(h=>h[0].slice(0,6).every(n=>n>0))]", [[[0, 512], [448, 512]], true]);
      // With real sound: a line runs over the small picture, here from bar 29 of 32. The open song is not what is heard, so it stays dark.
      await E("previewPart=realPreview;[...document.querySelectorAll('.beatListen button')].filter(b=>/29$/.test(b.textContent))[0].click()");
      await wait("playing&&live&&$('trialLine')?.style.transform");
      await is(`(()=>{const line=$('trialLine'),at=new DOMMatrix(getComputedStyle(line).transform).m41/line.offsetWidth;
        return [at>=.87&&at<1,Math.abs(at-live.position()/512)<.03,document.querySelectorAll('.region[data-now],.ghostClip').length]})()`, [true, true, 0]);
      await E("stop();previewPart=fakePreview;0");
      await is("$('trialLine')", null, 'the line goes away with the sound');
      await E("$('beatSave').click()");
      await wait("/Створено «/.test(told())");
      await is("[saved.length-before[2],saved.at(-1).bpm,saved.at(-1).tracks[0].notes.map(n=>[n.s,n.n]).slice(0,2),p.bpm,p.name!=='My song',calls.length]", [1, 142, [[64, 36], [128, 36]], 142, true, 4]);
      assert.match(await E("saved.at(-1).log.at(-1)"), /Ноти написала модель OpenRouter Free$/);
      await is("[saved.at(-1).swing,saved.at(-1).kit,saved.at(-1).tracks.slice(0,4).map(t=>[t.inst,t.wave,t.inst==='sample'?bank[t.sample].cat:null,t.rack.map(f=>f.id+f.v).join()])[1],bank[p.tracks[3].sample].cat,p.tracks[3].inst,p.master.rack.map(f=>f.id+!!f.smooth)]",
        [.24, 2, ['synth', 'sawtooth', null, 'drive0.3'], 'Флейта', 'sample', ['limittrue']]);
      await is('problems', []);
    });

    await check('the limit of a minute: a countdown, a stop, the studio works meanwhile', async () => {
      await open(model);
      // The service refuses the request of this step once, for no credit, and says when to come again.
      await E("window.hold=0;reply.beat=(body,json)=>{if(body.beat.step===hold){hold=null;return json({error:'Сервіс ШІ просить зачекати',retry:59},429)}quota.remaining--;return json({model:body.model,parts:parts(body.beat.step)})}");
      await begin();
      await wait("$('beatCountdown')");
      await is("[calls.length,kinds()]", [2, ['waiting', 'todo', 'todo']], 'the plan was a request too');
      assert.match(await E("$('beatCountdown').textContent"), /Наступний запит через (5\d|60) с/);
      await shot('beat-wait.png');
      await E("say('зроби ще один біт у стилі drill')");
      await wait("turn()==='failed'");
      await is("[!!$('beatCard'),calls.length,/ще не збережено/.test(failed())]", [true, 2, true], 'the producer writes one beat at a time');
      await E("commit('x',()=>p.bpm=99)");
      await is("[p.bpm,!!$('beatCard')]", [99, true]);
      await E("$('beatPause').click()");
      await wait("$('beatContinue')");
      await is("[calls.length,quota.remaining,!!$('beatFill'),!!$('beatListen')]", [2, 7, false, false]);
      await E("window.hold=1;$('beatContinue').click()");
      await wait('calls.length===4');
      await wait("$('beatCountdown')");
      await is("[kinds(),$('beatListen').textContent]", [['done', 'waiting', 'todo'], "Послухати, що вже є"]);
      // The rows are in the order of the tracks: drums and percussion are written first.
      await is("maps()", [1, 0, 0, 0, 0, 1], 'only what the model has written is drawn');
      await E("heard.length=0;$('beatListen').click()");
      await is("[heard[0][0][0]>0,heard[0][0].slice(1,5)]", [true, [0, 0, 0, 0]], 'only what is written');
      await E("$('beatPause').click()");
      await wait("$('beatReject')");
      await E("$('beatReject').click()");
      await is("[!!$('beatCard'),saved.length===before[2],/Біт відкинуто/.test($('chatLog').textContent)]", [false, true, true]);
    });

    await check('an error keeps what is written, the rules can finish the beat', async () => {
      await open();
      await E("reply.beat=(body,json)=>{if(body.beat.step===2)return json({error:'Сервіс ШІ просить зачекати: забагато запитів за хвилину. Спробуйте через хвилину. Кредит повернено.'},429);quota.remaining--;return json({model:body.model,parts:parts(body.beat.step)})}");
      await begin();
      await wait("$('beatContinue')");
      await is("[$('beatError').textContent.includes('зачекати'),$('beatError').getAttribute('role'),kinds(),$('beatContinue').textContent]", [true, 'alert', ['done', 'done', 'todo'], 'Продовжити · 1 кр.']);
      await is("calls.length", 4, 'no repeat by itself');
      await shot('beat-stopped.png');
      await E("$('beatFill').click()");
      await is("[kinds(),!!$('beatSave')]", [['done', 'done', 'rules'], true]);
      await E("heard.length=0;$('beatListen').click();studio.actions.listenBeat(0,true)");
      await is("[heard[0][0][3]===heard[1][0][3],heard[0][0][0]!==heard[1][0][0]]", [true, true], 'the melody of the rules, the drums of the model');
      // One pair again: the old notes stay until the new ones are here.
      await E("reply={};lift=2;document.querySelector('.beatSteps li button').click()");
      await wait("calls.length===5&&$('beatSave')");
      await is("[calls.at(-1)[1].beat.step,calls.at(-1)[1].beat.written.map(w=>w.role)]", [0, ['bass', 'chords']]);
      await E("reply.beat=(body,json)=>json({model:body.model,parts:[]});document.querySelector('.beatSteps li button').click()");
      await wait("$('beatError')&&$('beatSave')");
      await is("[kinds(),$('beatError').textContent]", [['done', 'done', 'rules'], 'Некоректні партії біта']);
      await same();
      // A failed save loses nothing.
      await E("reply.projects=(body,json)=>json({error:'Synthetic storage failure'},413);$('beatSave').click()");
      await wait("$('beatError')?.textContent.includes('Synthetic')&&$('beatSave')");
      await E("reply={};$('beatSave').click()");
      await wait("/Створено «/.test(told())");
      await is("[saved.at(-1).tracks[0].notes[0].s,saved.length-before[2]]", [66, 1]);
      assert.match(await E("saved.at(-1).log.at(-1)"), /Без ШІ: Мелодія \+ Атмосфера$/);
    });

    await check('a beat that is finished in a closed chat waits with its first line, messages above it stay in place', async () => {
      const held = "gate=null;reply.beat=async(body,json)=>{if(body.beat.step===2)await new Promise(r=>gate=r);quota.remaining--;return json({model:body.model,parts:parts(body.beat.step)})};0";
      const seen = "(()=>{const a=$('chatLog').getBoundingClientRect();return [document.querySelector('.beatMap'),$('beatListen')].map(e=>{const r=e.getBoundingClientRect();return r.height>0&&r.top>=a.top&&r.bottom<=a.bottom})})()";
      await open();
      await E(held);
      await begin();
      await wait('gate');
      await E("press('Згорнути')");
      await is("$('aside').offsetWidth", 0);
      await E('gate()');
      await wait("$('beatSave')");
      await E('producerToggle()');
      await is(seen, [true, true], 'after the panel is opened');
      await open();
      await E(held);
      await begin();
      await wait('gate');
      // The card is far below what the user reads.
      await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 560, deviceScaleFactor: 1, mobile: false });
      await E("$('chatLog').scrollTop=0;new Promise(r=>setTimeout(r,200))");
      await E('gate()');
      await wait("$('beatSave')");
      await is("[$('chatLog').scrollTop,$('beatCard').getBoundingClientRect().top>$('chatLog').getBoundingClientRect().bottom]", [0, true]);
      await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 950, deviceScaleFactor: 1, mobile: false });
    });

    await check('facts from Wikipedia: the name of the plan, only after the consent, never a reason to fail', async () => {
      await E("window.article='Travis Scott'");
      await open();
      await is("[$('beatArticle').value,calls.length]", ['Travis Scott', 1], 'nothing is looked up before the consent');
      await E("$('planModel').click()");
      await wait("$('chatConsent')");
      await is('calls.length', 1);
      assert.match(await E("$('chatConsent').textContent"), /шукає цю назву у Вікіпедії й додає до запитів кілька речень/);
      await E("$('consentYes').click()");
      await wait("$('beatSave')");
      await is("calls.map(([path])=>path)", ['blueprint', 'reference', 'beat', 'beat', 'beat']);
      await is("[calls[1][1],calls.slice(2).every(c=>c[1].beat.facts==='His sound is dark & <b>heavy</b>.'),quota.remaining]",
        [{ name: 'Travis Scott', consent: 'external-free-beat-v2' }, true, 4]);
      await is("[$('beatAbout').querySelector('p').textContent,$('beatAbout').querySelector('a').href,$('beatAbout').querySelector('a').rel]",
        ['His sound is dark & <b>heavy</b>.', 'https://en.wikipedia.org/wiki/Travis_Scott', 'noreferrer']);
      await E("$('beatAbout').open=true");
      await shot('beat-about.png');
      // Another name of the user, and no answer from Wikipedia.
      await open();
      await E("reply.reference=(body,json)=>json({error:'Вікіпедія не відповіла.'},502);$('beatArticle').value='Metro Boomin'");
      await begin();
      await wait("$('beatSave')");
      await is("[calls[1][1].name,calls[2][1].beat.facts,!!$('beatAbout'),$('beatAlone').textContent]",
        ['Metro Boomin', '', false, 'Довідку не отримано: Вікіпедія не відповіла. Модель спирається на те, що знає сама.']);
      // An empty field asks nobody.
      await open();
      await E("$('beatArticle').value=''");
      await begin();
      await wait("$('beatSave')");
      await is("[calls.map(c=>c[0]).includes('reference'),!!$('beatAlone')]", [false, false]);
      await is('problems', []);
      await E("window.article=''");
    });

    await check('too few credits, a model without this task, and the way of the rules', async () => {
      await open(plain);
      await is("[!!$('planModel'),$('planRules').className]", [false, 'primary']);
      await open();
      await E("quota.remaining=2;localDesk.refresh()");
      await wait("$('planModel')?.disabled");
      assert.match(await E("$('aside').querySelector('.pc-notesBy').textContent"), /потрібно 3 кредити, лишилося 2/);
      await E("$('planRules').click()");
      await wait("/Створено «/.test(told())");
      await is("[calls.map(c=>c[0]),saved.length-before[2]]", [['blueprint', 'blueprint/approve'], 1]);
    });

    await check('English, a narrow window', async () => {
      await E("window.article='Travis Scott'");
      await open();
      await E('toggleLanguage()');
      await wait("$('planModel')");
      await is("[$('planModel').textContent,/[а-яіїєґ]/i.test(card('plan').textContent)]", ['The model writes the notes · 3 cr.', false]);
      await begin();
      await wait("$('beatSave')");
      await is("[$('beatSave').textContent,/[а-яіїєґ]/i.test($('beatCard').textContent)]", ['Save as a new project', false]);
      await is("$('aside').scrollWidth<=$('aside').clientWidth", true);
      await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 1, mobile: false });
      await E('mobileOpen=true;refreshProject()');
      await is("[!!$('beatCard'),document.documentElement.scrollWidth<=390]", [true, true]);
      await shot('beat-phone.png');
      await is('problems', []);
    });
  });
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
