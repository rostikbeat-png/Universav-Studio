import assert from 'node:assert/strict';
import { chat, say } from './coproducer-ui.mjs';

const click = (E, id) => E(`$('${id}').click()`);

// Only for an isolated signed-in fixture with free engines. The sender is a mock that answers as a free OpenRouter
// model: a plan of a beat and the chat. No network, no key check, no music, no payment.
export async function checkFreeEngineUI(E, wait) {
  await chat(E);
  const before = await E('now()'), quota = await E('localDesk.profile().quota.remaining'), initialLang = await E('language');
  const left = async n => assert.equal(await E('localDesk.profile().quota.remaining'), quota - n);
  await E('window.freeSelection={sel:editorSelection.track,bar,pane,focused:editorSelection.note,clipIndex:editorSelection.clip,masterEdit,cursor}');
  try {
    assert.equal(await E("$('chatModel').value"), 'openrouter/free', 'the free model that is ready answers when nothing was chosen');
    assert.ok(await E("localDesk.profile().ai.provider==='free' && !JSON.stringify(localDesk.profile().ai).includes('synthetic-only')"));
    assert.ok(await E("Array.from($('chatModel').options).filter(o=>/^(groq|gemini|opencode)\\//.test(o.value)).every(o=>o.disabled)"));
    assert.ok(await E(`(()=>{
      const meter=document.createElement('studio-credits');
      document.body.append(meter);
      try {
        return !document.body.textContent.includes('synthetic-only') && meter.textContent.includes('Configure-Free-Engines.cmd') &&
          ['ollama','openrouter','groq','gemini','opencode'].every(k=>meter.querySelector('[data-engine='+k+']')) &&
          meter.querySelector('[data-engine=openrouter]').textContent.includes('OpenRouter') &&
          meter.querySelector('progress').value===localDesk.profile().quota.remaining;
      } finally { meter.remove(); }
    })()`));
    const wish = 'ambient 80 BPM D minor 24 bars';
    await say(E, wish); await wait("card('consent')");
    assert.match(await E("$('chatConsent').textContent"), /OpenRouter/);
    await left(0);
    await click(E, 'consentNo'); await wait('done()');
    await left(0);
    assert.ok(await E("!$('planRules')"));
    // A change of the language gives no consent and changes neither the model nor the words.
    await say(E, wish); await wait("card('consent')");
    await E("set('chatInput','далі');$('language').click()");
    assert.ok(await E("card('consent') && /I allow sending/.test($('chatConsent').textContent) && $('chatModel').value==='openrouter/free' && $('chatInput').value==='далі'"));
    await E("$('language').click();set('chatInput','')");
    await left(0);
    await click(E, 'consentYes'); await wait("$('planRules')");
    await left(1);
    assert.equal(await E('now()'), before);
    await click(E, 'planCancel'); await wait('done()');
    assert.equal(await E('now()'), before);

    // A model that is gone is not replaced by the rules or by a paid one.
    await E("window.freeModels=localDesk.profile().ai.models;localDesk.profile().ai.models=freeModels.filter(m=>m!=='openrouter/free');drawProducer()");
    assert.ok(await E("$('chatModel').value==='openrouter/free' && $('chatModel').selectedOptions[0].disabled"));
    await say(E, 'зроби перший канал тихішим'); await wait('done()');
    assert.deepEqual(await E("[turn(),/недоступний/.test(failed())]"), ['failed', true]);
    await left(1);
    await E('localDesk.profile().ai.models=freeModels;delete window.freeModels;drawProducer()');

    await say(E, 'зроби темп трохи жвавішим'); await wait("card('edit')");
    assert.equal(await E('now()'), before);
    await left(2);
    await click(E, 'editApply'); await wait('done()&&p.bpm===128');
    await E('recall();localDesk.flush()');
    assert.equal(await E('now()'), before);
    await left(2);
    console.log('PASS free engines: their state, consent to each service, no automatic fallback, a mock plan and a mock edit with undo');
  } finally {
    await E("if(window.freeModels){localDesk.profile().ai.models=freeModels;delete window.freeModels}({sel:editorSelection.track,bar,pane,focused:editorSelection.note,clipIndex:editorSelection.clip,masterEdit,cursor}=freeSelection);delete window.freeSelection;refreshProject()");
    if (await E('language') !== initialLang) await E("$('language').click()");
  }
}

