import { localDesk } from './account.js';
import { labels, language, tr } from './i18n.js';
import { bpms, create, mode, sectionLabel, seed, styleNames } from './music.js';
import { aiTasks, fallbackGenre, freeEngines, gptModels, keys, mixModels, originalFocus, originalGenres, parseKey, patterns, pitch,
  planPlace, planSections, planVelocity, qwenModels, secAt, talkConsent, validateBlueprint } from './offline-core.ts';
import { documentStore, hosted } from './state.js';

// What the producer knows about models and services: which can be used now, what they cost and what leaves the
// computer. Also the plan of a new song, from words by the rules of the studio or from a checked answer of a model.
// The chat itself is in producer-chat.js.
const coProducer = (() => {
  // An empty model means the rules of the studio, without the network.
  let model = "", restored=false, notice="";
  const t = (uk,en) => language==="en" ? en : uk;
  const paid = id => gptModels.includes(id??model);
  const focusLabels = () => labels({drums:"Барабани",bass:"Бас",chords:"Акорди",lead:"Мелодія",atmosphere:"Атмосфера",percussion:"Перкусія"});
  const energyLabels = () => labels({low:"Низька",medium:"Середня",high:"Висока"});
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
      return !!m&&(task==="any"?m.tasks.some(k=>["assistant","mix","blueprint"].includes(k)):m.tasks.includes(task));
    }
    // Only free models write a whole beat.
    if(ai.provider==="openai")return gptModels.includes(id)&&task!=="beat";
    if(ai.provider==="ollama")return qwenModels.includes(id)&&(!["parts","assistant","beat"].includes(task)||!!groupOf(id)?.models.find(m=>m.id===id).tasks.includes(task));
    return ai.provider==="compatible"&&mixModels.includes(id)&&(task==="mix"||task==="any");
  }
  function providerName(id) {
    return paid(id)?"OpenAI / GPT":groupOf(id)?.label||t("локальний сумісний сервіс","local compatible service");
  }
  const serviceName=id=>freeGroups.find(g=>g.id===id)?.label??(id==="openai"?"OpenAI / GPT":t("локальний сумісний сервіс","local compatible service"));
  const serviceOf=id=>groupOf(id)?.id??(paid(id)?"openai":info().provider);
  function consentFor(id,task) {
    return aiTasks[task].consent[paid(id)?"paid":groupOf(id)?.external?"external":"local"];
  }
  // How long the limit of a minute may hold back a long request, see `pause` in mix-plan.mjs.
  const pauseOf=id=>(freeEngines.find(e=>e.models.some(m=>m.id===id))?.pause??0)*1000;
  // A conversation has a consent value of its own, and the approval names it once more.
  const talkField=context=>context?{context}:{};
  const talkFields=(id,task,context)=>({consent:context?talkConsent(consentFor(id,task)):consentFor(id,task),...talkField(context)});
  // Setup advice is for the owner of the server. The offline page has no other users.
  const forOwner = () => !hosted || localDesk.profile().owner===true;
  function modelNote(id,ai) {
    const model=groupOf(id)?.models.find(m=>m.id===id);
    if(!model)return null;
    const locked=freeDescriptor(id,ai)?.allowed===false;
    return {id,name:model.name,about:model.about[language]??model.about.uk,locked,
      state:locked?t("вищий рівень доступу","higher access level"):""};
  }
  function modelOptions(ai=info()) {
    const option = (id, label) => {
      const note = modelNote(id,ai), locked = !!note?.locked, level = groupOf(id)?.models.find(m=>m.id===id)?.level;
      return { id, label:locked ? "🔒 "+label+" · "+note.state : label+(level==="pro" ? " · pro" : ""), enabled: modelAvailable(id,"any",ai), locked };
    };
    const gpt = gptModels.filter(id => modelAvailable(id,"any",ai) || id === model);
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
  // The menu of models under the prompt.
  function engineView() {
    const ai=info(), quota=hosted?localDesk.profile().quota:null;
    return {
      current:model, hosted, groups:modelOptions(ai), about:model?modelNote(model,ai)?.about||"":t("Працює на цьому комп’ютері, нічого не надсилає і не коштує кредитів. Розуміє прості слова.","Works on this computer, sends nothing and costs no credits. It understands plain words."),
      unavailable:!!model&&!modelAvailable(model,"any",ai), reason:ai.reason?freeStatusText(ai.reason):"", notice,
      quota:quota&&{remaining:quota.remaining,daily:quota.daily},
      shared:Number.isInteger(ai.sharedRemaining)&&Number.isInteger(ai.sharedLimit)?{remaining:ai.sharedRemaining,limit:ai.sharedLimit}:null,
    };
  }
  // Returns true when this choice is used from now on. "rules" and "" are the rules of the studio.
  function selectModel(value) {
    if(value&&value!=="rules"&&!modelAvailable(value,"any"))return false;
    model=value==="rules"?"":value;notice="";
    // Not remember(): it keeps nothing about hosted projects. This is the id of a public model, like us.language.
    try{localStorage.setItem("us.model",model||"rules");}catch{}
    return true;
  }
  // The last choice of this browser, once, and only when the server says it can be used now.
  function restoreModel() {
    if (restored || !hosted || !info().provider) return;
    restored = true;
    let saved = null;
    try { saved = localStorage.getItem("us.model"); } catch {}
    if (saved==="rules" || model) return;
    // Nothing was chosen yet: the first free model that can talk. It still sends nothing before the consent.
    if (!saved) {
      model = freeEngines.flatMap(e=>e.models).find(m=>modelAvailable(m.id,"assistant"))?.id ?? "";
      return;
    }
    if (modelAvailable(saved,"any")) model = saved;
    else {
      const name = groupOf(saved)?.models.find(m=>m.id===saved)?.name || [...gptModels,...mixModels].find(id=>id===saved);
      if (name) notice = t("Модель «"+name+"», яку ви обирали минулого разу, зараз недоступна. Вибрано «Швидко, без ШІ». Оберіть іншу модель у списку.",
        "The model “"+name+"” you chose last time is not available now. “Quick, without AI” is chosen. Choose another model from the list.");
    }
  }
  // The rules must understand every setting. A model reads the text itself, so for it a setting from the text
  // matters only when it is certain, and the genre is never guessed from parts of other words.
  function promptParams(q,remote=false) {
    const genreIndex = patterns.findIndex(re=>re.test(q));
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
    if (explicit.tempo && (+explicit.tempo<60 || +explicit.tempo>180) || explicit.bars && !["16","24","32","48","64"].includes(explicit.bars))
      throw Error(t("Оберіть 60–180 BPM і 16, 24, 32, 48 або 64 такти.","Use 60–180 BPM and 16, 24, 32, 48 or 64 bars."));
    return explicit;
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
  // The plan of a new song from words. The rules read broad musical words only.
  function localBlueprint(input) {
    const cfg = promptParams(input);
    // They know no artists, so a style without a genre needs a model.
    if (!cfg.genre && /(?:^|\s)(?:у|в) стил|(?:^|\s)як (?:у|в) |style of|sounds? like|type beat/i.test(input))
      throw Error(t("Без ШІ студія не знає виконавців. Назвіть жанр або оберіть у списку модель ШІ: вона зрозуміє.","Without AI the studio does not know artists. Name a genre or choose an AI model in the list: it will understand."));
    const genre = cfg.genre || fallbackGenre(input), index = originalGenres.indexOf(genre);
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
  // For a model: the default length asks for a full arrangement. Settings in the words are checked in the answer.
  function remoteBrief(prompt) {
    const settings=promptParams(prompt,true), text=settings.bars||/такт|\bbars?\b/iu.test(prompt)?prompt:prompt+" 64 bars";
    return {text:text.length>400?prompt:text,settings};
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
  // The exact words that the user accepts before the first request to a service in a project. "chat" is every message,
  // "parts" are notes, "history" is a conversation with another service. The text for a beat is in producer-beat.js.
  function consentText(id,kind,range="",from="") {
    const name=paid(id)?"OpenAI":providerName(id);
    if(kind==="history")return t("У цьому чаті є побажання, на які відповідав інший сервіс ("+from+"). Можна передати до "+name+" останні з них (до чотирьох) і що після них змінилося, щоб модель розуміла слова «ще трохи» чи «так само». Без цього вона побачить лише нові.",
      "This chat has requests that another service answered ("+from+"). The last of them (up to four) and what changed after them can be sent to "+name+", so that the model understands words like “a bit more” or “the same”. Without it the model sees only the new ones.");
    const cost=paid(id)?t("Це платний API OpenAI: за кожен запит може бути списання з рахунку власника студії, навіть якщо відповідь не вдалася і кредит студії повернено.","This is the paid OpenAI API: every request can be charged to the owner of the studio, even when the answer fails and the Studio credit is returned."):
      groupOf(id)?.external?t("Це зовнішній сервіс безкоштовного рівня: дані передаються йому, діють його ліміти. Платні моделі не підставляються.","This is an external free-tier service: the data goes to it and its limits apply. No paid model is used instead."):
        t("Модель працює на комп’ютері студії.","The model runs on the studio computer.");
    const data=kind==="parts"?t("ноти незаблокованих MIDI-доріжок ("+range+"), номери й ролі цих доріжок, кількість заблокованих, типи секцій, темп, тональність і ваше побажання. Без назв, імен, текстів пісень та аудіо.",
        "the notes of unlocked MIDI tracks ("+range+"), the numbers and roles of these tracks, how many are locked, section types, the tempo, the key and your wish. No names, lyrics or audio."):
      t("ваше повідомлення; до чотирьох попередніх побажань цього чату до цього ж сервісу і що після них змінилося; вибране місце (доріжка, такти); числа пісні: темп, тональність, свінг, секції та їхні такти, а для кожної незаблокованої доріжки номер, роль, тип інструмента, такти, де вона грає, гучність, панорама й ефекти"+(modelAvailable(id,"assistant")?"":", кількість подій")+". Для нового біта передається лише його опис. Без нот, аудіо, файлів, назв проєкту, секцій і доріжок та без текстів пісень. Назва в лапках для перейменування лишається у браузері.",
        "your message; up to four earlier requests of this chat to the same service and what changed after them; the chosen place (track, bars); numbers of the song: tempo, key, swing, sections and their bars, and for every unlocked track its number, role, instrument type, the bars where it plays, level, panning and effects"+(modelAvailable(id,"assistant")?"":", the number of events")+". For a new beat only its description is sent. No notes, audio, files, names of the project, sections and tracks, and no lyrics. A name in quotes for renaming stays in the browser.");
    return t("Дозволяю передати "+name+": ","I allow sending "+name+": ")+data+" "+cost+" "+t("Кожна відповідь коштує 1 кредит студії. Не пишіть особистих даних і посилань.","Every answer costs 1 Studio credit. Do not write private data or links.");
  }
  function skipText(reason) {
    return {
      new_notes:t("Нові ноти: попросіть окремо «додай бас» або «створи біт».","New notes: ask separately, “add a bass” or “create a beat”."),
      audio_edit:t("Обробка самого запису: напишіть «оброби аудіокліп».","Processing the recording itself: write “work with an audio clip”."),
      sound_search:t("Пошук конкретного звуку: напишіть «знайди звук» і опишіть його.","Finding a particular sound: write “find a sound” and describe it."),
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
  function stamp() {const project=documentStore.project;return {project,id:project.id,revision:documentStore.revision,state:JSON.stringify(project),user:hosted?localDesk.profile()?.id:null};}
  // `quick` is for drawing a card. Before a change the whole project is compared.
  function sameProject(s,quick=false) {
    const project=documentStore.project;
    return s && s.project===project && s.id===project.id && s.revision===documentStore.revision && (quick||s.state===JSON.stringify(project)) &&
      s.user===(hosted?localDesk.profile()?.id:null);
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
  return {
    get model() {return model;}, prepare:restoreModel, engineSummary, engineView, engineMessage:freeStatusText, selectModel,
    pauseOf,
    stamp, sameProject, modelAvailable, providerName, serviceOf, serviceName, paid, external:id=>!!groupOf(id)?.external, consentText, consentFor, talkField, talkFields, focusLabels,
    modelName:id=>modelNote(id,info())?.name||id, localBlueprint, remoteBrief, verifyConstraints, describeOriginal, fromBlueprint,
    skipTexts, noEffect, studioAnalysis, withoutName, modelActions,
  };
})();

export { coProducer };
