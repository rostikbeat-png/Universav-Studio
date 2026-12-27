const txt=(uk,en)=>language==='en'?en:uk;
let archived=[],shelfSort='updated',shelfSearch='',shelfRows=[],compactCards=false;
function homeHero(){
  return `<div class="shelfTop"><h1>${tr('Мої проєкти')}</h1>
   <div class="shelfTools">${editorSession?tool('studio',"navTo('studio')",tr("Повернутися до редактора"),"homeReturn"):""}
   ${tool("upload","$('files').click()",tr('Імпорт'),'ghost')}${tool("layers","openStems()",txt("Стеми","Stems"),"ghost")}
   ${ib('stop',tr('Зупинити прослуховування'),'stop();stopSound()')}
   ${ib('trash',txt('Кошик','Trash'),'showBin().catch(fail)')}</div></div>`;
}
function shelfMap(r){
  const lanes=r.preview?.lanes||r.x?.tracks.slice(0,20).map(t=>{
    const bits=new Uint8Array(128);
    for(const n of t.notes)bits.fill(1,Math.floor(n.s*8/r.bars),Math.ceil((n.s+n.d)*8/r.bars));
    return [t.kind,bits.join('')];
  })||[];
  const x=r.x||r.preview;
  const h=140/Math.max(7,lanes.length);
  return `<span class="arrPreview"><svg viewBox="0 0 512 144" preserveAspectRatio="none" aria-hidden="true">${lanes.map(([k,bits],i)=>
    [...bits.matchAll(/1+/g)].map(m=>`<rect x="${2+m.index*3.97}" width="${Math.max(2,m[0].length*3.97-2)}" y="${2+i*h}" height="${h-2}" rx="2" fill="${colors[k]}" fill-opacity=".29" stroke="${colors[k]}" stroke-width=".8"/>`).join('')).join('')}</svg>
   <span class="tags">${x?`<i>${keys[x.key]} ${x.mode==='minor'?'min':'maj'}</i>`:''}<i>4/4</i><i>${+r.bpm.toFixed(2)} BPM</i><i>${timerLabel(r.bars*240/r.bpm)}</i></span></span>`;
}
function shelf(rows){
  shelfRows=rows||projects.map(({x,updated})=>({x,id:x.id,name:x.name,bpm:x.bpm,bars:bars(x),tracks:x.tracks.length,updated}));
  return `<div class="shelfFilter">
    <input id="projectSearch" type="search" aria-label="${tr('Знайти проєкт')}" value="${esc(shelfSearch)}" placeholder="${tr('Знайти проєкт…')}" oninput="filterHome(this.value)">
    ${choose({updated:txt('Останні','Recent'),name:tr('Назва'),bpm:'BPM',tracks:txt('Доріжки','Tracks')},shelfSort,'shelfSort=this.value;filterHome(shelfSearch)',txt('Сортувати','Sort'))}
    ${ib('layers',txt('Змінити вигляд','Switch view'),"compactCards=!compactCards;$('shelf').classList.toggle('list',compactCards)")}
    ${hosted?ib("loop",tr("Оновити"),"localDesk.refresh().catch(fail)"):""}
    <small id="found"></small></div>
    <div id="shelf" class="${compactCards?'list':''}"><button id="newLocal" onclick="blank()"><span>${icon('plus',33)}</span><b>${tr('Новий проєкт')}</b><small>${txt('Почати з нуля','Start from scratch')}</small></button>
    ${shelfRows.map((r,i)=>{
      const action=a=>`shelfDo(${i},'${a}').catch(fail)`;
      return `<article class="sessionRow ${editorSession&&(hosted?localDesk.active()?.id:p.id)===r.id?'current':''}" data-index="${i}">
        <button class="sessionOpen" onclick="${action('open')}">${shelfMap(r)}<b>${r.shared?'↗ ':''}${esc(r.name)}</b><small>${r.tracks} ${txt('дор.','tracks')} · ${new Date(r.updated||0).toLocaleString(locale(),{dateStyle:'short',timeStyle:'short'})}</small></button>
        <div class="cardControls">${ib('play',tr('Прослухати'),action('preview'))}${ib('copy',tr('Зробити копію'),action('copy'))}${ib('export',tr('Копія JSON'),action('json'))}${r.shared?'':ib('pen',tr('Перейменувати'),action('rename'))+ib('trash',tr('Видалити'),action('trash'))}</div>
        ${offlineFailures.has(r.id)?'<small class="warn">'+txt('Не збережено','Unsaved')+'</small>':''}</article>`;
    }).join('')}</div>`;
}
function filterHome(query){
  shelfSearch=query;
  const term=query.trim().toLowerCase();
  const order=shelfRows.map((r,i)=>i).sort((a,b)=>shelfSort==='name'?shelfRows[a].name.localeCompare(shelfRows[b].name,locale()):shelfRows[b][shelfSort]-shelfRows[a][shelfSort]);
  let count=0;
  for(const el of document.querySelectorAll('.sessionRow')){
    const i=+el.dataset.index;
    const match=shelfRows[i].name.toLowerCase().includes(term);
    el.style.display=match?'':'none';
    el.style.order=order.indexOf(i)+1;
    count+=Number(match);
  }
  if($('found'))$('found').textContent=count+' / '+order.length;
}
async function shelfDo(i,op){
  const r=shelfRows[i],id=r.id;
  if(hosted){
    if(op==='open')return localDesk.open(id);
    if(op==='preview')return localDesk.preview(id);
    if(op==='trash'||op==='rename')return localDesk.edit(id,op==='trash');
    await localDesk.flush();
    if(op==='json')return download(r.name+'.json',JSON.stringify((await localDesk.api('projects/'+id)).project),'application/json');
    const copyRow=await localDesk.api('library/copy','POST',{id,version:r.version,english:language==='en'});
    await localDesk.reloadRows();
    return localDesk.open(copyRow.id);
  }
  const pos=projects.findIndex(o=>o.id===id),item=projects[pos];
  if(!item)return;
  if(op==='open')return openProject(pos);
  if(op==='json')return download(r.name+'.json',projectFile(r.x),'application/json');
  if(op==='preview')return previewPart(r.x,0,Math.min(64,bars(r.x)*16));
  if(op==='copy'){
    const x=copy(r.x);x.id=uid();x.name=x.name.slice(0,130)+tr(" · копія");
    return switchTo(x);
  }
  if(op==='rename'){
    const name=prompt(tr("Назва проєкту"),r.name)?.trim().slice(0,140);
    if(!name)return;
    const next={...item,x:{...r.x,name},updated:Date.now()};
    await put("music",next);projects[pos]=next;
    if(p.id===id)p.name=name;
  }else if(op==='trash'){
    if(!confirm(txt('Перемістити в кошик? ','Move to trash? ')+r.name))return;
    const next={...item,removed:Date.now()};
    await put("music",next);archived.unshift(next);
    projects.splice(pos,1);
    if(p.id===id){editorSession=false;history=[];future=[];p=blankProject();}
  }
  render();
}
async function showBin(){
  const rows=hosted?await localDesk.api('library/bin','POST',{}):archived;
  const hint=hosted?txt('Відновлення протягом 30 днів. Спільний доступ потрібно надати заново.','Recover within 30 days. Share again after restoring.'):txt('Офлайн-копії зберігаються до ручного очищення.','Offline copies are kept until removed manually.');
  modal(txt('Кошик','Trash'),`<small>${hint}</small>`+(rows.map((r,i)=>`<div class="row"><b class="grow">${esc(r.x?.name||r.name)}</b><small>${new Date(r.removed).toLocaleDateString(locale())}</small>
    <button class="primary" data-restore="${i}">${tr("Відновити")}</button><button data-purge="${i}">${tr("Видалити")}</button></div>`).join('')||txt('Кошик порожній','Trash is empty')));
  for(const button of $('modal').querySelectorAll('[data-restore],[data-purge]'))button.onclick=async()=>{
    const purge=button.hasAttribute('data-purge'),r=rows[+(button.dataset.restore??button.dataset.purge)];
    if(purge&&!confirm(txt('Видалити назавжди? ','Delete permanently? ')+(r.x?.name||r.name)))return;
    button.disabled=true;
    try{
      if(hosted){
        await localDesk.api('library/'+(purge?'purge':'restore'),'POST',{id:r.id});
        await localDesk.reloadRows();
      }else{
        if(purge){
          const tx=store('music','readwrite');tx.delete(r.id);
          await new Promise((ok,no)=>{tx.transaction.oncomplete=ok;tx.transaction.onabort=()=>no(tx.transaction.error);});
        }else{
          const restored={...r,updated:Date.now()};delete restored.removed;
          await put('music',restored);projects.unshift(restored);
        }
        archived=archived.filter(o=>o.id!==r.id);render();
      }
      $('modal').close();
    }catch(e){button.disabled=false;fail(e);}
  };
}

