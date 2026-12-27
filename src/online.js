// Online search is intentionally independent of the arrangement and asset bank.
let soundMode = "local", onlineSource = "vcsl", onlineImporting = false;
const onlineSources = {vcsl:"VCSL · CC0",stargate:"Stargate · CC0",openverse:"Openverse · CC0"};
const onlineStates = Object.fromEntries(Object.keys(onlineSources).map(k=>[k,{draft:"",q:"",items:[],page:1,pages:1,total:0,done:false,busy:false,error:"",notice:""}]));
let onlinePreview = null;
const onlineState = () => onlineStates[onlineSource];
const remoteText = (value,max=240) => typeof value === "string" ? value.replace(/[\x00-\x1f\x7f]/g," ").trim().slice(0,max) : "";
function safeSoundUrl(value) {
  try {
    const url=new URL(value);
    if(url.protocol==="https:" && !url.username && !url.password) return url.href;
  } catch {}
  return "";
}
function cleanOnlineSound(e, source) {
  if(!e || e.source!==source || !Object.hasOwn(onlineSources,source) || !/^cc0(?: 1\.0)?$/i.test(e.license)) return null;
  const id=remoteText(e.id,500), name=remoteText(e.name), sourceUrl=safeSoundUrl(e.sourceUrl);
  if(!id || id!==e.id || !name || !sourceUrl) return null;
  return {id,name,source,sourceUrl,creator:remoteText(e.creator),license:"CC0 1.0",
    licenseUrl:safeSoundUrl(e.licenseUrl),category:remoteText(e.category),
    duration:Number.isFinite(e.duration)&&e.duration>0?e.duration:null,
    n:Number.isInteger(e.n)&&e.n>=0&&e.n<=127?e.n:null,
    format:/^(wav|mp3|ogg|flac|m4a)$/i.test(e.format)?String(e.format).toUpperCase():"",
    size:Number.isFinite(e.size)&&e.size>0?e.size:null,
    available:e.available===true};
}
function soundTabs() {
  return `<div class="soundModes" aria-label="${tr('Джерело бібліотеки')}">
    ${btn(tr("Локальні"),"setSoundMode('local')",soundMode==="local"?"on":"ghost",`data-sound-mode="local" aria-pressed="${soundMode==="local"}"`)}
    ${btn(tr("Онлайн"),"setSoundMode('online')",soundMode==="online"?"on":"ghost",`data-sound-mode="online" aria-pressed="${soundMode==="online"}"`)}
    </div>`;
}
function setSoundMode(mode) {
  if(mode===soundMode)return;
  stopSound();
  soundMode=mode==="online"?"online":"local";
  render();
}
function onlinePanel(rail) {
  if(!hosted) return `<div id="sounds" class="onlineOffline"><b>${tr("Онлайн-бібліотека потребує локального сервера")}</b>
    <p>${tr("Запустіть Start-Local.cmd і увійдіть у профіль. Локальні звуки та імпорт файлів працюють без інтернету.")}</p>${btn(tr("Локальні звуки"),"setSoundMode('local')")}</div>`;
  const s=onlineState();
  return `<div class="onlineControls ${rail?"railOnline":""}">
    ${choose({...onlineSources,vcsl:"VCSL · "+tr("Інструменти"),stargate:"Stargate · "+tr("Барабани та FX"),openverse:"Openverse · "+tr("Звукові ефекти")},onlineSource,"selectOnlineSource(this.value)",tr("Онлайн-каталог"))}
    <form class="onlineSearch" onsubmit="event.preventDefault();searchOnlineSounds(1,true)">
      <input id="remoteSearch" aria-label="${tr("Пошук звуків в інтернеті")}" type="search" maxlength="80" placeholder="${onlineSource==="openverse"?"rain, wind, footsteps":onlineSource==="stargate"?"kick, snare, noise":"piano, clap, cello"}" value="${esc(s.draft)}" oninput="onlineState().draft=this.value">
      <button id="remoteSubmit" class="primary" ${s.busy?"disabled":""}>${tr("Знайти")}</button>
    </form>
    <div class="remoteQuick">${(onlineSource==="vcsl"?["piano","strings","winds","clap"]:onlineSource==="stargate"?["kick","snare","hihat","fx"]:["rain","wind","footsteps"]).map(q=>btn(q,`quickOnlineSearch('${q}')`,"tiny")).join("")}</div>
    <small class="catalogAbout">${onlineSource==="openverse"?tr("Індекс Openverse: лише позначені CC0 звуки. Перевіряйте ліцензію на оригінальній сторінці. Студія використовує Openverse, але не схвалена та не сертифікована ним."):tr("Віддалені семпли CC0. Аудіо завантажується лише для прослуховування або додавання.")}</small>
    ${!rail?`<div class="row"><label class="flex">${tr("Призначення")} ${choose(p.tracks.map(t=>t.name),sel,"sel=+this.value;resetPick();clipIndex=0;masterEdit=false",tr("Трек для звуку"))}</label>${ib("stop",tr("Зупинити прослуховування"),"stopSound()")}</div>`:""}
  </div>
  <div id="sounds" class="onlineSounds" aria-live="polite"></div>
  <div id="remotePages" class="onlinePages"></div>`;
}
function selectOnlineSource(source) {
  if(!Object.hasOwn(onlineSources,source)||source===onlineSource)return;
  stopSound();onlineSource=source;render();
}
function quickOnlineSearch(q){
  if(onlineState().busy)return;
  onlineState().draft=q;if($("remoteSearch"))$("remoteSearch").value=q;
  searchOnlineSounds(1,true);
}
const onlineSession = () => localDesk?.profile()?.id;
function onlineError(e) {
  if(e?.status===429)return "Забагато запитів. Спробуйте за хвилину.";
  if([401,403].includes(e?.status))return "Сеанс змінився. Увійдіть знову.";
  if(e?.status===404)return "Посилання на семпл застаріло. Повторіть пошук.";
  if(e?.status===400)return "Перевірте пошуковий запит. Шукайте інструменти або звукові ефекти.";
  return "Онлайн-каталог недоступний. Повторіть спробу або скористайтеся локальними звуками.";
}
async function searchOnlineSounds(page, fresh) {
  const source=onlineSource, s=onlineState(), who=onlineSession();
  if(!hosted||!who||s.busy)return;
  const q=(fresh?s.draft:s.q).trim(), wanted=fresh?1:page;
  if(source==="openverse"&&!q){s.error="Введіть назву звукового ефекту.";paintOnlineSounds();return;}
  stopSound();
  s.busy=true;s.error="";
  if(fresh){s.q=q;s.page=1;s.items=[];s.done=false;s.notice="";}
  paintOnlineSounds();
  try {
    const result=await localDesk.api("sounds/search","POST",{q,source,page:wanted});
    if(who!==onlineSession())return;
    if(!Array.isArray(result.items))throw Error("Invalid catalog response");
    s.items=result.items.slice(0,100).map(e=>cleanOnlineSound(e,source)).filter(Boolean);
    s.page=Number.isInteger(result.page)&&result.page>0?result.page:wanted;
    s.pages=Number.isInteger(result.pages)&&result.pages>0?result.pages:1;
    s.total=Number.isInteger(result.total)&&result.total>=0?result.total:null;
    s.notice=remoteText(result.notice,600);s.done=true;
  } catch(e) {if(who===onlineSession())s.error=onlineError(e);}
  finally{s.busy=false;if(source===onlineSource)paintOnlineSounds(true);}
}
function paintOnlineSounds(reset=false) {
  const list=$("sounds"), pages=$("remotePages"), s=onlineState();
  if(soundMode!=="online"||!hosted||!pages||!list)return;
  const submit=$("remoteSubmit");if(submit)submit.disabled=s.busy;
  const scroll=list.scrollTop;
  const state=s.busy?`<div class="onlineMessage" role="status">${tr("Пошук звуків…")}</div>`:
    !s.done&&!s.error?`<div class="onlineMessage"><b>${tr("Знайдіть свій звук")}</b><small>${onlineSource==="openverse"?tr("Наприклад: rain, thunder, footsteps"):tr("Введіть інструмент або натисніть «Знайти», щоб переглянути каталог.")}</small></div>`:
    s.done&&!s.items.length&&!s.error?`<div class="onlineMessage">${tr("Нічого не знайдено. Спробуйте інший запит або каталог.")}</div>`:"";
  list.innerHTML=(onlineImporting?`<div class="onlineMessage" role="status">${tr("Додавання аудіо до проєкту…")}</div>`:"")+state+(s.error?`<div role="alert" class="onlineMessage error">${tr(s.error)}</div>`:"")+
    (s.notice?`<small class="remoteNotice">${onlineSource==="openverse"?tr("Лише короткі звукові ефекти CC0 з перевіреними метаданими. Лічильник провайдера не враховує додаткову фільтрацію. Перегляд і додавання в Openverse недоступні."):esc(s.notice)}</small>`:"")+
    (s.done?`<div class="remoteCount">${onlineSource==="openverse"?`${tr("За даними провайдера:")} `:""}${s.total??s.items.length} ${tr("результатів")}${s.q?` · ${esc(s.q)}`:""}</div>`:"")+
    `<div class="remoteGrid">${s.items.map((e,i)=>onlineCard(e,i,s.busy)).join("")}</div>`;
  list.scrollTop=reset?0:scroll;
  pages.innerHTML=s.done?ib("left",tr("Назад"),`searchOnlineSounds(${s.page-1},false)`,"ghost",s.busy||s.page<=1?"disabled":"")+
    `<span>${s.page} / ${s.pages}</span>`+ib("right",tr("Далі"),`searchOnlineSounds(${s.page+1},false)`,"ghost",s.busy||s.page>=s.pages?"disabled":""):"";
}
function onlineCard(e,index,busy) {
  const active=onlinePreview?.key===`${e.source}:${e.id}`;
  const details=[e.category,e.n!==null?pitch(e.n):"",e.duration!==null?`${e.duration.toFixed(e.duration<10?2:1)} s`:"",e.format,e.size!==null?`${(e.size/1048576).toFixed(2)} MiB`:""].filter(Boolean).join(" · ");
  const valid=e.available&&!busy;
  const link=`<a href="${esc(e.sourceUrl)}" target="_blank" rel="noopener noreferrer" title="${tr("Оригінальна сторінка")}">${tr("Джерело")}</a>`;
  const license=e.licenseUrl?`<a href="${esc(e.licenseUrl)}" target="_blank" rel="noopener noreferrer">${e.license}</a>`:e.license;
  return `<article class="remoteSound"><div class="remoteTop"><span class="remoteBadge">${esc(e.source.toUpperCase())}</span><b title="${esc(e.name)}">${esc(e.name)}</b></div>
    ${details?`<small>${esc(details)}</small>`:""}<small class="remoteCredit">${esc(e.creator||tr("Автор не вказаний"))} · ${license} · ${link}</small>
    <div class="remoteActions">${ib(active?"stop":"play",active?tr("Зупинити прослуховування"):tr("Прослухати"),active?"stopSound()":`previewOnlineSound(${index})`,"ghost remotePreview",valid||active?"":"disabled")}
    ${tool("keys",`importOnlineSound(${index},true)`,tr("Семплер"),"ghost remoteKeys",valid&&!onlineImporting?"":"disabled")}
    ${tool("plus",`importOnlineSound(${index},false)`,tr("Кліп"),"remoteClip",valid&&!onlineImporting?"":"disabled")}</div>
    ${!e.available?`<small>${tr("Лише сторінка джерела")}</small>`:active&&onlinePreview.loading?`<small>${tr("Завантаження аудіо…")}</small>`:""}</article>`;
}
function cancelOnlinePreview() {
  if(!onlinePreview)return;
  onlinePreview.controller.abort();onlinePreview=null;paintOnlineSounds();
}
async function previewOnlineSound(index) {
  const e=onlineState().items[index], who=onlineSession();if(!e?.available||!who)return;
  stopSound();
  const controller=new AbortController(), ticket=previewTicket, audioContext=context();
  const task={key:`${e.source}:${e.id}`,controller,loading:true};onlinePreview=task;paintOnlineSounds();
  try {
    const data=await localDesk.soundBytes(e.id,controller.signal);
    const b=await audioContext.decodeAudioData(data.buffer);
    if(ticket!==previewTicket||who!==onlineSession()||onlinePreview!==task)return;
    task.loading=false;preview(b);paintOnlineSounds();
    previewNode?.addEventListener("ended",()=>{if(onlinePreview===task){onlinePreview=null;paintOnlineSounds();}},{once:true});
  } catch(err) {
    if(onlinePreview===task){onlinePreview=null;paintOnlineSounds();notify(tr(onlineError(err)));}
  }
}
function onlineMeta(e) {
  if(!e||!Object.hasOwn(onlineSources,e.source)||!/^cc0(?: 1\.0)?$/i.test(e.license))return null;
  const sourceUrl=safeSoundUrl(e.sourceUrl);
  if(!sourceUrl)return null;
  // Store provenance, not the short-lived, session-scoped download token.
  return {source:e.source,sourceUrl,creator:remoteText(e.creator),license:"CC0 1.0",licenseUrl:safeSoundUrl(e.licenseUrl),
    n:Number.isInteger(e.n)&&e.n>=0&&e.n<=127?e.n:null,category:remoteText(e.category),name:remoteText(e.name)};
}
function remoteAsset(e) {
  return Object.values(bank).find(a=>a.online?.source===e.source&&a.online?.sourceUrl===e.sourceUrl);
}
function onlineCredit(e) {
  const m=onlineMeta(e.online);
  return m?[m.source.toUpperCase(),m.creator||tr("Автор не вказаний"),m.license,m.licenseUrl,m.sourceUrl].filter(Boolean).join(" · "):"";
}
async function importOnlineSound(index, keysMode) {
  const e=onlineState().items[index], who=onlineSession();
  if(!e?.available||!who||onlineImporting||!guard())return;
  const project=p, target=current(), start=bar*16, revision=rev;
  const valid=()=>who===onlineSession()&&p===project&&rev===revision&&p.tracks.includes(target)&&!target.lock;
  let existing=remoteAsset(e), root=existing?.n??e.n??60, pad;
  if(keysMode&&target.inst==="drum") {
    pad=prompt(tr("Барабан MIDI · 36 бочка, 38 малий, 42 хет"),36);
    if(pad===null)return;
  } else if(keysMode&&e.n===null&&!existing) {
    const entered=prompt(tr("Коренева нота невідома. Вкажіть MIDI 0–127 (60 = C4)."),60);
    if(entered===null)return;
    if(!/^\d{1,3}$/.test(entered)||+entered>127)return notify(tr("Потрібна нота MIDI 0–127."));
    root=+entered;
  }
  if((keysMode?target.inst==="audio":target.inst!=="audio")&&p.tracks.length>=80)return notify(tr("Досягнуто 80 доріжок"));
  stopSound();onlineImporting=true;paintOnlineSounds();
  let added;
  try {
    if(!existing) {
      const data=await localDesk.soundBytes(e.id), b=await context().decodeAudioData(data.slice().buffer);
      if(!valid())throw Error(tr("Проєкт або доріжка змінилися. Повторіть додавання."));
      if(new TextEncoder().encode(projectFile(project)).length+4*Math.ceil(data.length/3)>31.5*1048576)
        throw Error(tr("Аудіо перевищує ліміт 32 МіБ. Експортуйте JSON"));
      added=existing=await addAsset(e.name,data,{buffer:b,n:root,tags:e.category,online:onlineMeta(e),valid});
    }
    if(!existing||!valid())throw Error(tr("Проєкт або доріжка змінилися. Повторіть додавання."));
    drawer=false;
    if(keysMode)assign(existing.id,target,pad);
    else await place(existing.id,start,false,{},target,valid);
    // Keep imported bytes only after a successful explicit placement/assignment.
    if(project===p&&projectData(p).assets.some(a=>a.id===existing.id))notify(tr("Звук додано до проєкту"));
  } catch(err) {notify(err?.status?tr(onlineError(err)):err.message);}
  finally {
    if(added&&!projectData(project).assets.some(a=>a?.id===added.id)){delete bank[added.id];decoded.delete(added.id);}
    onlineImporting=false;paintOnlineSounds();
  }
}
