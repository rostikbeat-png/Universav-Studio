import assert from 'node:assert/strict';

const field=(E,id,value)=>E("$("+JSON.stringify(id)+").value="+JSON.stringify(value)+";$("+JSON.stringify(id)+").dispatchEvent(new Event('input'))");
const ready=(wait,id)=>wait("$("+JSON.stringify(id)+") && !$("+JSON.stringify(id)+").disabled");

// Run only on an isolated authenticated hosted free-engine fixture. Mock sender
// returns zero-cost OpenRouter JSON for blueprint/mix/actions. No network/key
// verification, no real music generation, no real payment.
export async function checkFreeEngineUI(E,wait) {
  const id="openrouter/free";
  const before=await E("JSON.stringify(p)");
  const quota=await E("localDesk.profile().quota.remaining");
  await E("window.freeSelection={sel:editorSelection.track,bar,pane,focused:editorSelection.note,clipIndex:editorSelection.clip,masterEdit,cursor}");
  const initialLang=await E("language");
  try{
    await E("coProducer.select('openrouter/free',true)");
    assert.ok(await E("localDesk.profile().ai.provider==='free' && !JSON.stringify(localDesk.profile().ai).includes('synthetic-only')"));
    assert.ok(await E("Array.from($('mixModel').options).find(o=>o.value==='openrouter/free'&&!o.disabled) && Array.from($('mixModel').options).filter(o=>/^(groq|gemini|opencode)\\//.test(o.value)).every(o=>o.disabled)"));
    assert.ok(await E("document.querySelector('.engineStatus').textContent.includes('Configure-Free-Engines.cmd') && ['ollama','openrouter','groq','gemini','opencode'].every(k=>document.querySelector('[data-engine='+k+']'))"));
    assert.ok(await E(`(()=>{
      const meter=document.createElement('studio-credits');
      document.body.append(meter);
      try {
        return !document.body.textContent.includes('synthetic-only') &&
          meter.querySelector('[data-engine=openrouter]').textContent.includes('OpenRouter') &&
          meter.querySelector('progress').value===localDesk.profile().quota.remaining;
      } finally { meter.remove(); }
    })()`));
    await field(E,"mixPrompt","ambient 80 BPM D minor 24 bars");
    assert.ok(await E("$('mixConsent').required && !$('mixConsent').checked && $('mixConsent').parentElement.textContent.includes('OpenRouter')"));
    await E("$('mixSend').click()");
    assert.ok(await E("!$('mixApprove')"));
    assert.equal(await E("localDesk.profile().quota.remaining"),quota);
    await E("$('mixConsent').click()");
    await field(E,"mixPrompt","ambient 85 BPM D minor 24 bars");
    assert.ok(await E("!$('mixConsent').checked && !$('planCard')"));
    await field(E,"mixPrompt","ambient 80 BPM D minor 24 bars");
    // Explicit consent is cleared on locale switch; no substituted provider.
    await E("$('mixConsent').click();$('language').click()");
    assert.ok(await E("!$('mixConsent').checked && $('mixModel').value==='openrouter/free' && $('mixPrompt').value==='ambient 80 BPM D minor 24 bars'"));
    await E("$('language').click()");
    await E("$('mixConsent').click();$('mixSend').click()");
    await ready(wait,"mixApprove");
    assert.equal(await E("localDesk.profile().quota.remaining"),quota-1);
    assert.equal(await E("JSON.stringify(p)"),before);
    await E("$('mixReject').click()");
    assert.equal(await E("JSON.stringify(p)"),before);

    // Loss of provider availability cannot silently trigger local or paid fallback.
    await E("window.freeModels=localDesk.profile().ai.models;localDesk.profile().ai.models=freeModels.filter(m=>m!=='openrouter/free');drawProducer()");
    assert.ok(await E("$('mixModel').value==='openrouter/free' && $('mixModel').selectedOptions[0].disabled && $('mixSend').disabled"));
    await E("localDesk.profile().ai.models=freeModels;delete window.freeModels;drawProducer()");

    await E("coProducer.select('openrouter/free',false)");
    await field(E,"mixPrompt","1 gain 37");
    await E("$('mixConsent').click();$('mixSend').click()");
    await ready(wait,"mixApprove");
    assert.equal(await E("JSON.stringify(p)"),before);
    assert.equal(await E("localDesk.profile().quota.remaining"),quota-2);
    await E("$('mixApprove').click()");
    await wait("p.tracks[0].vol===.37 && !$('mixSend').disabled");
    await E("recall();localDesk.flush()");
    assert.equal(await E("JSON.stringify(p)"),before);

    await E("document.querySelector('.creationTabs button:last-child').click()");
    assert.equal(await E("$('studio-engine').value"),"local");
    await E("$('studio-engine').value='openrouter/free';$('studio-engine').dispatchEvent(new Event('change'))");
    assert.ok(await E("$('studio-consent').required && !$('studio-consent').checked && $('studio-consent').parentElement.textContent.includes('OpenRouter')"));
    await E("$('studio-consent').click()");
    await field(E,"studio-command","set tempo 128");
    assert.ok(await E("!$('studio-consent').checked"));
    await E("$('studio-send').click()");
    assert.ok(await E("!$('studioPlan')"));
    assert.equal(await E("localDesk.profile().quota.remaining"),quota-2);
    await E("$('studio-consent').click();$('studio-send').click()");
    await ready(wait,"studio-approve");
    assert.equal(await E("JSON.stringify(p)"),before);
    assert.equal(await E("localDesk.profile().quota.remaining"),quota-3);
    await E("$('studio-approve').click()");
    await wait("p.bpm===128 && !$('studio-send').disabled");
    await E("recall();localDesk.flush()");
    assert.equal(await E("JSON.stringify(p)"),before);
    assert.equal(await E("localDesk.profile().quota.remaining"),quota-3);
    console.log("PASS free engines status, explicit external consent, locale reset, no automatic fallback, mock blueprint/mix/actions and undo");
  }finally{
    await E("if(window.freeModels){localDesk.profile().ai.models=freeModels;delete window.freeModels}coProducer.select('');({sel:editorSelection.track,bar,pane,focused:editorSelection.note,clipIndex:editorSelection.clip,masterEdit,cursor}=freeSelection);delete window.freeSelection;refreshProject()");
    if(await E("language")!==initialLang)await E("$('language').click()");
  }
}

