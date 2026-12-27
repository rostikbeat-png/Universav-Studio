"use strict";
const coProducer = (() => {
  // Start with a new composition, never with an edit to the current session.
  let model = "", promptText = "", pending = false, preview, feedback = "", original = true, created = "", createdId=null, isError=false, requestPhase="plan";
  const constraints = {genre:"",tempo:"",key:"",bars:""};
  let studioMode=false, studioChoice="command", studioEngine="local", studioValues={}, studioPreview=null, studioReport=null, studioFeedback="";
  const t = (uk,en) => language==="en" ? en : uk;
  const mixer = () => studioMode || original || !!model;
  const studioRemote = () => studioMode && studioChoice==="command" && studioEngine!=="local";
  const local = () => studioMode ? !studioRemote() : !model || model === "rules";
  const paid = id => gptModels.includes(id??model);
  const supportsBlueprint = id => modelAvailable(id,"blueprint");
  const redraw = () => { if ($("aside")) drawProducer(); };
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
    return validateMix({edits},p);
  }
  const info = () => hosted ? localDesk.profile().ai :
    {models:[],reason:tr("Для ШІ запустіть локальний сервер і ввійдіть через Google.")};
  const sharedBudget=ai=>Number.isInteger(ai?.sharedRemaining)&&Number.isInteger(ai?.sharedLimit)?'<small class="providerState">'+(ai.provider==="free"?t("Спільний ліміт безкоштовних запитів: ","Shared free request allowance: "):t("Спільний ліміт GPT: ","Shared GPT allowance: "))+ai.sharedRemaining+" / "+ai.sharedLimit+'</small>':"";
  // Names of supported engines are public; actual availability and capabilities
  // come from the server. A known model ID alone never enables dispatch.
  const externalFreeConsent="external-free-v1";
  const freeGroups=[
    {id:"ollama",label:"Ollama / Qwen",ids:qwenModels,external:false},
    {id:"openrouter",label:"OpenRouter",ids:["openrouter/free","openrouter/z-ai/glm-5.3:free","openrouter/nvidia/nemotron-3.5-super-vl:free"],external:true},
    {id:"groq",label:"Groq",ids:["groq/openai/gpt-oss-20b","groq/openai/gpt-oss-120b"],external:true},
    {id:"gemini",label:"Gemini",ids:["gemini/gemini-3.5-flash-lite"],external:true},
  ];
  const groupOf=id=>freeGroups.find(g=>g.ids.includes(id));
  function freeDescriptor(id,ai=info()) {
    const group=groupOf(id),m=ai.provider==="free"&&Array.isArray(ai.modelInfo)&&ai.modelInfo.find(x=>x?.id===id);
    return group&&m&&m.provider===group.id&&m.free===true&&m.external===group.external&&
      m.consent===(group.external?externalFreeConsent:true)&&Array.isArray(m.tasks)?m:null;
  }
  function modelAvailable(id,task="mix",ai=info()) {
    if(!Array.isArray(ai.models)||!ai.models.includes(id))return false;
    if(ai.provider==="free"){
      const m=freeDescriptor(id,ai);
      return !!m&&(task==="any"?m.tasks.some(k=>k==="mix"||k==="blueprint"):m.tasks.includes(task));
    }
    if(ai.provider==="openai")return gptModels.includes(id);
    if(ai.provider==="ollama")return qwenModels.includes(id);
    return ai.provider==="compatible"&&mixModels.includes(id)&&(task==="mix"||task==="any");
  }
  function providerName(id) {
    return paid(id)?"OpenAI / GPT":groupOf(id)?.label||t("локальний сумісний сервіс","local compatible service");
  }
  function consentFor(id) {
    if(paid(id))return paidConsent;
    return groupOf(id)?.external?externalFreeConsent:true;
  }
  const providerOption=(id,label,current,enabled)=>'<option value="'+esc(id)+'" '+(current===id?"selected":"")+' '+(enabled?"":"disabled")+'>'+esc(label+(enabled?"":" · "+t("недоступно","unavailable")))+'</option>';
  function modelOptions(ai,task,current) {
    const group=(label,items)=>items.length?'<optgroup label="'+esc(label)+'">'+items.join("")+'</optgroup>':"";
    const gpt=gptModels.filter(id=>modelAvailable(id,task,ai)||id===current)
      .map(id=>providerOption(id,id,current,modelAvailable(id,task,ai)));
    return group(tr("OpenAI · платний API · 1 кр."),gpt)+freeGroups.map(g=>{
      const label=g.label+" · "+(g.external?(g.id==="openrouter"?t("безкоштовний API · 1 кр.","free-tier API · 1 cr."):t("умовно безкоштовний API · 1 кр.","conditional free-tier API · 1 cr.")):t("локально · 1 кр.","local · 1 cr."));
      return group(label,g.ids.map(id=>providerOption(id,freeDescriptor(id,ai)?.label||
        (g.id==="ollama"?id:g.id==="openrouter"?(id==="openrouter/free"?t("Безкоштовний маршрутизатор","Free router"):id.slice(11)):g.id==="groq"?id.slice(5):id.slice(7)),current,modelAvailable(id,task,ai))));
    }).join("")+group("OpenCode · "+t("сумісний локальний сервіс","compatible local service"),
      mixModels.map(id=>providerOption(id,id.slice(9),current,modelAvailable(id,task,ai))));
  }
  function freeStatusText(message) {
    const ua={
      "Ollama not reachable or no approved local Qwen models installed.":"Ollama недоступна або дозволені локальні моделі Qwen не встановлено.",
      "API key not configured.":"API-ключ не налаштовано.",
      "Free Groq account confirmation required.":"Потрібне підтвердження безкоштовного облікового запису Groq.",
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
    return language==="uk"?(Object.hasOwn(ua,message)?ua[message]:message):tr(message);
  }
  function engineStatus(ai=info(),expanded=false) {
    const entries=freeGroups.map(g=>{
      const status=ai.provider==="free"&&Array.isArray(ai.engines)?ai.engines.find(e=>e?.id===g.id):null;
      const available=g.ids.some(id=>modelAvailable(id,"any",ai));
      const reason=status?.reason?freeStatusText(status.reason):available?
        (g.external?t("Налаштовано; доступність перевіряється під час запиту.","Configured; availability is checked on request."):t("Встановлена локальна модель доступна.","An installed local model is available.")):
        g.id==="ollama"&&ai.provider==="ollama"&&ai.reason?tr(ai.reason):
        t("Не налаштовано або недоступно для цього сеансу.","Not configured or unavailable for this session.");
      const limit=Number.isInteger(status?.remaining)&&Number.isInteger(status?.limit)?
        " · "+t("ліміт ","allowance ")+status.remaining+" / "+status.limit:"";
      const notices=[...new Set((status?.models||[]).map(m=>m.notice).filter(Boolean))].map(freeStatusText);
      return '<small class="providerState '+(available?"ready":"")+'" data-engine="'+g.id+'"><span></span><b>'+esc(g.label)+'</b> · '+esc(reason+limit+(notices.length?" · "+notices.join(" · "):""))+'</small>';
    });
    const compatible=ai.provider==="compatible"&&mixModels.some(id=>modelAvailable(id,"mix",ai));
    entries.push('<small class="providerState '+(compatible?"ready":"")+'" data-engine="opencode"><span></span><b>OpenCode</b> · '+esc(compatible?
        t("Доступний виділений локальний сумісний сервіс, лише мікс.","Dedicated compatible local service available, mix only."):
        t("Окремий безкоштовний зовнішній API не підключено; доступ через OpenCode CLI не надає API для студії.","No separate free external API is connected; OpenCode CLI access does not provide a Studio API."))+'</small>');
    return '<details class="engineStatus" '+(expanded?"open":"")+'><summary>'+t("Стан безкоштовних рушіїв","Free engine status")+'</summary><div class="v" style="gap:6px;padding-top:7px">'+entries.join("")+
      '<small>'+t("Зовнішні безкоштовні API потребують окремих ключів і власних лімітів. Groq та Gemini доступні після підтвердження безкоштовного небілінгового плану. Запустіть Configure-Free-Engines.cmd на своєму ПК, введіть ключі у захищеному локальному вікні, потім перезапустіть студію через free launcher. Ollama не потребує ключа. Не вводьте ключі в чаті чи браузері. Платні моделі не підставляються.","External free APIs require separate keys and provider limits. Groq and Gemini require confirmation of an unbilled free plan. Run Configure-Free-Engines.cmd on your PC, enter keys in the protected local window, then restart Studio using the free launcher. Ollama needs no key. Never enter keys in chat or the browser. No paid fallback.")+'</small></div></details>';
  }
  function selector() {
    const ai = info();
    const isActive = name => name==="tools" ? studioMode : !studioMode && (name==="create" ? original : !original);
    const active = name => isActive(name) ? "active" : "";
    const gptReady = gptModels.some(m=>modelAvailable(m,"any",ai));
    const tabs = '<div class="creationTabs" style="grid-template-columns:repeat(3,minmax(0,1fr))" role="group" aria-label="'+t("Режим CoProducer","CoProducer mode")+'">'+
      '<button type="button" class="'+active("create")+'" aria-pressed="'+isActive("create")+'" '+(pending?"disabled":"")+' onclick="coProducer.setTask(true)">'+icon("spark",16)+t("Створити трек","Create track")+'</button>'+
      '<button type="button" class="'+active("mix")+'" aria-pressed="'+isActive("mix")+'" '+(pending?"disabled":"")+' onclick="coProducer.setTask(false)">'+icon("sliders-vertical",16)+t("Редагувати мікс","Edit mix")+'</button>'+
      '<button type="button" class="'+active("tools")+'" aria-pressed="'+isActive("tools")+'" '+(pending?"disabled":"")+' onclick="coProducer.showStudio()">'+icon("settings",16)+t("Інструменти","Studio tools")+'</button></div>';
    if(studioMode)return tabs;
    return tabs+'<section class="mixSelect v"><label for="mixModel">'+tr("Рушій / модель")+'</label>'+
      '<select id="mixModel" onchange="coProducer.selectModel(this.value)" '+(pending?"disabled":"")+'>'+
        '<option value="" '+(!model?"selected":"")+'>'+tr("Продюсер · правила · 0 кр.")+'</option>'+
        '<option value="rules" '+(model==="rules"?"selected":"")+'>'+tr("Мікшер · правила · 0 кр.")+'</option>'+
        modelOptions(ai,"any",model)+'</select>'+
      '<details class="engineInfo"><summary>'+t('Стан підключення','Connection status')+'</summary><small class="providerState '+(gptReady?"ready":"")+'"><span></span>'+(
        gptReady?t("GPT API доступний · платні запити лише за згодою","GPT API available · paid requests require consent"):
        ai.provider==="openai"?esc(tr(ai.reason)||t("GPT API наразі недоступний","GPT API currently unavailable")):
        t("Платний GPT API не активний · локальні правила доступні","Paid GPT API inactive · local rules available"))+'</small>'+
      sharedBudget(ai)+
      (ai.reason?'<small>'+esc(freeStatusText(ai.reason))+'</small>':"")+
      engineStatus(ai)+
      (hosted?'<button type="button" '+(pending?"disabled":"")+' onclick="localDesk.refresh().catch(fail)">'+t("Оновити стан рушіїв","Refresh engine status")+'</button>':"")+
      (supportsBlueprint(model)?'<label for="mixTask">'+tr("Завдання")+'</label><select id="mixTask" '+(pending?"disabled":"")+' onchange="coProducer.setTask(this.value===\'original\')"><option value="mix">'+tr("Мікшер")+'</option><option value="original" '+(original?"selected":"")+'>'+tr("Новий оригінальний трек")+'</option></select>':"")+
      '</details></section>';
  }
  function select(value,blueprint=false) {
    if (pending || (value && value!=="rules" && !modelAvailable(value,"any"))) return;
    stop();
    clearStudio(); studioMode=false;
    model = value;
    original = !!blueprint && (local() || supportsBlueprint(value));
    promptText = "";
    proposal = preview = null;
    feedback = created = "";createdId=null;isError=false;
    redraw();
  }
  function selectModel(value) {
    select(value,value!=="rules" && original && (!value || supportsBlueprint(value)));
  }
  function setTask(creation) {
    if (pending || !studioMode && creation===original && mixer()) return;
    if (creation) select(supportsBlueprint(model)?model:"",true);
    else select(modelAvailable(model,"mix")?model:"rules",false);
  }
  function option(value,label,current) {
    return '<option value="'+esc(value)+'" '+(current===value?"selected":"")+'>'+esc(label)+'</option>';
  }
  function creationFields() {
    const auto = t("Авто","Auto");
    return '<details class="creationOptions" '+(Object.values(constraints).some(Boolean)?'open':'')+'><summary>'+t('Параметри треку (необов’язково)','Track settings (optional)')+'</summary><div class="creationFields">'+[
      ["genre",t("Жанр","Genre"),originalGenres.map((g,i)=>[g,styleNames[i]])],
      ["tempo","BPM",[]],
      ["key",t("Тональність","Key"),keys.flatMap(k=>["minor","major"].map(m=>[k+" "+m,k+" "+mode({mode:m})]))],
      ["bars",t("Довжина","Length"),[16,24,32,48,64].map(n=>[String(n),n+" "+tr("тактів")])]
    ].map(([k,label,options])=>'<label for="create-'+k+'">'+label+(k==="tempo"?
      '<input id="create-tempo" type="number" min="60" max="180" step="1" value="'+esc(constraints.tempo)+'" placeholder="'+auto+'">':
      '<select id="create-'+k+'">'+option("",auto,constraints[k])+options.map(([v,l])=>option(v,l,constraints[k])).join("")+'</select>')+'</label>').join("")+'</div></details>';
  }
  function promptParams(q) {
    const genreIndex = constraints.genre && patterns[originalGenres.indexOf(constraints.genre)]?.test(q) ? originalGenres.indexOf(constraints.genre) : patterns.findIndex((re,i)=>re.test(q)||(i===7&&/кінематограф/i.test(q)));
    const tempo = q.match(/(?:\b(\d{2,3})\s*(?:bpm|уд)|bpm\s*(\d{2,3}))/i);
    const length = q.match(/(\d{1,3})\s*(?:такт|bars|takte)/i);
    const key = parseKey(q);
    const explicit = {
      genre:genreIndex<0 ? "" : originalGenres[genreIndex],
      tempo:tempo ? String(+(tempo[1]||tempo[2])) : "",
      key:key.mode ? keys[key.key]+" "+key.mode : "",
      bars:length ? String(+length[1]) : "",
    };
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
    // The local parser reads broad musical vocabulary only, not artist names,
    // note sequences, or external material. It is not a language model.
    if (/recreat|reconstruct|reproduc|remake|copy|imitat|replicat|sound like|style of|cover of|відтвор|повтори|скопію|іміту|у стилі|в стилі|воссозда|повторить|скопиру/i.test(input) ||
        /\b(?:[a-g][#♯♭b]?\d?[\s,;-]+){2}[a-g][#♯♭b]?\d?\b/u.test(input))
      throw Error(t("Опишіть нову композицію загальними музичними словами, без копіювання творів та послідовностей нот.","Describe a new piece using broad musical terms, without copying works or sequences of notes."));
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
  // This is the actual arrangement consumed by the existing composer after approval.
  // Keep the preview and realization in agreement; all lengths are musical 4-bar blocks.
  function arrangement(b) {
    const drop=["dark trap","drill","phonk","rage","house","dnb","hard techno"].includes(b.genre)?"d":"h";
    const spans={
      16:[["i",4],["v",4],[drop,4],["f",4]],
      24:[["i",4],["v",8],[drop,4],["b",4],["f",4]],
      32:[["i",4],["v",8],[drop,8],["b",4],[drop,4],["f",4]],
      48:[["i",4],["v",12],[drop,8],["b",8],["v",4],[drop,8],["f",4]],
      64:[["i",8],["v",16],[drop,8],["b",8],["v",8],[drop,8],["f",8]]
    }[b.bars];
    let start=0;
    return spans.map(([id,bars])=>{const z={id,start,bars};start+=bars;return z;});
  }
  const partFor = (b,z) => z.id==="i"?b.intro:z.id==="f"?b.outro:b.main;
  function describeOriginal(b) {
    const energy=energyLabels(), focus=focusLabels(), secs=arrangement(b);
    const seconds=Math.round(b.bars*240/b.tempo), levels={low:28,medium:57,high:91};
    const roleList=originalFocus.map(k=>'<span>'+esc(focus[k])+'</span>').join("");
    return '<div class="creationSummary"><strong>'+esc(styleNames[originalGenres.indexOf(b.genre)])+'</strong><span>'+b.tempo+' BPM · '+b.key+' '+mode(b)+' · '+b.bars+' '+tr("тактів")+' · '+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,"0")+'</span></div>'+
      '<div class="energyPreview" role="img" aria-label="'+t("Енергія секцій","Section energy")+'">'+secs.map(z=>'<span style="--units:'+z.bars+';--energy:'+levels[partFor(b,z).energy]+'%" title="'+esc(sectionLabel(z)+": "+energy[partFor(b,z).energy])+'"></span>').join("")+'</div>'+
      '<ol class="sectionPlan">'+secs.map(z=>{const q=partFor(b,z);return '<li><span class="sectionBars">'+(z.start+1)+'–'+(z.start+z.bars)+'</span><div><b>'+esc(sectionLabel(z))+'</b><small>'+energy[q.energy]+' · '+focus[q.focus]+'</small></div></li>';}).join("")+'</ol>'+
      '<div class="creationRoles">'+roleList+'</div><small>'+t("Музичний рушій створить шість окремих редагованих партій із вбудованими інструментами. Вокальна доріжка порожня. Енергія та акцент впливають на динаміку. Поточний проєкт не зміниться.","The music engine will create six separate editable parts using built-in instruments. The vocal track is empty. Energy and focus affect dynamics. Your current project stays unchanged.")+'</small>';
  }
  function fromBlueprint(b) {
    validateBlueprint(b);
    const x = create(originalGenres.indexOf(b.genre),seed(),true,{
      bpm:b.tempo,key:keys.indexOf(b.key),mode:b.mode,len:b.bars,scheme:1,sections:arrangement(b),
    });
    x.tracks.slice(0,6).forEach((track,i)=>{
      for (const n of track.notes) {
        const part = partFor(b,secAt(x,Math.floor(n.s/16)));
        const energy = {low:0.65,medium:0.85,high:1}[part.energy];
        n.v = Math.max(.015,Math.min(1,n.v*energy*(part.focus===originalFocus[i]?1.12:0.9)));
      }
    });
    x.log.push(t("Створено за попереднім планом CoProducer","Created from approved CoProducer plan"));
    return x;
  }
  function openCreated(){
    if(!createdId)return;
    if(hosted)localDesk.open(createdId).catch(fail);
    else openProject(projects.findIndex(o=>o.id===createdId));
  }
  function describeMix(plan) {
    return plan.edits.map(({index,action,value})=>{
      const track = p.tracks[index-1];
      const change = action === "mute" ? (value ? tr("Вимкнути звук") : tr("Увімкнути звук")) :
        (action==="gain"?tr("Гучність"):tr("Панорама"))+" · "+Math.round(100*(action==="gain"?track.vol:track.pan))+"% → "+value+"%";
      return '<li><b>'+index+' · '+esc(track.name)+'</b><br>'+change+'</li>';
    }).join("");
  }
  function currentPlan(y) {
    const row = hosted && localDesk.active();
    return y && !!y.original===original && y.rev===rev && y.model===model && (local() || (y.id===row?.id && y.version===row?.version)) &&
      y.state===JSON.stringify(p);
  }
  function invalidateInput() {
    if ($("mixConsent")) $("mixConsent").checked=false;
    if (!preview) return;
    stop(); preview=null; feedback=t("Опис змінено. Підготуйте новий план.","Brief changed. Prepare a new plan.");
    $("planCard")?.remove();
    $("producerStatus").textContent=feedback;
  }
  function consentText(id,task) {
    const data=task==="blueprint"?tr("лише цей запит без даних проєкту."):task==="mix"?
      tr("запит, темп, кількість секцій та для кожної доступної доріжки номер, тип, рівень, панораму й кількість подій. Без аудіо та нот."):
      t("текст завдання, номери й типи незаблокованих доріжок, кількість подій, секції, темп/тональність та налаштування. Без назв доріжок, нот, аудіо та файлів.","task text, unlocked track indices/types, event counts, section spans, tempo/key and settings. No track names, notes, audio or files.");
    const m=freeDescriptor(id),name=providerName(id);
    const target=paid(id)?"OpenAI":name;
    const prefix=paid(id)?tr("Погоджуюся на платний запит до OpenAI API. Можливе списання навіть за помилки чи повернення кредиту студії. "):
      m?.external?t("Окремо погоджуюся на зовнішній запит безкоштовного рівня API "+name+" (1 кредит студії). Дані передаються зовнішньому сервісу; діють його ліміти. Платні моделі не підставляються. ","I separately consent to an external free-tier API request to "+name+" (1 Studio credit). Data goes to the external provider and its limits apply. No paid fallback. "):
      t("Окремо погоджуюся на локальний запит (1 кредит студії). ","I separately consent to a local model request (1 Studio credit). ");
    const caution=task==="actions"?t(" Не вводьте імена, приватні дані, посилання, нотний текст або назви творів."," Do not enter names, private data, links, notes or song titles."):"";
    return prefix+tr("Дозволяю передати")+" "+target+" "+data+caution;
  }
  function draw(head) {
    if(studioMode)return drawStudio(head);
    const q = hosted && localDesk.profile().quota;
    const available=local()||modelAvailable(model,original?"blueprint":"mix");
    if (preview && !currentPlan(preview)) {
      preview = null;isError=true;
      feedback = tr("Проєкт змінився. Підготуйте новий план.");
    }
    const hint = original ? (local()?
      t("Локальний генератор за правилами. Розпізнає жанр, BPM, тональність, довжину та прості описи енергії. Це не GPT.","Local rules-based generator. Reads genre, BPM, key, length and simple energy terms. It is not GPT."):
      t("Модель створює тільки структурований план; звук та ноти формує локальний DAW. Без назв творів, виконавців і посилань.","The model creates a structured plan only; the local DAW generates notes and sound. No song titles, artist names or links.")):
      (local()?tr("Команди без мережі · до 16 змін. Гучність 0–100, панорама −100…100, mute / unmute. Розділяйте крапкою з комою."):
        tr("Весь проєкт · захищені доріжки пропускаються. Не вводьте імена, пошту, посилання, ноти чи тексти пісень."));
    $("aside").innerHTML = head + '<section class="mixDesk v '+(original?"creationDesk":"")+'">'+
      (original?'<div class="creationIntro"><small class="creationEyebrow">'+t("ВІД ІДЕЇ ДО АРАНЖУВАННЯ","FROM IDEA TO ARRANGEMENT")+'</small><h2>'+t("Створи новий трек","Create a new track")+'</h2><p>'+t("Опиши звучання, отримай план секцій та створи окремий редагований проєкт.","Describe the sound, review its sections, then create a separate editable project.")+'</p></div>':"")+
      (local()?"":'<div class="flex spread"><b>'+tr("Кредити ·")+' '+q.remaining+' / '+q.daily+'</b>'+ib("activity",tr("Оновити"),"localDesk.refresh().catch(fail)")+'</div><small>'+tr("1 кредит за план, навіть якщо відхилите. Дійсний 5 хвилин.")+'</small>')+
      '<div id="producerStatus" class="'+(isError&&!pending?'producerError':'')+'" role="'+(isError&&!pending?'alert':'status')+'" aria-live="'+(isError&&!pending?'assertive':'polite')+'">'+esc(pending?(requestPhase==="create"?t("Створюю та зберігаю окремий проєкт…","Creating and saving a separate project…"):requestPhase==="apply"?t("Застосовую план…","Applying plan…"):t("Готую і перевіряю план…","Preparing and validating the plan…")):feedback || created)+'</div>'+
      (created&&!pending?'<div class="postCreate"><button type="button" class="primary" onclick="coProducer.openCreated()">'+t("Відкрити створений трек","Open created track")+'</button><button type="button" onclick="navTo(\'library\')">'+t("Пошук звуків і семплів","Browse sounds and samples")+'</button><small>'+t("Додавання ліцензованих звуків — лише вручну. Нічого не завантажено автоматично.","Add licensed sounds manually. Nothing was fetched automatically.")+'</small></div>':"")+
      (preview?'<div class="bubble v" id="planCard"><b>'+tr("Попередній перегляд")+'</b>'+
        (original?describeOriginal(preview.plan):'<ul>'+describeMix(preview.plan)+'</ul><div class="row"><button id="mixBefore">'+tr("До")+'</button><button id="mixAfter">'+tr("Після")+'</button>'+ib("stop",tr("Зупинити"),"stop()")+'</div>')+
        '<div class="'+(original?"v":"row")+'"><button id="mixApprove" class="primary">'+(original?tr("Створити новий оригінальний проєкт за планом"):tr("Прийняти"))+'</button><button id="mixReject">'+tr("Відхилити")+'</button></div></div>':"")+
      '<form class="v" id="mixForm"><label for="mixPrompt">'+(original?t("Що ти хочеш почути?","What do you want to hear?"):tr("Гучність, панорама або mute"))+'</label>'+
      '<textarea '+(!original?"required":"")+' id="mixPrompt" maxlength="400" rows="'+(original?5:4)+'" placeholder="'+esc(original?
        local()?t("Наприклад: атмосферний кінематографічний трек, тихий вступ; потужна середина; м’який фінал, 84 BPM, D minor, 64 такти","For example: atmospheric cinematic track, soft intro; powerful main section; calm outro, 84 BPM, D minor, 64 bars"):t("кінострунні 84 BPM D мінор 64 такти; вступ низька енергія атмосфера; середина висока енергія мелодія; фінал низька енергія акорди","cinematic strings 84 BPM D minor 64 bars; low intro atmosphere; high main lead; low outro chords"):
        local()?tr("1 гучність 70; 2 панорама -20; 3 mute"):tr("Доріжку 1 на 70%, доріжку 3 трохи лівіше"))+'"></textarea>'+
      (original?creationFields():"")+'<small>'+hint+'</small>'+
      (!original&&local()?'<button type="button" class="ghost" onclick="coProducer.select(\'\')">'+t("Інструменти аранжування за правилами","Rules-based arrangement tools")+'</button>':"")+
      (local()?"":(original?'<small>'+tr("Лише загальні слова, без назв творів та імен. 60–180 BPM, 16/24/32/48/64 такти. Жанри:")+' '+originalGenres.join(", ")+'.</small>':
        '<details><summary>'+tr("Дані для моделі")+'</summary><pre>'+esc(JSON.stringify(mixSnapshot(p),null,2))+'</pre></details>')+
        '<label class="mixConsent"><input id="mixConsent" type="checkbox" required>'+esc(consentText(model,original?"blueprint":"mix"))+'</label>')+
      '<button id="mixSend" class="primary" '+(!local()&&(!q.remaining||!available)?"disabled":"")+'>'+
      (local()?(original?t("Підготувати план треку · 0 кр.","Plan track · 0 cr."):tr("Підготувати план · 0 кр.")):
        !available?t("Рушій недоступний","Engine unavailable"):q.remaining?tr("Підготувати план · 1 кр."):tr("Кредити вичерпано"))+'</button></form></section></div>';
    $("mixPrompt").value = promptText;
    $("mixPrompt").oninput = e => {promptText=e.target.value;invalidateInput();};
    if(original) for(const key of Object.keys(constraints)) {
      $("create-"+key).oninput=e=>{constraints[key]=e.target.value;invalidateInput();};
    }
    $("mixForm").onsubmit = e => { e.preventDefault(); request(); };
    if (preview) {
      if (!original) {
        $("mixBefore").onclick = () => listen(false);
        $("mixAfter").onclick = () => listen(true);
      }
      $("mixApprove").onclick = approvePlan;
      $("mixReject").onclick = () => { stop(); preview = null; feedback = tr("Відхилено без змін."); redraw(); };
    }
    if (pending) document.querySelectorAll(".mixDesk button,.mixDesk textarea,.mixDesk input,.mixDesk select,.mixSelect select,.mixSelect button,.creationTabs button")
      .forEach(el=>el.disabled = true);
  }
  function listen(after) {
    if (!currentPlan(preview)) return redraw();
    const x = copy(p);
    if (after) applyMix(preview.plan,x);
    previewPart(x,bar*16,Math.min(bars(x),bar+4)*16);
  }
  function verify(y) {
    if (!currentPlan(y)) throw Error(tr("Проєкт змінився. Запитайте новий план."));
  }
  async function request() {
    if (pending || (!local() && (!$("mixConsent")?.checked || !modelAvailable(model,original?"blueprint":"mix")))) return;
    const prompt = $("mixPrompt").value.trim();
    promptText = $("mixPrompt").value;
    if (original) for(const key of Object.keys(constraints)) constraints[key]=$("create-"+key).value;
    if ((!prompt && (!original || !Object.values(constraints).some(Boolean))) || prompt.length>400){
      feedback=tr("Введіть коротке завдання");isError=true;redraw();return;
    }
    const revision = rev, state = JSON.stringify(p);
    preview = null;
    feedback = created = "";createdId=null;isError=false;requestPhase="plan";
    pending = true;
    redraw();
    try {
      const params=original?promptParams(prompt):null;
      if (local()) {
        preview = {model,rev:revision,state,original,plan:original?localBlueprint(prompt,params.selected):localMix(prompt)};
        return;
      }
      await localDesk.flush();
      const row = localDesk.active();
      if (!row) throw Error(tr("Спочатку збережіть проєкт"));
      const {id,version} = row;
      if(!modelAvailable(model,original?"blueprint":"mix"))throw Error(t("Рушій недоступний. Оберіть інший вручну.","Engine unavailable. Choose a different engine manually."));
      const y = {model,id,version,rev:revision,state,original};
      verify(y);
      const result = await localDesk.api(original?"blueprint":"mix","POST",{
        id,version,prompt:original?remoteBrief(prompt,params):prompt,model,consent:consentFor(model),request:crypto.randomUUID(),
      });
      verify(y);
      if (result.model !== model) throw Error(tr("Модель не збігається"));
      preview = {...y,token:result.token,plan:original?verifyConstraints(validateBlueprint(result.plan),params.selected):validateMix(result.plan,p)};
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
        const result = await localDesk.api(original?"blueprint/approve":"mix/approve","POST",{id,version,token,plan});
        verify(y);
        if (JSON.stringify(result.plan)!==JSON.stringify(plan)) throw Error(tr("План змінився"));
      }
      preview = null;
      if (original) {
        const result = await saveGeneratedProject(fromBlueprint(plan),source);
        createdId=result.id;
        created=t("Створено «","Created “")+result.name+(result.opened?
          t("» · відкрито новий проєкт. Попередній збережено.","” · opened in the editor. Previous project saved."):
          t("» · збережено. Відкрий вручну: редактор змінився.","” · saved. Open manually: the editor changed."));
        promptText = "";
        return;
      }
      validateMix(plan,p);
      commit("CoProducer · "+(local()?tr("локальний мікшер"):model),()=>applyMix(plan,p));
      feedback = tr("Застосовано · Ctrl+Z для скасування");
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
    studioReport=null; studioFeedback="";
  }
  function showStudio() {
    if(pending||studioMode)return;
    clearStudio(); stop();
    studioMode=true; preview=proposal=null;
    studioEngine="local"; studioChoice="command"; studioValues={};
    redraw();
  }
  function stamp() {return {project:p,id:p.id,revision:rev,state:JSON.stringify(p),track:sel,bar,clip:clipIndex,user:hosted?localDesk.profile()?.id:null};}
  function sameStamp(s) {
    return s && s.project===p && s.id===p.id && s.revision===rev && s.state===JSON.stringify(p) &&
      s.track===sel && s.bar===bar && s.clip===clipIndex && s.user===(hosted?localDesk.profile()?.id:null);
  }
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
      [t("Проєкт","Project"),[
        ["tempo",t("Темп","Tempo")],["key",t("Тональність","Key")],["swing","Swing"],
        ["track",t("Додати доріжку","Add track")],["clip",t("Копіювати, перемістити, розрізати кліп","Copy, move or split clip")],
        ["automation",t("Автоматизація гучності","Volume automation")]
      ]],
      [t("Звуки й аудіо","Sounds and audio"),[
        ["library",t("Бібліотека звуків","Sound library")],["online",t("Пошук онлайн CC0","Search online CC0")],
        ["import",t("Імпортувати аудіо / MIDI","Import audio / MIDI")],["record",t("Запис мікрофона","Microphone recording")],
        ["pitch",t("Монофонічне аудіо → MIDI","Monophonic audio → MIDI")],...(audioTools.supports?.("mid-side")?[["mid-side",t("Стерео → Mid / Side","Stereo → Mid / Side")]]:[])
      ]],
      [t("Мікс і мастер","Mix and master"),[
        ["gain",t("Гучність доріжки / мастера","Track / master gain")],["pan",t("Панорама","Pan")],
        ["mute",t("Вимкнути / увімкнути звук","Mute / unmute")],["solo","Solo"],["fx",t("Ефекти: EQ, compressor, limiter та інші","Effects: EQ, compressor, limiter and more")]
      ]],
      [t("Аналіз та експорт","Analysis and export"),[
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
    const z=secAt(p,bar), end=bars(p);
    const trackOptions=p.tracks.map((a,i)=>[String(i+1),(i+1)+" · "+a.name+(a.lock?" · "+t("замкнено","locked"):"")]);
    const trackField=(master=false,add=false)=>selectField("track",t("Доріжка","Track"),add?"new":String(sel+1),[
      ...(master?[["master","Master"]]:[]),...(add?[["new",t("Нова доріжка","New track")]]:[]),...trackOptions
    ]);
    const rangeFields=()=>[
      numberField("from",t("Від такту","From bar"),z.start+1,1,end),
      numberField("to",t("До такту (включно)","Through bar"),z.start+z.bars,1,end)
    ];
    const boolField=(id,label,value=true)=>selectField(id,label,String(value),[["true",t("Так","On")],["false",t("Ні","Off")]]);
    const posBar=(id,label,value)=>numberField(id,label,value,1,end);
    switch(studioChoice) {
      case "command":return {fields:[textField("command",t("Завдання","Task"),"","textarea")],hint:t("Локальний рушій розпізнає точні команди нижче. Доступні моделі можуть сформувати план цих самих дій. Жодна дія не застосовується без підтвердження.","The local engine reads the exact commands below. Available models can plan those same actions. Nothing is applied without approval.")};
      case "part":return {fields:[
        trackField(false,true),selectField("role",t("Партія","Part"),"lead",originalFocus.map(k=>[k,focusLabels()[k]])),...rangeFields()
      ],hint:t("Оригінальний локальний генератор створює тільки вибрану партію в тональності й темпі проєкту. Наявні ноти не переписуються; вибрана доріжка має бути розблокована, сумісна та порожня в діапазоні (до 64 тактів). Імпортовану гармонію не відтворює.","The original local generator creates only the chosen part in the project key and tempo. Existing notes are not replaced; the target must be unlocked, compatible and empty within the range (up to 64 bars). It does not reconstruct imported harmony.")};
      case "quantize":return {fields:[trackField(),selectField("grid",t("Сітка","Grid"),"1",[["0.5","1/32"],["1","1/16"],["2","1/8"],["4","1/4"]]),...rangeFields()]};
      case "transpose":return {fields:[trackField(),numberField("semitones",t("Півтони","Semitones"),0,-24,24),...rangeFields()]};
      case "velocity":return {fields:[trackField(),numberField("value",t("Швидкість, %","Velocity, %"),80,1,100),...rangeFields()]};
      case "variation":return {fields:[trackField(),selectField("kind",t("Варіант","Variation"),"humanize",[["humanize",t("Легка людська нерівність","Humanize")],["octave",t("Варіація октави","Octave variation")]]),...rangeFields()]};
      case "tempo":return {fields:[numberField("value","BPM",p.bpm,40,240)]};
      case "key":return {fields:[selectField("key",t("Тональність","Key"),keys[p.key],keys.map(k=>[k,k])),selectField("mode",t("Лад","Mode"),p.mode,[["minor",mode({mode:"minor"})],["major",mode({mode:"major"})]])]};
      case "swing":return {fields:[numberField("value","Swing %",Math.round(p.swing*100),0,48)]};
      case "track":return {fields:[selectField("inst",t("Інструмент","Instrument"),"synth",Object.entries(instruments)),textField("name",t("Назва","Name"),"")]};
      case "clip":return {fields:[trackField(),selectField("action",t("Дія","Action"),"copy",[["copy",t("Копія","Copy")],["move",t("Перемістити","Move")],["split",t("Розрізати","Split")]]),posBar("bar",t("Такт джерела","Source bar"),bar+1),posBar("to",t("У такт / межа розрізу","Target / cut bar"),Math.min(end,bar+2))],hint:t("Вкажіть такт, у якому є кліп, і новий такт або межу розрізу. Зайняті / захищені ділянки не змінюються.","Choose a bar containing a clip and its destination or split point. Occupied or protected regions are not overwritten.")};
      case "automation":return {fields:[trackField(),posBar("bar",t("Такт секції","Bar in section"),bar+1),numberField("value",t("Гучність, %","Gain, %"),100,0,150)],hint:t("Застосовується до наявної секції, що містить обраний такт.","Applies to the existing section containing that bar.")};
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
  function displayStudioField(f) {
    const v=studioValues[f.id]??String(f.value??""),id="studio-"+f.id;
    return '<label for="'+id+'" '+(f.type==="textarea"?'style="grid-column:1/-1"':"")+'>'+esc(f.label)+
      (f.options?'<select id="'+id+'">'+f.options.map(([value,name])=>option(String(value),name,v)).join("")+'</select>':
      f.type==="textarea"?'<textarea id="'+id+'" rows="4" maxlength="400" placeholder="'+esc(t("темп 128; 3 gain 75","tempo 128; 3 gain 75"))+'">'+esc(v)+'</textarea>':
      '<input id="'+id+'" type="'+f.type+'" value="'+esc(v)+'" '+(f.type==="number"?'min="'+f.min+'" max="'+f.max+'" step="'+f.step+'" required':'maxlength="120"')+'>')+'</label>';
  }
  function studioSummary(summary) {
    return '<ol class="sectionPlan">'+summary.map(s=>'<li style="grid-template-columns:1fr"><div><b>'+esc(s.title)+'</b><small>'+esc(s.before)+' → '+esc(s.after)+'</small><small>'+esc(s.detail||"")+'</small></div></li>').join("")+'</ol>';
  }
  const dbText=value=>Number.isFinite(value)?value.toFixed(2)+" dBFS":t("Не визначено","Unavailable");
  const percent=value=>Number.isFinite(value)?Math.round(value*100)+"%":t("Не визначено","Unavailable");
  function summaryRow(label,value) {return '<li><b>'+esc(label)+'</b><br>'+esc(value)+'</li>';}
  function studioAnalysis(report) {
    const a=report.audio,m=report.midi,items=[];
    if(a) {
      items.push([t("Тривалість / формат","Duration / format"),a.duration.toFixed(2)+" s · "+a.sampleRate+" Hz · "+a.channels+" ch"],
        [t("Пік / RMS","Peak / RMS"),dbText(a.peakDb)+" / "+dbText(a.rmsDb)],
        [t("Кліпінг","Clipping"),String(a.clippedSamples)+" "+t("відліків","samples")],
        [t("Оцінка BPM","Estimated BPM"),a.tempo?"≈ "+a.tempo.bpm+" BPM · "+percent(a.tempo.confidence):t("Не визначено","Unavailable")],
        [t("Оцінка тональності","Estimated key"),a.key?a.key.name+" "+a.key.mode+" · "+percent(a.key.confidence):t("Не визначено","Unavailable")]);
      if(a.timbre) {
        const f=a.timbre;
        const values=typeof f==="object"?Object.entries(f).filter(([,v])=>typeof v==="number").map(([k,v])=>({low:t("Низькі","Low"),mid:t("Середні","Mid"),high:t("Високі","High"),centroidHz:t("Центроїд, Гц","Centroid, Hz"),upperHz:t("Верхня межа, Гц","Upper bound, Hz")}[k]||k)+": "+(["centroidHz","upperHz"].includes(k)?v.toFixed(0):v.toFixed(1)+"%")).join(" · "):String(f);
        items.push([t("Оцінка тембру","Estimated timbre"),values]);
      }
      if(a.pitch)items.push([t("Основна частота","Fundamental pitch"),a.pitch.hz.toFixed(1)+" Hz · "+percent(a.pitch.confidence)]);
      if(a.chords?.length)items.push([t("Ймовірні акорди","Estimated chords"),a.chords.slice(0,16).map(c=>c.name+" ("+Number(c.start).toFixed(1)+"s)").join(" · ")+(a.chords.length>16?" …":"")]);
    }
    if(m)items.push([t("MIDI: події, діапазон, перекриття","MIDI: events, range, overlaps"),m.count+" · "+(m.min==null?"—":pitch(m.min)+" – "+pitch(m.max))+" · "+m.overlaps],
      [t("Унікальні висоти / середня швидкість","Unique pitches / mean velocity"),m.uniquePitches+" · "+percent(m.meanVelocity)]);
    return '<div class="bubble v" id="studioReport"><b>'+t("Результати аналізу","Analysis results")+' · '+esc(report.name||report.scope)+'</b><ul>'+items.map(x=>summaryRow(...x)).join("")+'</ul>'+
      (report.warnings||[]).map(w=>'<small>'+esc(tr(w))+'</small>').join("")+'</div>';
  }
  function drawStudio(head) {
    if(studioPreview&&!validStudio(studioPreview)){cancelStudioPreview();studioFeedback=studioStale();}
    if(studioReport&&!sameStamp(studioReport.stamp)){studioReport=null;studioFeedback=studioStale();}
    const ai=info();
    const remote=studioRemote(),available=!remote||modelAvailable(studioEngine,"actions",ai),quota=hosted&&localDesk.profile().quota,spec=studioSpecs();
    const direct=spec.direct;
    let label=studioChoice==="analysis"?t("Аналізувати","Analyze"):
      studioChoice==="record"?(rec?.state==="recording"?t("Зупинити запис","Stop recording"):t("Почати запис","Start recording")):
      direct?t("Відкрити","Open"):t("Підготувати план · 0 кр.","Preview plan · 0 cr.");
    if(remote)label=!available?t("Рушій недоступний","Engine unavailable"):quota.remaining?t("Запитати ","Ask ")+providerName(studioEngine)+" · "+t("1 кр.","1 cr."):tr("Кредити вичерпано");
    const plan=studioPreview;
    let result="";
    if(plan) {
      if(plan.kind==="action")result=studioSummary(plan.plan.summary);
      if(plan.kind==="part")result=studioSummary(plan.summary);
      if(plan.kind==="pitch")result='<ul>'+summaryRow(t("Виявлено нот","Detected notes"),String(plan.plan.notes.length))+summaryRow(t("Впевненість / озвучена частка","Confidence / voiced fraction"),percent(plan.plan.confidence)+" · "+percent(plan.plan.voicedFraction))+'</ul><small>'+t("Нова MIDI-доріжка; вихідний кліп залишиться без змін.","New MIDI track; the source clip stays unchanged.")+'</small>'+(plan.plan.warnings||[]).map(w=>'<small>'+esc(tr(w))+'</small>').join("")+
        '<details><summary>'+t("Виявлені ноти й позиції","Detected notes and positions")+'</summary><pre>'+esc(plan.plan.notes.map(n=>pitch(n.n)+" · "+t("такт","bar")+" "+(n.s/16+1).toFixed(2)+" · "+t("довжина","length")+" "+n.d.toFixed(2)+" "+t("кроків","steps")).join("\n"))+'</pre></details>';
      if(plan.kind==="mid-side")result='<ul>'+plan.plan.layers.map(l=>summaryRow(l.name,dbText(l.peakDb)+" / "+dbText(l.rmsDb))).join("")+'</ul><small>'+t("Дві нові доріжки; вихідний кліп не зміниться. Не є поділом на вокал/інструменти.","Two new tracks; the original clip stays unchanged. This is not vocal/instrument separation.")+'</small>'+(plan.plan.warnings||[]).map(w=>'<small>'+esc(tr(w))+'</small>').join("");
    }
    const engine=studioChoice==="command"?'<label for="studio-engine">'+t("Рушій команд","Command engine")+'</label><select id="studio-engine" onchange="coProducer.chooseStudioEngine(this.value)">'+option("local",t("Локальні правила (без ШІ) · 0 кр.","Local rules (not AI) · 0 cr."),studioEngine)+modelOptions(ai,"actions",studioEngine)+'</select>'+
      (remote&&!available?'<small>'+t("Вибрана модель наразі недоступна. Оберіть інший рушій вручну.","The selected model is unavailable. Choose a different engine manually.")+'</small>':"")+
      engineStatus(ai)+sharedBudget(ai)+(ai.reason?'<small>'+esc(freeStatusText(ai.reason))+'</small>':''):"";
    $("aside").innerHTML=head+'<section class="mixDesk v studioDesk"><div class="creationIntro"><small class="creationEyebrow">'+t("КЕРУВАННЯ СТУДІЄЮ","STUDIO CONTROL")+'</small><h2>'+t("Інструменти CoProducer","CoProducer tools")+'</h2><p>'+t("Зміни MIDI, звуку, ефектів і проєкту. Перевір план, потім застосуй.","Edit MIDI, sounds, effects and the project. Review the plan before applying.")+'</p></div>'+
      '<label for="studio-op">'+t("Що зробити?","Choose an action")+'</label><select id="studio-op" onchange="coProducer.chooseStudio(this.value)">'+studioGroups().map(([group,items])=>'<optgroup label="'+esc(group)+'">'+items.map(([id,name])=>option(id,name,studioChoice)).join("")+'</optgroup>').join("")+'</select>'+
      engine+'<div id="studio-status" role="status">'+esc(pending?t("Працюю…","Working…"):studioFeedback)+'</div>'+
      (plan?'<div class="bubble v" id="studioPlan"><b>'+t("План · без змін до підтвердження","Plan · no changes before approval")+'</b>'+result+'<button type="button" class="primary" id="studio-approve">'+t("Застосувати · один крок Undo","Apply · one undo step")+'</button><button type="button" id="studio-reject">'+tr("Відхилити")+'</button></div>':"")+
      (studioReport?studioAnalysis(studioReport.result):"")+
      '<form class="v" id="studioForm">'+(spec.fields?.length?'<div class="creationFields">'+spec.fields.map(displayStudioField).join("")+'</div>':"")+
      '<small>'+esc(spec.hint||t("План показує точні зміни; замкнені доріжки, невідповідні об’єкти й застарілі плани відхиляються.","The plan shows exact changes; locked tracks, incompatible targets and stale plans are rejected."))+'</small>'+
      (studioChoice==="command"&&!remote?'<details><summary>'+t("Точні команди (приклади)","Exact commands (examples)")+'</summary><pre>'+esc("tempo 128\nkey D minor\nswing 15\nadd track synth Warm keys\nclip 3 copy 5 to 9\n3 quantize 1 bars 5-8\n3 transpose -12\n3 velocity 80\n3 variation humanize\n3 gain 75; 2 pan -20; master gain 85\n3 fx verb 30\n3 automation 5 85")+'</pre><small>'+t("Номери доріжок і тактів починаються з 1. Команди розділяються ; або новим рядком.","Track and bar numbers start at 1. Separate commands with ; or a new line.")+'</small></details>':"")+
      (remote?'<div class="row"><b>'+tr("Кредити ·")+' '+quota.remaining+' / '+quota.daily+'</b>'+ib("activity",tr("Оновити"),"localDesk.refresh().catch(fail)")+'</div><label class="mixConsent"><input id="studio-consent" required type="checkbox">'+esc(consentText(studioEngine,"actions"))+'</label>':"")+
      '<button class="primary" id="studio-send" '+(remote&&(!quota.remaining||!available)?"disabled":"")+'>'+label+'</button></form><small>'+t("Створення оригінальних частин, зареєстровані команди та локальні інструменти. Розділення готового аудіоміксу на вокал/інструменти не підтримано.","Original part generation, registered commands and local tools. Source separation of a finished audio mix into vocals/instruments is not supported.")+'</small></section></div>';
    for(const f of spec.fields||[])$("studio-"+f.id).oninput=e=>{
      studioValues[f.id]=e.target.value;
      if($("studio-consent"))$("studio-consent").checked=false;
      if(studioPreview||studioReport){clearStudio();$("studioPlan")?.remove();$("studioReport")?.remove();$("studio-status").textContent=t("Параметри змінено. Підготуйте новий план.","Settings changed. Prepare a new plan.");}
    };
    $("studioForm").onsubmit=e=>{e.preventDefault();studioRequest();};
    if(plan) {
      $("studio-approve").onclick=studioApply;
      $("studio-reject").onclick=()=>{clearStudio();studioFeedback=tr("Відхилено без змін.");redraw();};
    }
    if(pending)document.querySelectorAll(".studioDesk button,.studioDesk textarea,.studioDesk input,.studioDesk select,.creationTabs button").forEach(el=>el.disabled=true);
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
  function studioArgs() {
    const f=studioSpecs().fields||[];
    return Object.fromEntries(f.map(x=>{
      const v=$("studio-"+x.id).value;studioValues[x.id]=v;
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
  function partTarget(plan,x=p) {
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
      before:target?target.name+" · "+t("порожній діапазон","empty range"):t("Нова доріжка","New track"),
      after:plan.from+"–"+plan.to+" · "+p.bpm+" BPM · "+ton(p),
      detail:t("Ноти створяться лише після підтвердження, з локальних правил. Жодна наявна нота не буде замінена.","Notes are generated by local rules only after approval. No existing note will be replaced.")
    }]};
  }
  function applyPart(plan) {
    const target=partTarget(plan),role=originalFocus.indexOf(plan.role),start=(plan.from-1)*16,length=plan.to-plan.from+1;
    // The short pre-roll keeps local harmony aligned with the project's four-bar cycle.
    const leadIn=(plan.from-1)%4,total=length+leadIn;
    const x=create(p.style,plan.seed,true,{bpm:p.bpm,key:p.key,mode:p.mode,scheme:p.scheme,harm:p.harm,
      len:total,sections:[{id:plan.role==="atmosphere"?"h":"v",start:0,bars:total}]});
    const src=x.tracks[role],from=leadIn*16,to=total*16;
    const notes=src.notes.filter(n=>n.s>=from&&n.s<to).map(n=>({...n,s:n.s-from+start,d:Math.min(n.d,to-n.s)})).filter(n=>n.d>0);
    if(!notes.length)throw Error(t("Рушій не створив нот для цієї партії. Спробуйте інший діапазон або роль.","The engine produced no notes for that part. Try a different range or role."));
    partTarget(plan);
    if(p.tracks.reduce((sum,lane)=>sum+lane.notes.length+lane.takes.length,0)+notes.length>250000 || (target?.notes.length||0)+notes.length>100000)
      throw Error(t("Забагато подій у проєкті.","Too many events in the project."));
    const r=rev;
    commit(t("CoProducer · оригінальна партія","CoProducer · original part"),()=>{
      const dest=target||{...copy(src),name:t("Оригінал · ","Original · ")+focusLabels()[plan.role],notes:[],takes:[]};
      if(!target)p.tracks.push(dest);
      dest.notes=dest.notes.concat(notes).sort((a,b)=>a.s-b.s||a.n-b.n);
      sel=p.tracks.indexOf(dest); focused=null; masterEdit=false; pane="notes"; bar=plan.from-1;clipIndex=0;
    });
    if(rev!==r+1)throw Error(t("Партію не застосовано.","Part was not applied."));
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
  async function studioRequest() {
    if(pending)return;
    const spec=studioSpecs();
    if(spec.direct){directStudio();return;}
    const v=studioArgs(),s=stamp(),remote=studioRemote();
    if(remote&&(!$("studio-consent")?.checked||!modelAvailable(studioEngine,"actions")))return;
    if(studioChoice==="command"&&(!v.command.trim()||v.command.length>400))return notify(tr("Введіть коротке завдання"));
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
        if(!modelAvailable(chosen,"actions"))throw Error(t("Рушій недоступний. Оберіть інший вручну.","Engine unavailable. Choose a different engine manually."));
        const result=await localDesk.api("actions","POST",{id,version,prompt:v.command.trim().replace(/\s+/g," "),model:chosen,consent:consentFor(chosen),request:crypto.randomUUID()});
        if(!sameStamp(s)||localDesk.active()?.id!==id||localDesk.active()?.version!==version)throw Error(studioStale());
        if(result.model!==chosen||!Array.isArray(result.plan?.actions)||typeof result.token!=="string")throw Error(t("Неприпустимий план моделі.","Invalid model plan."));
        studioPreview={kind:"action",stamp:s,plan:producerActions.preview(result.plan.actions),remote:{id,version,model:chosen,token:result.token,plan:result.plan}};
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
        const {id,version,token,plan}=y.remote;
        const result=await localDesk.api("actions/approve","POST",{id,version,token,plan});
        if(!validStudio(y)||JSON.stringify(result.plan)!==JSON.stringify(plan))throw Error(studioStale());
      }
      studioPreview=null;
      if(y.kind==="action")producerActions.apply(y.plan);
      else if(y.kind==="pitch"||y.kind==="mid-side")await audioTools.apply(y.plan.id);
      else if(y.kind==="part")applyPart(y.plan);
      studioFeedback=t("Застосовано · Ctrl+Z для скасування","Applied · Ctrl+Z to undo");
    }catch(e){
      if(y.kind==="action")producerActions.cancel?.(y.plan);
      if(y.kind==="pitch"||y.kind==="mid-side")audioTools.cancel(y.plan.id);
      studioPreview=null;studioFeedback=tr(e.message);
    }finally{pending=false;redraw();}
  }

  return {openCreated,mixer,local,selector,select,selectModel,setTask,showStudio,chooseStudio,chooseStudioEngine,engineStatus,engineMessage:freeStatusText,draw};
})();