let leftProducer=false,clipMode='',customCycle=null;
function resetSessionView(){clipMode='';customCycle=null;}
function arrangementTools(){
  const item=(k,label,title)=>btn(label,`clipMode=clipMode==='${k}'?'':'${k}';render()`,'tiny '+(clipMode===k?'on':''),`aria-pressed="${clipMode===k}" title="${title}"`);
  return item('cut',icon('scissors',15),txt('Розрізати за тактом · C','Cut on bar · C'))+
    item('mute','M',txt('Вимкнути кліп · Shift M','Mute clip · Shift M'))+
    ib('loop',txt('Цикл за діапазоном','Custom loop'),'cycleDialog()',customCycle&&loopMode==='range'?'on':'ghost')+
    ib('text',txt('Нотатки проєкту','Project notes'),'journal()')+
    ib('copy',txt('Спільний доступ','Share project'),'sharing().catch(fail)');
}
function journal(){
  modal(txt('Нотатки проєкту','Project notes'),`<textarea id="sessionNote" rows="9" maxlength="16000" placeholder="${txt('Ідеї, таймкоди, правки…','Ideas, time codes, edits…')}">${esc(String(p.memo||''))}</textarea>`+
    btn(tr("Зберегти"),"let text=$('sessionNote').value;$('modal').close();if(text!==p.memo)commit('Notes',()=>p.memo=text)",'primary'));
}
async function sharing(op='members',email=''){
  const title=txt('Поділитися проєктом','Share project');
  const saveCopy=tool("export","download(p.name+'.json',projectFile(p),'application/json')",txt("Проєкт зі звуками · JSON","Project with audio · JSON"));
  if(!hosted)return modal(title,saveCopy+'<small>'+txt('Інший користувач може імпортувати цю копію. Спільне редагування доступне на локальному сервері.','Import the file on another computer. Shared editing requires the local server.')+'</small>');
  await localDesk.flush();
  const id=localDesk.active()?.id;
  if(!id||localDesk.rows().find(r=>r.id===id)?.shared)return modal(title,saveCopy);
  const members=await localDesk.api('library/'+op,'POST',{id,email});
  if(id!==localDesk.active()?.id)return;
  modal(title,saveCopy+`<p>${txt('Редактор отримає весь проєкт із записами у своєму акаунті на цьому сервері. Зміни оновлюються під час паузи. Одночасні правки не об’єднуються.','Editors on this server can access the full project and recordings. Updates sync when idle. Simultaneous edits are not merged.')}</p>
   <div class="row"><input type="email" placeholder="Email" id="memberEmail" class="grow">
   ${btn(txt('Додати редактора','Add editor'),"sharing('invite',$('memberEmail').value).catch(fail)",'primary')}</div>
   ${members.map((m,i)=>`<div class="row"><b class="grow">${esc(m.email)}</b><button data-revoke="${i}">${txt('Закрити доступ','Revoke')}</button></div>`).join('')}`);
  $('modal').querySelectorAll('[data-revoke]').forEach(el=>el.onclick=()=>sharing('revoke',members[+el.dataset.revoke].email).catch(fail));
}
function cycleDialog(){
  const a=customCycle?.[0]??bar+1,b=customCycle?.[1]??Math.min(bar+4,bars(p));
  modal(txt('Межі циклу · такти','Loop range · bars'),`<div class="row"><input id="rangeA" type="number" min="1" max="${bars(p)}" value="${a}">–<input id="rangeB" type="number" min="1" max="${bars(p)}" value="${b}"></div>`+btn(tr("Цикл"),"activateRange()","primary"));
}
function activateRange(){
  const a=+$('rangeA').value,b=+$('rangeB').value;
  if(!Number.isInteger(a)||!Number.isInteger(b)||a<1||a>b||b>bars(p))return $('err').textContent=txt('Перевір межі','Invalid range');
  customCycle=[a,b];$('modal').close();loopMode='range';loop=true;
  goBar(a-1);
}
function fxRail(t,i){
  const chain=t.rack.filter(x=>x.on);
  const open=`sel=${i};clipIndex=0;masterEdit=false;resetPick();pane='fx';panelState='both';render()`;
  return `<div class="fxRail">${chain.slice(0,2).map(x=>btn(esc(fxnames[x.id]||x.id),open,'ghost')).join('')}${chain.length>2?btn('+'+(chain.length-2),open,'ghost'):''}${!chain.length?btn('+ FX',open,'ghost'):''}</div>`;
}
function clipAction(e,i,j,strip,button){
  const t=p.tracks[i],audio=t.inst==='audio',r=audio?t.notes[j]:midiRegions(t)[j];
  const a=audio?r.s:r.start*16,b=a+(audio?r.d:r.bars*16);
  const inside=n=>audio?n===r:n.s>=a&&n.s<b;
  const notes=t.notes.filter(inside);
  if(notes.length&&notes.every(n=>n.muted))button.classList.add('off');
  if(!clipMode)return;
  button.style.cursor=clipMode==='mute'?'pointer':'crosshair';
  button.onclick=event=>{
    if(t.lock)return notify(tr('Доріжку заблоковано'));
    const at=Math.floor((event.clientX-strip.getBoundingClientRect().left)*bars(p)/strip.clientWidth);
    if(clipMode==='mute'){
      if(!notes.length)return;
      const mute=!notes.every(n=>n.muted);
      commit(txt('Звук кліпу','Clip mute'),()=>notes.forEach(n=>{if(mute)n.muted=true;else delete n.muted;}));
    }else{
      if(at*16<=a||at*16>=b)return notify(txt('Обери межу такту всередині кліпу','Choose a bar boundary inside the clip'));
      sel=i;bar=at;cursor=at*16;clipIndex=audio?j:0;
      editRegion('split');
    }
  };
}
function sessionKeys(e){
  if(e.ctrlKey||e.altKey||e.metaKey||tab!=='studio')return;
  const k=e.code==='KeyC'?'cut':e.code==='KeyM'&&e.shiftKey?'mute':'';
  if(k||e.key==='Escape'&&clipMode){clipMode=k===clipMode?'':k;render();return true;}
}
function producerTools(){
  return `<div class="cpTools">${btn('⇄', 'leftProducer=!leftProducer;render()', 'tiny swapSide',`title="${txt('Змінити бік','Swap side')}"`)}
   ${btn(txt('Історія','History'),'timelineHistory()','ghost')}
   ${btn(txt('Нотатки','Notes'),'journal()','ghost')}
   ${btn(txt('Доступ','Share'),'sharing().catch(fail)','ghost')}</div>`;
}
function timelineHistory(){
  modal(txt('Історія сеансу','Session history'),history.map((h,i)=>`<div class="row"><span class="grow">${esc(h.label)}</span>${btn(txt('До зміни','Rewind'),`$('modal').close();recall(${i})`)}</div>`).reverse().join('')||tr('Історія поки порожня'));
}
function eqPanel(e,i){
  return `<div class="eqBands">${[60,120,250,500,1000,2000,4000,8000].map((freq,j)=>`<label>${freq>999?freq/1000+'k':freq}<input aria-label="${freq} Hz" type="range" min="-12" max="12" step=".5" value="${e.gains?.[j]||0}" oninput="this.nextElementSibling.textContent=this.value" onchange="fxChange(t=>{let f=t.rack[${i}];f.gains??=Array(8).fill(0);f.gains[${j}]=+this.value})"><output>${e.gains?.[j]||0}</output></label>`).join('')}</div>`;
}

