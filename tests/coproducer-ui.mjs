import assert from 'node:assert/strict';

const choose=(E,id)=>E("$('studio-op').value="+JSON.stringify(id)+";$('studio-op').dispatchEvent(new Event('change'))");
const field=(E,id,value)=>E("$('studio-"+id+"').value="+JSON.stringify(String(value))+";$('studio-"+id+"').dispatchEvent(new Event('input'))");
const submit=E=>E("$('studio-send').click()");
const ready=wait=>wait("$('studio-approve') && !$('studio-approve').disabled");
const show=E=>E("document.querySelector('.creationTabs button:last-child').click()");

// Use only on the browser suite's disposable test session. No rendered music:
// the only created MIDI event is an explicit single-event compose stub.
export async function checkCoProducerTools(E,wait) {
  await E("coProducer.select('')");
  await show(E);
  assert.ok(await E("!!$('studio-op') && !!$('studio-command') && $('studio-engine').value==='local' && ! $('studio-consent')"));
  const before=await E("JSON.stringify(p)"),count=await E("p.tracks.length"),historyLen=await E("editHistory.past.length");
  const selection=await E("JSON.stringify({sel:editorSelection.track,bar,pane,focused:editorSelection.note,clipIndex:editorSelection.clip,masterEdit})");
  const bpm=await E("p.bpm===128?127:128");
  const oldTrack=await E("p.tracks[0].vol"),gain=oldTrack===.6?61:60;
  const command="tempo "+bpm+"; 1 gain "+gain;
  await field(E,"command",command);
  await submit(E);await ready(wait);
  assert.equal(await E("JSON.stringify(p)"),before);
  assert.match(await E("$('studioPlan').innerText"),new RegExp(bpm+" BPM"));
  await field(E,"command","tempo 119");
  assert.ok(await E("!$('studioPlan') && $('studio-command').value==='tempo 119' && !!$('studio-status').textContent"));
  assert.equal(await E("JSON.stringify(p)"),before);
  await field(E,"command",command);
  await submit(E);await ready(wait);
  await E("$('studio-reject').click()");
  assert.equal(await E("JSON.stringify(p)"),before);
  await submit(E);await ready(wait);
  await E("$('studio-approve').click()");
  await wait("p.bpm==="+bpm+" && p.tracks[0].vol==="+gain/100);
  assert.equal(await E("editHistory.past.length"),Math.min(historyLen+1,18));
  await E("recall()");
  assert.equal(await E("JSON.stringify(p)"),before);
  // A changed project is refused even when revision is unchanged.
  await submit(E);await ready(wait);
  await E("window.lockTools=p.tracks[0].lock;p.tracks[0].lock=!lockTools;$('studio-approve').click();p.tracks[0].lock=lockTools");
  await wait("!$('studioPlan') && !$('studio-send').disabled");
  assert.equal(await E("JSON.stringify(p)"),before);
  await choose(E,"part");
  await field(E,"track","4");await field(E,"role","lead");await field(E,"from",1);await field(E,"to",4);
  await E("window.lockTools=p.tracks[3].lock;p.tracks[3].lock=true");
  await submit(E);await wait("!$('studioPlan') && $('studio-status').textContent.length && !$('studio-send').disabled");
  await E("p.tracks[3].lock=lockTools");
  assert.equal(await E("JSON.stringify(p)"),before);
  await field(E,"track","new");
  await E("window.mockComposeTools=compose;window.composeToolsCalls=0;compose=x=>{composeToolsCalls++;x.tracks[3].notes=[{n:60,s:0,d:1,v:.5}]}");
  try{
    await submit(E);await ready(wait);
    assert.ok(await E("composeToolsCalls===0 && p.tracks.length==="+count));
    assert.equal(await E("JSON.stringify(p)"),before);
    await E("$('studio-approve').click()");
    await wait("p.tracks.length==="+(count+1)+" && !$('studio-send').disabled");
    assert.ok(await E("composeToolsCalls===1 && p.tracks.at(-1).notes.length===1 && p.tracks.at(-1).notes[0].s===0"));
    await E("recall()");
    assert.equal(await E("JSON.stringify(p)"),before);
  }finally{await E("compose=mockComposeTools;delete window.mockComposeTools;delete window.composeToolsCalls");}
  await choose(E,"export");await submit(E);
  assert.ok(await E("$('modal').open && /WAV/.test($('modal').innerText) && /MIDI/.test($('modal').innerText) && /ZIP/.test($('modal').innerText)"));
  await E("$('modal').close()");
  await choose(E,"analysis");
  assert.ok(await E("Array.from($('studio-scope').options).map(o=>o.value).join('|')==='clip|track|section|mix'"));
  await choose(E,"pitch");assert.ok(await E("!!$('studio-send')"));
  if(await E("audioTools.supports('mid-side')")){await choose(E,"mid-side");assert.ok(await E("$('studio-op').value==='mid-side'"));}
  await E("coProducer.select('');Object.assign(window,{});{const s=JSON.parse("+JSON.stringify(selection)+");editorSelection.track=s.sel;bar=s.bar;pane=s.pane;editorSelection.note=s.focused;editorSelection.clip=s.clipIndex;masterEdit=s.masterEdit;render();}");
  assert.equal(await E("JSON.stringify(p)"),before);
  console.log("PASS CoProducer studio controls, local batch preview/reject/apply/undo, stale, locked range, silent original-part fixture, analysis/export actions");
}

// Only for the existing disposable browser mock OpenAI fetch. It must return
// {actions:[{op:'tempo',value:128}]} for studio_actions; no live API requests.
export async function checkCoProducerGPT(E,wait) {
  await E("coProducer.select('')");
  await show(E);
  const before=await E("JSON.stringify(p)");
  const quota=await E("localDesk.profile().quota.remaining");
  await E("$('studio-engine').value='gpt-6.2-sol';$('studio-engine').dispatchEvent(new Event('change'))");
  assert.ok(await E("$('studio-consent').required && !$('studio-consent').checked"));
  await field(E,"command","set tempo 128");
  await submit(E);
  assert.equal(await E("localDesk.profile().quota.remaining"),quota);
  assert.ok(await E("!$('studioPlan')"));
  await E("$('studio-consent').click()");
  await submit(E);await ready(wait);
  assert.equal(await E("JSON.stringify(p)"),before);
  assert.equal(await E("localDesk.profile().quota.remaining"),quota-1);
  assert.ok(await E("!$('studio-consent').checked"));
  await E("$('studio-approve').click()");
  await wait("p.bpm===128 && !$('studio-send').disabled");
  assert.equal(await E("localDesk.profile().quota.remaining"),quota-1);
  await E("recall();localDesk.flush()");
  assert.equal(await E("JSON.stringify(p)"),before);
  await E("coProducer.select('')");
  console.log("PASS mocked GPT studio planner consent, quota, preview, remote approval and single local apply/undo");
}