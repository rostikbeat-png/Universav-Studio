import { refreshProject } from './workspace.js';
import { b64, bytes, releaseSounds, stop } from './audio.js';
import { coProducer } from './coproducer.js';
import { drawProducer } from './desktop.js';
import { locale, tr } from './i18n.js';
import { adoptVersion, closeProject, conflictName, creationCurrent, download, editorIdle, projectData,
  projectFile, rec, refreshIdentity, requireCreationSource, showSaveNotice, status, switchTo } from './io.js';
import { $, bank, blankProject, fingerprint, idsOf, uid } from './music.js';
import { bars, projectAssetIds, qwenModels } from './offline-core.ts';
import { projectPanel as hub, showTemplates, tellProducer, unusedName, wishOf } from './home.js';
import { txt } from './session.js';
import { documentStore, editorNavigation, editorSelection, hosted, sessionState } from './state.js';
import { fail, modal, navTo, notify } from './ui.js';

const localDesk = (() => {
  if (!hosted) return;
  let user, rows = [], timer, writing, analyzing = false, report, resetTimer, switching = false, rowsEpoch=0, listTicket=0, listState="ready";
  const pending = new Map(), links = new Map();
  // Requests without an answer, ids for projects being created, copies made after a conflict.
  const unanswered = new Map(), createKeys = new Map(), copies = new Map(), resent = new Set();
  // Audio travels beside the project in parts of 3 MiB, which are 4 MiB of base64.
  // Here: sound of the bank -> names of its parts on the server.
  const partText = 4 * 1048576, storedAudio = new WeakMap();
  const retryDelays = [2000,5000,15000,30000,60000];
  let retryTimer, retries = 0;
  const channel = new BroadcastChannel("studio05-session");
  let outcome = location.hash;
  if (/^#auth-(ok|failed|collision)$/.test(outcome)) window.history.replaceState(null,"","/");
  channel.onmessage = () => location.reload();
  const mb = n => (n / 1048576).toFixed(1);
  const when = n => new Date(n).toLocaleString(locale(), {dateStyle:"short", timeStyle:"short"});
  const active = () => links.get(documentStore.project?.id);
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
        sessionState.projects=[{id:x.id,print:fingerprint(x)},...sessionState.projects.filter(i=>i.id!==x.id)].slice(0,12);
        sessionState.saveState="Збережено · локально";
        switchTo(x,[],false);
        result.opened=true;
      }else if(editorNavigation.tab==="projects")hub();
      return result;
    }finally{switching=false;}
  }
  async function api(path, method = "GET", data, stop) {
    const lost = cause => { throw Object.assign(cause,{unanswered:true}); };
    const r = await fetch("/api/" + path, {
      method, headers: {"Content-Type":"application/json", ...(user && {"X-Studio-User":user.id})},
      body: typeof data === "string" ? data : data && JSON.stringify(data),
      signal: AbortSignal.any([AbortSignal.timeout(path==="vst"?105000:qwenModels.includes(data?.model)&&['mix','blueprint','mastering','parts','assistant'].includes(path)?135000:45000),...(stop?[stop]:[])]),
    }).catch(lost);
    const value = await r.json().catch(lost);
    if (!r.ok) throw Object.assign(Error(coProducer.engineMessage(value.error)), {status:r.status,missing:value.missing,retry:value.retry});
    return value;
  }
  function partsOf(asset) {
    const stored = storedAudio.get(asset);
    return stored?.whole ? stored.parts : null;
  }
  async function binary(path, body) {
    const lost = cause => { throw Object.assign(cause,{unanswered:true}); };
    const r = await fetch("/api/" + path, {
      ...(body && {method:"POST",body}),
      headers: {...(body && {"Content-Type":"application/octet-stream"}), "X-Studio-User":user.id},
      signal: AbortSignal.timeout(body ? 45000 : 120000),
    }).catch(lost);
    if (!r.ok) {
      const value = await r.json().catch(lost);
      throw Object.assign(Error(tr(value.error)), {status:r.status});
    }
    return body ? (await r.json().catch(lost)).hash : new Uint8Array(await r.arrayBuffer().catch(lost));
  }
  // Up to four requests at a time for hundreds of short sounds, but not more than one full part
  // on its way to the server: it waits 30 seconds for a request, also on a slow connection.
  async function inTurns(jobs, run) {
    const running = new Set();
    let load = 0, failure;
    for (const job of jobs) {
      while (running.size > 3 || running.size && load + job.size > partText) await Promise.race(running);
      if (failure) break;
      load += job.size;
      const task = run(job).catch(e => { failure ??= e; }).finally(() => { load -= job.size; running.delete(task); });
      running.add(task);
    }
    await Promise.all(running);
    if (failure) throw failure;
  }
  async function uploadAudio(assets) {
    const jobs = [];
    for (const asset of assets) {
      // After a lost connection only the parts that did not arrive are sent.
      const stored = storedAudio.get(asset) ?? {parts:[]};
      storedAudio.set(asset,stored);
      for (let i = 0, at = 0; at < asset.audio.length; i++, at += partText)
        if (!stored.parts[i]) jobs.push({asset,stored,i,at,size:Math.min(partText,asset.audio.length-at)});
    }
    await inTurns(jobs, async ({asset,stored,i,at,size}) => {
      stored.parts[i] = await binary("audio",bytes(asset.audio.slice(at,at+size)));
    });
    for (const asset of assets) storedAudio.get(asset).whole = true;
  }
  // Fills in the audio of an opened project. Sounds that this tab already has are not loaded again.
  async function loadAudio(id, assets) {
    const jobs = [], ready = assets.map(({parts,...asset}) => {
      const old = bank[asset.id], chunks = [];
      if (parts && old && String(partsOf(old)) === String(parts)) asset.audio = old.audio;
      else parts?.forEach((part,i) => jobs.push({chunks,part,i,size:0}));
      return {asset,parts,chunks};
    });
    if (jobs.length) notify(tr("Завантажую аудіо проєкту…"));
    await inTurns(jobs, async ({chunks,part,i}) => {
      chunks[i] = b64(await binary("projects/"+id+"/audio/"+part));
    });
    // Only a project whose audio arrived completely may replace what this tab has.
    for (const {asset,parts,chunks} of ready) {
      if (parts) {
        asset.audio ??= chunks.join("");
        storedAudio.set(asset,{parts,whole:true});
      }
      bank[asset.id] = asset;
    }
  }
  // Will this project still fit the account with some more bytes of audio? The server decides,
  // this check only saves a long upload. Equal audio counts once, as on the server.
  function fits(x, extra = 0) {
    const id = links.get(x.id)?.id, row = rows.find(r => r.id === id);
    // A conflict copy shares existing parts with the original. The server
    // checks the exact set of hashes, including any newly uploaded audio.
    const others = row?.shared || copies.has(x.id) ? 0 : Math.max(0, storage().used - (row?.bytes ?? 0));
    const sounds = new Set(projectData(x).assets.map(a => a?.audio ?? ""));
    const audio = [...sounds].reduce((n,s) => n + s.length * 3 / 4,0);
    return others + JSON.stringify(x).length + audio + extra <= user.capacity - 65536;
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
  const nextKey = "us.next";
  let authView;
  // What the user wanted before signing in. A sign-in through Google leaves the page, so it is kept for this tab.
  function wish(next) {
    try { next ? sessionStorage.setItem(nextKey,next) : sessionStorage.removeItem(nextKey); } catch {}
  }
  function takeWish() {
    try { return sessionStorage.getItem(nextKey); } catch { return null; } finally { wish(); }
  }
  function authMode(register) {
    authView.register = register && !authView.publicSite;
    document.querySelector("studio-sign-in").refresh();
  }
  function auth(register = false) {
    const publicSite = location.protocol === "https:";
    authView = { register: register && !publicSite, publicSite, outcome };
    outcome = "";
    $("app").innerHTML = '<studio-sign-in style="display:contents"></studio-sign-in>';
  }
  async function signIn(values) {
    await api(authView.register ? "register" : "login", "POST", values);
    channel.postMessage("session");
    await start();
  }
  async function start() {
    try { user = await api("me"); }
    catch (e) { if (e.status === 401) return auth(); throw e; }
    const next = takeWish(), arrived = outcome;
    if (arrived === "#auth-ok") channel.postMessage("session");
    outcome = "";
    rows = await api("projects");
    resetAtMidnight();
    // The beat of the start page.
    stop();
    documentStore.close(blankProject());
    releaseSounds();
    editorSelection.track = 3;
    editorNavigation.tab = "projects";
    sessionState.saveState = "Чернетка · до першої зміни";
    refreshProject();
    if (next === "new") showTemplates();
    if (wishOf(next)) await tellProducer(wishOf(next));
    if (next === "delete") {
      await openAccount("data");
      if (arrived !== "#auth-ok") $("err").textContent = tr("Вхід через Google не завершено. Спробуйте ще раз.");
    }
  }
  const readOnly = () => active()?.role === "listener";
  function schedule() {
    if (readOnly()) return;
    pending.set(documentStore.project.id, documentStore.project);
    status("Збереження…");
    clearTimeout(timer);
    timer = setTimeout(() => flush().catch(fail), 550);
  }
  function flush() {
    clearTimeout(timer);
    clearTimeout(retryTimer);
    if (writing) return writing;
    writing = drain().finally(() => { writing = null; });
    return writing;
  }
  async function drain() {
    while (pending.size) {
      const [key,x] = pending.entries().next().value;
      pending.delete(key);
      const old = links.get(key);
      let body;
      try {
        // The project may get new sounds while the previous ones are being sent.
        for (let fresh; (fresh = projectData(x).assets.filter(a => a && !partsOf(a))).length;) {
          if (!fits(x)) {
            // Projects may have been removed in another tab.
            rows = await api("projects");
            rowsEpoch++;
            if (!fits(x)) throw Error(tr("Аудіо не вміщується у сховище. Експортуйте JSON"));
          }
          await uploadAudio(fresh);
        }
        const project = projectData(x);
        project.assets = project.assets.map(a => a && {...a,audio:undefined,parts:partsOf(a)});
        if (!old && !createKeys.has(key)) createKeys.set(key,newKey());
        body = JSON.stringify(old ? {project,version:old.version} : {project,key:createKeys.get(key)});
        let row;
        try { row = await api(old ? "projects/"+old.id : "projects", old?"PUT":"POST", body); }
        catch (e) {
          // The server does not keep some of this audio any more (undo, a copy of a shared project).
          // Invalidate every missing part. A newer undo can add more missing
          // parts during this save. Retry once immediately, then use backoff.
          if (e.status === 410 && Array.isArray(e.missing) && e.missing.length) {
            for (const a of project.assets) if (a?.parts.some(part => e.missing.includes(part))) storedAudio.delete(bank[a.id]);
            if (resent.has(key)) throw e;
            resent.add(key);
            if (!pending.has(key)) pending.set(key,x);
            continue;
          }
          if (!old || e.status !== 409) throw e;
          await resolveConflict(key,x,old);
          continue;
        }
        // The repeated request may have returned a project created by the first one.
        if (!old && unanswered.has(key) && !pending.has(key)) pending.set(key,x);
        unanswered.delete(key);
        createKeys.delete(key);
        resent.delete(key);
        links.set(key,row);
        rowsEpoch++;
        // The answer has no owner, role or drawing. The next list brings the new drawing.
        rows = [{...rows.find(r => r.id === row.id),...row},...rows.filter(r => r.id !== row.id)];
        sessionState.projects = [{id:key,print:fingerprint(x)},...sessionState.projects.filter(i => i.id !== key)].slice(0,12);
        if (documentStore.project.id === key && !pending.has(key)) status("Збережено · локально");
        if (copies.has(key)) {
          showSaveNotice({...copies.get(key),copy:row.name});
          copies.delete(key);
          api("projects").then(fresh=>{rows=fresh;rowsEpoch++;if(editorNavigation.tab==="projects")hub();}).catch(()=>{});
        }
        if (editorNavigation.tab === "projects") hub();
      } catch (e) {
        resent.delete(key);
        if (!pending.has(key)) pending.set(key,x);
        // The owner has just made this editor a listener.
        if (old && e.status === 403) old.role = "listener";
        const missingAudio = e.status === 410 && Array.isArray(e.missing) && e.missing.length > 0;
        const temporary = missingAudio || e.unanswered || e.status === 408 || e.status === 429 || e.status >= 500;
        if (temporary && !missingAudio && body) {
          const sent = unanswered.get(key) ?? new Set();
          unanswered.set(key,sent.add(old ? contentHash(serverForm(JSON.parse(body).project,old.id)) : ""));
        }
        status(temporary ? "Не збережено · повторюю спробу" : "Не збережено · експортуйте JSON");
        if (editorNavigation.tab === "projects") hub();
        if (!temporary) throw e;
        clearTimeout(retryTimer);
        retryTimer = setTimeout(retry, retryDelays[Math.min(retries++,retryDelays.length-1)]);
        if (missingAudio) throw e;
        throw Object.assign(Error(tr("Немає зв’язку із сервером. Не закривайте вкладку: збереження повториться автоматично.")),{status:e.status,cause:e});
      }
    }
    if (retries) {
      retries = 0;
      notify(tr("Зв’язок відновлено. Зміни збережено."));
    }
  }
  // The status line already tells about the failure, so repeated attempts stay quiet.
  function retry() {
    if (pending.size && !switching) flush().catch(()=>{});
    else if (pending.size) retryTimer = setTimeout(retry,retryDelays[0]);
  }
  // The server stores the project under its own id and with a trimmed name.
  const serverForm = (project,id) => JSON.stringify({...project,id,name:project.name.trim()});
  // 53-bit content hash, so that unanswered requests do not keep whole projects in memory.
  function contentHash(text) {
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      a = Math.imul(a ^ c,2654435761);
      b = Math.imul(b ^ c,1597334677);
    }
    a = Math.imul(a ^ (a >>> 16),2246822507) ^ Math.imul(b ^ (b >>> 13),3266489909);
    b = Math.imul(b ^ (b >>> 16),2246822507) ^ Math.imul(a ^ (a >>> 13),3266489909);
    return 4294967296 * (2097151 & b) + (a >>> 0);
  }
  function newKey() {
    const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)),n=>n.toString(16).padStart(2,"0")).join("");
    return hex.replace(/^(.{8})(.{4})(.{4})(.{4})/,"$1-$2-$3-$4-");
  }
  // The server holds a version that this tab has not seen. Either it is our own earlier
  // request whose answer was lost, or somebody else's work. In the second case that work
  // keeps the project and the changes of this tab become a new one.
  async function resolveConflict(key,x,old) {
    const remote = await api("projects/"+old.id);
    if (unanswered.get(key)?.has(contentHash(JSON.stringify(remote.project)))) {
      unanswered.delete(key);
      links.set(key,{...old,version:remote.version});
      if (!pending.has(key)) pending.set(key,x);
      return;
    }
    unanswered.delete(key);
    const id = uid();
    let mine = pending.get(key) ?? x;
    if (documentStore.active && documentStore.project.id === key) {
      documentStore.fork(id,conflictName);
      mine = documentStore.project;
      refreshIdentity();
    } else {
      mine.id = id;
      mine.name = conflictName(mine.name);
    }
    links.delete(key);
    pending.delete(key);
    pending.set(id,mine);
    copies.set(id,{original:remote.project.name});
  }
  window.addEventListener("online",retry);
  window.addEventListener("beforeunload", e => {
    if (pending.size || writing) { e.preventDefault(); e.returnValue = true; }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) flush().catch(fail);
    else if (user) {
      retry();
      refresh().catch(fail);
    }
  });
  function resetAtMidnight() {
    clearTimeout(resetTimer);
    resetTimer = setTimeout(()=>refresh().catch(fail), Math.max(1000,user.quota.reset-Date.now()+1000));
  }
  async function refresh() {
    user = await api("me");
    resetAtMidnight();
    if (editorNavigation.tab === "projects") await reloadRows();
    drawProducer();
  }
  async function reloadRows() {
    const ticket=++listTicket;
    listState="loading";
    if(editorNavigation.tab==="projects")hub();
    try{
      await flush();
      const epoch=rowsEpoch, fresh=await api("projects");
      // A late list response cannot erase a newly inserted/updated row.
      if(ticket!==listTicket)return;
      if(rowsEpoch===epoch)rows=fresh;
      listState="ready";
    }catch(e){if(ticket===listTicket)listState="error";throw e;}
    finally{if(ticket===listTicket&&editorNavigation.tab==="projects")hub();}
  }
  async function load(id, again = true, valid = () => true) {
    const {project:x,version,role} = await api("projects/"+id);
    if (!valid()) return;
    try { await loadAudio(id,x.assets); }
    catch (e) {
      // Another editor may have replaced the audio between the two requests.
      if (e.status === 404 && again && valid()) return load(id,false,valid);
      throw e;
    }
    delete x.assets;
    return {x,version,role};
  }
  // The project as one file with its audio inside.
  async function exportFile(id, release = false) {
    const known = new Set(Object.keys(bank)), {x} = await load(id), file = projectFile(x);
    // A copy of all projects would otherwise keep the audio of the whole account in memory.
    if (release && !switching && active()?.id !== id) {
      const used = projectAssetIds(documentStore.project,idsOf);
      for (const key of projectAssetIds(x,idsOf)) if (!known.has(key) && !used.has(key)) delete bank[key];
    }
    return file;
  }
  const song = async id => active()?.id === id ? documentStore.project : (await load(id)).x;
  const readyState = role => role === "listener" ? "Лише для слухання" : "Збережено · локально";
  async function open(id) {
    if(switching||rec?.state==="recording")return;
    switching=true;
    try{
      // Keep the old document and its version paired until every edit made
      // during the request is saved (possibly to a conflict copy).
      let loaded, revision;
      do {
        await flush();
        if (documentStore.active && active()?.id === id && active().version === rows.find(r=>r.id===id)?.version)
          return navTo("studio");
        revision = documentStore.revision;
        loaded = await load(id);
      } while (pending.size || writing || documentStore.revision !== revision);
      const {x,version,role} = loaded;
      links.set(x.id,{id,version,role});
      sessionState.saveState = readyState(role);
      switchTo(x,[],false);
    }finally{switching=false;}
  }
  async function newProject(x = unusedName(blankProject())){
    if(switching||rec?.state==="recording")return;
    switching=true;
    try{
      if(pending.size||writing)await flush();
      sessionState.saveState="Чернетка · до першої зміни";
      switchTo(x);
      await flush();
    }finally{switching=false;}
  }
  async function change(id, method, name) {
    if (method === "PATCH" || id === active()?.id) await flush();
    else if (writing) await writing;
    const row = rows.find(r => r.id === id);
    if (!row) return;
    if (active()?.id === id && active().version !== row.version)
      throw Error(tr("Версія змінилася. Відкрийте проєкт зі списку ще раз."));
    return api("projects/"+id,method,{version:row.version,name});
  }
  async function rename(id, name) {
    const updated = await change(id,"PATCH",name);
    if (updated && active()?.id === id) {
      links.set(documentStore.project.id,updated);
      documentStore.project.name = updated.name;
      refreshProject();
    }
    await reloadRows();
  }
  async function trash(id) {
    if (!await change(id,"DELETE")) return;
    sessionState.projects = sessionState.projects.filter(i => links.get(i.id)?.id !== id);
    if (active()?.id === id) {
      forget();
      closeProject();
    }
    await reloadRows();
  }
  // The open project does not belong to a project on the server any more.
  function forget() {
    links.delete(documentStore.project.id);
    sessionState.saveState = "Чернетка · до першої зміни";
  }
  async function copyProject(id) {
    await flush();
    const {version} = await api("library/revision","POST",{id});
    const row = await api("library/copy","POST",{id,version,english:document.documentElement.lang === "en"});
    await reloadRows();
    return open(row.id);
  }
  function homeNotices() {
    return {listState, pending:Array.from(pending,([id,project]) => ({id,name:project.name}))};
  }
  const unsaved = id => [...pending.keys()].some(key => links.get(key)?.id === id);
  // Settings of the account. The server is asked every time: another session may have changed them.
  let settings = null;
  async function openAccount(tab = "profile") {
    settings = {...await api("account"), tab};
    modal(tr("Акаунт"), '<studio-account style="display:contents"></studio-account>');
  }
  const accountView = () => ({
    ...settings, name:user.name, email:user.email,
    sessions:settings.sessions.map(s => ({...s,started:when(s.started)})),
  });
  async function renameUser(name) {
    user.name = (await api("account/name","POST",{name})).name;
    document.querySelector("studio-home-bar")?.refresh();
  }
  async function endSessions() {
    await api("account/sessions","POST",{});
    settings = {...settings,...await api("account")};
  }
  async function changePassword(old, password) {
    await api("account/password","POST",{old,password});
    settings = {...settings,...await api("account")};
  }
  async function deleteAccount(email, password) {
    await api("account/delete","POST",{email,password});
    try { localStorage.removeItem("us2.favs." + user.id); } catch {}
    pending.clear();
    clearTimeout(timer);
    clearTimeout(retryTimer);
    channel.postMessage("session");
    location.reload();
  }
  function rescue(key, discard) {
    const x = pending.get(key);
    if (!x || writing) return;
    if (!discard) return download(x.name+".json",projectFile(x),"application/json");
    if (!confirm(tr("Відкинути незбережені зміни в «")+x.name+tr("»? Збережена версія залишиться на сервері."))) return;
    pending.delete(key);
    unanswered.delete(key);
    if (documentStore.project.id === key) {
      sessionState.saveState = "Чернетка · до першої зміни";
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
    const used = own[0]?.accountBytes ?? own.reduce((sum, r) => sum + r.bytes, 0);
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
      const {summary,quota} = await api("analysis","POST",{id,version});
      user.quota = quota;
      report = summary;
      modal(tr("Аранжування · −1 кредит"), '<studio-arrangement-report style="display:contents"></studio-arrangement-report>');
    } finally {
      analyzing = false;
      document.querySelectorAll(".audit").forEach(el=>el.disabled=!user.quota.remaining);
      await refresh();
    }
  }
  let checking=false;
  async function checkRevision(){
    const a=active(),old=documentStore.project,stamp=documentStore.revision;
    const idle=()=>a && active()===a && documentStore.project===old && documentStore.revision===stamp && !writing && !switching && !pending.size && editorIdle();
    if(checking || !idle())return;
    checking=true;
    try{
      const meta=await api('library/revision','POST',{id:a.id});
      if(!idle())return;
      if((meta.role??'owner')!==(a.role??'owner')){
        a.role=meta.role;
        sessionState.saveState=readyState(meta.role);
        refreshProject();
        reloadRows().catch(()=>{});
      }
      if(meta.version===a.version)return;
      // A newer save may remove an audio part between metadata and download.
      const data=await load(a.id,true,idle);
      if(!data || !idle())return;
      links.delete(old.id);
      links.set(data.x.id,{id:a.id,version:data.version,role:data.role});
      const original=rows.find(row=>row.id===a.id);
      if(original)original.version=data.version;
      adoptVersion(data.x);
      status(readyState(data.role));
    }catch(e){if(idle()&&[401,404].includes(e.status))status(txt('Немає доступу · експортуй JSON','Access lost · export JSON'));}
    finally{checking=false;}
  }
  setInterval(checkRevision,4500);
  return {auth,authMode,authView:()=>authView,wish,signIn,start,credits,storage,accountView,openAccount,renameUser,endSessions,changePassword,
    deleteAccount,homeNotices,unsaved,schedule,flush,refresh,open,newProject,song,rename,trash,copyProject,forget,logout,analyze,
    report:()=>report,rescue,active,readOnly,api,soundBytes,fits,exportFile,rows:()=>rows,reloadRows,checkRevision,saveOriginal,
    profile:()=>user};
})();

export { localDesk };