// The same server, another verified account in the same browser: the same models, no advice for the owner of the
// server, own credits, and the choice of the last time in this browser.
export async function checkFreeGuestUI(E, wait) {
  await chat(E);
  await wait("$('chatModel') && localDesk.profile().ai.provider==='free'");
  assert.equal(await E('localDesk.profile().owner'), false);
  assert.deepEqual(await E('[localDesk.profile().quota.remaining,localDesk.profile().ai.sharedRemaining]'), [8, 7]);
  assert.deepEqual(await E("[$('chatModel').value,producerConsent.count]"), ['openrouter/free', 0], 'the permissions of another user do not count');
  assert.ok(await E("!/Configure-Free-Engines|STUDIO_|(?<![а-яіїє])ключ|білінг|OpenCode CLI/i.test($('aside').textContent)"), 'owner advice is hidden');
  for (const model of ['', 'openrouter/free']) {
    await E(`set('chatModel','${model}');window.previousPage=true;location.reload()`);
    await wait("!window.previousPage && $('newLocal')");
    await E("$('newLocal').click();localDesk.flush()");
    await wait("$('chatModel')");
    await chat(E);
    assert.equal(await E("$('chatModel').value"), model, 'the last choice comes back');
  }
  await say(E, 'зроби все тепліше'); await wait("card('consent')");
  assert.equal(await E('localDesk.profile().quota.remaining'), 8);
  await click(E, 'consentNo'); await wait('done()');
  console.log('PASS another verified user: the same free models, own credits, no setup advice, the last choice restored without a consent');
}

// The whole way of a part: the wish, the real server with its checks, the options, approval, one undo.
export const partOptions = { options: [
  { feel: 'simple', notes: [[0, 36, 8, 100], [8, 36, 8, 90]] },
  { feel: 'groovy', notes: [[0, 36, 3, 100], [6, 36, 2, 80], [10, 43, 4, 96]] },
  { feel: 'busy', notes: [[0, 36, 2, 100], [4, 48, 2, 90], [8, 41, 2, 96], [12, 43, 2, 88]] },
] };
export async function checkFreePartUI(E, wait) {
  await E("commit('test',()=>{p.name='PRIVATE SONG';p.tracks[0].name='PRIVATE TRACK';p.tracks[0].notes=[{n:36,s:0,d:1,v:.8}]});focusTrack(1,0);localDesk.flush()");
  const before = await E('now()'), quota = await E('localDesk.profile().quota.remaining');
  await say(E, 'напиши качовий бас під бочку'); await wait("card('consent')");
  assert.match(await E("$('chatConsent').textContent"), /ноти незаблокованих MIDI-доріжок/);
  assert.equal(await E('localDesk.profile().quota.remaining'), quota, 'notes are asked about separately');
  await click(E, 'consentYes');
  await wait("card('parts')||turn()==='failed'");
  assert.equal(await E('failed()'), '');
  assert.equal(await E('options().length'), 3);
  assert.equal(await E('now()'), before);
  assert.equal(await E('localDesk.profile().quota.remaining'), quota - 1);
  await E("options()[1].querySelector('.pc-add').click()");
  await wait('done()&&steps()>0&&current().notes.length>0');
  assert.deepEqual(await E('[current().kind,current().notes.slice(0,3).map(n=>[n.s,n.n,n.d])]'), [1, [[0, 36, 3], [6, 36, 2], [10, 43, 4]]]);
  assert.equal(await E('localDesk.profile().quota.remaining'), quota - 1);
  await E('recall();localDesk.flush()');
  assert.equal(await E('now()'), before);
  console.log('PASS part through the real server: consent to notes, three options, approval, one undo, nothing private sent');
}
