import assert from 'node:assert/strict';

const escape = async send => {
  for (const type of ['keyDown', 'keyUp'])
    await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
};

// Dialogs of the open project: every button and field, both languages, names with HTML in them.
export async function checkDialogs(E, send, wait) {
  const initial = await E('language');
  if (initial !== 'uk') await E('toggleLanguage()');
  await E(`(()=>{const x=blankProject(12);
    x.sections=[{id:'i',start:0,bars:4,title:'<b>Вступ'},{id:'v',start:4,bars:4,plain:true},{id:'h',start:8,bars:4}];
    x.tracks[2].name='<i>"A" & б';x.tracks[1].notes=[{n:40,s:64,d:4,v:.8}];x.lyrics={4:'text'};
    switchTo(x,[],false);
    window.press=text=>{const b=[...$('modal').querySelectorAll('button')].find(b=>b.textContent===tr(text));if(!b)throw Error('no button '+text);b.click()};
    window.enter=(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))};
    window.fields=()=>[...$('modal').querySelectorAll('input,select')];
    window.buttons=()=>[...$('modal').querySelectorAll('button')].map(b=>b.textContent).filter(Boolean);
    window.heading=()=>$('modal').querySelector('h2').textContent;
    window.steps=()=>editHistory.past.length})()`);
  const is = async (expression, expected, message) => assert.deepEqual(await E(expression), expected, message ?? expression);

  // Track options
  await E('trackOptions(2)');
  await is("[heading(),fields()[0].value,fields()[0].maxLength]", ['<i>"A" & б', '<i>"A" & б', 56]);
  await is('buttons()', ['Зберегти назву', 'Зробити копію', 'Заблокувати', 'VST3', 'Очистити'], 'a track of the starting set cannot be removed');
  await E("fields()[0].value='  ';press('Зберегти назву')");
  await is("[$('modal').open,$('err').textContent!=='',steps()]", [true, true, 0], 'an empty name is refused');
  await E("fields()[0].value=' Нова <b> ';press('Зберегти назву')");
  await is("[$('modal').open,p.tracks[2].name,steps()]", [false, 'Нова <b>', 1]);
  await E("trackOptions(2);press('Заблокувати')");
  await is("[$('modal').open,p.tracks[2].lock]", [false, true]);
  await E("trackOptions(2);fields()[0].value='x';press('Зберегти назву')");
  await is("[$('modal').open,p.tracks[2].name]", [true, 'Нова <b>'], 'a locked track keeps its name');
  await E("press('Очистити')");
  await is("$('modal').open", true, 'a locked track is not cleared');
  await E("press('Розблокувати')");
  await is('p.tracks[2].lock', false);
  await E("window.confirm=()=>false;trackOptions(1);press('Очистити')");
  await is("[p.tracks[1].notes.length,$('modal').open]", [1, true], 'cleared only after a confirmation');
  await E("window.confirm=()=>true;press('Очистити')");
  await is("[p.tracks[1].notes.length,$('modal').open]", [0, false]);
  await E('recall()');
  await E("trackOptions(1);press('Зробити копію')");
  await is('[p.tracks.at(-1).name.endsWith(" · 2"),p.tracks.at(-1).notes.length,p.tracks.at(-1).mute,editorSelection.track===p.tracks.length-1]', [true, 1, true, true]);
  await E("window.count=p.tracks.length;trackOptions();press('Видалити доріжку')");
  await is('[count-p.tracks.length,p.tracks.some(t=>t.name.endsWith(" · 2"))]', [1, false]);
  await E("trackOptions(1);press('VST3')");
  await is("[heading().startsWith('VST3'),$('modal').open]", [true, true]);
  await E("$('modal').close()");

  // New track
  await E("addTrack()");
  await is('fields()[0].value', 'synth');
  await is("Array.from(fields()[0].options,o=>o.value)", await E('Object.keys(instruments)'));
  await E("window.count=p.tracks.length;fields()[0].value='drum';fields()[1].value='Бочка';press('Створити')");
  await is("[p.tracks.length-count,p.tracks.at(-1).name,p.tracks.at(-1).inst,pane,$('modal').open]", [1, 'Бочка', 'drum', 'notes', false]);
  await E("addTrack();fields()[0].value='audio';press('Створити')");
  await is('[p.tracks.at(-1).inst,p.tracks.at(-1).name===instruments.audio,pane]', ['audio', true, 'audio'], 'the name is optional');

  // Structure
  const sections = "p.sections.map(z=>[z.plain?'plain':z.id,z.start,z.bars,z.title??''])";
  await E('editSections()');
  await is('fields().map(e=>e.value)', ['<b>Вступ', 'i', '', 'plain', '', 'h']);
  await is("buttons().filter(b=>b==='↑').length", 2, 'the first section cannot move up');
  await E("window.before=steps();enter(fields()[2],' Куплет ')");
  await is('[p.sections[1].title,steps()-before]', ['Куплет', 1], 'one edit for a whole title');
  await E("enter(fields()[3],'b')");
  await is('[p.sections[1].id,p.sections[1].plain]', ['b', false]);
  await E("enter(fields()[3],'plain')");
  await is('[p.sections[1].id,p.sections[1].plain]', ['v', true]);
  await E("p.tracks[1].lock=true;press('↑')");
  await is(`[$('err').textContent!=='',p.sections[1].start]`, [true, 4], 'a locked track stops the move');
  await E("p.tracks[1].lock=false;press('↑')");
  await is(sections, [['plain', 0, 4, 'Куплет'], ['i', 4, 4, '<b>Вступ'], ['h', 8, 4, '']]);
  await is("[p.tracks[1].notes[0].s,p.lyrics[0],$('modal').open,fields()[0].value]", [0, 'text', true, 'Куплет'], 'the dialog shows the new order');
  await E("press('Повторити секцію')");
  await is('[bars(p),p.sections.at(-1).title,p.tracks[1].notes.map(n=>n.s),fields().length]', [16, 'Куплет', [0, 192], 8]);
  await E("press('+ 4 порожні такти')");
  await is('[bars(p),fields().length]', [20, 10]);
  await E("p.sections.at(-1).bars=493;window.before=steps();press('+ 4 порожні такти')");
  await is('[bars(p),steps()-before]', [509, 0], 'the longest song');
  await E("recall();$('modal').close()");

  // Fragment: copy, cut and paste a bar or a section
  await E("p.tracks[2].name='<b>Lead';p.tracks[2].notes=[{n:60,s:0,d:4,v:.7},{n:62,s:20,d:4,v:.7}];focusTrack(2,0);scope='bar';clipboardNotes=undefined;clipTools()");
  await is("[heading().endsWith('<b>Lead'),fields()[0].value,Array.from(fields()[0].options,o=>o.value),buttons().length]", [true, 'bar', ['bar', 'section'], 3]);
  await E("press('Копіювати')");
  await is("[$('modal').open,clipboardNotes.notes.length,clipboardNotes.d]", [false, 1, 16]);
  await E("bar=1;clipTools();fields()[0].value='section';press('Вирізати')");
  await is('[clipboardNotes.notes.map(n=>n.s),clipboardNotes.d,p.tracks[2].notes.length]', [[0, 20], 64, 0]);
  await E("clipTools();press('Копіювати')");
  await is("[$('modal').open,$('err').textContent!=='']", [true, true], 'an empty fragment is refused');
  await is("[...$('modal').querySelectorAll('button')].at(-1).textContent.includes('Lead · 4')", true, 'the clipboard is shown');
  await E("[...$('modal').querySelectorAll('button')].at(-1).click()");
  await is("[$('modal').open,p.tracks[2].notes.map(n=>n.s)]", [false, [16, 36]]);
  await E("previewPart=((original)=>(...a)=>{window.heard=a.slice(1);previewPart=original})(previewPart);clipTools();fields()[0].value='bar';press('Слухати разом')");
  await is("[heard,$('modal').open]", [[16, 32], false]);

  // Loop range
  await E('customCycle=null;bar=2;cycleDialog()');
  await is('fields().map(e=>[e.value,e.min,e.max])', [['3', '1', '16'], ['6', '1', '16']]);
  for (const [a, b] of [[4, 3], [0, 2], [1, 17], ['', 4], [1.5, 4]]) {
    await E(`fields()[0].value='${a}';fields()[1].value='${b}';press('Цикл')`);
    await is("[$('modal').open,$('err').textContent!=='',customCycle]", [true, true, null], a + ' to ' + b);
  }
  await E("fields()[0].value='5';fields()[1].value='6';press('Цикл')");
  await is("[$('modal').open,customCycle,loopMode,loop,bar,cycleRange()]", [false, [5, 6], 'range', true, 4, [64, 96]]);

  // Notes
  await E("p.memo='</textarea><b>';journal()");
  await is("[$('sessionNote').value,$('sessionNote').maxLength]", ['</textarea><b>', 16000]);
  await E("window.before=steps();press('Зберегти')");
  await is("[$('modal').open,steps()-before]", [false, 0], 'no edit without a change');
  await E("journal();$('sessionNote').value='Ідея\\n1:20';press('Зберегти')");
  await is('[p.memo,steps()-before]', ['Ідея\n1:20', 1]);

  await checkSessionDialogs(E, send, wait, is);

  await E("p.tracks.at(-1).name='Take';p.tracks[2].name='Lead';p.memo='';clipboardNotes.name='Lead'");
  const texts = "(()=>{const out=[];for(const open of [()=>trackOptions(p.tracks.length-1),addTrack,editSections,clipTools,cycleDialog,journal]){open();out.push(heading()+' '+buttons().join(' ')+' '+fields().map(e=>e.placeholder??'').join(' '));$('modal').close()}return out.join(' ')})()";
  assert.match(await E(texts), /Видалити доріжку.*Створити.*Повторити секцію.*Вирізати.*Цикл.*Зберегти/);
  await E('toggleLanguage()');
  const english = await E(texts);
  if (initial === 'uk') await E('toggleLanguage()');
  assert.ok(!/[А-Яа-яІіЇїЄє]/.test(english), 'English dialogs: ' + english);
  console.log('PASS track options, new track, song structure, fragment, loop range and notes dialogs in both languages');
}