// The same server, another verified account in the same browser: the same models, no advice for the owner
// of the server, own credits, and the model chosen last time in this browser.
export async function checkFreeGuestUI(E,wait) {
  await wait("$('mixModel') && localDesk.profile().ai.provider==='free'");
  assert.equal(await E("localDesk.profile().owner"),false);
  assert.deepEqual(await E("[localDesk.profile().quota.remaining,localDesk.profile().ai.sharedRemaining]"),[8,6]);
  assert.ok(await E("$('mixModel').value===''"));
  await E("$('mixModel').value='openrouter/free';$('mixModel').dispatchEvent(new Event('change'))");
  await wait("$('mixModel').value==='openrouter/free' && document.querySelector('.modelAbout')");
  assert.ok(await E("document.querySelector('.engineStatus').textContent.includes('OpenRouter') && document.querySelectorAll('.modelGuide [data-model]').length===3"));
  assert.ok(await E("!/Configure-Free-Engines|STUDIO_|(?<![а-яіїє])ключ|білінг|OpenCode CLI/i.test($('aside').textContent)"),'owner advice is hidden');
  await E("window.previousPage=true;location.reload()");
  await wait("!window.previousPage && $('newLocal')");
  await E("$('newLocal').click();localDesk.flush()");
  await wait("$('mixModel')");
  assert.ok(await E("$('mixModel').value==='openrouter/free' && $('mixConsent').required && !$('mixConsent').checked"));
  await E("$('mixModel').value='';$('mixModel').dispatchEvent(new Event('change'))");
  console.log("PASS another verified user: same free models, own credits, no setup advice, last model restored without consent");
}

// The whole way of a part: the form, the real server with its checks, the options, approval, one undo.
export const partOptions={options:[
  {feel:'simple',notes:[[0,36,8,100],[8,36,8,90]]},
  {feel:'groovy',notes:[[0,36,3,100],[6,36,2,80],[10,43,4,96]]},
  {feel:'busy',notes:[[0,36,2,100],[4,48,2,90],[8,41,2,96],[12,43,2,88]]},
]};
export async function checkFreePartUI(E,wait) {
  await E("commit('test',()=>{p.name='PRIVATE SONG';p.tracks[0].name='PRIVATE TRACK';p.tracks[0].notes=[{n:36,s:0,d:1,v:.8}]});localDesk.flush()");
  await wait("!localDesk.dirty?.() && localDesk.active()");
  const before=await E("JSON.stringify(p)"),quota=await E("localDesk.profile().quota.remaining"),count=await E("p.tracks.length");
  // The fields belong to React, so the value goes in through the setter of the element.
  const change=(id,value,event)=>E(`{const e=$('${id}');Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('${event}',{bubbles:true}));}`);
  await E("coProducer.showParts()");
  await wait("$('partForm')");
  await change('part-role','bass','change');
  await change('part-track','new','change');
  await change('partEngine','openrouter/free','change');
  await wait("$('partConsent')");
  await change('partPrompt','качовий бас під бочку','input');
  assert.ok(await E("!$('partConsent').checked && /[Нн]от/.test($('partConsent').parentElement.textContent)"));
  await E("$('partSend').click()");
  assert.ok(await E("!$('partOptions')"));
  assert.equal(await E("localDesk.profile().quota.remaining"),quota);
  await E("$('partConsent').click();$('partSend').click()");
  await wait("$('partOptions') || $('partStatus').getAttribute('role')==='alert'");
  assert.equal(await E("$('partStatus').textContent"),'');
  assert.equal(await E("document.querySelectorAll('.partOption').length"),3);
  assert.equal(await E("JSON.stringify(p)"),before);
  assert.equal(await E("localDesk.profile().quota.remaining"),quota-1);
  await E("document.querySelectorAll('.partOption')[1].querySelector('.primary').click()");
  await wait("p.tracks.length==="+(count+1));
  assert.deepEqual(await E("p.tracks.at(-1).notes.slice(0,3).map(n=>[n.s,n.n,n.d])"),[[0,36,3],[6,36,2],[10,43,4]]);
  assert.equal(await E("localDesk.profile().quota.remaining"),quota-1);
  await E("recall();localDesk.flush()");
  assert.equal(await E("JSON.stringify(p)"),before);
  await E("coProducer.select('');localStorage.removeItem('us.model')");
  console.log('PASS part through the real server: consent to notes, three options, approval, one undo, nothing private sent');
}