function vstPanel(index){
  const names=hosted&&localDesk.profile()?.vst;
  if(!names?.length)return modal('VST3',txt('Запусти Start-VST3.cmd для локального рендера в Windows. Потрібні Python 3.12, Pedalboard і встановлені VST3 у Common Files.','Run Start-VST3.cmd on Windows. Requires Python 3.12, Pedalboard and installed Common Files VST3 plugins.'));
  const lane=p.tracks[index],option=lane.inst==='audio'?'effect':'instrument';
  const kind=lane.inst==='audio'?{effect:'FX'}:{instrument:'MIDI → VST3',effect:'FX'};
  const label=txt('Рендер із початковим пресетом на нову аудіодоріжку. До 110 с разом із затуханням. Оригінал буде вимкнено.','Render the default preset to a new audio track. Up to 110 s including tail. The original will be muted.');
  modal('VST3 · '+lane.name,`<p>${label}</p><label>VST3<select id="nativePlugin">${opts(names,0)}</select></label>
  <select id="nativeMode">${opts(kind,option)}</select>
  <button class="primary" id="nativeRender">${txt('Рендер','Render')}</button>`);
  const el=$('nativeRender');
  el.onclick=async()=>{
    el.disabled=true;el.textContent=txt('Обробка…','Rendering…');
    try{
      const stamp=rev,valid=()=>stamp===rev&&el.isConnected&&$('modal').open&&p.tracks[index]===lane&&!lane.lock;
      if(!valid())throw Error(tr('Доріжку заблоковано'));
      const duration=projectSecs(p)+2,plugin=+$('nativePlugin').value,kind=$('nativeMode').value;
      if(duration>110||p.tracks.length>=80)throw Error('VST3 · 110 s / 80 tracks');
      if(projectFile(p).length+duration*256000>31*1048576)throw Error(txt('Перевищено розмір проєкту','Project size limit'));
      const body={kind,plugin,duration};
      if(kind==='instrument'){
        body.notes=lane.notes.filter(n=>!n.muted&&n.v>0).map(n=>{
          const s=n.s+(Number.isInteger(n.s)&&n.s%2?p.swing:0);
          return [n.n,s*unit(p),Math.min((s+n.d)*unit(p),duration),n.v];
        });
      }else{
        const x=copy(p);x.master.rack=[];x.master.vol=1;
        body.audio=b64(new Uint8Array(audioWav(await bounce(x,index,true),16)));
      }
      if(!valid())return;
      const response=await localDesk.api('vst','POST',body);
      if(!valid())return;
      const asset=await addAsset(names[plugin]+'.wav',bytes(response.audio),{valid});
      if(!asset||!valid())return;
      $('modal').close();
      commit('VST3 · '+names[plugin],()=>{
        const t=track(7,(lane.name+' · '+names[plugin]).slice(0,125),'audio');
        t.rack=[];t.vol=kind==='effect'?1:lane.vol;t.pan=kind==='effect'?0:lane.pan;
        t.cut=20000;t.solo=lane.solo;lane.mute=true;lane.solo=false;
        t.notes=[{n:60,v:1,s:0,d:bars(p)*16,src:asset.id,shift:0,sync:false}];
        sel=p.tracks.push(t)-1;clipIndex=0;pane='audio';panelState='both';resetPick();
      });
    }catch(e){el.disabled=false;el.textContent=txt('Рендер','Render');fail(e);}
  };
}