// Session history, trash, sound details and the text brief.
async function checkSessionDialogs(E, send, wait, is) {
  const closed = "!$('modal').open";
  await E(`window.html='<b>x</b>';
    window.text=()=>$('modal').innerText;
    window.names=()=>[...$('modal').querySelectorAll('.row > .grow')].map(e=>e.textContent);
    window.tags=()=>$('modal').querySelectorAll('.v b b, span b, .pre b, h2 b').length;
    window.nth=(text,i)=>[...$('modal').querySelectorAll('button')].filter(b=>b.textContent===tr(text))[i]`);

  // Session history
  await E("p.bpm=90;commit(html,()=>p.bpm=91);commit('Друга',()=>p.bpm=92);window.before=steps();timelineHistory()");
  await is("[heading(),names().slice(0,2),tags(),buttons().length-before,new Set(buttons()).size]",
    ['Історія сеансу', ['Друга', '<b>x</b>'], 0, 0, 1], 'the newest edit is the first');
  await escape(send);
  await wait(closed);
  await is('[p.bpm,steps()-before]', [92, 0], 'Escape changes nothing');
  await E("timelineHistory();$('modal').querySelector('button').click()");
  await is("[$('modal').open,p.bpm]", [false, 92]);
  await E("timelineHistory();[...$('modal').querySelectorAll('.row .grow + button')][1].click()");
  await is("[$('modal').open,p.bpm,steps()-before]", [false, 90, -2], 'back to the state before the chosen edit');
  await E("recall(0,true)");
  await is('p.bpm', 92, 'the rewind is one step');
  await E("window.kept=[...editHistory.past];editHistory.reset();timelineHistory()");
  await is("[text().includes('Історія поки порожня'),buttons().length]", [true, 0]);
  await E("$('modal').close();editHistory.reset(kept)");

  // Trash of the offline page
  await E(`(async()=>{window.oldTrash=archived;archived=[];
    for(const [id,name] of [['t-two','Два'],['t-one',html]]){
      const x=Object.assign(blankProject(8),{id,name});
      listRow({id,x,history:[],updated:1,removed:Date.UTC(2026,0,15,12)});
      await changeRow(id,row=>row);
    }
    navTo('projects');await showSection('trash');
    window.page=()=>$('main').innerText;
    window.trashed=()=>[...document.querySelectorAll('.hm-trashRow b')].map(e=>e.textContent);
    window.bin=(i,op)=>document.querySelectorAll('.hm-trashRow')[i].querySelector('[data-do='+op+']')})()`);
  await is("[trashed(),document.querySelectorAll('.hm-trashRow b b').length,[...document.querySelectorAll('.hm-trashRow button')].map(b=>b.textContent)]",
    [['<b>x</b>', 'Два'], 0, ['Відновити', 'Видалити назавжди', 'Відновити', 'Видалити назавжди']]);
  await is("[page().includes('Офлайн-копії зберігаються до ручного очищення.'),page().includes('15.01.26')]", [true, true]);
  await E("window.asked='';window.confirm=question=>{asked=question;return false};bin(1,'purge').click()");
  // React draws the button again a moment after the answer.
  await wait("asked&&!bin(1,'purge').disabled");
  await is("[asked,archived.length]", ['Видалити назавжди? Два', 2], 'deleted only after a confirmation');
  await E("window.change=changeRow;changeRow=()=>new Promise((ok,no)=>window.refuse=()=>no(Error('Помилка <b>')));bin(0,'restore').click()");
  await wait("bin(0,'restore').disabled");
  await is("[...document.querySelectorAll('.hm-trashRow button')].map(b=>b.disabled)", [true, false, false, false], 'no second click while it works');
  await E('refuse();changeRow=change');
  await wait("$('toast').className==='visible'&&!bin(0,'restore').disabled");
  await is("[$('toast').textContent,trashed().length]", ['Помилка <b>', 2], 'an error keeps the project in the trash');
  await E("bin(0,'restore').click()");
  await wait('trashed().length===1');
  await is("[archived.map(r=>r.id),projects.some(r=>r.id==='t-one'&&!r.removed)]", [['t-two'], true]);
  await E("window.confirm=()=>true;bin(0,'purge').click()");
  await wait('!trashed().length');
  const stored = "Promise.all(['t-one','t-two'].map(id=>request(store('music').get(id)).then(Boolean)))";
  await is(stored, [true, false], 'deleted from the database');
  await is("page().includes('Кошик порожній')", true);
  await E("changeRow('t-one',row=>({...row,removed:1})).then(()=>projectRows.purge('t-one')).then(()=>showSection('mine')).then(()=>{archived=oldTrash;navTo('studio')})");
  await is(stored, [false, false]);

  // Sound details: the library is read-only, own sounds have tags, a root note and a tempo
  await E("window.piece=Object.values(bank).find(e=>e.id.startsWith('v')&&!e.parts);info(piece.id)");
  await is("[heading()===soundName(piece),$('modal').querySelector('.pre').textContent===credit(piece),fields().length,buttons().length]", [true, true, 0, 0]);
  await escape(send);
  await wait(closed);
  await E(`bank.utest={id:'utest',name:html,cat:'Власні',tags:'"a" <i>',n:61,bpm:null,data:new Uint8Array(4)};info('utest')`);
  await is("[heading(),$('modal').querySelector('.pre').textContent,tags()]", ['<b>x</b>', '<b>x</b> · "a" <i>', 0]);
  await is('fields().map(e=>[e.id,e.type,e.value])', [['tag', 'text', '"a" <i>'], ['root', 'number', '61'], ['speed', 'number', '']]);
  await E("$('tag').value='x';$('modal').querySelector('button').click()");
  await is("[$('modal').open,bank.utest.tags]", [false, '"a" <i>'], 'closed without saving');
  await E("info('utest');$('tag').value='<b>бас';$('root').value='300';$('speed').value='95.5';press('Записати')");
  await wait(closed);
  await is("request(store('audio').get('utest')).then(e=>[e.tags,e.n,e.bpm,bank.utest.tags])", ['<b>бас', 127, 95.5, '<b>бас']);
  await E("info('utest')");
  await is('fields().map(e=>e.value)', ['<b>бас', '127', '95.5']);
  await E("$('modal').close()");

  // Text brief
  await E(`p.lyrics[0]=html;Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{if(window.refused)throw Error();window.copied=t}}});
    promptPanel()`);
  await is("[heading(),$('veena').value===veena(),$('veena').value.includes(html),$('veena').style.minHeight,buttons()]",
    ['Бриф проєкту', true, true, '320px', ['Копіювати']]);
  await E("press('Копіювати')");
  await wait("$('err').textContent");
  await is("[copied===veena(),$('err').textContent,$('modal').open]", [true, 'Скопійовано', true]);
  await is("(async()=>{$('veena').value='Свій текст';press('Копіювати');await 0;return [copied,$('veena').selectionEnd]})()", ['Свій текст', 10], 'an edited brief is copied');
  await E("$('err').textContent='';window.refused=true;document.execCommand=()=>false;press('Копіювати')");
  await wait("$('err').textContent");
  await is("$('err').textContent", 'Натисніть Ctrl+C');
  await E("$('err').textContent='';document.execCommand=()=>true;press('Копіювати')");
  await wait("$('err').textContent");
  await is("$('err').textContent", 'Скопійовано', 'the old way of copying');
  await E('delete document.execCommand;delete navigator.clipboard;delete window.refused');
  await escape(send);
  await wait(closed);

  // The same dialogs in English
  await E("p.lyrics[0]='';bank.utest.name='Own';bank.utest.tags='';toggleLanguage()");
  await is("(timelineHistory(),[heading(),buttons()[0]])", ['Session history', 'Rewind']);
  await E("$('modal').close();window.kept=[...editHistory.past];editHistory.reset();timelineHistory()");
  await is("text().includes('History is empty')", true);
  await E("$('modal').close();editHistory.reset(kept);navTo('projects')");
  await E("syncOffline().then(()=>{window.oldTrash=archived;archived=[{id:'t',name:'Own',removed:Date.UTC(2026,0,15,12)}];showSection('trash')})");
  await is("[[...document.querySelectorAll('.hm-trashRow button')].map(b=>b.textContent),page().includes('Offline copies are kept until removed manually.'),page().includes('15/01/2026')]",
    [['Restore', 'Delete permanently'], true, true]);
  await E("archived=[];showSection('trash')");
  await is("page().includes('Trash is empty')", true);
  await E("archived=oldTrash;showSection('mine').then(()=>{navTo('studio');info('utest')})");
  await is("[$('modal').textContent.replace(/\\s+/g,' ').trim(),/[А-Яа-яІіЇїЄє]/.test($('modal').innerHTML)]",
    ['OwnOwn · user import, check rightsTags MIDI root note One-bar BPM Save', false]);
  await E("$('modal').close();promptPanel()");
  await is("[heading(),buttons(),$('veena').value===veena()]", ['Project brief', ['Copy'], true]);
  await E("$('modal').close();toggleLanguage();delete bank.utest;request(store('audio','readwrite').delete('utest')).then(()=>0)");
  console.log('PASS session history, trash, sound details and text brief dialogs in both languages');
}

