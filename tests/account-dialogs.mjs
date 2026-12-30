import assert from 'node:assert/strict';

const helpers = `window.press=text=>{const b=[...$('modal').querySelectorAll('button')].find(b=>b.textContent===text);if(!b)throw Error('no button '+text);b.click()};
  window.buttons=()=>[...$('modal').querySelectorAll('button')].map(b=>b.textContent).filter(Boolean);
  window.heading=()=>$('modal').querySelector('h2').textContent;
  window.lines=e=>e.innerText.split('\\n').map(s=>s.trim()).filter(Boolean);
  window.choices=e=>Array.from(e.options,o=>[o.value,o.text])`;
const checker = E => async (expression, expected, message) => assert.deepEqual(await E(expression), expected, message ?? expression);
// The guest signs up without cookies, so the page stays signed in as the owner.
const register = email => `fetch('/api/register',{method:'POST',credentials:'omit',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({name:'Guest',email:'${email}',password:'guest-of-the-song'})}).then(r=>r.status)`;

// Sharing, VST3 and the paid report. Starts with an open project of a signed-in user.
export async function checkAccountDialogs(E, wait) {
  const is = checker(E);
  await E(helpers);
  if (await E('language') !== 'uk') await E('toggleLanguage()');
  await is(register('a&b@studio.invalid'), 200);
  await E("localDesk.flush().then(()=>localDesk.reloadRows())");

  // Sharing
  await E('sharing()');
  await is('[heading(),buttons()]', ['Поділитися проєктом', ['Проєкт зі звуками · JSON', 'Додати редактора']]);
  await is("$('modal').innerText.includes('Редактор отримає весь проєкт із записами у своєму акаунті на цьому сервері. Зміни оновлюються під час паузи. Одночасні правки не об’єднуються.')", true);
  await is("[$('memberEmail').type,$('memberEmail').placeholder,$('memberEmail').value]", ['email', 'Email', '']);
  await E("window.saved=[];window.realDownload=download;download=(...a)=>saved.push(a);press('Проєкт зі звуками · JSON');download=realDownload");
  await is("[saved.length,saved[0][0]===p.name+'.json',saved[0][1]===projectFile(p),saved[0][2],$('modal').open]", [1, true, true, 'application/json', true]);
  await E("$('memberEmail').value='nobody@studio.invalid';press('Додати редактора')");
  await wait("$('err').textContent");
  await is("[$('err').textContent,$('modal').open,$('memberEmail').value]", ['Потрібен інший зареєстрований користувач цього сервера.', true, 'nobody@studio.invalid'], 'an error keeps the address');
  await E("$('memberEmail').value=' A&B@studio.invalid ';press('Додати редактора')");
  await wait("$('modal').innerText.includes('a&b@studio.invalid')");
  await is("[buttons().slice(-1),$('memberEmail').value,$('err').textContent,[...$('modal').querySelectorAll('b.grow')].map(e=>e.textContent)]",
    [['Закрити доступ'], '', '', ['a&b@studio.invalid']]);
  await E("$('modal').close();sharing()");
  await is("[...$('modal').querySelectorAll('b.grow')].map(e=>e.textContent)", ['a&b@studio.invalid'], 'the list comes from the server');
  await E("press('Закрити доступ')");
  await wait("$('modal').open&&!$('modal').querySelector('b.grow')");
  await is('buttons()', ['Проєкт зі звуками · JSON', 'Додати редактора']);
  await E("$('modal').close()");
  // A guest can only take a copy, also a project that was never saved.
  await E("window.row=localDesk.rows().find(r=>r.id===localDesk.active().id);row.shared=true;sharing()");
  await is('[heading(),buttons()]', ['Поділитися проєктом', ['Проєкт зі звуками · JSON']]);
  await E("$('modal').close();row.shared=false;window.realActive=localDesk.active;localDesk.active=()=>undefined;sharing()");
  await is('buttons()', ['Проєкт зі звуками · JSON']);
  // The answer for a project that is not open any more does not show its members.
  await E(`$('modal').close();localDesk.active=realActive;window.realApi=localDesk.api;
    localDesk.api=()=>new Promise(ok=>window.answer=ok);window.late=sharing();0`);
  await wait('window.answer');
  await E("localDesk.active=()=>({id:'other'});answer([{name:'x',email:'x@studio.invalid'}]);late.then(()=>{localDesk.active=realActive;localDesk.api=realApi})");
  await is("$('modal').open", false);

  // VST3
  await E('vstPanel(3)');
  await is("[heading(),buttons(),$('modal').querySelectorAll('select').length]", ['VST3', [], 0]);
  await is("$('modal').innerText.includes('Запусти Start-VST3.cmd для локального рендера в Windows. Потрібні Python 3.12, Pedalboard і встановлені VST3 у Common Files.')", true);
  await E(`$('modal').close();window.oldName=p.tracks[3].name;p.tracks[3].name='<b>Lead';localDesk.profile().vst=['Synth <i>','Echo'];
    window.before=JSON.stringify(p);window.steps=()=>editHistory.past.length;window.start=steps();
    window.calls=[];localDesk.api=(path,method,body)=>path==='vst'?new Promise((ok,no)=>{calls.push(body);window.answer=ok;window.refuse=no}):realApi(path,method,body);
    window.tone=()=>{const b=new AudioBuffer({length:4410,numberOfChannels:2,sampleRate:44100});b.getChannelData(0).fill(.1);return b64(new Uint8Array(audioWav(b,16)))};
    vstPanel(3)`);
  await is("[heading(),lines($('modal')).includes('Рендер із початковим пресетом на нову аудіодоріжку. До 110 с разом із затуханням. Оригінал буде вимкнено.')]", ['VST3 · <b>Lead', true]);
  await is("[choices($('nativePlugin')),choices($('nativeMode')),$('nativeMode').value,buttons()]",
    [[['0', 'Synth <i>'], ['1', 'Echo']], [['instrument', 'MIDI → VST3'], ['effect', 'FX']], 'instrument', ['Рендер']]);
  await E("p.tracks[3].notes=[{n:60,s:1,d:2,v:.5},{n:62,s:4,d:4,v:.5,muted:true}];p.swing=.25;before=JSON.stringify(p);$('nativePlugin').value='1';$('nativeRender').click()");
  await wait('calls.length');
  await is("[$('nativeRender').disabled,$('nativeRender').textContent]", [true, 'Обробка…']);
  await is("[calls[0].kind,calls[0].plugin,calls[0].duration===projectSecs(p)+2,calls[0].notes]",
    ['instrument', 1, true, [[60, await E('1.25*unit(p)'), await E('3.25*unit(p)'), 0.5]]], 'swing is applied and muted notes are left out');
  await E("refuse(Error('Плагін <b>'))");
  await wait("$('err').textContent");
  await is("[$('err').textContent,$('nativeRender').disabled,$('nativeRender').textContent,JSON.stringify(p)===before]", ['Плагін <b>', false, 'Рендер', true]);
  await E("$('nativeRender').click()");
  await wait('calls.length===2');
  await E('answer({audio:tone()})');
  await wait("!$('modal').open");
  await is("[p.tracks.at(-1).name,p.tracks.at(-1).inst,p.tracks.at(-1).notes[0].d===bars(p)*16,p.tracks[3].mute,editorSelection.track===p.tracks.length-1,pane,steps()-start]",
    ['<b>Lead · Echo', 'audio', true, true, true, 'audio', 1]);
  await is("bank[p.tracks.at(-1).notes[0].src].name", 'Echo.wav');
  await E('recall()');
  await is('JSON.stringify(p)===before', true, 'one undo');
  // An audio track can only take an effect, the sound of the track is sent.
  await E("p.tracks[4].inst='audio';window.kept=p.tracks[4].notes;p.tracks[4].notes=[];vstPanel(4)");
  await is("[choices($('nativeMode')),$('nativeMode').value]", [[['effect', 'FX']], 'effect']);
  await E("p.tracks[4].notes=kept;p.tracks[4].inst=JSON.parse(before).tracks[4].inst;$('modal').close();vstPanel(3);$('nativeMode').value='effect';$('nativeRender').click()");
  await wait('calls.length===3');
  await is("[calls[2].kind,'notes' in calls[2],atob(calls[2].audio.slice(0,8)).slice(0,4)]", ['effect', false, 'RIFF']);
  // Closing the dialog cancels: a late answer adds nothing.
  await E("window.count=p.tracks.length;$('modal').close();answer({audio:tone()});new Promise(ok=>setTimeout(ok,120))");
  await is('[p.tracks.length-count,steps()-start]', [0, 0]);
  await E("vstPanel(3);p.tracks[3].lock=true;$('nativeRender').click()");
  await wait("$('err').textContent");
  await is("[$('err').textContent,$('nativeRender').disabled,calls.length]", ['Доріжку заблоковано', false, 3]);
  await E("$('modal').close();p.tracks[3].lock=false;window.tempo=p.bpm;p.bpm=40;window.long=p.sections;p.sections=[{id:'v',start:0,bars:40}];vstPanel(3);$('nativeRender').click()");
  await wait("$('err').textContent");
  await is("[$('err').textContent,calls.length]", ['VST3 · 110 s / 80 tracks', 3]);
  // A real edit, so that the report below reads this state and not a save from the middle of the test.
  await E("$('modal').close();commit('Test',()=>{p.bpm=tempo;p.sections=long;p.swing=0;p.tracks[3].notes=[];p.tracks[3].name=oldName})");

  // The report costs one credit of the day.
  await E("window.left=localDesk.profile().quota.remaining;localDesk.flush().then(()=>localDesk.analyze())");
  const report = await E("lines($('modal'))");
  assert.deepEqual([report[0], report.at(-1)], ['Аранжування · −1 кредит', 'Розраховано за подіями, M/S та фейдерами збереженої версії. Аудіосигнал і піки не вимірюються.']);
  assert.match(report[1], /^0 з \d+ доріжок активні$/);
  assert.match(report[2], /^Порожні такти: (\d+) з \1\. Майстер: \d+%\. Фейдери вище 100%: 0\.$/);
  await is("[$('modal').querySelector('h3').textContent,left-localDesk.profile().quota.remaining]", [report[1], 1]);
  await E("$('modal').close()");

  // The same dialogs in English
  await E('toggleLanguage()');
  await E('sharing()');
  await is('[heading(),buttons()]', ['Share project', ['Project with audio · JSON', 'Add editor']]);
  await is("$('modal').innerText.includes('Editors on this server can access the full project and recordings. Updates sync when idle. Simultaneous edits are not merged.')", true);
  await is("/[А-Яа-яІіЇїЄє]/.test($('modal').innerHTML)", false);
  // The report loaded the profile again, without the plug-ins of this test.
  await E("$('modal').close();localDesk.profile().vst=['Echo'];vstPanel(3)");
  await is("[buttons(),$('modal').innerText.includes('Render the default preset to a new audio track. Up to 110 s including tail. The original will be muted.')]", [['Render'], true]);
  await E("$('modal').close();delete localDesk.profile().vst;vstPanel(3)");
  await is("$('modal').innerText.includes('Run Start-VST3.cmd on Windows. Requires Python 3.12, Pedalboard and installed Common Files VST3 plugins.')", true);
  await E("$('modal').close();localDesk.api=realApi;localDesk.analyze()");
  const english = await E("lines($('modal'))");
  assert.deepEqual([english[0], /^0 of \d+ tracks active$/.test(english[1]), /[А-Яа-яІіЇїЄє]/.test(english.join())], ['Arrangement · −1 credit', true, false], english.join('\n'));
  await E("$('modal').close();toggleLanguage();localDesk.flush()");
  console.log('PASS sharing, VST3 and the paid report in both languages');
}

