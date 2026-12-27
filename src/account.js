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
  const active = () => links.get(p.id);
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
  function auth(register = false) {
    const publicSite=location.protocol==='https:';
    if(publicSite)register=false;
    $("app").innerHTML = `<div class="gate"><section>
      <div class="row spread"><div class="signature">UNIVERSAL / STUDIO <span>0.18 LOCAL</span></div>${languageButton()}</div>
      <div class="gateArt">${soundArt()}</div>
      <h1>${register ? tr("Новий профіль") : tr("Вхід у студію")}</h1>
      <form id="access" class="v">
      ${register ? `<label>${tr("Ім’я")}<input name="name" required maxlength="60" autocomplete="nickname"></label>` : ""}
      <label>${tr("Електронна пошта")}<input type="email" name="email" required maxlength="254" autocomplete="username"></label>
      <label>${tr("Пароль · 12–128 символів")}<input type="password" name="password" minlength="12" maxlength="128" required autocomplete="${register?"new":"current"}-password"></label>
      <div id="authError" role="alert"></div>
      <button class="primary">${register ? tr("Створити профіль") : tr("Увійти")}</button></form>
      <button id="mode" class="ghost" ${publicSite?'hidden disabled':''}>${register ? tr("Уже є профіль? Увійти") : tr("Зареєструватися")}</button>
      ${publicSite?`<small>${txt("На публічному сайті нові профілі створюються через підтверджені Google або Apple. Доступ до ШІ визначає адміністратор; безкоштовні рушії 0.18 працюють лише локально.","On the public site, new profiles require a verified Google or Apple account. The administrator controls AI access. Free engines in 0.18 run locally only.")}</small>`:''}
      ${publicSite?"":'<a class="offlineEntry" href="/offline">'+txt("Відкрити без акаунта","Continue without an account")+'</a>'}
      <div class="providers">
        <button id="google" disabled aria-describedby="googleHint">${tr("Продовжити з Google")}</button>
        <small id="googleHint">${tr("Перевірка налаштувань…")}</small>
        <button id="apple" disabled aria-describedby="appleHint">${tr("Продовжити з Apple")}</button>
        <small id="appleHint">${tr("Перевірка налаштувань…")}</small>
      </div>
      <small>${tr("Проєкти зберігаються на сервері студії. Відновлення пароля недоступне.")}</small>
      </section></div>`;
    const alert = $("authError");
    if (outcome === "#auth-collision")
      alert.textContent = tr("Для цієї адреси вже є профіль. Увійдіть попереднім способом або виберіть інший обліковий запис. Профілі не об’єднуються автоматично.");
    else if (outcome === "#auth-failed" || outcome === "#auth-ok")
      alert.textContent = tr("Не вдалося завершити вхід через Google або Apple. Дозвольте файли cookie для студії та повторіть вхід, вибравши потрібний обліковий запис.");
    outcome = "";
    api("auth/providers").catch(()=>null).then(status=>{
      if (!alert.isConnected) return;
      for (const id of ["google","apple"]) {
        const button = $(id);
        button.disabled = !status?.[id];
        $(id+"Hint").textContent = !status ? tr("Сервіс входу недоступний.") :
          status[id] ? tr("Перший вхід створить профіль. Потрібен інтернет.") :
          id === "google" ? tr("Не налаштовано OAuth-клієнт Google або адресу повернення.") :
          location.protocol === "https:" ? tr("Перевірте Services ID, ключ і адресу повернення Apple.") :
          tr("Apple потребує зареєстрованого домену з HTTPS. На локальній адресі вхід недоступний.");
        button.onclick = async ()=>{
          button.disabled = true;
          try {
            const {url} = await api("auth/"+id+"/start","POST",{});
            if (alert.isConnected) location.assign(url);
          } catch {
            alert.textContent = tr("Вхід недоступний. Повторіть спробу за хвилину.");
            button.disabled = false;
          }
        };
      }
    });
    $("mode").onclick = () => {if(!publicSite)auth(!register);};
    $("access").onsubmit = async e => {
      e.preventDefault();
      const form = e.target, values = Object.fromEntries(new FormData(form));
      form.querySelector("button").disabled = $("mode").disabled = true;
      try {
        await api(register ? "register" : "login","POST",values);
        channel.postMessage("session");
        await start();
      } catch (err) {
        if ($("authError")) {
          $("authError").textContent = err.message;
          form.querySelector("button").disabled = $("mode").disabled = false;
        } else fail(err);
      }
    };
  }
  async function start() {
    try { user = await api("me"); }
    catch (e) { if (e.status === 401) return auth(); throw e; }
    if (outcome === "#auth-ok") channel.postMessage("session");
    outcome = "";
    rows = await api("projects");
    resetAtMidnight();
    p = blankProject();
    editorSession = false;
    history = [];future=[];
    sel = 3;
    tab = "projects";
    saveState = "Чернетка · до першої зміни";
    render();
  }
  function schedule() {
    pending.set(p.id, p);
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
        if (p.id === key && !pending.has(key)) status("Збережено · локально");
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
    const x = active()?.id === id ? p : (await load(id)).x;
    previewPart(x,0,Math.min(64,bars(x)*16));
  }
  async function open(id) {
    if(switching||rec?.state==="recording")return;
    switching=true;
    try{
      await flush();
      if (editorSession && active()?.id === id && active().version === rows.find(r=>r.id===id)?.version)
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
        links.delete(p.id);
        saveState = "Чернетка · до першої зміни";
        switchTo(blankProject(),[],false);
        editorSession=false;
        navTo("projects");
      } else {
        links.set(p.id,updated);
        p.name = updated.name;
        render();
      }
    }
    await reloadRows();
  }
  function rescue(index,discard) {
    const entry = [...pending][index];
    if (!entry || writing) return;
    const [key,x] = entry;
    if (!discard) return download(x.name+".json",projectFile(x),"application/json");
    if (!confirm(tr("Відкинути незбережені зміни в «")+x.name+tr("»? Збережена версія залишиться на сервері."))) return;
    pending.delete(key);
    if (p.id === key) {
      saveState = "Чернетка · до першої зміни";
      switchTo(blankProject(),[],false);
      editorSession=false;
      navTo("projects");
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
  function meter() {
    const q = user.quota, ai=user.ai||{}, shared=Number.isInteger(ai.sharedRemaining)&&Number.isInteger(ai.sharedLimit);
    return `<div class="allowance"><div class="flex spread"><b>${shared?tr("Ваші кредити ·"):tr("Кредити ·")} ${q.remaining} / ${q.daily}</b>
      ${ib("activity",tr("Оновити"),"localDesk.refresh().catch(fail)")}</div>
      <progress value="${q.remaining}" max="${q.daily||1}"></progress>
      <small>${tr("Оновлення")} ${when(q.reset)} ${tr("· місцевий час")}</small>
      ${shared?`<small>${ai.provider==="free"?tr("Спільні запити безкоштовних рушіїв ·"):tr("Загальні запити GPT ·")} ${ai.sharedRemaining} / ${ai.sharedLimit} · ${tr("Оновлення")} ${when(ai.sharedReset)}</small>`:''}
      ${ai.provider==='openai'?`<small>${tr("GPT API доступний за окремою згодою. Ліміти студії не є оплатою API.")}</small>`:ai.provider==='free'?`<small>${tr("Безкоштовні рушії використовують окремі ліміти постачальників і кредити студії. Стан налаштування не гарантує успішний запит. Платні моделі не підставляються.")}</small>`:ai.reason?`<small>${esc(coProducer.engineMessage(ai.reason))}</small>`:''}
      ${coProducer.engineStatus(ai,true)}
      ${btn(tr("Аналіз аранжування · ")+q.cost+tr(" кр."),"localDesk.analyze().catch(fail)","audit",analyzing || !q.remaining || !editorSession?"disabled":"")}
      <small>${tr("Сервер · без ШІ. Правки, правила й експорт безкоштовні.")}</small></div>`;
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
    const a=active(),old=p,stamp=rev;
    const idle=()=>a && active()===a && p===old && rev===stamp && !writing && !switching && !pending.size &&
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
      const selected=sel,position=bar;
      switchTo(data.project,[],false);
      focusTrack(Math.min(selected,p.tracks.length-1),Math.min(position,bars(p)-1));
      status('Збережено · локально');
      notify(txt('Отримано зміни з іншої сесії','Updated from another session'));
    }catch(e){if(idle()&&[401,404].includes(e.status))status(txt('Немає доступу · експортуй JSON','Access lost · export JSON'));}
    finally{checking=false;}
  }
  setInterval(checkRevision,4500);
  function hub() {
    const used = rows.filter(r=>!r.shared).reduce((n,r) => n+r.bytes,0);
    const search=$("projectSearch")?.value??shelfSearch;
    $("main").innerHTML = `<div class="hub projectHome padded v">
      ${homeHero('id="newLocal"')}
      <div class="homeAccount"><div><b>${esc(user.name)}</b><small>${esc(user.email)}</small></div>
      ${btn(tr("Вийти"),"localDesk.logout().catch(fail)","ghost",'id="logout"')}</div>
      ${[...pending.values()].map((x,i)=>`<div class="row warn"><b class="grow">${tr("Не збережено ·")} ${esc(x.name)}</b>
        ${btn(tr("Резервна копія JSON"),`localDesk.rescue(${i},false)`)}
        ${btn(tr("Відкинути зміни"),`localDesk.rescue(${i},true)`)}</div>`).join("")}
      <details class="homeDetails"><summary>${tr("Акаунт і кредити")}</summary><div class="overview"><section><small>${tr("СХОВИЩЕ НА ЦЬОМУ ПК")}</small>
      <h2>${mb(used)} / ${mb(user.capacity)} ${tr("МіБ")}</h2><progress value="${used}" max="${user.capacity}"></progress>
      <small>${rows.filter(r=>!r.shared).length} ${tr("/ 64 проєкти · до 32 МіБ із вкладеним аудіо на запит")}</small>
      </section>
      ${meter()}</div></details>
      ${listState==="loading"?'<small role="status">'+(language==="en"?"Loading projects…":"Завантажую проєкти…")+'</small>':listState==="error"?'<p class="warn" role="alert">'+(language==="en"?"Could not refresh projects. Previous list is retained. Try Refresh.":"Не вдалося оновити список. Попередні дані збережено. Натисни Оновити.")+'</p>':""}
      ${shelf(rows)}
      ${editorSession?`<details class="homeDetails"><summary>${tr("У редакторі ·")} ${esc(p.name)}</summary>
      <div class="row">${btn(tr("Зберегти"),"save();localDesk.flush().catch(fail)","primary")}
      ${btn(tr("Копія JSON"),"download(p.name+'.json',projectFile(p),'application/json')")}
      ${btn(tr("Знімок"),"snapshot()")}${btn(tr("Перевірити схожість"),"duplicate()")}</div>
      <small>${tr("Історія діє в поточному сеансі редагування. До проєкту додаються лише використані звуки.")}</small>
      ${history.map((h,i)=>`<div class="row"><span class="grow">${esc(h.label)}</span>${btn(tr("Відновити"),`recall(${i})`)}</div>`).reverse().join("")}
      <details><summary>${tr("Журнал змін")}</summary><div class="pre">${esc(p.log.join("\n"))}</div></details></details>`:""}</div>`;
    {$("projectSearch").value=search;filter(search);}
  }
  const filter=filterHome;
  return {start,hub,meter,schedule,flush,refresh,open,newProject,preview,edit,logout,analyze,rescue,filter,
    active, api, soundBytes, rows:()=>rows, reloadRows, checkRevision, saveOriginal, profile:()=>user};
})();
(hosted ? localDesk.start() : init()).catch(fail);
