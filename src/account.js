"use strict";
const localDesk = (() => {
  if (!hosted) return;
  let user, rows = [], timer, writing, analyzing = false, resetTimer, switching = false, rowsEpoch=0, listTicket=0, listState="ready";
  const pending = new Map(), links = new Map();
  const channel = new BroadcastChannel("studio05-session");
  let outcome = location.hash;
  if (/^#auth-(ok|failed|collision)$/.test(outcome)) window.history.replaceState(null,"","/");
  channel.onmessage = () => location.reload();
  const mb = n => (n / 1048576).toFixed(1);
  const when = n => new Date(n).toLocaleString(locale(), {dateStyle:"short", timeStyle:"short"});
  const active = () => links.get(documentStore.project.id);
  async function saveOriginal(x, source) {
    if(switching)throw Error(tr("Завершіть перемикання проєкту"));
    switching=true;
    try{
      // Flush the old project before posting the newly approved composition.
      // Use the returned canonical UUID and version: switchTo(..., false)
      // MUST NOT schedule another POST for this already-saved project.
      await flush();
      requireCreationSource(source);
      const project=projectData(x);
      if(project.assets.length)throw Error(tr("Дозволено лише вбудовані інструменти"));
      const row=await api("projects","POST",{project});
      rowsEpoch++;
      rows=[row,...rows.filter(r=>r.id!==row.id)];
      const result={id:row.id,name:row.name,opened:false};
      if(creationCurrent(source)){
        x.id=row.id;x.name=row.name;links.set(x.id,row);
        projects=[{id:x.id,print:fingerprint(x)},...projects.filter(i=>i.id!==x.id)].slice(0,12);
        message="";saveState="Збережено · локально";
        switchTo(x,[],false);
        result.opened=true;
      }else if(tab==="projects")hub();
      return result;
    }finally{switching=false;}
  }
  async function api(path, method = "GET", data) {
    const r = await fetch("/api/" + path, {
      method, headers: {"Content-Type":"application/json", ...(user && {"X-Studio-User":user.id})},
      body: data && JSON.stringify(data),
      signal: AbortSignal.timeout(path==="vst"?105000:qwenModels.includes(data?.model)&&['mix','blueprint','actions','mastering'].includes(path)?135000:45000),
    });
    const value = await r.json();
    if (!r.ok) throw Object.assign(Error(coProducer.engineMessage(value.error)), {status:r.status});
    return value;
  }
  async function soundBytes(id, signal) {
    const who=user?.id;
    if(!who)throw Object.assign(Error(tr("Увійдіть знову")),{status:401});
    const timeout=AbortSignal.timeout(45000);
    const response=await fetch("/api/sounds/audio",{method:"POST",headers:{"Content-Type":"application/json","X-Studio-User":who},
      body:JSON.stringify({id}),signal:signal?AbortSignal.any([signal,timeout]):timeout});
    if(!response.ok)throw Object.assign(Error(tr("Онлайн-каталог недоступний. Повторіть спробу або скористайтеся локальними звуками.")),{status:response.status});
    if(who!==user?.id)throw Object.assign(Error(tr("Сеанс змінився. Увійдіть знову.")),{status:403});
    const type=response.headers.get("Content-Type")||"";
    if(!/^audio\/(wav|x-wav|wave|mpeg|mp3|ogg|flac|mp4)(?:;|$)/i.test(type))throw Error(tr("Не вдалося прочитати аудіо."));
    const length=Number(response.headers.get("Content-Length"));
    if(length>24*1048576)throw Error(tr("Аудіофайл завеликий."));
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(!bytes.length||bytes.length>24*1048576)throw Error(tr("Аудіофайл завеликий."));
    if(who!==user?.id)throw Object.assign(Error(tr("Сеанс змінився. Увійдіть знову.")),{status:403});
    return bytes;
  }
  let authView;
  function auth(register = false) {
    const publicSite = location.protocol === "https:";
    authView = { register: register && !publicSite, publicSite, outcome };
    outcome = "";
    $("app").innerHTML = `<div class="gate"><section>
      <div class="row spread"><div class="signature">UNIVERSAL / STUDIO <span>0.18 LOCAL</span></div>${languageButton()}</div>
      <div class="gateArt">${soundArt()}</div>
      <studio-sign-in style="display:contents"></studio-sign-in>
    </section></div>`;
  }
  async function signIn(values) {
    await api(authView.register ? "register" : "login", "POST", values);
    channel.postMessage("session");
    await start();
  }
  async function start() {
    try { user = await api("me"); }
    catch (e) { if (e.status === 401) return auth(); throw e; }
    if (outcome === "#auth-ok") channel.postMessage("session");
    outcome = "";
    rows = await api("projects");
    resetAtMidnight();
    documentStore.close(blankProject());
    editorSelection.track = 3;
    tab = "projects";
    saveState = "Чернетка · до першої зміни";
    render();
  }
  function schedule() {
    pending.set(documentStore.project.id, documentStore.project);
    status("Збереження…");
    clearTimeout(timer);
    timer = setTimeout(() => flush().catch(fail), 550);
  }
  function flush() {
    clearTimeout(timer);
    if (writing) return writing;
    writing = drain().finally(() => { writing = null; });
    return writing;
  }
  async function drain() {
    while (pending.size) {
      const [key,x] = pending.entries().next().value;
      pending.delete(key);
      const old = links.get(key);
      try {
        const project = projectData(x);
        if (project.assets.reduce((n,a)=>n+(a?.audio.length||0),0) >= 32*1048576)
          throw Error(tr("Аудіо перевищує ліміт 32 МіБ. Експортуйте JSON"));
        const row = await api(old ? "projects/"+old.id : "projects", old?"PUT":"POST",
          {project,version:old?.version});
        links.set(key,row);
        rowsEpoch++;
        rows = [row,...rows.filter(r => r.id !== row.id)];
        projects = [{id:key,print:fingerprint(x)},...projects.filter(i => i.id !== key)].slice(0,12);
        if (documentStore.project.id === key && !pending.has(key)) status("Збережено · локально");
        if (tab === "projects") hub();
      } catch (e) {
        if (!pending.has(key)) pending.set(key,x);
        status("Не збережено · експортуйте JSON");
        if (tab === "projects") hub();
        throw e;
      }
    }
  }
  window.addEventListener("beforeunload", e => {
    if (pending.size || writing) { e.preventDefault(); e.returnValue = true; }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) flush().catch(fail);
    else if (user) refresh().catch(fail);
  });
  function resetAtMidnight() {
    clearTimeout(resetTimer);
    resetTimer = setTimeout(()=>refresh().catch(fail), Math.max(1000,user.quota.reset-Date.now()+1000));
  }
  async function refresh() {
    user = await api("me");
    resetAtMidnight();
    if (tab === "projects") await reloadRows();
    drawProducer();
  }
  async function reloadRows() {
    const ticket=++listTicket;
    listState="loading";
    if(tab==="projects")hub();
    try{
      await flush();
      const epoch=rowsEpoch, fresh=await api("projects");
      // A late list response cannot erase a newly inserted/updated row.
      if(ticket!==listTicket)return;
      if(rowsEpoch===epoch)rows=fresh;
      listState="ready";
    }catch(e){if(ticket===listTicket)listState="error";throw e;}
    finally{if(ticket===listTicket&&tab==="projects")hub();}
  }
  async function load(id) {
    const {project:x,version} = await api("projects/"+id);
    for (const asset of x.assets) bank[asset.id] = asset;
    delete x.assets;
    return {x,version};
  }
  async function preview(id) {
    const x = active()?.id === id ? documentStore.project : (await load(id)).x;
    previewPart(x,0,Math.min(64,bars(x)*16));
  }
  async function open(id) {
    if(switching||rec?.state==="recording")return;
    switching=true;
    try{
      await flush();
      if (documentStore.active && active()?.id === id && active().version === rows.find(r=>r.id===id)?.version)
        return navTo("studio");
      const {x,version} = await load(id);
      links.set(x.id,{id,version});
      saveState = "Збережено · локально";
      message = "";
      switchTo(x,[],false);
    }finally{switching=false;}
  }
  async function newProject(){
    if(switching||rec?.state==="recording")return;
    switching=true;
    try{
      if(pending.size||writing)await flush();
      message="";
      saveState="Чернетка · до першої зміни";
      switchTo(freshProject(rows.map(row=>row.name)));
      await flush();
    }finally{switching=false;}
  }
  async function edit(id, remove) {
    if (!remove || id === active()?.id) await flush();
    else if (writing) await writing;
    const row = rows.find(r => r.id === id);
    if (!row) return;
    if (active()?.id === id && active().version !== row.version)
      throw Error(tr("Версія змінилася. Відкрийте проєкт зі списку ще раз."));
    const name = remove ? null : prompt(tr("Назва проєкту"),row.name)?.trim();
    if (remove ? !confirm(txt("У кошик на 30 днів? ","Move to trash for 30 days? ")+row.name) : !name) return;
    const updated = await api("projects/"+id,remove?"DELETE":"PATCH",{version:row.version,name});
    if (remove) projects = projects.filter(i => links.get(i.id)?.id !== id);
    if (active()?.id === id) {
      if (remove) {
        links.delete(documentStore.project.id);
        saveState = "Чернетка · до першої зміни";
        closeProject();
      } else {
        links.set(documentStore.project.id,updated);
        documentStore.project.name = updated.name;
        render();
      }
    }
    await reloadRows();
  }
  function accountView() {
    return {
      name: user.name, email: user.email, listState,
      pending: Array.from(pending, ([id, project]) => ({ id, name: project.name })),
    };
  }
  function rescue(key, discard) {
    const x = pending.get(key);
    if (!x || writing) return;
    if (!discard) return download(x.name+".json",projectFile(x),"application/json");
    if (!confirm(tr("Відкинути незбережені зміни в «")+x.name+tr("»? Збережена версія залишиться на сервері."))) return;
    pending.delete(key);
    if (p.id === key) {
      saveState = "Чернетка · до першої зміни";
      closeProject();
    }
    hub();
    refresh().catch(fail);
  }
  async function logout() {
    try { await flush(); }
    catch { if (!confirm(tr("Є незбережені зміни. Вийти без збереження?"))) return; }
    try { await api("logout","POST",{}); }
    catch (e) { if (e.status !== 401 && e.status !== 403) throw e; }
    pending.clear();
    channel.postMessage("session");
    location.reload();
  }
  function credits() {
    const q = user.quota, ai = user.ai || {};
    const shared = Number.isInteger(ai.sharedRemaining) && Number.isInteger(ai.sharedLimit);
    return {
      daily: q.daily, remaining: q.remaining, reset: when(q.reset), cost: q.cost,
      shared: shared ? {remaining: ai.sharedRemaining, limit: ai.sharedLimit, reset: when(ai.sharedReset)} : null,
      provider: ai.provider, reason: ai.reason ? coProducer.engineMessage(ai.reason) : "",
      engines: coProducer.engineSummary(ai), disabled: analyzing || !q.remaining || !documentStore.active,
    };
  }
  function storage() {
    const own = rows.filter(r => !r.shared);
    const used = own.reduce((sum, r) => sum + r.bytes, 0);
    return { used, capacity: user.capacity, usedMB: mb(used), capacityMB: mb(user.capacity), count: own.length };
  }
  async function analyze() {
    if (analyzing) return;
    analyzing = true;
    document.querySelectorAll(".audit").forEach(el=>el.disabled=true);
    try {
      await flush();
      if (!active()) return notify(tr("Спочатку збережіть проєкт"));
      const {id,version} = active();
      const {summary:s,quota} = await api("analysis","POST",{id,version});
      user.quota = quota;
      modal(tr("Аранжування · −1 кредит"), `<div class="v">
        <h3>${s.active} ${tr("з")} ${s.total} ${tr("доріжок активні")}</h3>
        <p>${tr("Порожні такти:")} ${s.empty} ${tr("з")} ${s.bars}${tr(". Майстер:")} ${s.master}${tr("%. Фейдери вище 100%:")} ${s.high}.</p>
        <small>${tr("Розраховано за подіями, M/S та фейдерами збереженої версії. Аудіосигнал і піки не вимірюються.")}</small></div>`);
    } finally {
      analyzing = false;
      document.querySelectorAll(".audit").forEach(el=>el.disabled=!user.quota.remaining);
      await refresh();
    }
  }
  let checking=false;
  async function checkRevision(){
    const a=active(),old=documentStore.project,stamp=documentStore.revision;
    const idle=()=>a && active()===a && documentStore.project===old && documentStore.revision===stamp && !writing && !switching && !pending.size &&
      !playing && rec?.state!=='recording' && tab==='studio' && !$('modal').open &&
      !document.querySelector('input:focus,select:focus,textarea:focus,[contenteditable]:focus') && !document.hidden && !busy && !proposal && !document.querySelector('.moving');
    if(checking || !idle())return;
    checking=true;
    try{
      const meta=await api('library/revision','POST',{id:a.id});
      if(!idle()||meta.version===a.version)return;
      const data=await api('projects/'+a.id);
      if(!idle())return;
      for(const asset of data.project.assets)bank[asset.id]=asset;
      delete data.project.assets;
      links.delete(old.id);
      links.set(data.project.id,{id:a.id,version:data.version});
      const original=rows.find(row=>row.id===a.id);
      if(original)original.version=data.version;
      const selected=editorSelection.track,position=bar;
      switchTo(data.project,[],false);
      focusTrack(Math.min(selected,p.tracks.length-1),Math.min(position,bars(p)-1));
      status('Збережено · локально');
      notify(txt('Отримано зміни з іншої сесії','Updated from another session'));
    }catch(e){if(idle()&&[401,404].includes(e.status))status(txt('Немає доступу · експортуй JSON','Access lost · export JSON'));}
    finally{checking=false;}
  }
  setInterval(checkRevision,4500);
  function hub() {
    const search=$("projectSearch")?.value??shelfSearch;
    $("main").innerHTML = `<div class="hub projectHome padded v">
      ${homeHero()}
      <studio-account-panel style="display:contents"></studio-account-panel>
      ${shelf(rows)}
      ${documentStore.active ? '<studio-project-history style="display:contents"></studio-project-history>' : ""}
</div>`;
    {$("projectSearch").value=search;filter(search);}
  }
  const filter=filterHome;
  return {auth,authView:()=>authView,signIn,start,hub,credits,storage,accountView,schedule,flush,refresh,open,newProject,preview,edit,logout,analyze,rescue,filter,
    active, api, soundBytes, rows:()=>rows, reloadRows, checkRevision, saveOriginal, profile:()=>user};
})();
(hosted ? localDesk.start() : init()).catch(fail);