// Sharing without a server and the notice about a second tab.
export async function checkOfflineDialogs(E) {
  const is = checker(E), initial = await E('language');
  await E(helpers);
  if (initial !== 'uk') await E('toggleLanguage()');
  await E('sharing()');
  await is('[heading(),buttons()]', ['Поділитися проєктом', ['Проєкт зі звуками · JSON']]);
  await is("$('modal').innerText.includes('Інший користувач може імпортувати цю копію. Спільне редагування доступне на локальному сервері.')", true);
  await E("$('modal').close();showSaveNotice({original:'<b>A',copy:'\"B\" & c'})");
  const notice = "[lines($('saveNotice')),$('saveNotice').getAttribute('role'),$('saveNotice').querySelectorAll('b').length]";
  await is(notice, [['Проєкт змінено в іншій вкладці', 'Обидві версії збережено. Зміни з іншої вкладки: «<b>A». Зміни з цієї вкладки: «"B" & c».', 'Зрозуміло'], 'alert', 1]);
  await E('toggleLanguage()');
  await is(notice, [['This project was changed in another tab', 'Both versions are saved. Changes from the other tab: «<b>A». Changes from this tab: «"B" & c».', 'Got it'], 'alert', 1]);
  await E("showSaveNotice({original:'A',copy:'B',removed:true})");
  await is("lines($('saveNotice'))[1]", 'Both versions are saved. Changes from the other tab: «A» (in the trash). Changes from this tab: «B».');
  await E('sharing()');
  await is("[heading(),buttons(),$('modal').innerText.includes('Import the file on another computer. Shared editing requires the local server.')]", ['Share project', ['Project with audio · JSON'], true]);
  await E("$('modal').close();toggleLanguage()");
  await is("lines($('saveNotice'))[1]", 'Обидві версії збережено. Зміни з іншої вкладки: «A» (у кошику). Зміни з цієї вкладки: «B».');
  await E("refreshProject();$('saveNotice').querySelector('button').click()");
  await is("[!!$('saveNotice'),saveNotice]", [false, null]);
  await E('refreshProject()');
  await is("!!$('saveNotice')", false, 'a closed notice stays closed');
  if (initial !== 'uk') await E('toggleLanguage()');
  console.log('PASS offline sharing and the notice about a second tab in both languages');
}

