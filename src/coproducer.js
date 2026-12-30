import { localDesk } from './account.js';
import { audioTools } from './audio-tools.js';
import { previewPart, stop } from './audio.js';
import { drawProducer } from './desktop.js';
import { labels, language, tr } from './i18n.js';
import { commit, creationStamp, rec, record, saveGeneratedProject } from './io.js';
import { $, bpms, copy, create, fxnames, instruments, mode, sectionLabel, seed, styleNames, ton } from './music.js';
import { aiTasks, applyMix, bars, freeEngines, gptModels, keys, mixModels, mixSnapshot, nextSteps,
  originalFocus, originalGenres, parseKey, patterns, pitch, planPlace, planSections, planVelocity,
  qwenModels, secAt, talkChanges, talkConsent, validateBlueprint, validateMix } from './offline-core.ts';
import { setSoundMode } from './online.js';
import { exportsPanel, openProject } from './panels.js';
import { producerActions } from './producer-actions.js';
import { producerBeat } from './producer-beat.js';
import { producerParts } from './producer-parts.js';
import { producerSounds } from './producer-sounds.js';
import { producerTalk } from './producer-talk.js';
import { documentStore, editHistory, editorNavigation, editorSelection, editorSettings, hosted,
  sessionState } from './state.js';
import { fail, navTo, notify } from './ui.js';

