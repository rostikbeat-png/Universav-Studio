import assert from 'node:assert/strict';
export async function checkMastering(E){
 const prior=await E('JSON.stringify({p,history:editHistory.past,sel:editorSelection.track,bar,pane,focused:editorSelection.note,clipIndex:editorSelection.clip})');
 try{
  await E("commit('Mastering fixture',()=>{p.bpm=120;p.sections=[{id:'i',start:0,bars:2,plain:true}];p.tracks.forEach(t=>{t.notes=[];t.takes=[];t.regions=[];t.mute=false;t.solo=false});p.master.rack=[];delete p.master.processing});showMixer();$('masteringBtn').click()");
  assert.ok(await E("!!$('masteringContent')"));
  const blank=await E("(async()=>{try{await mastering.run();return false}catch(e){return true}})()");
  assert.ok(blank);
  // The previous close is delivered after the next dialog has already opened.
  await E("window.masterClosed=new Promise(r=>$('modal').addEventListener('close',()=>r(true),{once:true}));$('modal').close();commit('Single synthetic oscillator',()=>{const t=p.tracks[3];t.inst='synth';t.wave='sine';t.second='sine';t.vol=.3;t.rack=[];t.notes=[{n:69,s:0,d:24,v:.3}]});showMixer();$('masteringBtn').click()");
  const base=await E('JSON.stringify({p,history:editHistory.past,rev})');
  await E("Promise.all([mastering.run(),window.masterClosed])");
  await E("delete window.masterClosed");
  assert.equal(await E('JSON.stringify({p,history:editHistory.past,rev})'),base);
  assert.ok(await E("!!$('masterApply')&&!!$('masterReject')"));
  await E('mastering.audition(false);mastering.audition(true);mastering.stop()');
  await E("$('masterReject').click()");
  assert.equal(await E('JSON.stringify({p,history:editHistory.past,rev})'),base);
  await E('mastering.run()');
  await E("$('masterApply').click()");
  assert.ok(await E('validMasterProcessing(p.master.processing)'));
  const actual=await E('(async()=>mastering.metrics(await bounce(p)))()');
  assert.ok(actual.peak<=-2.5&&Number.isFinite(actual.lufs),JSON.stringify(actual));
  assert.equal(await E("JSON.stringify(p.master.rack)"),'[]');
  const first=await E('JSON.stringify(p.master.processing)');
  await E("showMixer();$('masteringBtn').click();mastering.run()");
  await E("$('masterApply').click()");
  assert.equal(await E('JSON.stringify(p.master.processing)'),first);
  await E("showMixer();$('masteringBtn').click();mastering.run()");
  await E("document.querySelector('[data-master-param=low]').value='-1.3';mastering.apply()");
  assert.equal(await E('JSON.stringify(p.master.processing)'),first);
  await E('mastering.refine()');
  await E("$('masterApply').click()");
  assert.equal(await E('p.master.processing.low'),-1.3);
  assert.ok((await E('(async()=>mastering.metrics(await bounce(p)))()')).peak<=-2.5);
  await E('recall()');
  assert.equal(await E('JSON.stringify(p.master.processing)'),first);
  await E("showMixer();$('masteringBtn').click();mastering.toggle()");
  assert.equal(await E('p.master.processing.enabled'),false);
  await E("$('modal').close();recall()");
  assert.equal(await E('p.master.processing.enabled'),true);
  await E("showMixer();$('masteringBtn').click();mastering.run()");
  await E("commit('Synthetic stale revision',()=>p.master.vol=.7);mastering.apply()");
  assert.equal(await E('JSON.stringify(p.master.processing)'),first);
  await E("$('modal').close()");
  console.log('PASS mastering silence, full output sample peak, A/B, reject, one stage repeat, bypass/undo, stale revision');
 }finally{
   await E("(()=>{mastering.cancel();if($('modal').open)$('modal').close();const a="+JSON.stringify(JSON.parse(prior))+";documentStore.open(a.p,a.history);editorSelection.track=a.sel;bar=a.bar;pane=a.pane;editorSelection.note=a.focused;editorSelection.clip=a.clipIndex;render()})()");
 }
}

