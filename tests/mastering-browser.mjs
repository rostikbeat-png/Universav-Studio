import assert from 'node:assert/strict';
export async function checkMastering(E){
 const prior=await E('JSON.stringify({p,history:editHistory.past,sel:editorSelection.track,bar,pane,focused:editorSelection.note,clipIndex:editorSelection.clip})');
 try{
  await E("commit('Mastering fixture',()=>{p.bpm=120;p.sections=[{id:'i',start:0,bars:2,plain:true}];p.tracks.forEach(t=>{t.notes=[];t.takes=[];t.regions=[];t.mute=false;t.solo=false});p.master.rack=[];delete p.master.processing});showMixer();$('masteringBtn').click();mixMaster.setStep('master')");
  assert.ok(await E("!!$('masteringContent')"));
  const initialLanguage=await E('language');
  for(const lang of ['en','uk']){
    const controls=await E(`(()=>{
      language='${lang}';mastering.paint();
      const target=$('masterTarget'),engine=$('masterEngine');
      const labels=[...target.options].map(o=>o.textContent);
      target.value='dynamic';target.dispatchEvent(new Event('change',{bubbles:true}));
      const changed=$('masterTarget').value;
      $('masterTarget').value='stream';$('masterTarget').dispatchEvent(new Event('change',{bubbles:true}));
      return [labels,changed,$('masterTarget').value,engine.value,engine.options[1].disabled,$('masterRun').textContent.trim()];
    })()`);
    assert.deepEqual(controls,[lang==='en'?['Streaming · -14 LUFS','Dynamic · -18 LUFS','Punchy · -11 LUFS']:
      ['Стримінг · -14 LUFS','Динамічний · -18 LUFS','Потужний · -11 LUFS'],'dynamic','stream','rules',true,
      lang==='en'?'Master project':'Розрахувати мастер']);
  }
  await E(`language='${initialLanguage}';mastering.paint()`);
  const blank=await E("(async()=>{try{await mastering.run();return false}catch(e){return true}})()");
  assert.ok(blank);
  // The previous close is delivered after the next dialog has already opened.
  await E("window.masterClosed=new Promise(r=>$('modal').addEventListener('close',()=>r(true),{once:true}));$('modal').close();commit('Single synthetic oscillator',()=>{const t=p.tracks[3];t.inst='synth';t.wave='sine';t.second='sine';t.vol=.3;t.rack=[];t.notes=[{n:69,s:0,d:24,v:.3}]});showMixer();$('masteringBtn').click();mixMaster.setStep('master')");
  const base=await E('JSON.stringify({p,history:editHistory.past,rev:documentStore.revision})');
  await E("language='en';Promise.all([mastering.run(),window.masterClosed])");
  await E("delete window.masterClosed");
  assert.equal(await E('JSON.stringify({p,history:editHistory.past,rev:documentStore.revision})'),base);
  assert.ok(await E("!!$('masterApply')&&!!$('masterReject')"));
  const report=await E(`(()=>{
    const card=$('masterApply').closest('.card');
    const buttons=[...card.querySelectorAll('button')];
    const fields=[...card.querySelectorAll('[data-master-param]')];
    const player=AudioBufferSourceNode.prototype,start=player.start,stop=player.stop,played=[],stopped=[];
    player.start=function(...args){played.push(this.buffer);return start.apply(this,args)};
    player.stop=function(...args){stopped.push(this.buffer);return stop.apply(this,args)};
    try { buttons[1].click();buttons[2].click();buttons[3].click(); }
    finally { player.start=start;player.stop=stop; }
    return {
      labels:buttons.map(b=>b.textContent.trim()), rows:card.querySelectorAll('tbody tr').length,
      fields:fields.map(el=>[el.dataset.masterParam,el.min,el.max,el.step]),
      playback:[played.length,played[0]!==played[1],stopped.length,played.every((buf,i)=>buf===stopped[i])],
    };
  })()`);
  assert.deepEqual(report,{
    labels:['Re-render edited parameters','A · Before','B · After','Stop','Apply','Reject'],rows:7,
    fields:[['low','-3','3','0.1'],['mid','-3','3','0.1'],['high','-3','3','0.1'],
      ['ratio','1','3','0.1'],['threshold','-24','0','0.1']],
    playback:[2,true,2,true],
  });
  await E(`language='${initialLanguage}'`);
  await E("$('masterReject').click()");
  assert.equal(await E('JSON.stringify({p,history:editHistory.past,rev:documentStore.revision})'),base);
  const canceled=await E(`(async()=>{
    const first=mastering.run().then(()=>false,()=>true);
    const stopped=[...$('masteringContent').querySelectorAll('button')].find(b=>['Cancel','Скасувати'].includes(b.textContent.trim()));
    const busy=!$('masterRun')&&!!$('masteringContent').querySelector('button:disabled');
    stopped.click();
    return [busy,await first,!!$('masterRun'),!!$('masterApply')];
  })()`);
  assert.deepEqual(canceled,[true,true,true,false]);
  assert.equal(await E('JSON.stringify({p,history:editHistory.past,rev:documentStore.revision})'),base);
  await E(`(async()=>{
    $('masterRun').click();
    for(let i=0;!$('masterApply')&&i<500;i++)await new Promise(r=>setTimeout(r,20));
  })()`);
  await E("$('masterApply').click()");
  assert.ok(await E('validMasterProcessing(p.master.processing)'));
  const actual=await E('(async()=>mastering.metrics(await bounce(p)))()');
  assert.ok(actual.peak<=-2.5&&Number.isFinite(actual.lufs),JSON.stringify(actual));
  // The master ends with exactly one smooth limiter, also after a repeat.
  const rack=await E("JSON.stringify(p.master.rack)");
  assert.deepEqual(JSON.parse(rack).map(f=>[f.id,f.on,f.smooth]),[['limit',true,true]],rack);
  const first=await E('JSON.stringify(p.master.processing)');
  await E("showMixer();$('masteringBtn').click();mixMaster.setStep('master');mastering.run()");
  await E("$('masterApply').click()");
  assert.equal(await E('JSON.stringify(p.master.processing)'),first);
  assert.equal(await E("JSON.stringify(p.master.rack)"),rack);
  await E("showMixer();$('masteringBtn').click();mixMaster.setStep('master');mastering.run()");
  await E("document.querySelector('[data-master-param=low]').value='-1.3';$('masterApply').click()");
  assert.ok(await E("$('modal').open&&!!$('masterApply')"));
  assert.equal(await E('JSON.stringify(p.master.processing)'),first);
  await E(`(async()=>{
    $('masterApply').closest('.card').querySelector('button').click();
    for(let i=0;!$('masterApply')&&i<500;i++)await new Promise(r=>setTimeout(r,20));
  })()`);
  assert.equal(await E("Number(document.querySelector('[data-master-param=low]').value)"),-1.3);
  await E("$('masterApply').click()");
  assert.equal(await E('p.master.processing.low'),-1.3);
  assert.ok((await E('(async()=>mastering.metrics(await bounce(p)))()')).peak<=-2.5);
  await E('recall()');
  assert.equal(await E('JSON.stringify(p.master.processing)'),first);
  await E("showMixer();$('masteringBtn').click();mixMaster.setStep('master');[...$('masteringContent').querySelectorAll('button')].find(b=>['Вимкнути мастер','Bypass master'].includes(b.textContent.trim())).click()");
  assert.equal(await E('p.master.processing.enabled'),false);
  await E("$('modal').close();recall()");
  assert.equal(await E('p.master.processing.enabled'),true);
  await E("showMixer();$('masteringBtn').click();mixMaster.setStep('master');mastering.run()");
  await E("commit('Synthetic stale revision',()=>p.master.vol=.7)");
  // The out of date result leaves the window, and the action itself refuses it too.
  assert.equal(await E("!!$('masterApply')"),false);
  await E("mastering.apply({low:0,mid:0,high:0,ratio:1,threshold:0})");
  assert.equal(await E('JSON.stringify(p.master.processing)'),first);
  assert.equal(await E('JSON.stringify(p.master.rack)'),rack);
  await E("$('modal').close()");
  console.log('PASS mastering silence, full output sample peak, A/B, reject, one stage repeat, bypass/undo, stale revision');
 }finally{
   await E("(()=>{mastering.cancel();if($('modal').open)$('modal').close();const a="+JSON.stringify(JSON.parse(prior))+";documentStore.open(a.p,a.history);editorSelection.track=a.sel;bar=a.bar;pane=a.pane;editorSelection.note=a.focused;editorSelection.clip=a.clipIndex;refreshProject()})()");
 }
}