const coProducer = (() => {
  // Start with a new composition, never with an edit to the current session.
  let model = "", promptText = "", pending = false, preview, feedback = "", original = true, created = "", createdId=null, isError=false, requestPhase="plan", restored=false;
  const constraints = {genre:"",tempo:"",key:"",bars:""};
  let studioMode=false, studioChoice="command", studioEngine="local", studioValues={}, studioPreview=null, studioReport=null, studioFeedback="";
  // The report after an edit. It lives until the next request or the next change of the project.
  let outcome=null;
  const t = (uk,en) => language==="en" ? en : uk;
  const mixer = () => producerParts.shown || studioMode || original || !!model;
  const studioRemote = () => studioMode && studioChoice==="command" && studioEngine!=="local";
  const local = () => producerParts.shown ? producerParts.local() : studioMode ? !studioRemote() : !model || model === "rules";
  const paid = id => gptModels.includes(id??model);
  const supportsBlueprint = id => modelAvailable(id,"blueprint");
  const redraw = () => { if ($("aside")) drawProducer(); };
  // The other forms of the producer that wait for a model. The server takes one request at a time.
  const busy = () => producerParts.busy() || producerBeat.busy();
  const refresh = () => document.querySelector("studio-producer")?.refresh();
  const focusLabels = () => labels({drums:"Барабани",bass:"Бас",chords:"Акорди",lead:"Мелодія",atmosphere:"Атмосфера",percussion:"Перкусія"});
  const energyLabels = () => labels({low:"Низька",medium:"Середня",high:"Висока"});
  function localMix(input) {
    const edits = input.toLowerCase().split(/[;\n]/).filter(s=>s.trim()).map(line=>{
      const m = /^\s*#?(\d{1,2})\s+(гучність|gain|панорама|pan|mute|unmute|тиша|звук)(?:\s+([+-]?\d{1,3})%?)?\s*$/.exec(line);
      if (!m) throw Error(tr("Формат: 1 гучність 70; 2 панорама -20; 3 mute"));
      const action = ["gain","гучність"].includes(m[2]) ? "gain" :
        ["pan","панорама"].includes(m[2]) ? "pan" : "mute";
      if (action==="mute" && m[3]!==undefined) throw Error(tr("Для mute або unmute вкажіть лише номер доріжки"));
      return {index:Number(m[1]),action,value:action==="mute" ? ["mute","тиша"].includes(m[2]) : Number(m[3])};
    });
    return validateMix({edits},documentStore.project);
  }
  const info = () => hosted ? localDesk.profile().ai :
    {models:[],reason:tr("Для ШІ запустіть локальний сервер і ввійдіть через Google.")};
  // Names of supported engines are public; actual availability and capabilities
  // come from the server. A known model ID alone never enables dispatch.
  const freeGroups=freeEngines.map(e=>({
    id:e.id,label:e.group??e.label,ids:e.models.map(m=>m.id),models:e.models,pricing:e.pricing,external:e.pricing!=="local",
  }));
  const groupOf=id=>freeGroups.find(g=>g.ids.includes(id));
  function freeDescriptor(id,ai=info()) {
    const group=groupOf(id),m=ai.provider==="free"&&Array.isArray(ai.modelInfo)&&ai.modelInfo.find(x=>x?.id===id);
    return group&&m&&m.provider===group.id&&m.free===true&&m.external===group.external&&
      m.consent===aiTasks.mix.consent[group.external?"external":"local"]&&Array.isArray(m.tasks)?m:null;
  }
  function modelAvailable(id,task="mix",ai=info()) {
    if(!Array.isArray(ai.models)||!ai.models.includes(id))return false;
    if(ai.provider==="free"){
      const m=freeDescriptor(id,ai);
      return !!m&&(task==="any"?m.tasks.some(k=>k==="mix"||k==="blueprint"):m.tasks.includes(task));
    }
    if(ai.provider==="openai")return gptModels.includes(id);
    if(ai.provider==="ollama")return qwenModels.includes(id)&&(task!=="parts"||!!groupOf(id)?.models.find(m=>m.id===id).tasks.includes(task));
    return ai.provider==="compatible"&&mixModels.includes(id)&&(task==="mix"||task==="any");
  }
  function providerName(id) {
    return paid(id)?"OpenAI / GPT":groupOf(id)?.label||t("локальний сумісний сервіс","local compatible service");
  }
  const talkService=id=>groupOf(id)?.id??(paid(id)?"openai":info().provider);
  function consentFor(id,task) {
    return aiTasks[task].consent[paid(id)?"paid":groupOf(id)?.external?"external":"local"];
  }
  // A conversation has a consent value of its own, and the approval names it once more.
  const talkField=talk=>talk?.context?{context:talk.context}:{};
  const talkFields=(id,task,talk)=>({consent:talk?.context?talkConsent(consentFor(id,task)):consentFor(id,task),...talkField(talk)});
  const talkChanged=()=>t("Місце або останні запити змінилися. Перевірте згоду й надішліть ще раз.","The place or the last requests changed. Check the consent and send it again.");
  // Setup advice is for the owner of the server. The offline page has no other users.
  const forOwner = () => !hosted || localDesk.profile().owner===true;
  function modelNote(id,ai) {
    const model=groupOf(id)?.models.find(m=>m.id===id);
    if(!model)return null;
    const locked=freeDescriptor(id,ai)?.allowed===false;
    return {id,name:model.name,about:model.about[language]??model.about.uk,locked,
      state:locked?t("вищий рівень доступу","higher access level"):""};
  }
  function modelOptions(ai,task,current) {
    const option = (id, label) => {
      const note = modelNote(id,ai);
      return { id, label:note?.locked ? "🔒 "+label+" · "+note.state : label, enabled: modelAvailable(id, task, ai), locked:!!note?.locked };
    };
    const gpt = gptModels.filter(id => modelAvailable(id,task,ai) || id === current);
    const groups = freeGroups.map(g => {
      const rate = !g.external ? t("локально · 1 кр.","local · 1 cr.") :
        g.pricing === "zero-price" ? t("безкоштовний API · 1 кр.","free-tier API · 1 cr.") :
          t("умовно безкоштовний API · 1 кр.","conditional free-tier API · 1 cr.");
      return {
        label: g.label + " · " + rate,
        items: g.models.map(m => option(m.id,m.name)),
      };
    });
    if (gpt.length) groups.unshift({label:tr("OpenAI · платний API · 1 кр."), items:gpt.map(id=>option(id,id))});
    if (mixModels.length) groups.push({
      label: "OpenCode · " + t("сумісний локальний сервіс","compatible local service"),
      items: mixModels.map(id => option(id,id.slice(9))),
    });
    return groups.filter(group => group.items.length);
  }
  function freeStatusText(message) {
    const ua={
      "Ollama not reachable or no approved local Qwen models installed.":"Ollama недоступна або дозволені локальні моделі Qwen не встановлено.",
      "API key not configured.":"API-ключ не налаштовано.",
      "This engine is not available now.":"Цей рушій зараз недоступний.",
      "Unbilled Gemini project confirmation required.":"Потрібне підтвердження Gemini-проєкту без оплати.",
      "Daily provider dispatch limit reached.":"Денний ліміт запитів рушія вичерпано.",
      "Shared daily dispatch limit reached.":"Спільний денний ліміт запитів вичерпано.",
      "No free AI engine is ready.":"Жоден безкоштовний ШІ-рушій наразі не готовий.",
      "Free AI is disabled or not configured.":"Безкоштовний ШІ вимкнено або не налаштовано.",
      "Verified Google access is required.":"Потрібен дозволений підтверджений Google-акаунт.",
      "OpenRouter zero-cost verification failed. Restart after checking the account.":"Не підтверджено нульову ціну OpenRouter. Перевірте обліковий запис і перезапустіть сервер.",
      "Configured but live access not verified.":"Налаштовано, але реальний доступ ще не перевірено.",
      "Selected free AI engine is unavailable.":"Вибраний безкоштовний ШІ-рушій недоступний.",
      "Configured zero-price routing; live access not verified.":"Налаштовано маршрутизацію з нульовою ціною; реальний доступ ще не перевірено.",
      "Operator-confirmed free tier; billing status is not independently verified. Keep billing disabled.":"Оператор підтвердив безкоштовний рівень; статус оплати незалежно не перевірено. Залишайте білінг вимкненим."
    };
    if(language!=="uk")return tr(message);
    const account=/^Free (.+) account confirmation required\.$/.exec(message);
    return account?"Потрібне підтвердження безкоштовного облікового запису "+account[1]+".":Object.hasOwn(ua,message)?ua[message]:message;
  }
  function engineSummary(ai=info()) {
    const owner=forOwner();
    const entries=freeGroups.map(g=>{
      const status=ai.provider==="free"&&Array.isArray(ai.engines)?ai.engines.find(e=>e?.id===g.id):null;
      const available=g.ids.some(id=>modelAvailable(id,"any",ai));
      const reason=status?.reason?freeStatusText(status.reason):available?
        (g.external?t("Налаштовано; доступність перевіряється під час запиту.","Configured; availability is checked on request."):t("Встановлена локальна модель доступна.","An installed local model is available.")):
        g.id==="ollama"&&ai.provider==="ollama"&&ai.reason?tr(ai.reason):
        t("Не налаштовано або недоступно для цього сеансу.","Not configured or unavailable for this session.");
      const limit=Number.isInteger(status?.remaining)&&Number.isInteger(status?.limit)?
        " · "+t("ліміт ","allowance ")+status.remaining+" / "+status.limit:"";
      const notices=owner?[...new Set((status?.models||[]).map(m=>m.notice).filter(Boolean))].map(freeStatusText):[];
      return {id:g.id,label:g.label,available,description:reason+limit+(notices.length?" · "+notices.join(" · "):"")};
    });
    const compatible=ai.provider==="compatible"&&mixModels.some(id=>modelAvailable(id,"mix",ai));
    if(owner||compatible)entries.push({id:"opencode",label:"OpenCode",available:compatible,description:compatible?
        t("Доступний виділений локальний сумісний сервіс, лише мікс.","Dedicated compatible local service available, mix only."):
        t("Окремий безкоштовний зовнішній API не підключено; доступ через OpenCode CLI не надає API для студії.","No separate free external API is connected; OpenCode CLI access does not provide a Studio API.")});
    const conditional=freeEngines.filter(e=>e.pricing==="conditional-free").map(e=>e.label);
    const names=[conditional.slice(0,-1).join(", "),conditional.at(-1)].filter(Boolean).join(t(" та "," and "));
    return {entries, title:t("Стан безкоштовних рушіїв","Free engine status"), hint:!owner?
      t("Оберіть модель зі списку, більше нічого налаштовувати не треба. Один запит коштує 1 кредит студії.","Choose a model from the list, there is nothing else to set up. One request costs 1 Studio credit."):
      t("Зовнішні безкоштовні API потребують окремих ключів і власних лімітів. "+names+" доступні після підтвердження безкоштовного небілінгового плану. Запустіть Configure-Free-Engines.cmd на своєму ПК, введіть ключі у захищеному локальному вікні, потім перезапустіть студію через free launcher. Ollama не потребує ключа. Не вводьте ключі в чаті чи браузері. Платні моделі не підставляються.","External free APIs require separate keys and provider limits. "+names+" require confirmation of an unbilled free plan. Run Configure-Free-Engines.cmd on your PC, enter keys in the protected local window, then restart Studio using the free launcher. Ollama needs no key. Never enter keys in chat or the browser. No paid fallback.")};
  }
  function engineView(command) {
    const ai = info(), parts = producerParts.shown, current = command ? studioEngine : parts ? producerParts.engine : model;
    const shared = Number.isInteger(ai.sharedRemaining) && Number.isInteger(ai.sharedLimit);
    return {
      current, pending:pending || busy(), hosted, original, studioMode, parts, toolsLabel:t("Інструменти","Studio tools"),
      groups: modelOptions(ai, command ? "actions" : parts ? "parts" : "any", current),
      about: modelNote(current, ai)?.about || "",
      guide: {title:t("Що вміють моделі","What the models do"),
        models:ai.provider==="free" ? freeGroups.flatMap(g=>g.ids).filter(id=>freeDescriptor(id,ai)).map(id=>modelNote(id,ai)) : []},
      unavailable: command ? studioRemote() && !modelAvailable(current, "actions", ai) : parts && !local() && !modelAvailable(current, "parts", ai),
      blueprint: supportsBlueprint(model), gptReady: gptModels.some(m => modelAvailable(m,"any",ai)),
      provider: ai.provider, reason: ai.reason ? freeStatusText(ai.reason) : "",
      shared: shared ? {remaining:ai.sharedRemaining, limit:ai.sharedLimit} : null,
      engines: engineSummary(ai),
    };
  }
  function select(value,blueprint=false) {
    if (pending || busy() || (value && value!=="rules" && !modelAvailable(value,"any"))) return;
    stop();
    producerParts.hide(); clearStudio(); studioMode=false;
    model = value;
    original = !!blueprint && (local() || supportsBlueprint(value));
    promptText = "";
    sessionState.proposal = preview = null;
    feedback = created = "";createdId=null;isError=false;
    redraw();
  }
  const rememberModel = value => { try { localStorage.setItem("us.model",value); } catch {} };
  function selectModel(value) {
    select(value,value!=="rules" && original && (!value || supportsBlueprint(value)));
    // Not remember(): it keeps nothing about hosted projects. This is the id of a public model, like us.language.
    if (model===value) rememberModel(value);
  }
  // The last choice of this browser, once, and only when the server says it can be used now.
  function restoreModel() {
    if (restored || !hosted || !info().provider) return;
    restored = true;
    let saved = null;
    try { saved = localStorage.getItem("us.model"); } catch {}
    if (!saved || saved==="rules" || model || studioMode || pending || preview || promptText) return;
    if (modelAvailable(saved,"any")) {
      model = saved;
      original = supportsBlueprint(saved);
    } else {
      const name = groupOf(saved)?.models.find(m=>m.id===saved)?.name || [...gptModels,...mixModels].find(id=>id===saved);
      if (name) feedback = t("Модель «"+name+"», яку ви обирали минулого разу, зараз недоступна. Працюють локальні правила. Оберіть іншу модель у списку.",
        "The model “"+name+"” you chose last time is not available now. Local rules are active. Choose another model from the list.");
    }
  }
  function setTask(creation) {
    if (pending || busy() || !studioMode && !producerParts.shown && creation===original && mixer()) return;
    if (creation) select(supportsBlueprint(model)?model:"",true);
    else select(modelAvailable(model,"mix")?model:"rules",false);
  }
  function producerForm() {
    const quota = hosted && localDesk.profile().quota;
    const available = local() || modelAvailable(model,original ? "blueprint" : "mix");
    const talk = original || local() ? null : producerTalk.view("mix",model);
    const hint = original ? (local()?
      tr("Локальний генератор за правилами. Розпізнає жанр, BPM, тональність, довжину та прості описи енергії. Це не GPT."):
      tr("Модель складе план. Потім ви оберете, хто напише ноти: модель чи правила студії. Можна назвати стиль чи виконавця. Без посилань.")):
      (local()?tr("Команди без мережі · до 16 змін. Гучність 0–100, панорама −100…100, mute / unmute. Розділяйте крапкою з комою."):
        tr("Весь проєкт · захищені доріжки пропускаються. Не вводьте особисті дані та посилання."));
    const placeholder = original?
        local()?tr("Наприклад: атмосферний кінематографічний трек, тихий вступ; потужна середина; м’який фінал, 84 BPM, D minor, 64 такти"):tr("кінострунні 84 BPM D мінор 64 такти; вступ низька енергія атмосфера; середина висока енергія мелодія; фінал низька енергія акорди"):
        local()?tr("1 гучність 70; 2 панорама -20; 3 mute"):tr("Доріжку 1 на 70%, доріжку 3 трохи лівіше");
    return {
      original, pending, promptText, hint, placeholder, local: local(), available,
      disabled: pending || (!local() && (!quota.remaining || !available)),
      consent: local() ? "" : consentText(model,original ? "blueprint" : "mix","",talk), talk,
      snapshot: !original && !local() ? JSON.stringify(mixSnapshot(documentStore.project),null,2) : "",
      genres: originalGenres.join(", "),
      fields: original ? [
        ["genre",tr("Жанр"),originalGenres.map((g,i)=>[g,styleNames[i]])],
        ["tempo","BPM",[]],
        ["key",tr("Тональність"),keys.flatMap(k=>["minor","major"].map(m=>[k+" "+m,k+" "+mode({mode:m})]))],
        ["bars",tr("Довжина"),[16,24,32,48,64].map(n=>[String(n),n+" "+tr("тактів")])]
      ].map(([id,label,options])=>({id,label,options,value:constraints[id]})) : [],
    };
  }
  // The rules must understand every setting. A model reads the text itself, so for it a setting from the text
  // matters only when it is certain, and the genre is never guessed from parts of other words.
  function promptParams(q,remote=false) {
    const selectedGenre = originalGenres.indexOf(constraints.genre);
    const genreIndex = patterns[selectedGenre]?.test(q) ? selectedGenre : patterns.findIndex(re=>re.test(q));
    const tempo = q.match(/(?:\b(\d{2,3})\s*(?:bpm|уд)|bpm\s*(\d{2,3}))/i);
    const length = q.match(/(\d{1,3})\s*(?:такт|bars|takte)/i);
    const key = parseKey(q);
    const explicit = {
      genre:genreIndex<0 ? "" : originalGenres[genreIndex],
      tempo:tempo ? String(+(tempo[1]||tempo[2])) : "",
      key:key.mode ? keys[key.key]+" "+key.mode : "",
      bars:length ? String(+length[1]) : "",
    };
    if (remote) {
      explicit.genre="";
      if (+explicit.tempo<60 || +explicit.tempo>180) explicit.tempo="";
      if (!["16","24","32","48","64"].includes(explicit.bars)) explicit.bars="";
    }
    for (const k of Object.keys(explicit)) {
      if (explicit[k] && constraints[k] && explicit[k]!==constraints[k])
        throw Error(t("Параметри в тексті та полях не збігаються.","The brief conflicts with the selected settings."));
    }
    const selected = {...explicit};
    for (const k of Object.keys(selected)) selected[k] ||= constraints[k];
    if (selected.tempo && (!/^\d+$/.test(selected.tempo) || +selected.tempo<60 || +selected.tempo>180) ||
        selected.bars && !["16","24","32","48","64"].includes(selected.bars))
      throw Error(t("Оберіть 60–180 BPM і 16, 24, 32, 48 або 64 такти.","Use 60–180 BPM and 16, 24, 32, 48 or 64 bars."));
    return {explicit,selected};
  }
  function phase(input, defaults) {
    const state = {...defaults};
    if (/low|quiet|soft|calm|тих|спокійн|м.який|низьк/i.test(input)) state.energy="low";
    if (/medium|moderate|середн/i.test(input)) state.energy="medium";
    if (/high|heavy|energetic|powerful|intense|потуж|висок|енергійн|важк/i.test(input)) state.energy="high";
    const roles = [
      /drums?|барабан/i,/bass|бас/i,/chords?|акорд|piano|піаніно|фортепіано/i,
      /lead|melody|мелод/i,/atmospher|pad|ambient|атмосфер/i,/percussion|перкус/i
    ];
    const i=roles.findIndex(re=>re.test(input));
    if(i>=0)state.focus=originalFocus[i];
    return state;
  }
  function localBlueprint(input, cfg) {
    // The rules read broad musical words only. They know no artists, so a style without a genre needs a model.
    if (!cfg.genre && /(?:^|\s)(?:у|в) стил|(?:^|\s)як (?:у|в) |style of|sounds? like|type beat/i.test(input))
      throw Error(t("Правила студії не знають виконавців. Назвіть жанр або оберіть у списку модель ШІ: вона зрозуміє.","The studio rules do not know artists. Name a genre or choose an AI model in the list: it will understand."));
    const genre = cfg.genre || "ambient", index = originalGenres.indexOf(genre);
    const key = (cfg.key || (index===6?"C major":"D minor")).split(" ");
    const focus = ["ambient","cinematic strings","lo-fi"].includes(genre)?"atmosphere":
      ["house","dnb","hard techno","drill","phonk","dark trap"].includes(genre)?"bass":"lead";
    let main = phase(input,{energy:["ambient","lo-fi"].includes(genre)?"medium":"high",focus});
    const sub = (re,d) => {
      const match = input.split(/[;,\n.!]/).find(s=>re.test(s));
      return match ? phase(match,d) : d;
    };
    main = sub(/\bmain\b|середин|drop|дроп|climax|кульмінац/i,main);
    return validateBlueprint({
      genre,tempo:+cfg.tempo||bpms[index],key:key[0],mode:key[1],bars:+cfg.bars||64,
      intro:sub(/\bintro\b|вступ/i,{energy:"low",focus:"atmosphere"}),
      main,
      outro:sub(/\boutro\b|фінал|кінців/i,{energy:"low",focus:"chords"}),
    });
  }
  function remoteBrief(prompt,parsed) {
    const {explicit,selected}=parsed, additions=[];
    for(const k of ["genre","tempo","key","bars"]){
      const value=selected[k] || (k==="bars"?"64":"");
      if (value && !explicit[k]) additions.push(value+(k==="tempo"?" BPM":k==="bars"?" bars":""));
      // The default length asks for a full arrangement; explicit constraints are checked on output.
    }
    const text=[prompt,...additions].join(" ");
    if (text.length>400) throw Error(t("Скоротіть опис до 400 символів разом із параметрами.","Shorten the brief to 400 characters including settings."));
    return text;
  }
  function verifyConstraints(plan,selected) {
    const actual={genre:plan.genre,tempo:String(plan.tempo),key:plan.key+" "+plan.mode,bars:String(plan.bars)};
    if(Object.keys(actual).some(k=>selected[k] && selected[k]!==actual[k]))
      throw Error(t("Модель повернула інші параметри. План відхилено; перевірте запит.","The model returned different settings. The plan was rejected; review the brief."));
    return plan;
  }
  function describeOriginal(b) {
    const energy=energyLabels(), focus=focusLabels(), secs=planSections(b);
    const seconds=Math.round(b.bars*240/b.tempo), levels={low:28,medium:57,high:91};
    return {
      kind:"original", style:styleNames[originalGenres.indexOf(b.genre)],
      duration:Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0"),
      tempo:b.tempo, key:b.key+" "+mode(b), bars:b.bars, roles:originalFocus.map(k=>focus[k]),
      sections:secs.map(z => {
        const part = planPlace(b,z.id);
        return { label:sectionLabel(z), start:z.start, bars:z.bars,
          energy:energy[part.energy], level:levels[part.energy], focus:focus[part.focus] };
      }),
    };
  }
  function fromBlueprint(b) {
    validateBlueprint(b);
    // The preview and the song have the same sections, see planSections().
    const x = create(originalGenres.indexOf(b.genre),seed(),true,{
      bpm:b.tempo,key:keys.indexOf(b.key),mode:b.mode,len:b.bars,scheme:1,sections:planSections(b),
    });
    x.tracks.slice(0,6).forEach((track,i)=>{
      for (const n of track.notes) n.v = planVelocity(b,secAt(x,Math.floor(n.s/16)).id,originalFocus[i],n.v);
    });
    x.log.push(t("Створено за попереднім планом CoProducer","Created from approved CoProducer plan"));
    return x;
  }
  function announceCreated(result) {
    createdId=result.id;
    created=tr("Створено «")+result.name+(result.opened?
      t("» · відкрито новий проєкт. Попередній збережено.","” · opened in the editor. Previous project saved."):
      t("» · збережено. Відкрий вручну: редактор змінився.","” · saved. Open manually: the editor changed."));
    promptText = "";
  }
  // The approved plan with its sounds, for a model that writes the notes. A plan of another project goes away as usual.
  function takePlan(ready) {
    const y=preview;
    if(pending||!y||!original||local()||!currentPlan(y)||!ready(y.model))return null;
    const base=fromBlueprint(y.plan);
    stop();preview=null;feedback=created="";createdId=null;isError=false;
    return {plan:y.plan,brief:y.brief,model:y.model,asked:y.asked,base};
  }
  // The end of that work: a new project, or nothing changed.
  function announce(result) {
    if(result)announceCreated(result);else feedback=tr("Відхилено без змін.");
    redraw();
  }
  function openCreated(){
    if(!createdId)return;
    if(hosted)localDesk.open(createdId).catch(fail);
    else openProject(sessionState.projects.findIndex(o=>o.id===createdId));
  }
  function describeMix(plan) {
    return plan.edits.map(({index,action,value})=>{
      const track = documentStore.project.tracks[index-1];
      const change = action === "mute" ? (value ? tr("Вимкнути звук") : tr("Увімкнути звук")) :
        (action==="gain"?tr("Гучність"):tr("Панорама"))+" · "+Math.round(100*(action==="gain"?track.vol:track.pan))+"% → "+value+"%";
      return { track:index+" · "+track.name, change };
    });
  }
  function currentPlan(y) {
    const row = hosted && localDesk.active();
    return y && !!y.original===original && y.rev===documentStore.revision && y.model===model && (local() || (y.id===row?.id && y.version===row?.version)) &&
      y.state===JSON.stringify(documentStore.project);
  }
  function editBrief(field, value) {
    if (field === "prompt") promptText = value;
    else if (Object.hasOwn(constraints, field)) constraints[field] = value;
    if (!preview) return;
    stop(); preview=null; feedback=t("Опис змінено. Підготуйте новий план.","Brief changed. Prepare a new plan.");
    refresh();
  }
  function consentText(id,task,range="",talk=null) {
    const data=task==="blueprint"?tr("лише цей запит без даних проєкту."):task==="mix"?
      tr("запит, темп, кількість секцій та для кожної доступної доріжки номер, тип, рівень, панораму й кількість подій. Без аудіо та нот."):
      task==="parts"?t("ноти незаблокованих MIDI-доріжок ("+range+"), номери й типи цих доріжок, кількість заблокованих, типи секцій, темп, тональність і ваше побажання. Без назв, імен, текстів пісень та аудіо.","the notes of unlocked MIDI tracks ("+range+"), the numbers and types of these tracks, how many are locked, section types, the tempo, the key and your wish. No names, lyrics or audio."):
      t("текст завдання, номери й типи незаблокованих доріжок, кількість подій, межі й типи секцій, темп/тональність та налаштування. Назва в лапках для перейменування лишається у браузері. Без назв доріжок, нот, аудіо та файлів.","task text, unlocked track indices/types, event counts, section spans and kinds, tempo/key and settings. A quoted name for renaming stays in the browser. No track names, notes, audio or files.");
    const m=freeDescriptor(id),name=providerName(id);
    const target=paid(id)?"OpenAI":name;
    const prefix=paid(id)?tr("Погоджуюся на платний запит до OpenAI API. Можливе списання навіть за помилки чи повернення кредиту студії. "):
      m?.external?t("Окремо погоджуюся на зовнішній запит безкоштовного рівня API "+name+" (1 кредит студії). Дані передаються зовнішньому сервісу; діють його ліміти. Платні моделі не підставляються. ","I separately consent to an external free-tier API request to "+name+" (1 Studio credit). Data goes to the external provider and its limits apply. No paid fallback. "):
      t("Окремо погоджуюся на локальний запит (1 кредит студії). ","I separately consent to a local model request (1 Studio credit). ");
    const caution=task==="actions"||task==="parts"?t(" Не вводьте особисті дані та посилання."," Do not enter private data or links."):"";
    return prefix+tr("Дозволяю передати")+" "+target+" "+data+(talk?.consent??"")+caution;
  }
  // The part of the panel under the model list.
  const body = () => producerParts.shown ? "parts" : studioMode ? "tools" : mixer() ? "plan" : "local";
  // Before the panel is drawn: what no longer fits the project goes away.
  function prepare() {
    restoreModel();
    if(producerParts.shown)return producerParts.sync();
    if(studioMode)return prepareStudio();
    if (preview && !currentPlan(preview)) {
      preview = null;isError=true;
      feedback = tr("Проєкт змінився. Підготуйте новий план.");
    }
  }
  function setOutcome(before,notDone=[]) {
    if(!before&&!notDone.length){outcome=null;return;}
    outcome={language,done:before?producerActions.changesSince(before):[],notDone,project:documentStore.project,revision:documentStore.revision};
  }
  function outcomeView() {
    if(outcome&&(outcome.project!==documentStore.project||outcome.revision!==documentStore.revision))outcome=null;
    // Rebuild translated labels from the same undo entry, keeping user names intact.
    if(outcome?.done.length && outcome.language!==language) {
      const before=editHistory.past.at(-1)?.x;
      if(before)outcome.done=producerActions.changesSince(before);
      outcome.language=language;
    }
    return outcome&&{done:outcome.done,notDone:outcome.notDone,steps:outcome.done.length?stepsView():[]};
  }
  // The model of this form or the main one: a step never chooses another service for the user.
  const mixModel=()=>[producerParts.shown?producerParts.engine:studioMode?studioEngine:model,model].find(id=>modelAvailable(id,"mix"));
  function stepsView() {
    const names={drums:t("Додати барабани","Add drums"),bass:t("Додати бас","Add bass"),chords:t("Додати акорди","Add chords"),lead:t("Додати мелодію","Add a melody"),
      mix:t("Збалансувати мікс","Balance the mix"),measure:t("Виміряти гучність","Measure loudness")};
    return nextSteps(documentStore.project,{mixed:!studioMode&&!producerParts.shown,canMix:!!mixModel()})
      // The form of a part has its own button for the next part.
      .filter(s=>!producerParts.shown||s.id!=="part"&&!producerParts.guided)
      .map(s=>s.id==="part"?s.role:s.id).map(id=>[id,names[id]]);
  }
  // Opens and fills in the usual form. The user looks at it, agrees and sends.
  function takeStep(id) {
    if(pending||busy()||!stepsView().some(([step])=>step===id))return;
    if(id==="measure") {
      showStudio();chooseStudio(id);
      $("level-scope").focus();
    } else if(id==="mix") {
      select(mixModel(),false);
      producerTalk.aimAt("all");
      promptText=t("Збалансуй гучність і панораму доріжок, щоб усе було чутно.","Balance the levels and the panning of the tracks so that everything can be heard.");
      redraw();
      $("mixPrompt").focus();
    } else {
      showParts(studioRemote()?studioEngine:model);
      producerParts.offer(id);
    }
  }
  function talkPlace(id) {
    if(pending)return;
    producerTalk.aimAt(id);
    const changed=t("Місце змінено. Підготуйте новий план.","The place changed. Prepare a new plan.");
    if(studioMode&&(studioPreview||studioReport)){clearStudio();studioFeedback=changed;}
    if(!studioMode&&preview){stop();preview=null;feedback=changed;}
    refresh();
  }
  function forgetTalk() {
    if(pending||busy())return;
    producerTalk.forget();
    const text=t("Почато нову розмову. Попередні запити більше не надсилаються.","A new conversation has started. The earlier requests are no longer sent.");
    if(producerParts.shown)producerParts.tell(text);
    else if(studioMode)studioFeedback=text;
    else {feedback=text;isError=false;}
    redraw();
    $(producerParts.shown?"partPrompt":studioMode?"studio-command":"mixPrompt")?.focus();
  }
  function skipText(reason) {
    return {
      new_notes:t("Писати нову музику: для цілого біта є «Створити трек», для однієї партії «Написати партію».","Writing new music: use “Create track” for a whole beat and “Write a part” for one part."),
      audio_edit:t("Обробка самого запису: для цього є «Обробити аудіокліп».","Processing the recording itself: use “Work with an audio clip”."),
      sound_search:t("Пошук конкретного звуку чи семплу: для цього є «Знайти звук».","Finding a particular sound or sample: use “Find a sound”."),
      lyrics:t("Тексти пісень.","Lyrics."),
      time_signature:t("Інший розмір такту: студія працює лише у 4/4.","Another time signature: the studio works in 4/4 only."),
      locked:t("Зміни, для яких потрібна замкнена доріжка.","Changes that need a locked track."),
      too_many:t("Решта змін: в одному плані до 12 дій.","The other changes: a plan has up to 12 actions."),
      unclear:t("Частина завдання незрозуміла: сформулюйте точніше.","A part of the request is unclear: word it more exactly."),
      unsupported:t("Частина завдання, якої студія не вміє.","A part of the request that the studio cannot do."),
    }[reason];
  }
  const skipTexts=skipped=>[...new Set(skipped)].map(skipText).filter(Boolean);
  const noEffect=titles=>titles.map(title=>title+" · "+t("уже так, нічого не змінилося","already so, nothing changed"));
  function planView() {
    const q = hosted && localDesk.profile().quota;
    const phase = {
      create:tr("Створюю та зберігаю окремий проєкт…"),
      apply:tr("Застосовую план…"),
      plan:tr("Готую і перевіряю план…"),
    };
    return {
      original, pending, error:isError && !pending, status:pending ? phase[requestPhase] : tr(feedback) || created,
      created:!!created && !pending,
      quota:local() ? null : {remaining:q.remaining, daily:q.daily},
      outcome:original ? null : outcomeView(),
      preview:!preview ? null : original ? {...describeOriginal(preview.plan),beat:local()?null:producerBeat.offer(model,preview.article)} : {kind:"mix", edits:describeMix(preview.plan)},
    };
  }
  function rejectPlan() {
    if (pending || !preview) return;
    stop();
    producerTalk.settle(preview.memo,"rejected");
    preview = null;
    feedback = tr("Відхилено без змін.");
    redraw();
  }
  function listen(after) {
    if (!currentPlan(preview)) return redraw();
    const x = copy(documentStore.project);
    if (after) applyMix(preview.plan,x);
    previewPart(x,editorNavigation.bar*16,Math.min(bars(x),editorNavigation.bar+4)*16);
  }
  function verify(y) {
    if (!currentPlan(y)) throw Error(tr("Проєкт змінився. Запитайте новий план."));
  }
  async function request(data) {
    if (pending || (!local() && (!data.has("consent") || !modelAvailable(model,original?"blueprint":"mix")))) return;
    promptText = data.get("prompt");
    const prompt = promptText.trim();
    if (original) for(const key of Object.keys(constraints)) constraints[key]=data.get(key);
    if ((!prompt && (!original || !Object.values(constraints).some(Boolean))) || prompt.length>400){
      feedback=tr("Введіть коротке завдання");isError=true;redraw();return;
    }
    const talk = original || local() ? null : producerTalk.view("mix",model,data);
    if (talk && !producerTalk.shown(data,talk)) {
      feedback=talkChanged();isError=true;redraw();return;
    }
    const revision = documentStore.revision, state = JSON.stringify(documentStore.project);
    preview = outcome = null;
    feedback = created = "";createdId=null;isError=false;requestPhase="plan";
    pending = true;
    redraw();
    try {
      const params=original?promptParams(prompt,!local()):null;
      if (local()) {
        preview = {model,rev:revision,state,original,plan:original?localBlueprint(prompt,params.selected):localMix(prompt)};
        return;
      }
      await localDesk.flush();
      const row = localDesk.active();
      if (!row) throw Error(tr("Спочатку збережіть проєкт"));
      const {id,version} = row;
      if(talk && model!==talk.model)throw Error(talkChanged());
      if(!modelAvailable(model,original?"blueprint":"mix"))throw Error(t("Рушій недоступний. Оберіть інший вручну.","Engine unavailable. Choose a different engine manually."));
      const y = {model,id,version,rev:revision,state,original};
      verify(y);
      if (original) y.brief=remoteBrief(prompt,params);
      const result = await localDesk.api(original?"blueprint":"mix","POST",{
        id,version,prompt:y.brief??prompt,model,...talkFields(model,original?"blueprint":"mix",talk),request:crypto.randomUUID(),
      });
      verify(y);
      if (result.model !== model) throw Error(tr("Модель не збігається"));
      preview = {...y,token:result.token,asked:Date.now(),article:typeof result.article==="string"?result.article:"",plan:original?verifyConstraints(validateBlueprint(result.plan),params.selected):validateMix(result.plan,documentStore.project)};
      if (talk) Object.assign(preview,{talk,memo:producerTalk.remember(talk,prompt,talkChanges(documentStore.project,preview.plan.edits.map(({index,action,value})=>
        ({op:"mix",track:index,field:action,value}))))});
    } catch (e) { feedback = tr(e.message);isError=true; }
    finally {
      if (!local()) await localDesk.refresh().catch(()=>{ feedback += tr(" Оновіть баланс."); });
      pending = false;
      redraw();
    }
  }
  async function approvePlan() {
    if (pending || !preview) return;
    const y = preview, source=creationStamp();
    pending = true;requestPhase=original?"create":"apply";isError=false;
    redraw();
    try {
      verify(y);
      const {id,version,token,plan} = y;
      if (!local()) {
        const result = await localDesk.api(original?"blueprint/approve":"mix/approve","POST",{id,version,token,plan,...talkField(y.talk)});
        verify(y);
        if (JSON.stringify(result.plan)!==JSON.stringify(plan)) throw Error(tr("План змінився"));
      }
      preview = null;
      if (original) {
        announceCreated(await saveGeneratedProject(fromBlueprint(plan),source));
        return;
      }
      validateMix(plan,documentStore.project);
      const revision=documentStore.revision,before=JSON.parse(y.state),same=describeMix({edits:plan.edits.filter(({index,action,value})=>
        action==="mute"?!!documentStore.project.tracks[index-1].mute===value:documentStore.project.tracks[index-1][action==="gain"?"vol":"pan"]===value/100)});
      commit("CoProducer · "+(local()?tr("локальний мікшер"):model),()=>applyMix(plan,documentStore.project));
      if(documentStore.revision!==revision)producerTalk.settle(y.memo,"applied");
      setOutcome(before,noEffect(same.map(e=>e.track+" · "+e.change)));
      feedback = "Застосовано · Ctrl+Z для скасування";
      promptText = "";
    } catch (e) { preview = null; feedback = tr(e.message);isError=true; }
    finally { pending = false; redraw(); }
  }
  
  // Studio tools are deliberately separate from model-based track creation and mixing.
  // Local actions never call a model. A configured GPT may return structured edits only.
  function cancelStudioPreview() {
    const y=studioPreview;
    studioPreview=null;
    if(y?.kind==="action") producerActions.cancel?.(y.plan);
    if(y?.kind==="pitch"||y?.kind==="mid-side") audioTools.cancel(y.plan.id);
  }
  function clearStudio() {
    cancelStudioPreview();
    studioReport=outcome=null; studioFeedback="";
  }
  function showStudio() {
    if(pending||busy()||studioMode)return;
    producerParts.hide(); clearStudio(); stop();
    studioMode=true; preview=sessionState.proposal=null;
    studioEngine="local"; studioChoice="command"; studioValues={};
    redraw();
  }
  function showParts(by=model) {
    if(pending||busy()||producerParts.shown)return;
    clearStudio(); stop();
    studioMode=false; preview=sessionState.proposal=null; feedback="";
    producerParts.show(by);
  }
  function stamp() {const project=documentStore.project;return {project,id:project.id,revision:documentStore.revision,state:JSON.stringify(project),track:editorSelection.track,bar: editorNavigation.bar,clip:editorSelection.clip,user:hosted?localDesk.profile()?.id:null};}
  function sameProject(s) {
    const project=documentStore.project;
    return s && s.project===project && s.id===project.id && s.revision===documentStore.revision && s.state===JSON.stringify(project) &&
      s.user===(hosted?localDesk.profile()?.id:null);
  }
  const sameStamp=s=>sameProject(s)&&s.track===editorSelection.track&&s.bar===editorNavigation.bar&&s.clip===editorSelection.clip;
  function validStudio(y) {
    if(!y||!sameStamp(y.stamp))return false;
    if(y.remote) {
      const row=hosted&&localDesk.active();
      if(row?.id!==y.remote.id||row.version!==y.remote.version||y.remote.model!==studioEngine)return false;
    }
    return y.kind!=="action"||producerActions.isCurrent(y.plan);
  }
  const studioStale=()=>t("Проєкт або вибір змінився. Підготуйте новий план.","The project or selection changed. Prepare a new plan.");
  function studioGroups() {
    return [
      [t("Команди","Commands"),[["command",t("Текстова команда / план","Text command / plan")]]],
      ["MIDI",[
        ["part",t("Створити оригінальну партію","Create an original part")],
        ["quantize",t("Вирівняти ритм (quantize)","Quantize timing")],
        ["transpose",t("Транспонувати ноти","Transpose notes")],
        ["velocity",t("Змінити швидкість нот","Change note velocity")],
        ["variation",t("Варіація наявних нот","Vary existing notes")],
        ["legacy",t("Розширені інструменти аранжування","More arrangement tools")]
      ]],
      [tr("Проєкт"),[
        ["tempo",tr("Темп")],["key",tr("Тональність")],["swing","Swing"],
        ["track",tr("Додати доріжку")],["clip",t("Копіювати, перемістити, розрізати кліп","Copy, move or split clip")],
        ["automation",t("Автоматизація гучності","Volume automation")]
      ]],
      [t("Звуки й аудіо","Sounds and audio"),[...producerSounds.tools(),
        ["library",tr("Бібліотека звуків")],["online",t("Пошук онлайн CC0","Search online CC0")],
        ["import",t("Імпортувати аудіо / MIDI","Import audio / MIDI")],["record",t("Запис мікрофона","Microphone recording")],
        ["pitch",t("Монофонічне аудіо → MIDI","Monophonic audio → MIDI")],...(audioTools.supports?.("mid-side")?[["mid-side",t("Стерео → Mid / Side","Stereo → Mid / Side")]]:[])
      ]],
      [t("Мікс і мастер","Mix and master"),[
        ["gain",t("Гучність доріжки / мастера","Track / master gain")],["pan",tr("Панорама")],
        ["mute",t("Вимкнути / увімкнути звук","Mute / unmute")],["solo","Solo"],["fx",t("Ефекти: EQ, compressor, limiter та інші","Effects: EQ, compressor, limiter and more")]
      ]],
      [t("Аналіз та експорт","Analysis and export"),[["measure",t("Виміряти","Measure")],
        ["analysis",t("Аналіз кліпу, доріжки, секції або міксу","Analyze clip, track, section or mix")],
        ["reference",t("Аналіз власного аудіофайлу","Analyze your audio file")],
        ["export",t("Експорт WAV, MIDI, стеми ZIP, JSON","Export WAV, MIDI, stems ZIP, JSON")]
      ]]
    ];
  }
  const selectField=(id,label,value,options)=>({id,label,value,options});
  const numberField=(id,label,value,min,max,step=1)=>({id,label,value,min,max,step,type:"number"});
  const textField=(id,label,value,type="text")=>({id,label,value,type});
  function studioSpecs() {
    const z=secAt(documentStore.project,editorNavigation.bar), end=bars(documentStore.project);
    const trackOptions=documentStore.project.tracks.map((a,i)=>[String(i+1),(i+1)+" · "+a.name+(a.lock?" · "+t("замкнено","locked"):"")]);
    const trackField=(master=false,add=false)=>selectField("track",tr("Доріжка"),add?"new":String(editorSelection.track+1),[
      ...(master?[["master","Master"]]:[]),...(add?[["new",tr("Нова доріжка")]]:[]),...trackOptions
    ]);
    const rangeFields=()=>[
      numberField("from",t("Від такту","From bar"),z.start+1,1,end),
      numberField("to",t("До такту (включно)","Through bar"),z.start+z.bars,1,end)
    ];
    const boolField=(id,label,value=true)=>selectField(id,label,String(value),[["true",t("Так","On")],["false",t("Ні","Off")]]);
    const posBar=(id,label,value)=>numberField(id,label,value,1,end);
    switch(studioChoice) {
      case "command":return {fields:[textField("command",tr("Завдання"),"","textarea")],hint:t("Локальний рушій розпізнає точні команди нижче. Доступні моделі можуть сформувати план цих самих дій. Жодна дія не застосовується без підтвердження.","The local engine reads the exact commands below. Available models can plan those same actions. Nothing is applied without approval.")};
      case "part":return {fields:[
        trackField(false,true),selectField("role",t("Партія","Part"),"lead",originalFocus.map(k=>[k,focusLabels()[k]])),...rangeFields()
      ],hint:t("Оригінальний локальний генератор створює тільки вибрану партію в тональності й темпі проєкту. Наявні ноти не переписуються; вибрана доріжка має бути розблокована, сумісна та порожня в діапазоні (до 64 тактів). Імпортовану гармонію не відтворює.","The original local generator creates only the chosen part in the project key and tempo. Existing notes are not replaced; the target must be unlocked, compatible and empty within the range (up to 64 bars). It does not reconstruct imported harmony.")};
      case "quantize":return {fields:[trackField(),selectField("grid",t("Сітка","Grid"),"1",[["0.5","1/32"],["1","1/16"],["2","1/8"],["4","1/4"]]),...rangeFields()]};
      case "transpose":return {fields:[trackField(),numberField("semitones",t("Півтони","Semitones"),0,-24,24),...rangeFields()]};
      case "velocity":return {fields:[trackField(),numberField("value",t("Швидкість, %","Velocity, %"),80,1,100),...rangeFields()]};
      case "variation":return {fields:[trackField(),selectField("kind",t("Варіант","Variation"),"humanize",[["humanize",t("Легка людська нерівність","Humanize")],["octave",t("Варіація октави","Octave variation")]]),...rangeFields()]};
      case "tempo":return {fields:[numberField("value","BPM",documentStore.project.bpm,40,240)]};
      case "key":return {fields:[selectField("key",tr("Тональність"),keys[documentStore.project.key],keys.map(k=>[k,k])),selectField("mode",t("Лад","Mode"),documentStore.project.mode,[["minor",mode({mode:"minor"})],["major",mode({mode:"major"})]])]};
      case "swing":return {fields:[numberField("value","Swing %",Math.round(documentStore.project.swing*100),0,48)]};
      case "track":return {fields:[selectField("inst",tr("Інструмент"),"synth",Object.entries(instruments)),textField("name",tr("Назва"),"")]};
      case "clip":return {fields:[trackField(),selectField("action",t("Дія","Action"),"copy",[["copy",t("Копія","Copy")],["move",t("Перемістити","Move")],["split",t("Розрізати","Split")]]),posBar("bar",t("Такт джерела","Source bar"),editorNavigation.bar+1),posBar("to",t("У такт / межа розрізу","Target / cut bar"),Math.min(end,editorNavigation.bar+2))],hint:t("Вкажіть такт, у якому є кліп, і новий такт або межу розрізу. Зайняті / захищені ділянки не змінюються.","Choose a bar containing a clip and its destination or split point. Occupied or protected regions are not overwritten.")};
      case "automation":return {fields:[trackField(),posBar("bar",t("Такт секції","Bar in section"),editorNavigation.bar+1),numberField("value",t("Гучність, %","Gain, %"),100,0,150)],hint:t("Застосовується до наявної секції, що містить обраний такт.","Applies to the existing section containing that bar.")};
      case "gain":return {fields:[trackField(true),numberField("value",t("Гучність, %","Gain, %"),80,0,100)]};
      case "pan":return {fields:[trackField(),numberField("value",t("Панорама, %","Pan, %"),0,-100,100)]};
      case "mute":case "solo":return {fields:[trackField(),boolField("value",t("Стан","State"))]};
      case "fx":return {fields:[trackField(true),selectField("effect",t("Ефект","Effect"),"comp",Object.entries(fxnames)),numberField("value",t("Значення (EQ: dB; інші: %)","Value (EQ: dB; others: %)"),20,-12,100),boolField("on",t("Увімкнено","Enabled"))],hint:t("EQ: −12…12 dB. Інші ефекти: 0…100%. Мастер підтримує наявні стокові ефекти; це не автоматичний професійний мастеринг.","EQ: −12…12 dB. Other effects: 0…100%. The master supports built-in effects; this is not automatic professional mastering.")};
      case "analysis":return {fields:[selectField("scope",t("Область","Scope"),"track",[
        ["clip",t("Вибраний кліп","Selected clip")],["track",t("Вибрана доріжка","Selected track")],["section",t("Поточна секція","Current section")],["mix",t("Увесь мікс","Entire mix")]
      ])],hint:t("Локальний звуковий аналіз. BPM, тональність, акорди й тембр — приблизні оцінки; показники динаміки вимірюються з аудіо. Нічого не змінює.","Local audio analysis. BPM, key, chords and timbre are estimates; dynamic metrics are measured from audio. Nothing is changed.")};
      case "pitch":return {fields:[],hint:t("Виберіть короткий чистий одноголосий імпортований аудіокліп. План покаже знайдені ноти; після підтвердження буде додано нову MIDI-доріжку, джерело залишиться без змін. Поліфонію та розділення вокалу/інструментів не підтримано.","Select a short clean monophonic imported audio clip. Preview shows detected notes; approval adds a new MIDI track, leaving the source unchanged. Polyphony and source separation are not supported.")};
      case "mid-side":return {fields:[],hint:t("Локальне виділення центрального та бокового сигналів вибраного стереокліпу. Після підтвердження додає дві нові доріжки, джерело не змінює. Це не ізоляція вокалу та не розділення інструментів.","Extract center and side signals from the selected stereo clip locally. Approval adds two new tracks without changing the source. This is not vocal isolation or instrument separation.")};
      case "library":return {direct:true,hint:t("Відкриває бібліотеку для пошуку, прослуховування й ручного додавання звуків.","Open the library to browse, audition and manually add sounds.")};
      case "online":return {direct:true,hint:t("Відкриває пошук ліцензованих CC0 звуків. Нічого не імпортується автоматично.","Open licensed CC0 sound search. Nothing is imported automatically.")};
      case "import":return {direct:true,hint:t("Виберіть власний або дозволений WAV, MP3, MIDI, ZIP чи проєкт. Використовуйте лише матеріал, на який маєте права.","Choose your own or authorized WAV, MP3, MIDI, ZIP or project. Use materials you have rights to.")};
      case "record":return {direct:true,hint:t("Запис використовує озброєну, вибрану аудіодоріжку або вокальну доріжку. Браузер запитає доступ до мікрофона; після зупинки збережеться дубль.","Recording uses the armed or selected audio track, or the vocal track. The browser requests microphone access; stopping saves the take.")};
      case "reference":return {direct:true,hint:t("Відкриває аналіз завантаженого користувачем аудіофайлу. Результати приблизні.","Open analysis of a user-provided audio file. Results are estimates.")};
      case "export":return {direct:true,hint:t("Відкриває справжній експорт WAV, MIDI, проєкту JSON або ZIP із наявними доріжками. Це не поділ готової пісні на стеми.","Open actual WAV, MIDI, project JSON or ZIP stems export from existing tracks. This cannot separate a finished song.")};
      case "legacy":return {direct:true,hint:t("Варіації, шари, робота з областю аранжування й інші локальні інструменти.","Variations, layers, arrangement ranges and other local tools.")};
    }
    return {fields:[]};
  }
  const dbText=value=>Number.isFinite(value)?value.toFixed(2)+" dBFS":tr("Не визначено");
  const percent=value=>Number.isFinite(value)?Math.round(value*100)+"%":tr("Не визначено");
  function studioAnalysis(report) {
    const a=report.audio,m=report.midi,items=[];
    if(a) {
      items.push([tr("Тривалість / формат"),a.duration.toFixed(2)+" s · "+a.sampleRate+" Hz · "+a.channels+" ch"],
        [tr("Пік / RMS"),dbText(a.peakDb)+" / "+dbText(a.rmsDb)],
        [tr("Кліпінг"),String(a.clippedSamples)+" "+tr("відліків")],
        [tr("Оцінка BPM"),a.tempo?"≈ "+a.tempo.bpm+" BPM · "+percent(a.tempo.confidence):tr("Не визначено")],
        [tr("Оцінка тональності"),a.key?a.key.name+" "+a.key.mode+" · "+percent(a.key.confidence):tr("Не визначено")]);
      if(a.timbre) {
        const f=a.timbre;
        const values=typeof f==="object"?Object.entries(f).filter(([,v])=>typeof v==="number").map(([k,v])=>({low:tr("Низькі"),mid:tr("Середні"),high:tr("Високі"),centroidHz:tr("Центроїд, Гц"),upperHz:tr("Верхня межа, Гц")}[k]||k)+": "+(["centroidHz","upperHz"].includes(k)?v.toFixed(0):v.toFixed(1)+"%")).join(" · "):String(f);
        items.push([tr("Оцінка тембру"),values]);
      }
      if(a.pitch)items.push([tr("Основна частота"),a.pitch.hz.toFixed(1)+" Hz · "+percent(a.pitch.confidence)]);
      if(a.chords?.length)items.push([tr("Ймовірні акорди"),a.chords.slice(0,16).map(c=>c.name+" ("+Number(c.start).toFixed(1)+"s)").join(" · ")+(a.chords.length>16?" …":"")]);
    }
    if(m)items.push([tr("MIDI: події, діапазон, перекриття"),m.count+" · "+(m.min==null?"—":pitch(m.min)+" – "+pitch(m.max))+" · "+m.overlaps],
      [tr("Унікальні висоти / середня швидкість"),m.uniquePitches+" · "+percent(m.meanVelocity)]);
    return {name:report.name || report.scope, items, warnings:(report.warnings || []).map(tr)};
  }
  // What the plan leaves out: commands without an effect and the parts that the model could not plan.
  const notDone=y=>y.kind==="action"?[...noEffect(y.plan.unchanged),...skipTexts(y.remote?.plan.skipped||[])]:[];
  function toolPlan(y) {
    if (!y) return null;
    if (y.kind === "action" || y.kind === "part")
      return { kind:"changes", changes:y.kind === "action" ? y.plan.summary : y.summary, notDone:notDone(y) };
    const plan = y.plan, warnings = (plan.warnings || []).map(tr);
    if (y.kind === "pitch") return {
      kind:"pitch", warnings,
      items: [
        [tr("Виявлено нот"), String(plan.notes.length)],
        [tr("Впевненість / озвучена частка"), percent(plan.confidence)+" · "+percent(plan.voicedFraction)],
      ],
      notes: plan.notes.map(n => pitch(n.n)+" · "+tr("такт")+" "+(n.s/16+1).toFixed(2)+" · "+tr("довжина")+" "+n.d.toFixed(2)+" "+tr("кроків")).join("\n"),
    };
    return {
      kind:"mid-side", warnings,
      items: plan.layers.map(l => [l.name, dbText(l.peakDb)+" / "+dbText(l.rmsDb)]),
    };
  }
  function prepareStudio() {
    if(studioPreview&&!validStudio(studioPreview)){cancelStudioPreview();studioFeedback=studioStale();}
    if(studioReport&&!sameStamp(studioReport.stamp)){studioReport=null;studioFeedback=studioStale();}
  }
  function toolsView() {
    const ai=info();
    const remote=studioRemote(),available=!remote||modelAvailable(studioEngine,"actions",ai),quota=hosted&&localDesk.profile().quota,spec=studioSpecs();
    const direct=spec.direct,talk=remote?producerTalk.view("actions",studioEngine):null;
    let label=studioChoice==="analysis"?tr("Аналізувати"):
      studioChoice==="record"?(rec?.state==="recording"?tr("Зупинити запис"):tr("Почати запис")):
      direct?tr("Відкрити"):t("Підготувати план · 0 кр.","Preview plan · 0 cr.");
    if(remote)label=!available?tr("Рушій недоступний"):quota.remaining?tr("Запитати ")+providerName(studioEngine)+" · "+tr("1 кр."):tr("Кредити вичерпано");
    return {
      choice:studioChoice, groups:studioGroups(), pending, label,
      status:pending ? tr("Працюю…") : tr(studioFeedback),
      plan:toolPlan(studioPreview), outcome:outcomeView(), report:studioReport ? studioAnalysis(studioReport.result) : null,
      fields:(spec.fields || []).map(f => ({...f, value:studioValues[f.id] ?? String(f.value ?? "")})),
      hint:spec.hint, disabled:pending || (remote && (!quota.remaining || !available)),
      remote:remote ? {remaining:quota.remaining, daily:quota.daily, consent:consentText(studioEngine,"actions","",talk)} : null, talk,
    };
  }
  function editTool(id, value) {
    studioValues[id] = value;
    if (!studioPreview && !studioReport) return;
    clearStudio();
    studioFeedback = tr("Параметри змінено. Підготуйте новий план.");
    refresh();
  }
  function rejectTool() {
    producerTalk.settle(studioPreview?.remote?.memo,"rejected");
    clearStudio();
    studioFeedback = tr("Відхилено без змін.");
    redraw();
  }
  function chooseStudio(value) {
    if(pending||!studioGroups().some(([,items])=>items.some(([id])=>id===value)))return;
    if(studioChoice===value)return;
    clearStudio();studioChoice=value;studioValues={};studioEngine="local";redraw();
  }
  function chooseStudioEngine(value) {
    if(pending||value!=="local"&&!modelAvailable(value,"actions"))return;
    clearStudio();studioEngine=value;redraw();
  }
  function studioArgs(data) {
    const f=studioSpecs().fields||[];
    return Object.fromEntries(f.map(x=>{
      const v=data.get(x.id);studioValues[x.id]=v;
      return [x.id,x.type==="number"?Number(v):v];
    }));
  }
  function actionFrom(v) {
    const track=v.track==="master"?"master":Number(v.track);
    if(studioChoice==="command")return v.command.trim();
    if(studioChoice==="track")return {op:"track",inst:v.inst,name:v.name.trim()};
    if(["tempo","swing","key"].includes(studioChoice))return {op:studioChoice,...v};
    if(["gain","pan","mute","solo"].includes(studioChoice))
      return {op:"mix",track,field:studioChoice,value:studioChoice==="mute"||studioChoice==="solo"?v.value==="true":v.value};
    if(studioChoice==="fx")return {op:"fx",track,effect:v.effect,value:v.value,on:v.on==="true"};
    if(studioChoice==="quantize")v.grid=Number(v.grid);
    return {op:studioChoice,...v,track};
  }
  function partTarget(plan,x=documentStore.project) {
    if(!originalFocus.includes(plan.role)||!Number.isInteger(plan.from)||!Number.isInteger(plan.to)||
       plan.from<1||plan.to<plan.from||plan.to>bars(x)||plan.to-plan.from+1>64)
      throw Error(t("Виберіть діапазон 1–64 такти в проєкті.","Choose a valid 1–64 bar range within the project."));
    const drums=["drums","percussion"].includes(plan.role);
    if(plan.track==="new") {
      if(x.tracks.length>=80)throw Error(tr("Досягнуто 80 доріжок"));
      return null;
    }
    const index=Number(plan.track)-1,target=x.tracks[index],a=(plan.from-1)*16,b=plan.to*16;
    if(!Number.isInteger(index)||!target||target.lock||target.inst==="audio"||(target.inst==="drum")!==drums)
      throw Error(t("Оберіть сумісну розблоковану MIDI-доріжку або нову.","Choose an unlocked, compatible MIDI track or a new track."));
    if([...target.notes,...target.takes].some(n=>n.s<b&&n.s+n.d>a))
      throw Error(t("У вибраному діапазоні вже є ноти. Оберіть порожній діапазон або нову доріжку.","The range already contains notes. Choose an empty range or a new track."));
    return target;
  }
  function partPreview(v,s) {
    const plan={track:v.track,role:v.role,from:v.from,to:v.to,seed:seed()},target=partTarget(plan);
    return {kind:"part",stamp:s,plan,summary:[{
      title:t("Оригінальна партія","Original part")+" · "+focusLabels()[plan.role],
      before:target?target.name+" · "+t("порожній діапазон","empty range"):tr("Нова доріжка"),
      after:plan.from+"–"+plan.to+" · "+documentStore.project.bpm+" BPM · "+ton(documentStore.project),
      detail:t("Ноти створяться лише після підтвердження, з локальних правил. Жодна наявна нота не буде замінена.","Notes are generated by local rules only after approval. No existing note will be replaced.")
    }]};
  }
  function applyPart(plan) {
    const target=partTarget(plan),role=originalFocus.indexOf(plan.role),start=(plan.from-1)*16,length=plan.to-plan.from+1;
    // The short pre-roll keeps local harmony aligned with the project's four-bar cycle.
    const leadIn=(plan.from-1)%4,total=length+leadIn;
    const x=create(documentStore.project.style,plan.seed,true,{bpm:documentStore.project.bpm,key:documentStore.project.key,mode:documentStore.project.mode,scheme:documentStore.project.scheme,harm:documentStore.project.harm,
      len:total,sections:[{id:plan.role==="atmosphere"?"h":"v",start:0,bars:total}]});
    const src=x.tracks[role],from=leadIn*16,to=total*16;
    const notes=src.notes.filter(n=>n.s>=from&&n.s<to).map(n=>({...n,s:n.s-from+start,d:Math.min(n.d,to-n.s)})).filter(n=>n.d>0);
    if(!notes.length)throw Error(t("Рушій не створив нот для цієї партії. Спробуйте інший діапазон або роль.","The engine produced no notes for that part. Try a different range or role."));
    partTarget(plan);
    if(documentStore.project.tracks.reduce((sum,lane)=>sum+lane.notes.length+lane.takes.length,0)+notes.length>250000 || (target?.notes.length||0)+notes.length>100000)
      throw Error(t("Забагато подій у проєкті.","Too many events in the project."));
    const r=documentStore.revision;
    commit(t("CoProducer · оригінальна партія","CoProducer · original part"),()=>{
      const dest=target||{...copy(src),name:t("Оригінал · ","Original · ")+focusLabels()[plan.role],notes:[],takes:[]};
      if(!target)documentStore.project.tracks.push(dest);
      dest.notes=dest.notes.concat(notes).sort((a,b)=>a.s-b.s||a.n-b.n);
      editorSelection.track=documentStore.project.tracks.indexOf(dest); editorSelection.note=null; editorSettings.masterEdit=false; editorNavigation.pane="notes"; editorNavigation.bar=plan.from-1;editorSelection.clip=0;
    });
    if(documentStore.revision!==r+1)throw Error(t("Партію не застосовано.","Part was not applied."));
  }
  function directStudio() {
    switch(studioChoice) {
      case "library":navTo("library");return;
      case "online":navTo("library");setSoundMode("online");return;
      case "import":$("files").click();return;
      case "reference":navTo("reference");return;
      case "export":exportsPanel();return;
      case "legacy":select("");return;
      case "record":record().catch(fail);return;
    }
  }
  // The model gets the word "quoted" for a name in quotes, the browser puts the name back.
  function withoutName(text) {
    const names=/назв|перейменув?|renam|\bname\b|\bcall\b/iu.test(text)?[...text.matchAll(/["«“]([^"«»“”]+)["»”]/gu)]:[];
    if(names.length>1)throw Error(t("В одному запиті може бути лише одна назва в лапках.","A request can have only one name in quotes."));
    return names.length?{prompt:text.replace(names[0][0],'"quoted"'),name:names[0][1].trim()}:{prompt:text};
  }
  function modelActions(plan,name) {
    return plan.actions.map(a=>{
      if(a.op!=="rename"||a.name!=="quoted")return a;
      if(!name)throw Error(t("Щоб перейменувати, напишіть нову назву в лапках.","To rename, write the new name in quotes."));
      return {...a,name};
    });
  }
  async function studioRequest(data) {
    if(pending)return;
    const spec=studioSpecs();
    if(spec.direct){directStudio();return;}
    const v=studioArgs(data),s=stamp(),remote=studioRemote();
    if(remote&&(!data.has("consent")||!modelAvailable(studioEngine,"actions")))return;
    if(studioChoice==="command"&&(!v.command.trim()||v.command.length>400))return notify(tr("Введіть коротке завдання"));
    const talk=remote?producerTalk.view("actions",studioEngine,data):null;
    if(talk&&!producerTalk.shown(data,talk)){studioFeedback=talkChanged();redraw();return;}
    clearStudio();pending=true;redraw();
    let pendingAudio;
    try {
      if(studioChoice==="analysis"){
        const result=await audioTools.analyze({scope:v.scope});
        if(!sameStamp(s))throw Error(studioStale());
        studioReport={result,stamp:s};
      } else if(studioChoice==="pitch"||studioChoice==="mid-side"){
        const plan=await audioTools.preview({operation:studioChoice==="pitch"?"pitch-to-midi":"mid-side"});pendingAudio=plan.id;
        if(!sameStamp(s))throw Error(studioStale());
        studioPreview={kind:studioChoice,plan,stamp:s};pendingAudio=null;
      } else if(studioChoice==="part"){
        studioPreview=partPreview(v,s);
      } else if(remote){
        await localDesk.flush();
        if(!sameStamp(s))throw Error(studioStale());
        const row=localDesk.active(),chosen=studioEngine;
        if(!row)throw Error(tr("Спочатку збережіть проєкт"));
        const {id,version}=row;
        if(chosen!==talk.model)throw Error(talkChanged());
        if(!modelAvailable(chosen,"actions"))throw Error(t("Рушій недоступний. Оберіть інший вручну.","Engine unavailable. Choose a different engine manually."));
        const {prompt,name}=withoutName(v.command.trim().replace(/\s+/g," "));
        const result=await localDesk.api("actions","POST",{id,version,prompt,model:chosen,...talkFields(chosen,"actions",talk),request:crypto.randomUUID()});
        if(!sameStamp(s)||localDesk.active()?.id!==id||localDesk.active()?.version!==version)throw Error(studioStale());
        if(result.model!==chosen||!Array.isArray(result.plan?.actions)||!Array.isArray(result.plan.skipped)||typeof result.token!=="string")throw Error(t("Неприпустимий план моделі.","Invalid model plan."));
        if(!result.plan.actions.length){
          producerTalk.remember(talk,prompt,[...new Set(result.plan.skipped)],"impossible");
          setOutcome(null,skipTexts(result.plan.skipped));return;
        }
        const plan=producerActions.preview(modelActions(result.plan,name)),memo=producerTalk.remember(talk,prompt,talkChanges(documentStore.project,result.plan.actions));
        studioPreview={kind:"action",stamp:s,plan,remote:{id,version,model:chosen,token:result.token,plan:result.plan,talk,memo}};
      }else studioPreview={kind:"action",stamp:s,plan:producerActions.preview(actionFrom(v))};
    }catch(e){if(pendingAudio)audioTools.cancel(pendingAudio);studioFeedback=tr(e.message);}
    finally{
      if(remote)await localDesk.refresh().catch(()=>{studioFeedback+=" "+tr(" Оновіть баланс.");});
      pending=false;redraw();
    }
  }
  async function studioApply() {
    const y=studioPreview;
    if(pending||!y)return;
    pending=true;redraw();
    try{
      if(!validStudio(y))throw Error(studioStale());
      if(rec?.state==="recording")throw Error(t("Завершіть запис перед застосуванням.","Finish recording before applying edits."));
      if(y.remote) {
        const {id,version,token,plan,talk}=y.remote;
        const result=await localDesk.api("actions/approve","POST",{id,version,token,plan,...talkField(talk)});
        if(!validStudio(y)||JSON.stringify(result.plan)!==JSON.stringify(plan))throw Error(studioStale());
      }
      const before=JSON.parse(y.stamp.state),left=notDone(y);
      studioPreview=null;
      if(y.kind==="action")producerActions.apply(y.plan);
      else if(y.kind==="pitch"||y.kind==="mid-side")await audioTools.apply(y.plan.id);
      else if(y.kind==="part")applyPart(y.plan);
      // The next wish of a conversation is another one.
      if(y.remote){producerTalk.settle(y.remote.memo,"applied");studioValues={};}
      setOutcome(before,left);
      studioFeedback="Застосовано · Ctrl+Z для скасування";
    }catch(e){
      if(y.kind==="action")producerActions.cancel?.(y.plan);
      if(y.kind==="pitch"||y.kind==="mid-side")audioTools.cancel(y.plan.id);
      studioPreview=null;studioFeedback=tr(e.message);
    }finally{pending=false;redraw();}
  }

  return {
    mixer, local, body, prepare, engineSummary, engineView, engineMessage:freeStatusText,
    select, selectModel, setTask, showStudio, chooseStudio, chooseStudioEngine,
    showParts, stamp, sameProject, modelAvailable, rememberModel, providerName, talkService, consentText, talkField, talkFields, talkChanged, focusLabels,
    talkPlace, forgetTalk, takeStep,
    setOutcome, outcomeView, clearOutcome:()=>{outcome=null;}, modelName:id=>modelNote(id,info())?.name||id,
    toolsView, editTool, studioRequest, studioApply, rejectTool,
    producerForm, editBrief, request,
    planView, listen, approvePlan, rejectPlan, openCreated, setOutcome, takePlan, announce, describeOriginal,
  };
})();

export { coProducer };
