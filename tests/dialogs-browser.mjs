import assert from 'node:assert/strict';

// Track and structure dialogs: every button and field, both languages, names with HTML in them.
export async function checkDialogs(E) {
  const initial = await E('language');
  if (initial !== 'uk') await E('toggleLanguage()');
  await E(`(()=>{const x=blankProject(12);
    x.sections=[{id:'i',start:0,bars:4,title:'<b>Вступ'},{id:'v',start:4,bars:4,plain:true},{id:'h',start:8,bars:4}];
    x.tracks[2].name='<i>"A" & б';x.tracks[1].notes=[{n:40,s:64,d:4,v:.8}];x.lyrics={4:'text'};
    switchTo(x,[],false);
    window.press=text=>{const b=[...$('modal').querySelectorAll('button')].find(b=>b.textContent===tr(text));if(!b)throw Error('no button '+text);b.click()};
    window.put=(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))};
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
  await E("window.before=steps();put(fields()[2],' Куплет ')");
  await is('[p.sections[1].title,steps()-before]', ['Куплет', 1], 'one edit for a whole title');
  await E("put(fields()[3],'b')");
  await is('[p.sections[1].id,p.sections[1].plain]', ['b', false]);
  await E("put(fields()[3],'plain')");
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

  await E("p.tracks.at(-1).name='Take';p.tracks[2].name='Lead';p.memo='';clipboardNotes.name='Lead'");
  const texts = "(()=>{const out=[];for(const open of [()=>trackOptions(p.tracks.length-1),addTrack,editSections,clipTools,cycleDialog,journal]){open();out.push(heading()+' '+buttons().join(' ')+' '+fields().map(e=>e.placeholder??'').join(' '));$('modal').close()}return out.join(' ')})()";
  assert.match(await E(texts), /Видалити доріжку.*Створити.*Повторити секцію.*Вирізати.*Цикл.*Зберегти/);
  await E('toggleLanguage()');
  const english = await E(texts);
  if (initial === 'uk') await E('toggleLanguage()');
  assert.ok(!/[А-Яа-яІіЇїЄє]/.test(english), 'English dialogs: ' + english);
  console.log('PASS track options, new track, song structure, fragment, loop range and notes dialogs in both languages');
}