// The trash on the server. Starts with an empty project list, the last deleted project is the first row.
export async function checkHostedTrash(E, wait) {
  const row = "document.querySelector('.hm-card[data-id]')", names = "[...document.querySelectorAll('.hm-trashRow b')].map(e=>e.textContent)";
  const bin = "localDesk.api('library/bin','POST',{}).then(rows=>rows.map(r=>r.name))";
  const deleted = await E(bin);
  assert.ok(deleted.length);
  await E("window.confirm=()=>true;showSection('trash')");
  assert.deepEqual(await E(`[${names},$('main').innerText.includes('Проєкти зберігаються у кошику 30 днів.')]`), [deleted, true]);
  await E("document.querySelector('.hm-trashRow [data-do=restore]').click()");
  await wait(`document.querySelectorAll('.hm-trashRow').length===${deleted.length - 1}`);
  assert.deepEqual(await E(bin), deleted.slice(1));
  await E("showSection('mine')");
  await wait(row);
  assert.equal(await E("document.querySelector('.hm-name').textContent===tr('Почати з біта')&&document.querySelector('.hm-open .hm-name').textContent"), deleted[0]);
  await E("document.querySelector('[data-do=trash]').click()");
  await wait(`!${row}`);
  await E("showSection('trash')");
  for (let left = deleted.length; left; left--) {
    await wait(`document.querySelectorAll('.hm-trashRow').length===${left}`);
    await E("document.querySelector('.hm-trashRow [data-do=purge]').click()");
  }
  await wait("$('main').innerText.includes('Кошик порожній')");
  assert.deepEqual(await E(bin), []);
  await E("showSection('mine')");
  console.log('PASS trash on the server: restore, delete forever, empty');
}