function openStems(){
  const input=document.createElement('input');
  input.type='file';input.multiple=true;input.accept='.wav,.flac,.mp3,.ogg,.m4a,.webm,.mp4,.mov,.zip';
  input.onchange=()=>{if(input.files.length)importStems([...input.files]).catch(fail);};
  input.click();
}
async function importStems(files){
  if(rec?.state==='recording')throw Error(tr('Завершіть запис'));
  if(hosted)await localDesk.flush();
  const original=p,initial=rev,home=tab==='projects',x=home?blankProject():p;
  const start=home?0:bar*16,entries=[];
  const valid=()=>p===original&&initial===rev&&home===(tab==='projects');
  const audio=/\.(wav|mp3|flac|ogg|m4a|webm|mov|mp4)$/i;
  let bytesTotal=0;
  const allowed=(name,size)=>{
    if(!audio.test(name)||name.includes('__MACOSX'))return false;
    bytesTotal+=size;
    if(bytesTotal>180e6)throw Error('180 MB max');
    return true;
  };
  for(const file of files){
    if(file.size>180e6)throw Error('180 MB max');
    if(/\.zip$/i.test(file.name)){
      const content=fflate.unzipSync(new Uint8Array(await file.arrayBuffer()),{filter:o=>allowed(o.name,o.originalSize)});
      entries.push(...Object.entries(content));
    }else if(allowed(file.name,file.size))entries.push([file.name,new Uint8Array(await file.arrayBuffer())]);
  }
  if(!entries.length||entries.length+x.tracks.length>80)throw Error(txt('Перевір формат файлів і ліміт 80 доріжок','Check audio format and 80 track limit'));
  const ready=[];let end=bars(x),size=hosted?projectFile(x).length:0;
  for(let [path,bytes] of entries){
    const name=path.split(/[\\/]/).pop().slice(0,160);
    notify(txt('Імпорт ','Import ')+(ready.length+1)+' / '+entries.length);
    const decoded=await context().decodeAudioData(bytes.slice().buffer);
    if(!valid())throw Error(txt('Проєкт змінився','Project changed'));
    if(/\.(webm|mp4|mov)$/i.test(name))bytes=new Uint8Array(audioWav(decoded));
    size+=Math.ceil(bytes.length/3)*4+2048;
    if(hosted&&size>31.8*1048576)throw Error(txt('Для цих стемів відкрий офлайн-версію. Серверний ліміт 32 МіБ.','Use offline mode for these stems. Server limit is 32 MiB.'));
    end=Math.max(end,Math.ceil((start+decoded.duration/unit(x))/16));
    if(end>512)throw Error(tr('Довше ніж 512 тактів'));
    ready.push({name,decoded,bytes});
  }
  const tracks=[];
  for(const {name,decoded,bytes} of ready){
    const source=await addAsset(name,bytes,{valid,buffer:decoded});
    if(!source||!valid())throw Error(txt('Проєкт змінився','Project changed'));
    const t=track(6+(tracks.length%2),name.replace(/\.[^.]+$/,''),'audio');
    t.notes=[{s:start,d:decoded.duration/unit(x),n:60,v:1,src:source.id,sync:false,shift:0}];
    t.cut=20000;t.rack=[];t.vol=.85;
    tracks.push(t);
  }
  if(home){x.name=tracks[0].name.slice(0,110)||x.name;switchTo(x,[],false);}
  commit(txt('Імпорт стемів','Import stems'),()=>{
    p.sections.at(-1).bars+=end-bars(p);
    sel=p.tracks.length;p.tracks.push(...tracks);
    clipIndex=0;pane='audio';tab='studio';resetPick();
  });
  document.querySelectorAll('.trackRow:not(.ruler)')[sel]?.scrollIntoView({block:'nearest'});
  notify(txt('Додано доріжок · ','Tracks added · ')+tracks.length);
}
document.addEventListener('dragover',e=>{
  if(e.dataTransfer?.types.includes('Files')&&$('main'))e.preventDefault();
});
document.addEventListener('drop',e=>{
  if(!e.dataTransfer?.files.length||!$('main'))return;
  e.preventDefault();
  if($('modal').open)return;
  const files=[...e.dataTransfer.files];
  if(files.some(f=>/\.(midi?|json)$/i.test(f.name)))importFiles({files}).catch(fail);
  else importStems(files).catch(fail);
});
