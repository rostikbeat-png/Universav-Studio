import assert from 'node:assert/strict';
import { chatHelpers } from './chat-page.mjs';

// The chat inside the browser suite: a real test server, a disposable session, no real model.
export const chat = E => E(chatHelpers);
export const say = (E, text) => E(`say(${JSON.stringify(text)})`);
const press = (E, id) => E(`$('${id}').click()`);

// The rules of the studio, without a model.
export async function checkCoProducerTools(E, wait) {
  await chat(E);
  await E("coProducer.selectModel('')");
  const same = async before => assert.equal(await E('now()'), before);
  const before = await E('now()'), count = await E('p.tracks.length'), history = await E('steps()');
  const selection = await E('JSON.stringify({sel:editorSelection.track,bar,pane,focused:editorSelection.note,clipIndex:editorSelection.clip,masterEdit})');
  const bpm = await E('p.bpm===128?127:128'), gain = await E('p.tracks[0].vol===.6?61:60');
  const command = 'tempo ' + bpm + '; 1 gain ' + gain;
  await say(E, command); await wait("card('edit')");
  await same(before);
  assert.match(await E("$('editChanges').innerText"), new RegExp(bpm + ' BPM'));
  // Another wish takes the place of the card, nothing is applied by the way.
  await say(E, 'tempo 119'); await wait("card('edit')?.textContent.includes('119 BPM')");
  assert.equal(await E("$('chatLog').querySelectorAll('[data-kind=edit]').length"), 1);
  await same(before);
  await press(E, 'editCancel'); await wait('done()');
  await same(before);
  await say(E, command); await wait("card('edit')");
  await press(E, 'editApply');
  await wait('done()&&p.bpm===' + bpm + '&&p.tracks[0].vol===' + gain / 100);
  assert.equal(await E('steps()'), Math.min(history + 1, 18));
  const done = await E("lines('done').join()");
  assert.ok(done.includes(bpm + ' BPM') && done.includes(gain + '%') && !await E("lines('skipped').length"));
  await E('recall()');
  await same(before);
  assert.deepEqual(await E("[lines('done').length,lines('undone').length]"), [0, 2], 'an undone edit is not reported as done');
  // Sections and silent bars in both languages. What had no effect is named before and after.
  const language = await E('language');
  for (const [lang, line, already] of [['uk', 'секція 1 копіюй на 2; 1 rename <i>Біт</i>; swing ', /уже так, нічого не змінилося/], ['en', 'section 1 copy to 2; 1 rename <i>Біт</i>; swing ', /already so, nothing changed/]]) {
    if (await E('language') !== lang) await E('toggleLanguage()');
    const sections = await E('p.sections.length');
    await say(E, line + await E('p.swing*100')); await wait("card('edit')");
    const [text, tags] = await E("[card('edit').innerText,$('editChanges').querySelectorAll('i').length]");
    assert.ok(text.includes('<i>Біт</i>') && already.test(text) && !tags, text);
    await press(E, 'editApply');
    await wait('done()&&p.sections.length===' + (sections + 1));
    assert.ok(await E("lines('done').length>1") && already.test(await E("lines('skipped').join()")));
    await E('recall()');
    await same(before);
  }
  await say(E, 'add track constructor');
  await wait("done()&&failed().includes('Unknown instrument type')");
  await say(E, 'blah blah'); await wait('done()');
  await E("press('What can the rules do?')");
  await wait("done()&&/tempo 124.*2 volume 80.*3 fx reverb 30/.test(reply())");
  if (await E('language') !== language) await E('toggleLanguage()');
  // A changed project is refused even when the revision is unchanged.
  await say(E, command); await wait("card('edit')");
  await E("window.lockTools=p.tracks[0].lock;p.tracks[0].lock=!lockTools;$('editApply').click()");
  await wait("turn()==='failed'");
  await E('p.tracks[0].lock=lockTools;0');
  await same(before);
  // A locked track is never written: the part gets a new one.
  await E('window.lockTools=p.tracks[3].lock;p.tracks[3].lock=true');
  await say(E, 'напиши мелодію на доріжці 4, такти 1-4'); await wait("card('parts')");
  await E('p.tracks[3].lock=lockTools;0');
  await same(before);
  await press(E, 'partSkip'); await wait('done()');
  await E('p.tracks[3].lock=true;0');
  await say(E, 'напиши мелодію на доріжці 4, такти 1-4'); await wait("card('parts')");
  await E("options()[0].querySelector('.pc-add').click()");
  await wait('done()&&p.tracks.length===' + (count + 1));
  assert.ok(await E('p.tracks.at(-1).notes.length&&p.tracks.at(-1).notes.every(n=>n.s>=0&&n.s<64)'));
  await E('recall();p.tracks[3].lock=lockTools;0');
  await same(before);
  await say(E, 'експорт'); await wait('done()');
  assert.ok(await E("$('modal').open && /WAV/.test($('modal').innerText) && /MIDI/.test($('modal').innerText) && /ZIP/.test($('modal').innerText)"));
  await E("$('modal').close()");
  await E("{const s=JSON.parse(" + JSON.stringify(selection) + ");editorSelection.track=s.sel;bar=s.bar;pane=s.pane;editorSelection.note=s.focused;editorSelection.clip=s.clipIndex;masterEdit=s.masterEdit;refreshProject()}");
  await E('producerChat.clear()');
  await same(before);
  console.log('PASS chat by the rules: preview, refusal, apply, undo, both languages, stale and locked, parts, export');
}

// Only for the mock of OpenAI in the browser suite: it answers studio_assistant with tempo 128 and the reason time_signature,
// and with a rename when the prompt has "quoted". No request leaves the computer.
export async function checkCoProducerGPT(E, wait) {
  await chat(E);
  await E("producerConsent.revoke();coProducer.selectModel('')");
  const before = await E('now()'), quota = await E('localDesk.profile().quota.remaining'), wish = 'set tempo 128 in three four, name the project «Quiet Secret»';
  await E("set('chatModel','gpt-6.2-sol')");
  await say(E, wish); await wait("card('consent')");
  assert.match(await E("$('chatConsent').textContent"), /платний API OpenAI.*списання/);
  await press(E, 'consentNo'); await wait('done()');
  assert.equal(await E('localDesk.profile().quota.remaining'), quota);
  await say(E, wish); await wait("card('consent')");
  await press(E, 'consentYes'); await wait("card('edit')");
  assert.equal(await E('now()'), before);
  assert.equal(await E('localDesk.profile().quota.remaining'), quota - 1);
  assert.ok(await E("$('editChanges').innerText.includes('Quiet Secret') && !last().querySelector('.pc-sent pre').textContent.includes('Secret')"));
  await press(E, 'editApply');
  await wait("done()&&p.bpm===128&&p.name==='Quiet Secret'");
  assert.ok(await E("lines('done').join().includes('128 BPM') && lines('skipped').join().includes('4/4')"));
  assert.equal(await E('localDesk.profile().quota.remaining'), quota - 1);
  await E('recall();localDesk.flush()');
  assert.equal(await E('now()'), before);
  await E("coProducer.selectModel('')");
  console.log('PASS mocked GPT chat: paid consent, quota, preview, remote approval and one local apply and undo');
}
