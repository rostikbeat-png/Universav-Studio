import assert from 'node:assert/strict';
import { chat, say } from './coproducer-ui.mjs';

// Only for a disposable signed-in browser session. The composer is a stub (no notes or audio), the interface and
// the storage are real.
export async function checkCreation(E, wait) {
  await chat(E);
  await E("coProducer.selectModel('')");
  const state = "Promise.all([localDesk.api('projects'),localDesk.api('me').then(u=>u.quota),Promise.resolve(JSON.stringify(p))])";
  const before = await E(state), wish = 'ambient 80 BPM D minor 24 bars; low intro atmosphere; high main bass; calm outro chords';
  assert.equal(await E("$('chatCost')"), null, 'no price without a model');
  await E("window.composeOriginal09=compose;window.composeCalls09=0;compose=x=>{composeCalls09++;x.name='CoProducer silent fixture 09'}");
  const oldId = await E('localDesk.active().id'), oldData = await E("localDesk.api('projects/" + oldId + "')");
  const plan = async () => { await say(E, wish); await wait("$('planRules')&&!$('planRules').disabled"); };
  try {
    await plan();
    assert.ok(await E("!composeCalls09 && card('plan').querySelectorAll('.pc-sections li').length===5 && card('plan').innerText.includes('80 BPM')"));
    assert.deepEqual(await E(state), before, 'a plan must not modify, create or charge');
    await E("$('planCancel').click()"); await wait('done()');
    assert.deepEqual(await E(state), before, 'a refusal must not change anything');
    // A setting that the studio does not have is refused before planning.
    await say(E, 'створи ambient 300 BPM D minor 24 bars');
    await wait("turn()==='failed'");
    assert.ok(await E("last().querySelector('.pc-error').getAttribute('role')==='alert' && !$('planRules')"));
    assert.deepEqual(await E(state), before);
    // The storage refuses the new project: the old one stays and the error is visible.
    await plan();
    await E("window.fixtureFetch=fetch;window.fetch=(url,options)=>url==='/api/projects'&&options?.method==='POST'?Promise.resolve(Response.json({error:'Synthetic storage failure'},{status:413})):fixtureFetch(url,options);$('planRules').click()");
    await wait("turn()==='failed'&&failed().includes('Synthetic storage failure')");
    await E('window.fetch=fixtureFetch;delete window.fixtureFetch;composeCalls09=0');
    assert.deepEqual(await E(state), before, 'a failed save keeps the editor and the database');
    // A changed project cannot approve an old plan, even if its revision did not move.
    await plan();
    await E("window.lock09=p.tracks[0].lock;p.tracks[0].lock=!lock09;$('planRules').click()");
    await wait("turn()==='failed'");
    await E('p.tracks[0].lock=lock09;0');
    assert.equal(await E('composeCalls09'), 0);
    assert.deepEqual(await E(state), before);
    await plan();
    await E("$('language').click()");
    assert.ok(await E("card('plan').textContent.includes('High · Bass') && !/[а-яіїєґ]/i.test(card('plan').textContent)"), 'the plan follows the language');
    await E("$('language').click()");
    // A second click before the first save is done makes no second project.
    await E("{const b=$('planRules');b.click();b.click()}");
    await wait("done()&&told().includes('CoProducer silent fixture 09')");
    const after = await E(state);
    assert.deepEqual(after[1], before[1], 'the rules cost nothing');
    assert.equal(await E('p.name'), 'CoProducer silent fixture 09');
    assert.equal(await E('tab'), 'studio');
    assert.deepEqual(await E("localDesk.api('projects/" + oldId + "')"), oldData, 'the previous saved project is unchanged');
    const added = after[0].find(r => !before[0].some(o => o.id === r.id));
    assert.ok(added && added.name === 'CoProducer silent fixture 09');
    assert.equal(after[0].length, before[0].length + 1);
    assert.deepEqual(await E('[p.id,localDesk.active().id]'), [added.id, added.id]);
    await E("commit('Fixture edit',()=>p.bpm=81);localDesk.flush()");
    assert.equal((await E("localDesk.api('projects')")).length, before[0].length + 1, 'saving the opened project makes no copy');
    assert.deepEqual(await E('[p.bpm,composeCalls09]'), [81, 1]);
    console.log('PASS a new beat by the rules: the whole plan first, no debit, wrong settings, refusal, a failed save, both languages, a separate project, the old one kept');
  } finally {
    await E('compose=composeOriginal09;delete window.composeOriginal09;delete window.composeCalls09');
    // Remove only the project that this test made in this disposable database.
    const rows = await E("localDesk.api('projects')");
    const extra = rows.find(r => r.name === 'CoProducer silent fixture 09' && !before[0].some(o => o.id === r.id));
    if (extra) {
      await E("localDesk.api('projects/'+ " + JSON.stringify(extra.id) + ",'DELETE'," + JSON.stringify({ version: extra.version, name: null }) + ')');
      await E("navTo('projects');localDesk.refresh()");
      await E("localDesk.open('" + oldId + "')");
    }
    await E('producerChat.clear()');
    const final = await E(state);
    assert.deepEqual(final.slice(0, 2), before.slice(0, 2));
    const a = JSON.parse(final[2]), b = JSON.parse(before[2]); delete a.id; delete b.id;
    assert.deepEqual(a, b);
  }
}
