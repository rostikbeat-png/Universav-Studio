"use strict";
// Explicit local project exchange. No API, model, sockets, ChatGPT credentials,
// browser account access or automatic upload. Only the user's chosen snapshot.
const projectHandoff=(()=>{
 const T=(uk,en)=>language==='en'?en:uk, MAX=1024*1024,
   require=(ok,uk,en)=>{if(!ok)throw Error(T(uk,en));}, integer=(n,a,b)=>Number.isInteger(n)&&n>=a&&n<=b,
   object=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
 let saved=null,plan=null,draft='',feedback='',error=false;
 const same=s=>s&&documentStore.active&&tab==='studio'&&documentStore.project===s.project&&documentStore.project.id===s.id&&documentStore.revision===s.rev&&s.state===JSON.stringify(documentStore.project)&&s.user===(hosted?localDesk.profile()?.id:null)&&rec?.state!=='recording';
 const cancel=()=>{if(plan)producerActions.cancel(plan);plan=null;};
 const finite=n=>Number.isFinite(n)?n:null;
 const cleanRack=arr=>(arr||[]).map(f=>({id:f.id,v:finite(f.v),on:f.on===true}));
 const stock=id=>typeof id==='string'&&/^v\d+$/.test(id)&&Object.hasOwn(bank,id);
 const rulesGuide=[
  'Return JSON only: {"format":"studio-handoff-v1","snapshot":"COPY_TOKEN_FROM_CONTEXT","actions":[...]}',
  'Use only original music or user-provided material. No protected melodies, recognizable hooks or excerpts, no external samples or code.',
  'Max 16 actions; MIDI positions s,d in ABSOLUTE 1/16 steps from project start, 16 per 4/4 bar. Track numbers 1-based; newly added tracks append. Whole action batch previews and applies atomically.',
  'Allowed commands (examples are schema examples, not requested edits):',
  '{"op":"track","inst":"synth","name":"Original layer"} · inst synth/fm/sample/drum/audio.',
  '{"op":"notes","track":4,"from":1,"to":4,"mode":"append","notes":[{"n":60,"s":0,"d":1,"v":0.5}]} · mode append or explicit replace; up to 2048 notes/action. Replace removes MIDI events starting within range. Bounds n=0..127, d>=.01, v=.01..1; no same-pitch overlap.',
  '{"op":"instrument","track":4,"inst":"synth","wave":"triangle","second":"sine","cut":12000,"detune":4,"attack":0.01,"release":0.2} · melodic synth/fm/sample, optional parameters; wave sine/triangle/square/sawtooth; cut 100–20000, detune 0–35, attack .001–1, release .01–4. sample requires built-in sample ID from catalog.',
  '{"op":"drums","track":1,"kit":3,"mix":0.6,"map":{"36":"v123"}} · kit 0–5, mix 0–1, sample IDs must be in supplied built-in catalog; fields optional.',
  '{"op":"arrangement","sections":[{"id":"i","bars":4},{"id":"v","bars":8},{"id":"d","bars":8},{"id":"f","bars":4}]} · blank project only, full project snapshot, 1–32 sections, total <=128 bars; may be first action in plan. Section IDs i=intro, v=verse, h=hook, d=drop, b=bridge, f=outro.',
  '{"op":"tempo","value":96} · BPM; {"op":"key","key":"F#","mode":"minor"} · full context only; {"op":"swing","value":12} · %.',
  '{"op":"mix","track":4,"field":"gain","value":70} · fields gain 0–135%, pan -100..100%, mute/solo boolean, master gain only.',
  '{"op":"fx","track":4,"effect":"verb","value":20,"on":true} · eq -12..12 dB, limit 50..100%, comp/drive/crush/chorus/flanger/phaser/delay/verb 0..100%. Track can be "master".',
  '{"op":"automation","track":4,"bar":1,"value":85} · section gain 0–150%.',
  '{"op":"quantize","track":4,"grid":1,"from":1,"to":4} · grid .5/1/2/4; {"op":"transpose","track":4,"semitones":2,"from":1,"to":4}; {"op":"velocity","track":4,"value":70,"from":1,"to":4}; {"op":"variation","track":4,"kind":"humanize","from":1,"to":4} (humanize/octave).',
  'Do not edit locked tracks, audio sources, or outside exported note range. Keep existing project material unless user specifically requests replace. No unrecognized keys. For larger tasks return several separately reviewable batches, request new context after each Apply. No hidden or automatic edits.'
 ];
 function context(from,to,names=false){
   require(documentStore.active&&tab==='studio'&&rec?.state!=='recording',"Відкрий проєкт та заверши запис.","Open a project and finish recording.");
   require(integer(from,1,bars(p))&&integer(to,from,bars(p)),"Перевір діапазон тактів.","Check the bar range.");
   cancel();
   const a=(from-1)*16,b=to*16,token=crypto.randomUUID();
   let total=0;
   const tracks=p.tracks.map((lane,i)=>{
     const midi=lane.notes.filter(n=>!n.src&&n.s<b&&n.s+n.d>a).map(n=>({n:n.n,s:n.s,d:n.d,v:n.v}));
     total+=midi.length;
     const settings={index:i+1,inst:lane.inst,locked:!!lane.lock,kind:lane.kind,vol:finite(lane.vol),pan:finite(lane.pan),
       mute:!!lane.mute,solo:!!lane.solo,cut:finite(lane.cut),wave:lane.wave,second:lane.second,
       detune:finite(lane.detune),attack:finite(lane.attack),release:finite(lane.release),
       rack:cleanRack(lane.rack),auto:Object.fromEntries(Object.entries(lane.auto||{}).filter(([k,v])=>/^\d+$/.test(k)&&Number.isFinite(v))),
       noteCount:lane.notes.filter(n=>!n.src).length,audioEvents:lane.notes.filter(n=>n.src).map(n=>({s:n.s,d:n.d})).filter(n=>n.s<b&&n.s+n.d>a),
       notes:midi};
     if(names)settings.name=String(lane.name).slice(0,60);
     if(stock(lane.sample))settings.sample=lane.sample;
     if(lane.inst==='drum'){settings.mix=finite(lane.mix);settings.map=Object.fromEntries(Object.entries(lane.map||{}).filter(([k,v])=>/^\d+$/.test(k)&&stock(v)));}
     return settings;
   });
   require(total<=12000,"Забагато нот: обери менший діапазон (до 12 000 нот).","Too many notes: select a smaller range (up to 12,000 notes).");
   const catalog=Object.entries(bank).filter(([id])=>stock(id)).map(([id,e])=>({id,name:String(e.name||'').slice(0,100),category:String(e.cat||'').slice(0,60)}));
   const payload={format:'studio-project-context-v1',snapshot:token,scope:{from,to,projectBars:bars(p),stepsPerBar:16},
     bpm:p.bpm,key:keys[p.key],mode:p.mode,swing:p.swing,sections:p.sections.map(z=>({id:z.id,start:z.start+1,bars:z.bars})),
     master:{vol:p.master.vol,rack:cleanRack(p.master.rack),processing:validMasterProcessing(p.master.processing)?copy(p.master.processing):null},
     tracks,builtInCatalog:catalog,instructions:[...rulesGuide,...(typeof applyTrapSound==='function'?['{"op":"soundprofile","profile":"dark-trap"} · explicit sound profile for first 6 empty unlocked MIDI tracks and master; apply before writing notes.']:[])]};
   const text=JSON.stringify(payload,null,2);require(text.length<=MAX,"Знімок завеликий: вибери менше тактів.","Snapshot too large; choose fewer bars.");
   saved={token,from,to,project:documentStore.project,id:documentStore.project.id,rev:documentStore.revision,state:JSON.stringify(documentStore.project),user:hosted?localDesk.profile()?.id:null,text};
   draft='';feedback=T('Знімок готовий. Скопіюй або завантаж його та надішли Keks у ChatGPT, якщо бажаєш.','Snapshot ready. Copy or download it and share it with Keks in ChatGPT if you choose.');error=false;
   paint();return payload;
 }
 function prepare(text){
   cancel();error=false;draft=String(text);
   require(same(saved),"Знімок застарів. Створи новий знімок.","Snapshot is stale. Create a fresh snapshot.");
   require(draft.length<=MAX,"JSON перевищує 1 МіБ.","JSON exceeds 1 MiB.");
   let obj;try{obj=JSON.parse(draft);}catch{throw Error(T('Потрібен чистий JSON без Markdown.','Paste plain JSON without Markdown.'));}
   require(object(obj)&&Object.keys(obj).length===3&&obj.format==='studio-handoff-v1'&&obj.snapshot===saved.token&&Array.isArray(obj.actions)&&obj.actions.length>=1&&obj.actions.length<=16,
     "Неправильний формат, токен або кількість команд.","Invalid format, snapshot token or action count.");
   let from=saved.from,to=saved.to,notes=0;
   const allowed=['soundprofile','tempo','key','swing','track','notes','instrument','drums','arrangement','quantize','transpose','velocity','variation','mix','fx','automation'];
   for(const [i,a] of obj.actions.entries()){
     require(object(a)&&allowed.includes(a.op),"Непідтримувана дія.","Unsupported action.");
     if(a.op==='arrangement'){
       require(i===0&&from===1&&to===bars(p)&&Array.isArray(a.sections)&&a.sections.length<=32,"Аранжування: перша команда та повний знімок порожнього проєкту.","Arrangement must be first and use a full blank-project snapshot.");
       to=a.sections.reduce((n,z)=>n+(integer(z?.bars,1,128)?z.bars:129),0);
       require(integer(to,1,128),"Максимум 128 тактів.","Maximum 128 bars.");
     }else if(a.op==='key')require(from===1&&saved.to===bars(p),"Тональність потребує повного знімка.","Key changes require a full snapshot.");
     else if(['notes','quantize','transpose','velocity','variation'].includes(a.op)){
       require(integer(a.from,from,to)&&integer(a.to,a.from,to),"Зміни MIDI мають бути в межах знімка.","MIDI changes must stay within the snapshot range.");
       if(a.op==='notes'){require(Array.isArray(a.notes),"Ноти мають бути масивом.","Notes must be an array.");notes+=a.notes.length;}
     }else if(a.op==='automation'){
       const z=p.sections.find(z=>a.bar>=z.start+1&&a.bar<=z.start+z.bars);
       require(z&&z.start+1>=from&&z.start+z.bars<=to,"Автоматизація потребує повної секції у знімку.","Include the entire automation section in the snapshot.");
     }
   }
   require(notes<=8000,"До 8 000 нових нот за один план.","Up to 8,000 new notes per plan.");
   plan=producerActions.preview(obj.actions,true);
   feedback=T('Перевір усі зміни. Проєкт ще не змінено.','Review all changes. The project is still unchanged.');
   paint();return plan;
 }
 function showError(e){cancel();error=true;feedback=String(e.message||e);paint();}
 function apply(){
   try{
     require(same(saved)&&plan&&producerActions.isCurrent(plan),"Знімок або план застарів.","Snapshot or preview is stale.");
     producerActions.apply(plan);plan=null;saved=null;draft='';error=false;
     feedback=T('Застосовано. Один крок Undo. Для наступних змін створи свіжий знімок.','Applied. One undo step. Create a fresh snapshot for another batch.');paint();
   }catch(e){showError(e);}
 }
 function reject(){cancel();feedback=T('Відхилено без змін.','Rejected without changes.');error=false;paint();}
 function paint(){
   const root=$('handoffBody');if(!root)return;
   const valid=same(saved), first=Math.min(saved?.from||1,bars(p)), last=Math.min(saved?.to||Math.min(16,bars(p)),bars(p));
   const rows=plan&&valid&&producerActions.isCurrent(plan)?'<div id="handoffDiff" class="v"><h3>'+T('Попередній перегляд','Preview')+' · '+plan.changes+'</h3>'+plan.summary.map(r=>'<div class="handoffChange"><b>'+esc(r.title)+'</b><span>'+esc(r.before)+' → '+esc(r.after)+'</span><small>'+esc(r.detail)+'</small></div>').join('')+
   '<div class="flex">'+btn(T('Застосувати · один Undo','Apply · one undo'),'projectHandoff.apply()','primary','id="handoffApply"')+btn(T('Відхилити','Reject'),'projectHandoff.reject()','','id="handoffReject"')+'</div></div>':'';
   root.innerHTML='<p class="mutedText">'+T('Робота з Keks у ChatGPT, не вбудована модель. Немає API, кредитів або автоматичної передачі даних. Ти сам обираєш, що надіслати.','Work with Keks in ChatGPT, not an embedded model. No API, credits or automatic data transfer. You choose what to share.')+'</p>'+
   '<div class="handoffStep"><small>01 · '+T('Знімок проєкту','Project snapshot')+'</small><div class="flex"><label>'+T('Від такту','From bar')+' <input id="handoffFrom" type="number" min="1" max="'+bars(p)+'" value="'+first+'"></label><label>'+T('До такту','To bar')+' <input id="handoffTo" type="number" min="1" max="'+bars(p)+'" value="'+last+'"></label>'+btn(T('Усі такти','All bars')," $('handoffFrom').value=1;$('handoffTo').value=bars(p)")+'</div>'+
   '<label><input id="handoffNames" type="checkbox"> '+T('Додати назви доріжок (необов’язково)','Include track names (optional)')+'</label>'+
   '<small>'+T('Лише MIDI, числові налаштування, секції й каталог вбудованих звуків. Без сирого аудіо, назв файлів, токенів акаунта, інших проєктів.','Only MIDI, numeric settings, sections and the built-in sound catalog. No raw audio, file names, account tokens or other projects.')+'</small>'+
   btn(T('Створити знімок','Create snapshot'),'projectHandoff.exportUI()','primary','id="handoffMake"')+
   (saved?'<textarea id="handoffSnapshot" rows="5" readonly aria-label="Snapshot JSON"></textarea><div class="flex">'+btn(T('Копіювати JSON','Copy JSON'),'projectHandoff.copySnapshot()','','id="handoffCopy"')+btn(T('Завантажити JSON','Download JSON'),'projectHandoff.downloadSnapshot()','','id="handoffDownload"')+'</div>'+(valid?'':'<p class="warn">'+T('Знімок застарів; потрібен новий.','Snapshot is stale; a fresh snapshot is required.')+'</p>'):'')+'</div>'+
   '<div class="handoffStep"><small>02 · '+T('Встав відповідь Keks','Paste Keks response')+'</small><textarea id="handoffInput" rows="7" placeholder="'+esc('{"format":"studio-handoff-v1","snapshot":"…","actions":[…]}')+'" aria-label="Plan JSON" oninput="projectHandoff.input(this.value)"></textarea><label>'+T('Або імпортуй JSON','Or import JSON')+' <input id="handoffFile" type="file" accept=".json,application/json" onchange="projectHandoff.readFile(this)"></label>'+
   btn(T('Переглянути зміни','Preview edits'),'projectHandoff.previewUI()','primary','id="handoffPreview" '+(!valid?'disabled':''))+'</div>'+
   '<div id="handoffStatus" role="'+(error?'alert':'status')+'" class="'+(error?'producerError':'mutedText')+'">'+esc(feedback)+'</div>'+rows;
   if(saved)$('handoffSnapshot').value=saved.text;
   $('handoffInput').value=draft;
 }
 function input(text){draft=text;cancel();$('handoffDiff')?.remove();}
 function open(){
   if(!documentStore.active||tab!=='studio')return;
   cancel();if(!same(saved)&&saved){feedback=T('Знімок застарів.','Snapshot is stale.');error=true;}
   modal('Keks · '+T('Локальний обмін','Local handoff'),'<div id="handoffBody" class="v"></div>');
   $('modal').addEventListener('close',cancel,{once:true});paint();
 }
 function exportUI(){try{context(+$('handoffFrom').value,+$('handoffTo').value,$('handoffNames').checked);}catch(e){showError(e);}}
 function previewUI(){try{prepare($('handoffInput').value);}catch(e){showError(e);}}
 async function copySnapshot(){if(!saved)return;try{await navigator.clipboard.writeText(saved.text);feedback=T('Скопійовано.','Copied.');error=false;paint();}catch{$('handoffSnapshot').focus();$('handoffSnapshot').select();feedback=T('Натисни Ctrl+C для копіювання.','Press Ctrl+C to copy.');paint();}}
 function downloadSnapshot(){if(saved)download('Studio-context.json',saved.text,'application/json');}
 async function readFile(el){const f=el.files?.[0];if(!f)return;try{require(f.size<=MAX,"JSON перевищує 1 МіБ.","JSON exceeds 1 MiB.");input(await f.text());paint();}catch(e){showError(e);}}
 return {open,exportUI,previewUI,copySnapshot,downloadSnapshot,readFile,input,apply,reject};
})();

