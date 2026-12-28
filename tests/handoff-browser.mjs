import assert from 'node:assert/strict';
// Only disposable hosted/offline fixtures, silence and isolated MIDI test-note coordinates.
export async function checkHandoff(E,wait,hosted){
 const old=await E('JSON.stringify(p)'), quota=hosted?await E("localDesk.profile().quota.remaining"):null;
 const envelope=(token,actions)=>JSON.stringify({format:'studio-handoff-v1',snapshot:token,actions});
 const paste=async(text)=>E("$('handoffInput').value="+JSON.stringify(text)+"; $('handoffInput').dispatchEvent(new Event('input')); $('handoffPreview').click()");
 const capture=async()=>{await E("$('handoffFrom').value=1;$('handoffTo').value=bars(p);$('handoffMake').click()");return E("JSON.parse($('handoffSnapshot').value)")};
 await E("document.querySelector('#keksOpen').click()");
 assert.ok(await E("!!$('handoffBody')&&!!$('handoffMake')&&!$('handoffSnapshot')"));
 // No secrets, project name, custom audio filename/ID, track name or recorded audio is exported.
 await E("window.privateFixture={name:p.name,track:p.tracks[0].name,notes:p.tracks[6].notes}; p.name='PRIVATE_PROJECT_MARK';p.tracks[0].name='PRIVATE_TRACK_MARK';p.tracks[6].notes=[{src:'uprivate_audio_mark',s:0,d:2,n:60,v:.5}]");
 const empty=await capture();
 assert.ok(empty.tracks[6].audioEvents.length===1 && empty.builtInCatalog.length===559);
 const raw=JSON.stringify(empty);
 for(const mark of ['PRIVATE_PROJECT_MARK','PRIVATE_TRACK_MARK','uprivate_audio_mark','PRIVATE_AUDIO','"audio":','"email":','"account":'])assert.ok(!raw.includes(mark),mark);
 await E("p.name=privateFixture.name;p.tracks[0].name=privateFixture.track;p.tracks[6].notes=privateFixture.notes;delete window.privateFixture");
 // Reject a stale snapshot and bogus token, with no pending plan.
 await paste(envelope(empty.snapshot,[{op:'tempo',value:95}]));
 assert.ok(await E("!!$('handoffStatus').classList.contains('producerError')&&!$('handoffApply')"));
 let ctx=await capture();
 assert.ok(ctx.tracks.every(t=>Array.isArray(t.notes)&&Number.isInteger(t.index)));
 await paste(envelope('wrong',[{op:'tempo',value:95}]));
 assert.ok(await E("!$('handoffApply')&&$('handoffStatus').getAttribute('role')==='alert'"));
 // File import must not preview or apply automatically.
 const actions=[{op:'arrangement',sections:[{id:'i',bars:4},{id:'v',bars:4}]},
  {op:'tempo',value:95},{op:'track',inst:'synth',name:'Synthetic fixture lane'},
  {op:'instrument',track:8,inst:'synth',wave:'triangle',second:'sine',cut:9000,attack:.01,release:.2},
  {op:'notes',track:8,from:1,to:8,mode:'append',notes:[{n:69,s:0,d:1,v:.2},{n:69,s:16,d:1,v:.2}]},
  {op:'mix',track:8,field:'gain',value:60},{op:'fx',track:8,effect:'verb',value:10,on:true}];
 const text=envelope(ctx.snapshot,actions), state=await E('JSON.stringify({p,history:editHistory.past,rev})');
 await E("(()=>{const dt=new DataTransfer();dt.items.add(new File(["+JSON.stringify(text)+"],'plan.json',{type:'application/json'}));$('handoffFile').files=dt.files;$('handoffFile').dispatchEvent(new Event('change'))})()");
 await wait("$('handoffInput').value.length>300");
 assert.equal(await E('JSON.stringify({p,history:editHistory.past,rev})'),state);assert.ok(await E("!$('handoffApply')"));
 await E("$('handoffPreview').click()");
 assert.ok(await E("!!$('handoffApply')&&document.querySelectorAll('.handoffChange').length>=6"));
 assert.equal(await E('JSON.stringify({p,history:editHistory.past,rev})'),state);
 await E("$('handoffReject').click()");
 assert.equal(await E('JSON.stringify({p,history:editHistory.past,rev})'),state);
 // Apply exactly once and undo, using the existing commit/save path.
 await paste(text);
 const count=await E('editHistory.past.length'), version=await E('rev');
 await E("$('handoffApply').click()");
 assert.ok(await E("p.bpm===95&&bars(p)===8&&p.tracks[7].notes.length===2&&p.tracks[7].wave==='triangle'&&p.tracks[7].vol===.6"));
 assert.equal(await E('rev'),version+1);
 assert.equal(await E('editHistory.past.length'),Math.min(18,count+1));
 assert.ok(await E("!$('handoffApply')"));
 await E("$('modal').close();recall()");
 assert.equal(await E('JSON.stringify(p)'),old);
 if(hosted){await E('localDesk.flush()');assert.equal(await E('localDesk.profile().quota.remaining'),quota);}
 // Add overlapping same-pitch events or locked track changes: fail without mutations.
 await E("$('keksOpen').click()");
 ctx=await capture();
 const before=await E('JSON.stringify(p)');
 await paste(envelope(ctx.snapshot,[{op:'notes',track:4,from:1,to:1,mode:'append',notes:[{n:69,s:0,d:2,v:.3},{n:69,s:1,d:2,v:.3}]}]));
 assert.ok(await E("!$('handoffApply')&&$('handoffStatus').getAttribute('role')==='alert'"));
 assert.equal(await E('JSON.stringify(p)'),before);
 await E("p.tracks[3].lock=true");
 ctx=await capture();
 await paste(envelope(ctx.snapshot,[{op:'notes',track:4,from:1,to:1,mode:'append',notes:[{n:69,s:0,d:1,v:.3}]}]));
 assert.ok(await E("!$('handoffApply')&&$('handoffStatus').getAttribute('role')==='alert'"));
 await E("p.tracks[3].lock=false;$('modal').close()");
 assert.equal(await E('JSON.stringify(p)'),before);
 console.log('PASS Keks '+(hosted?'hosted':'offline')+' local handoff: privacy-only bounded snapshot, token/stale guards, file import preview/apply, reject, one undo, locked/overlap rejection, no quota');
}

