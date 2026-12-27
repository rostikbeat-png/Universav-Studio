import assert from 'node:assert/strict';

// Only call this with a disposable authenticated hosted browser fixture.  Stub the
// existing composer (no notes or audio) while exercising the real UI/persistence.
export async function checkCreation(E,wait) {
  await E("coProducer.setTask(true)");
  const state="Promise.all([localDesk.api('projects'),localDesk.api('me').then(u=>u.quota),Promise.resolve(JSON.stringify(p))])";
  const before=await E(state);
  assert.ok(await E("coProducer.local() && !!$('create-genre') && !$('mixConsent') && document.querySelector('.creationTabs button').getAttribute('aria-pressed')==='true'"));
  await E("window.composeOriginal09=compose;window.composeCalls09=0;compose=x=>{composeCalls09++;x.name='CoProducer silent fixture 09'}");
  let added;
  const oldId=await E("localDesk.active().id"), oldData=await E("localDesk.api('projects/"+oldId+"')");
  const submit=(text)=>E("$('mixPrompt').value="+JSON.stringify(text)+";$('mixPrompt').dispatchEvent(new Event('input'));$('mixSend').click()");
  try {
    await submit("ambient 80 BPM D minor 24 bars; low intro atmosphere; high main bass; calm outro chords");
    await wait("$('mixApprove') && !$('mixApprove').disabled");
    assert.ok(await E("!composeCalls09 && document.querySelectorAll('#planCard .sectionPlan li').length===5 && document.querySelector('#planCard .creationSummary').innerText.includes('80 BPM') && document.querySelectorAll('.creationRoles span').length===6"));
    assert.deepEqual(await E(state),before,"Preview must not modify, create or charge");
    await E("$('mixReject').click()");
    assert.deepEqual(await E(state),before,"Reject must not change anything");
    // Conflict is rejected before planning; form remains editable.
    await E("$('create-tempo').value='84';$('create-tempo').dispatchEvent(new Event('input'))");
    await submit("ambient 80 BPM D minor 24 bars");
    await wait("!$('mixApprove') && ! $('mixSend').disabled && $('producerStatus').textContent.length");
    assert.deepEqual(await E(state),before);
    assert.ok(await E("$('producerStatus').getAttribute('role')==='alert' && $('producerStatus').classList.contains('producerError')"));
    await E("$('create-tempo').value='';$('create-tempo').dispatchEvent(new Event('input'))");
    // Simulate a rejected storage POST, preserving original project and visible error.
    await submit("ambient 80 BPM D minor 24 bars; low intro atmosphere; high main bass; calm outro chords");
    await wait("$('mixApprove')&&!$('mixApprove').disabled");
    await E("window.fixtureFetch=fetch;window.fetch=(url,options)=>url==='/api/projects'&&options?.method==='POST'?Promise.resolve(Response.json({error:'Synthetic storage failure'},{status:413})):fixtureFetch(url,options);$('mixApprove').click()");
    await wait("$('producerStatus').textContent.includes('Synthetic storage failure')&&$('producerStatus').getAttribute('role')==='alert'");
    await E("window.fetch=fixtureFetch;delete window.fixtureFetch;composeCalls09=0");
    assert.deepEqual(await E(state),before,"Failed new project save retains previous editor and database");
    await submit("ambient 80 BPM D minor 24 bars; low intro atmosphere; high main bass; calm outro chords");
    await wait("$('mixApprove')");
    // A changed project cannot approve a stale plan, even if its revision didn't move.
    await E("window.lock09=p.tracks[0].lock;p.tracks[0].lock=!lock09;$('mixApprove').click();p.tracks[0].lock=lock09");
    await wait("!$('mixApprove') && !$('mixSend').disabled");
    assert.ok(await E("!composeCalls09"));
    assert.deepEqual(await E(state),before);
    // Structured constraints, localized preview and persistent input.
    await E("$('create-genre').value='ambient';$('create-genre').dispatchEvent(new Event('input'));$('create-tempo').value='80';$('create-tempo').dispatchEvent(new Event('input'));$('create-key').value='D minor';$('create-key').dispatchEvent(new Event('input'));$('create-bars').value='24';$('create-bars').dispatchEvent(new Event('input'))");
    await submit("low intro atmosphere; high main bass; calm outro chords");
    await wait("$('mixApprove') && !$('mixApprove').disabled");
    await E("$('language').click()");
    assert.ok(await E("document.querySelector('.creationTabs button').getAttribute('aria-pressed')==='true' && $('mixPrompt').value==='low intro atmosphere; high main bass; calm outro chords' && $('create-tempo').value==='80' && document.querySelector('.energyPreview').children.length===5"));
    await E("$('language').click()");
    // Exercise a UI click and a second approval before the first save resolves.
    await E("$('mixApprove').click();studioBridge.actions.approvePlan()");
    await wait("document.querySelector('.postCreate') && $('producerStatus').textContent.includes('CoProducer silent fixture 09')");
    const after=await E(state);
    assert.deepEqual(after[1],before[1],"Local approval keeps quota");
    assert.equal(await E("p.name"),"CoProducer silent fixture 09");
    assert.equal(await E("tab"),"studio");
    assert.deepEqual(await E("localDesk.api('projects/"+oldId+"')"),oldData,"Previous persisted project is unchanged");
    added=after[0].find(r=>!before[0].some(o=>o.id===r.id));
    assert.ok(added && added.name==="CoProducer silent fixture 09");
    assert.equal(after[0].length,before[0].length+1);
    assert.equal(await E("p.id"),added.id);
    assert.equal(await E("localDesk.active().id"),added.id);
    await E("commit('Fixture edit',()=>p.bpm=81);localDesk.flush()");
    assert.equal((await E("localDesk.api('projects')")).length,before[0].length+1,"Saving the opened project must not POST a duplicate");
    assert.equal(await E("p.bpm"),81);
    assert.ok(await E("composeCalls09===1 && document.querySelector('.postCreate button:last-of-type').textContent.length>0"));
    console.log("PASS creation-first rules, full section preview, no debit, conflicts, rejection, stale plan, bilingual fields, separate silent project auto-open, original preserved, no duplicate on subsequent edit");
  } finally {
    await E("compose=composeOriginal09;delete window.composeOriginal09;delete window.composeCalls09");
    // Remove only the uniquely test-created fixture from this disposable database.
    const rows=await E("localDesk.api('projects')");
    const extra=rows.find(r=>r.name==="CoProducer silent fixture 09" && !before[0].some(o=>o.id===r.id));
    if(extra) {
      await E("localDesk.api('projects/'+ "+JSON.stringify(extra.id)+",'DELETE',"+JSON.stringify({version:extra.version,name:null})+")");
      await E("navTo('projects');localDesk.refresh()");
      await E("localDesk.open('"+oldId+"')");
    }
    await E("coProducer.setTask(true);for(const k of ['genre','tempo','key','bars']) {$('create-'+k).value='';$('create-'+k).dispatchEvent(new Event('input'))} coProducer.select('')");
    const final=await E(state);
    assert.deepEqual(final.slice(0,2),before.slice(0,2));
    const a=JSON.parse(final[2]), b=JSON.parse(before[2]);delete a.id;delete b.id;
    assert.deepEqual(a,b);
  }
}