// The frame around the sign-in form.
export async function checkSignInFrame(E) {
  const is = checker(E);
  await is("document.querySelector('.gate .signature').textContent", 'UNIVERSAL / STUDIO 0.18 LOCAL');
  await is("document.querySelector('.gate .signature span').textContent", '0.18 LOCAL');
  await is("document.querySelectorAll('.gate .gateArt svg.soundArt[aria-hidden=true] path').length", 34);
  await is("[...document.querySelectorAll('.gate .gateArt path')].filter((e,i)=>[0,33].includes(i)).map(e=>[e.getAttribute('d'),e.getAttribute('opacity'),e.getAttribute('stroke')])", [
    ['M0 51 C60 42,68 118,117 47 S175 39,212 62 S268 13,310 49', '0.28', 'url(#tide)'],
    [await E("'M0 '+(51-33*.35)+' C60 '+(42+33*.82)+',68 '+(118-33*3.35)+',117 '+(47-33*.77)+' S175 '+(39+33*2.7)+',212 '+(62-33*1.1)+' S268 '+(13+33*2.2)+',310 49'"), await E("String(.28+33*.009)"), 'url(#tide)'],
  ]);
  await is("[...document.querySelectorAll('.gate stop')].map(e=>[e.getAttribute('stop-color'),e.getAttribute('offset'),e.getAttribute('stop-opacity')])",
    [['#aa79ff', null, '0'], ['#9f75fe', '.23', null], ['#e4d7ff', '.5', null], ['#8f89ff', '.76', null], ['#8a7fff', '1', '0']]);
  const box = "(()=>{const r=e=>{const b=document.querySelector(e).getBoundingClientRect();return [b.left,b.top,b.width,b.height].map(Math.round)};return ['.gate section','.signature','#language','.gateArt svg','.gate h1','#access'].map(r)})()";
  const before = await E(`[language,$('language').textContent,$('language').title,$('language').getAttribute('aria-label')]`);
  assert.deepEqual(before, ['uk', 'EN', 'Перейти на англійську · English', 'Перейти на англійську · English']);
  await E("$('access').elements.email.value='typed@studio.invalid';$('language').focus();$('language').click()");
  await is("[language,$('language').textContent,$('language').title,document.activeElement===$('language'),$('access').elements.email.value]",
    ['en', 'УКР', 'Switch to Ukrainian · Українська', true, 'typed@studio.invalid'], 'the language changes without losing the form or the focus');
  await E("$('language').click();$('access').elements.email.value=''");
  console.log('PASS frame of the sign-in page, language switch keeps the form');
  return E(box);
}
