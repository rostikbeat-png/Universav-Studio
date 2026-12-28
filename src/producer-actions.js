"use strict";
// Deterministic local editing commands. Preview clones the existing project; only
// apply() may call the editor's normal commit, and every preview is single-use.
const producerActions = (() => {
  const pending = new WeakMap();
  const t = (uk,en) => language === "en" ? en : uk;
  const require = (condition,uk,en) => {if(!condition)throw Error(t(uk,en));};
  const same = (a,b) => JSON.stringify(a)===JSON.stringify(b);
  const integer = (n,min,max) => Number.isInteger(n)&&n>=min&&n<=max;
  const number = (n,min,max) => Number.isFinite(n)&&n>=min&&n<=max;
  const obj = v => v&&typeof v==="object"&&!Array.isArray(v);
  const pct = n => `${Math.round(n*10000)/100}%`;
  const barText = n => `${t("такт","bar")} ${n}`;
  const summary = (title,before,after,detail="") => ({title,before:String(before),after:String(after),detail:String(detail)});
  const unknown = () => Error(t("Невідома команда. Оберіть дію або використайте показаний формат.","Unknown command. Choose an action or use the displayed format."));
  const session = () => hosted ? localDesk.profile()?.id : null;
  const projectLength = x => bars(x)*16;
  const rules = {
    tempo:["value"],key:["key","mode"],swing:["value"],track:["inst","name"],
    clip:["action","track","bar","to"],quantize:["track","grid","from","to"],
    transpose:["track","semitones","from","to"],velocity:["track","value","from","to"],
    variation:["track","kind","from","to"],mix:["track","field","value"],
    fx:["track","effect","value","on"],automation:["track","bar","value"]
  };
  const short = {
    tempo:"tempo",bpm:"tempo",темп:"tempo",key:"key",тональність:"key",swing:"swing",свінг:"swing",
    gain:"gain",volume:"gain",гучність:"gain",pan:"pan",панорама:"pan",mute:"mute",тиша:"mute",
    unmute:"unmute",звук:"unmute",solo:"solo",соло:"solo",unsolo:"unsolo",
    quantize:"quantize",квантизація:"quantize",квантизуй:"quantize",
    transpose:"transpose",транспозиція:"transpose",транспонуй:"transpose",
    velocity:"velocity",швидкість:"velocity",сила:"velocity",variation:"variation",варіація:"variation",
    fx:"fx",ефект:"fx",automation:"automation",автоматизація:"automation",
    move:"move",перенеси:"move",copy:"copy",копіюй:"copy",split:"split",розріж:"split",
    synth:"synth",синтезатор:"synth",fm:"fm",sample:"sample",семплер:"sample",drum:"drum",барабани:"drum",audio:"audio",аудіо:"audio",
    humanize:"humanize",гуманізація:"humanize",octave:"octave",октава:"octave",
    master:"master",майстер:"master"
  };
  const fxAliases = {eq:"eq",еквалайзер:"eq",comp:"comp",compressor:"comp",компресор:"comp",drive:"drive",saturation:"drive",сатурація:"drive",
    crush:"crush",bitcrush:"crush",chorus:"chorus",хорус:"chorus",flanger:"flanger",фленжер:"flanger",phaser:"phaser",фейзер:"phaser",
    delay:"delay",дилей:"delay",verb:"verb",reverb:"verb",реверберація:"verb",limit:"limit",limiter:"limit",лімітер:"limit"};
  function parseLine(text) {
    let line=text.trim().replace(/^(?:set|change|встанови|зміни|зроби)\s+/iu,"");
    let m=/^(tempo|bpm|темп|swing|свінг)\s+(?:(?:to|на|до)\s+)?(\d+(?:\.\d+)?)\s*(?:bpm|%)?$/iu.exec(line);
    if(m)return {op:short[m[1].toLowerCase()],value:+m[2]};
    m=/^(?:key|тональність)\s+(?:(?:to|на|до)\s+)?([a-g][#♯b♭]?)\s+(minor|major|мінор|мажор)$/iu.exec(line);
    if(m)return {op:"key",key:m[1],mode:/^(?:major|мажор)$/iu.test(m[2])?"major":"minor"};
    m=/^(?:add\s+track|додай\s+доріжку)\s+(\S+)(?:\s+(.+))?$/iu.exec(line);
    if(m)return {op:"track",inst:short[m[1].toLowerCase()],name:m[2]||""};
    m=/^(?:clip|кліп)\s+#?(\d+)\s+(move|copy|split|перенеси|копіюй|розріж)\s+(\d+)\s+(?:to|at|у|на|до|в)\s+(\d+)$/iu.exec(line);
    if(m)return {op:"clip",action:short[m[2].toLowerCase()],track:+m[1],bar:+m[3],to:+m[4]};
    m=/^(?:(?:track|доріжка)\s+)?#?(\d{1,2}|master|майстер)\s+(.+)$/iu.exec(line);
    if(!m)throw unknown();
    const target=short[m[1].toLowerCase()]==="master"?"master":+m[1];
    let body=m[2], span={};
    const range=/(?:\s+(?:bars?|такти?|тактах|тактів)\s+)(\d+)(?:\s*[-–—]\s*(\d+))?$/iu.exec(body);
    if(range){span={from:+range[1],to:+(range[2]||range[1])};body=body.slice(0,range.index);}
    m=/^(gain|volume|гучність|pan|панорама|quantize|квантизація|квантизуй|transpose|транспозиція|транспонуй|velocity|швидкість|сила)\s+(?:(?:to|by|на|до)\s+)?([+-]?\d+(?:\.\d+)?)%?$/iu.exec(body);
    if(m){
      const op=short[m[1].toLowerCase()], value=+m[2];
      if(op==="gain"||op==="pan"){
        if(range)throw unknown();
        return {op:"mix",track:target,field:op,value};
      }
      return {op,track:target,...span,...(op==="quantize"?{grid:value}:op==="transpose"?{semitones:value}:{value})};
    }
    m=/^(mute|unmute|тиша|звук|solo|unsolo|соло)$/iu.exec(body);
    if(m&&!range){const op=short[m[1].toLowerCase()];return {op:"mix",track:target,field:op.includes("solo")?"solo":"mute",value:op==="mute"||op==="solo"};}
    m=/^(variation|варіація)\s+(humanize|гуманізація|octave|октава)$/iu.exec(body);
    if(m)return {op:"variation",track:target,kind:short[m[2].toLowerCase()],...span};
    m=/^(?:fx|ефект)\s+(\S+)\s+([+-]?\d+(?:\.\d+)?)%?(?:\s+(on|off|увімк|вимк))?$/iu.exec(body);
    if(m&&!range)return {op:"fx",track:target,effect:fxAliases[m[1].toLowerCase()],value:+m[2],on:!m[3]||/^(on|увімк)$/iu.test(m[3])};
    m=/^(?:automation|автоматизація)\s+(\d+)\s+(\d+(?:\.\d+)?)%?$/iu.exec(body);
    if(m&&!range)return {op:"automation",track:target,bar:+m[1],value:+m[2]};
    throw unknown();
  }
  const handoffRules={soundprofile:["profile"],arrangement:["sections"],drums:["track","kit","map","mix"],notes:["track","from","to","mode","notes"],instrument:["track","inst","sample","wave","second","cut","detune","attack","release"]};
  function parse(input,extended=false) {
    if(typeof input==="string"){
      require(input.length<=1600,"Скоротіть команди до 1600 символів.","Shorten the commands to 1600 characters.");
      input=input.split(/[;\n]+/).filter(s=>s.trim()).map(parseLine);
    } else input=Array.isArray(input)?input:[input];
    require(input.length>0&&input.length<=16,"Вкажіть 1–16 команд.","Enter 1–16 commands.");
    for(const a of input){
      const permitted=extended&&Object.hasOwn(handoffRules,a?.op)?handoffRules:rules;
      if(!obj(a)||!Object.hasOwn(permitted,a.op)||Object.keys(a).some(k=>k!=="op"&&!permitted[a.op].includes(k)))throw unknown();
    }
    return copy(input);
  }
  function channel(x,index,allowMaster=false) {
    if(index==="master"&&allowMaster)return {track:x.master,name:t("Майстер","Master")};
    require(integer(index,1,x.tracks.length),"Вкажіть дійсний номер доріжки.","Choose a valid track number.");
    const track=x.tracks[index-1],name=`${index} · ${track.name}`;
    require(!track.lock,`Доріжку заблоковано: ${name}`,`Locked track: ${name}`);
    return {track,name};
  }
  function midi(x,a) {
    const {track,name}=channel(x,a.track);
    require(track.inst!=="audio","Ця дія доступна лише для MIDI-доріжки.","This action requires a MIDI track.");
    const first=a.from??1,last=a.to??bars(x);
    require(integer(first,1,bars(x))&&integer(last,first,bars(x)),"Вкажіть дійсний діапазон тактів.","Choose a valid bar range.");
    const notes=track.notes.filter(n=>!n.src&&n.s>=(first-1)*16&&n.s<last*16);
    require(notes.length,"У цьому діапазоні немає MIDI-нот.","No MIDI notes in this range.");
    return {track,name,notes,range:`${t("Такти","Bars")} ${first}–${last}`};
  }
  function keyNumber(k) {
    const m=/^([A-G])([#♯b♭]?)$/i.exec(k??"");
    require(m,"Тональність: C–B, дієз або бемоль.","Key: C–B, optionally sharp or flat.");
    const offset=m[2]==="#"||m[2]==="♯"?1:m[2]?-1:0;
    return ({C:0,D:2,E:4,F:5,G:7,A:9,B:11}[m[1].toUpperCase()]+offset+12)%12;
  }
  const keyName = (k,m) => `${keys[k]} ${m==="major"?t("мажор","major"):t("мінор","minor")}`;
  function settings(x,a) {
    if(a.op==="tempo"){
      require(number(a.value,40,240),"Темп: 40–240 BPM.","Tempo: 40–240 BPM.");
      const old=x.bpm, ratio=a.value/old, affected=[],length=projectLength(x);
      if(ratio!==1){
        for(const lane of x.tracks.filter(k=>k.inst==="audio"))for(const n of [...lane.notes,...lane.takes])if(!n.sync){
          require(!lane.lock,`Зміна темпу змінить заблоковане аудіо: ${lane.name}.`,`Tempo would alter locked audio: ${lane.name}.`);
          require(n.s+n.d*ratio<=length+1e-6,"Кліп вийде за межі проєкту. Спочатку звільніть місце.","An audio clip would extend past the project. Make room first.");
          affected.push(n);
        }
        for(const n of new Set(affected))n.d*=ratio;
      }
      x.bpm=a.value;
      return summary(t("Темп","Tempo"),`${old} BPM`,`${a.value} BPM`,t(`${affected.length} аудіоподій збережуть тривалість у секундах; відтворення всього проєкту змінить темп.`,`${affected.length} audio events keep their duration in seconds; the project plays at the new tempo.`));
    }
    if(a.op==="swing"){
      require(number(a.value,0,48),"Свінг: 0–48%.","Swing: 0–48%.");
      const before=pct(x.swing||0);x.swing=a.value/100;
      return summary(t("Свінг проєкту","Project swing"),before,pct(x.swing),t("Ноти не пересуваються; зміниться відтворення непарних кроків.","Notes stay in place; playback offsets odd grid steps."));
    }
    require(["major","minor"].includes(a.mode),"Оберіть major або minor.","Choose major or minor.");
    const k=keyNumber(a.key),old=keyName(x.key,x.mode),delta=((k-x.key+18)%12)-6;
    let affected=0;
    if(k!==x.key||a.mode!==x.mode){
      for(const lane of x.tracks.filter(k=>!["audio","drum"].includes(k.inst))){
        const original=new Map(lane.notes.map(n=>[n,{s:n.s,n:n.n,d:n.d}]));
        for(const n of lane.notes.filter(n=>!n.src)){
          require(!lane.lock,`Тональність змінить заблоковані ноти: ${lane.name}.`,`Key change would alter locked notes: ${lane.name}.`);
          const v=n.n+delta;
          require(integer(v,0,127),"Нота вийде за межі MIDI 0–127.","A note would exceed MIDI 0–127.");
          n.n=a.mode===x.mode?v:nearest(v,k,a.mode);affected++;
        }
        noNewNoteCollisions(lane,original);
      }
      x.key=k;x.mode=a.mode;
    }
    return summary(t("Тональність проєкту","Project key"),old,keyName(k,a.mode),t(`${affected} наявних мелодичних нот; барабани й аудіо без змін.`,`${affected} existing melodic notes; drums and audio stay unchanged.`));
  }
  function addTrack(x,a) {
    require(["synth","fm","sample","drum","audio"].includes(a.inst),"Невідомий тип інструмента.","Unknown instrument type.");
    require(x.tracks.length<80,"Досягнуто 80 доріжок.","80 track limit reached.");
    require(a.name==null||typeof a.name==="string"&&a.name.length<=60&&!/[\x00-\x1f\x7f]/.test(a.name),"Назва: до 60 символів.","Name: up to 60 characters.");
    const label=a.name?.trim()||instruments[a.inst],lane=track(a.inst==="audio"?7:a.inst==="drum"?0:3,label,a.inst);
    if(a.inst==="drum"){lane.map=kit(3);lane.mix=.6;}
    if(a.inst==="sample")lane.sample=pool("Піаніно")[0].id;
    const before=x.tracks.length;x.tracks.push(lane);
    return summary(t("Нова порожня доріжка","New empty track"),before,x.tracks.length,`${label} · ${instruments[a.inst]}`);
  }
  // Same explicit/implicit MIDI-region boundaries as the arrangement view; pure
  // version accepts a cloned project rather than using the live global p.
  function regions(x,lane) {
    const list=[],occupied=new Set(lane.notes.map(n=>Math.floor(n.s/16)));
    const saved=new Map((Array.isArray(lane.regions)?lane.regions:[]).filter(r=>integer(r?.start,0,bars(x)-1)&&integer(r.bars,1,bars(x))).map(r=>[r.start,r.bars]));
    for(const z of x.sections){
      const end=z.start+z.bars;
      for(let start=z.start;start<end;){
        let next=start+1;
        if(saved.has(start))next=Math.min(end,start+saved.get(start));
        else if(occupied.has(start))while(next<end&&occupied.has(next)&&!saved.has(next))next++;
        else{start++;continue;}
        list.push({start,bars:next-start});start=next;
      }
    }
    return list;
  }
  const intersects = (a,b,c,d) => a<d-1e-6&&b>c+1e-6;
  function clip(x,a) {
    const {track:lane,name}=channel(x,a.track), max=bars(x), audio=lane.inst==="audio";
    require(["move","copy","split"].includes(a.action)&&integer(a.bar,1,max)&&integer(a.to,1,max),"Вкажіть дію та існуючі такти.","Choose an action and valid bars.");
    const point=(a.bar-1)*16,dest=(a.to-1)*16;
    const list=audio?lane.notes:regions(x,lane);
    const bounds=r=>audio?[r.s,r.s+r.d]:[r.start*16,(r.start+r.bars)*16];
    const found=list.filter(r=>{const [s,e]=bounds(r);return audio?intersects(s,e,point,point+16):s<=point&&point<e;});
    require(found.length===1,found.length?"У цьому такті кілька аудіокліпів. Оберіть однозначний такт.":"У вказаному такті немає кліпу.",found.length?"Multiple audio clips share that bar. Choose an unambiguous bar.":"No clip at the specified bar.");
    const r=found[0],[s,e]=bounds(r),title=`${name} · ${t("кліп","clip")}`;
    const inside=n=>audio?n===r:n.s>=s&&n.s<e;
    const group=lane.notes.filter(inside),other=list.filter(z=>z!==r),oldStart=Math.floor(s/16)+1,oldEnd=Math.ceil(e/16);
    const from=`${barText(oldStart)}–${oldEnd}`;
    if(a.action==="split"){
      require(dest>s&&dest<e,"Місце розрізу має бути всередині кліпу.","Split point must be inside the clip.");
      if(audio){
        const begin=r.from||0,end=r.to??(!r.sync?begin+r.d*unit(x):null);
        require(number(begin,0,3600)&&number(end,begin+1e-8,3600),"Спочатку задайте межі джерела синхронізованого аудіо.","Set source bounds for synchronized audio first.");
        const cut=begin+(end-begin)*(r.rev?e-dest:dest-s)/(e-s),right={...r,s:dest,d:e-dest};
        r.d=dest-s;
        if(r.rev){r.from=cut;right.to=cut;}else{r.to=cut;right.from=cut;}
        lane.notes.push(right);
      }else lane.regions=[...other,{start:r.start,bars:dest/16-r.start},{start:dest/16,bars:r.start+r.bars-dest/16}];
      return summary(title,from,`${t("Два кліпи; розріз на","Two clips; split at")} ${barText(a.to)}`,t("Матеріал збережено.","Material preserved."));
    }
    const duplicate=a.action==="copy",shift=dest-s,newEnd=e+shift;
    require(shift!==0&&dest>=0&&newEnd<=projectLength(x)+1e-6,"Потрібне інше вільне місце в проєкті.","Choose a different free location inside the project.");
    if(!audio)require(secAt(x,dest/16)===secAt(x,(newEnd-1e-6)/16),"MIDI-кліп має міститися в одній секції.","MIDI clip must fit in one section.");
    const occupied=duplicate?list:other;
    require(!occupied.some(z=>{const [a,b]=bounds(z);return intersects(dest,newEnd,a,b);}),"У місці призначення вже є кліп.","A clip occupies that destination.");
    if(!audio){
      // Do not truncate sustained notes or overwrite another note. Keep the
      // exact original lengths, even where they extend beyond the visual clip.
      const excluded=new Set(duplicate?[]:group), existing=lane.notes.filter(n=>!excluded.has(n));
      require(!group.some(n=>n.s+shift<0||n.s+shift+n.d>projectLength(x)+1e-6),"Ноти вийдуть за межі проєкту.","Notes would extend past the project.");
      const byPitch=new Map();for(const n of existing){const a=byPitch.get(n.n)||[];a.push(n);byPitch.set(n.n,a);}
      for(const [pitch,list] of byPitch){
        list.sort((a,b)=>a.s-b.s);let max=-Infinity;
        byPitch.set(pitch,list.map(n=>({s:n.s,end:max=Math.max(max,n.s+n.d)})));
      }
      for(const n of group){
        const existing=byPitch.get(n.n)||[],start=n.s+shift,end=start+n.d;
        let lo=0,hi=existing.length;
        while(lo<hi){const mid=(lo+hi)>>1;if(existing[mid].s<end-1e-6)lo=mid+1;else hi=mid;}
        require(lo===0||existing[lo-1].end<=start+1e-6,"Перенесення накладе ноти на наявні.","The destination would overlap existing notes.");
      }
      lane.regions=[...(duplicate?list:other),{start:dest/16,bars:r.bars}];
    }
    if(duplicate)for(const n of group)lane.notes.push({...n,s:n.s+shift});else for(const n of group)n.s+=shift;
    return summary(title,from,`${t(duplicate?"Копія на":"Перенесено до",duplicate?"Copy at":"Moved to")} ${barText(a.to)}`,t(`${group.length} ${audio?"аудіоподій (дублі не змінено)":"MIDI-нот"}; наявні події не перезаписані.`,`${group.length} ${audio?"audio events (alternate takes unchanged)":"MIDI notes"}; no existing events overwritten.`));
  }
  function noNewNoteCollisions(lane, before) {
    // Chords/polyphony are intentional. Detect only newly introduced same-pitch
    // overlaps, leaving any preexisting overlaps untouched; bound dense cases.
    const groups=new Map();let pairs=0;
    for(const n of lane.notes.filter(n=>!n.src)){const a=groups.get(n.n)||[];a.push(n);groups.set(n.n,a);}
    for(const group of groups.values()){
      if(!group.some(n=>{const b=before.get(n);return b.s!==n.s||b.n!==n.n;}))continue;
      group.sort((a,b)=>a.s-b.s);
      let active=[];
      for(const n of group){
        active=active.filter(m=>m.s+m.d>n.s+1e-6);
        for(const m of active){
          const a=before.get(n),b=before.get(m);
          require(++pairs<=500000,"Надто багато накладень. Звузьте діапазон.","Too many overlaps to validate. Narrow the range.");
          require(a.n===b.n&&intersects(a.s,a.s+a.d,b.s,b.s+b.d),"Ця дія створить накладання однакових нот. Змініть діапазон або сітку.","This edit would introduce same-pitch overlap. Change the range or grid.");
        }
        active.push(n);
      }
    }
  }
  function editNotes(x,a) {
    const {track:lane,name,notes,range}=midi(x,a),length=projectLength(x),n=notes.length;
    const original=new Map(lane.notes.map(n=>[n,{s:n.s,n:n.n,d:n.d}]));
    let changed=0,detail, title;
    if(a.op==="quantize"){
      require([.5,1,2,4].includes(a.grid),"Сітка: 0.5, 1, 2 або 4 кроки.","Grid: 0.5, 1, 2 or 4 steps.");
      for(const note of notes){
        const lo=Math.floor(note.s/16)*16;
        const hi=Math.floor(Math.min(lo+16-1e-6,length-note.d)/a.grid)*a.grid;
        require(hi>=lo,"Довгу ноту неможливо вирівняти без скорочення.","A sustained note cannot be snapped without shortening.");
        const s=Math.max(lo,Math.min(hi,Math.round(note.s/a.grid)*a.grid));
        if(s!==note.s){note.s=s;changed++;}
      }
      detail=t(`Сітка 1/${16/a.grid}; тривалості нот збережено.`,`Grid 1/${16/a.grid}; note lengths preserved.`);title=t("Квантизація","Quantize");
    } else if(a.op==="transpose"){
      require(lane.inst!=="drum","Не можна транспонувати MIDI-мапу ударних.","Drum MIDI maps cannot be transposed.");
      require(integer(a.semitones,-24,24)&&a.semitones!==0,"Транспозиція: −24…+24 півтони, крім 0.","Transpose: −24…+24 semitones, excluding 0.");
      require(notes.every(n=>integer(n.n+a.semitones,0,127)),"Нота вийде за межі MIDI 0–127.","A note would exceed MIDI 0–127.");
      for(const note of notes){note.n+=a.semitones;changed++;}
      detail=`${a.semitones>0?"+":""}${a.semitones} ${t("півтонів","semitones")}`;title=t("Транспозиція","Transpose");
    } else if(a.op==="velocity"){
      require(number(a.value,1,100),"Сила нот: 1–100%.","Velocity: 1–100%.");
      for(const note of notes)if(note.v!==a.value/100){note.v=a.value/100;changed++;}
      detail=t(`Сила вибраних нот: ${a.value}%.`,`Selected note velocity: ${a.value}%.`);title=t("Сила нот","Velocity");
    }else{
      require(["humanize","octave"].includes(a.kind),"Варіація: humanize або octave.","Variation: humanize or octave.");
      title=t("Варіація наявних нот","Existing-note variation");
      if(a.kind==="octave"){
        require(lane.inst!=="drum","Октавна варіація недоступна для ударних.","Octave variation is unavailable for drums.");
        const onsets=[...new Set(notes.map(n=>n.s))].sort((a,b)=>a-b), alternate=new Set(onsets.filter((_,i)=>onsets.length===1||i%2===1));
        for(const note of notes)if(alternate.has(note.s)){note.n+=note.n<=115?12:-12;changed++;}
        detail=t("Почергові вступи піднято на октаву (знижено за межами діапазону); нових нот немає.","Alternate onsets shifted an octave up (down at MIDI limit); no new notes.");
      }else{
        const shifts=[-.08,.05,-.03,.08],forces=[.96,1.04,.98,1.02];
        const ordered=[...notes].sort((a,b)=>a.s-b.s||a.n-b.n);
        for(let i=0;i<ordered.length;i++){
          const note=ordered[i],lo=Math.floor(note.s/16)*16, hi=Math.min(lo+16-1e-6,length-note.d);
          require(hi>=lo,"Довга нота вийде за межі проєкту.","A sustained note would extend past the project.");
          const s=Math.max(lo,Math.min(hi,note.s+shifts[i%4])),v=Math.max(.01,Math.min(1,note.v*forces[i%4]));
          if(s!==note.s||v!==note.v){note.s=s;note.v=v;changed++;}
        }
        detail=t("Невеликі детерміновані зміни часу (≤0,08 кроку) та сили (±4%); нових нот немає.","Small deterministic timing (≤0.08 step) and velocity (±4%) changes; no new notes.");
      }
    }
    if(a.op!=="velocity")noNewNoteCollisions(lane,original);
    return summary(`${name} · ${title}`,`${n} ${t("нот","notes")} · ${range}`,`${changed} ${t("змінено","edited")}`,detail);
  }
  function controls(x,a) {
    const {track:lane,name}=channel(x,a.track,a.op!=="automation");
    if(a.op==="mix"){
      const fields={gain:"vol",pan:"pan",mute:"mute",solo:"solo"};
      require(Object.hasOwn(fields,a.field),"Невідомий параметр мікшера.","Unknown mixer control.");
      const field=fields[a.field];
      require(a.track!=="master"||field==="vol","Невідомий параметр майстера.","Unknown master control.");
      const old=lane[field],bool=field==="mute"||field==="solo";
      require(bool?typeof a.value==="boolean":field==="vol"?number(a.value,0,135):number(a.value,-100,100),"Мікшер: гучність 0–135%, панорама −100…100%, mute/solo — true/false.","Mixer: gain 0–135%, pan −100…100%, mute/solo true/false.");
      lane[field]=bool?a.value:a.value/100;
      const display=n=>bool?(n?t("Увімкнено","On"):t("Вимкнено","Off")):pct(n);
      const l={vol:t("Гучність","Gain"),pan:t("Панорама","Pan"),mute:"Mute",solo:"Solo"};
      return summary(`${name} · ${l[field]}`,display(old),display(lane[field]),field==="vol"&&a.value>100?t("Підсилення понад 100%: перевірте піки перед експортом.","Gain above 100%: check peaks before export."):"");
    }
    if(a.op==="fx"){
      require(Object.hasOwn(fxnames,a.effect),"Невідомий ефект.","Unknown effect.");
      const eq=a.effect==="eq",lim=a.effect==="limit";
      require(number(a.value,eq?-12:lim?50:0,eq?12:100)&&(a.on===undefined||typeof a.on==="boolean"),"Ефект: 0–100%, лімітер 50–100%, EQ −12…12 дБ.","Effect: 0–100%, limiter 50–100%, EQ −12…12 dB.");
      const all=lane.rack.filter(f=>f.id===a.effect);
      require(all.length<=1,"У ланцюгу кілька таких ефектів. Виберіть конкретний у редакторі FX.","Multiple matching effects in the rack. Choose one in the FX editor.");
      require(all.length||lane.rack.length<128,"Ланцюг ефектів заповнений.","Effect rack is full.");
      const state=f=>f?`${eq?`${f.v} dB`:pct(f.v)} · ${f.on?t("Увімкнено","On"):t("Обійдено","Bypassed")}`:t("Відсутній","Not present");
      const before=state(all[0]),next={id:a.effect,v:eq?a.value:a.value/100,on:a.on??true};
      if(all.length)Object.assign(all[0],next);else lane.rack.push(lim?{...next,smooth:true}:next);
      return summary(`${name} · ${fxnames[a.effect]}`,before,state(next),a.track==="master"&&lim&&!next.on?t("Захист майстра обійдено. Перевірте піки перед експортом.","Master limiter bypassed. Check peaks before export."):t(all.length?"Змінено наявний ефект.":"Додано до кінця ланцюга.",all.length?"Updated existing effect.":"Added at the end of the rack."));
    }
    require(integer(a.bar,1,bars(x))&&number(a.value,0,150),"Автоматизація секції: такт проєкту й 0–150%.","Section automation: project bar and 0–150%.");
    const z=secAt(x,a.bar-1),before=pct(lane.auto[z.start]??1);lane.auto[z.start]=a.value/100;
    return summary(`${name} · ${t("Автоматизація гучності","Gain automation")}`,before,pct(lane.auto[z.start]),`${sectionLabel(z)} · ${t("такти","bars")} ${z.start+1}–${z.start+z.bars}`);
  }
  // Only the explicit local handoff preview can invoke these exact note and
  // instrument operations. Remote model schemas and text commands stay unchanged.
  function batchNotes(x,a){
    const {track:lane,name}=channel(x,a.track);
    require(lane.inst!=="audio", "Потрібна MIDI-доріжка.", "A MIDI track is required.");
    require(integer(a.from,1,bars(x))&&integer(a.to,a.from,bars(x))&&["append","replace"].includes(a.mode)&&Array.isArray(a.notes)&&a.notes.length<=2048,
      "Потрібен діапазон, append/replace, до 2048 нот.","Choose range, append/replace, up to 2048 notes.");
    const start=(a.from-1)*16,end=a.to*16;
    const valid=n=>obj(n)&&Object.keys(n).length===4&&["s","n","d","v"].every(k=>Object.hasOwn(n,k))&&integer(n.n,0,127)&&number(n.s,start,end-1e-6)&&number(n.d,.01,end-start)&&n.s+n.d<=end+1e-6&&number(n.v,.01,1);
    require(a.notes.every(valid)&& (a.notes.length||a.mode==="replace"),"Некоректна нота: MIDI 0–127, абсолютні кроки, тривалість і velocity 0.01–1.","Invalid note: MIDI 0–127, absolute steps, duration, velocity 0.01–1.");
    const removed=a.mode==="replace"?lane.notes.filter(n=>!n.src&&n.s>=start&&n.s<end):[];
    require(!removed.some(n=>n.s+n.d>end+1e-6),"Нота перетинає праву межу: розшир діапазон.","A note crosses the end boundary; expand the range.");
    const removedSet=new Set(removed), prior=lane.notes.filter(n=>!removedSet.has(n)), incoming=copy(a.notes), groups=new Map();
    for(const n of prior.filter(n=>!n.src).concat(incoming)){
      const arr=groups.get(n.n)||[];arr.push(n);groups.set(n.n,arr);
    }
    const newer=new Set(incoming);
    for(const group of groups.values()){
      group.sort((a,b)=>a.s-b.s);
      let allEnd=-Infinity,newEnd=-Infinity;
      for(const n of group){
        require(newer.has(n)?allEnd<=n.s+1e-6:newEnd<=n.s+1e-6,
          "Нові ноти перекривають однакову висоту.","New notes overlap an identical pitch.");
        allEnd=Math.max(allEnd,n.s+n.d);if(newer.has(n))newEnd=Math.max(newEnd,n.s+n.d);
      }
    }
    lane.notes=prior.concat(incoming).sort((a,b)=>a.s-b.s||a.n-b.n);
    return summary(name+" · MIDI",removed.length+" "+t("замінюваних нот","notes to replace"),incoming.length+" "+t("нових нот","new notes"),
      t("Такти ","Bars ")+a.from+"–"+a.to+" · "+a.mode+" · "+incoming.slice(0,8).map(n=>n.n+"@"+n.s+"+"+n.d).join(", ")+(incoming.length>8?"…":""));
  }
  function instrument(x,a){
    const {track:lane,name}=channel(x,a.track);
    require(["synth","fm","sample"].includes(lane.inst)&&["synth","fm","sample"].includes(a.inst),
      "Доступні synth, fm, sample на мелодичній MIDI-доріжці.","Use synth, fm or sample on a melodic MIDI track.");
    const old=lane.inst, waves=["sine","triangle","square","sawtooth"];
    for(const k of ["wave","second"])if(a[k]!==undefined)require(waves.includes(a[k]),"Невідома форма хвилі.","Unknown oscillator waveform.");
    for(const [k,min,max] of [["cut",100,20000],["detune",0,35],["attack",.001,1],["release",.01,4]])
      if(a[k]!==undefined)require(number(a[k],min,max),"Параметр інструмента поза межами.","Instrument parameter outside limits.");
    require(a.sample===undefined||a.inst==="sample"&&typeof a.sample==="string"&&/^v\d+$/.test(a.sample)&&Object.hasOwn(bank,a.sample),
      "Лише ID вбудованого семплу зі знімка.","Only a built-in sample ID from the snapshot.");
    require(a.inst!=="sample"||a.sample!==undefined||old==="sample"&&!!lane.sample,
      "Для sample потрібен ID вбудованого семплу.","Sample mode requires a built-in sample ID.");
    lane.inst=a.inst;
    if(a.sample!==undefined)lane.sample=a.sample;
    for(const k of ["wave","second","cut","detune","attack","release"])if(a[k]!==undefined)lane[k]=a[k];
    return summary(name+" · "+t("Інструмент","Instrument"),old,lane.inst,Object.entries(a).filter(([k])=>!["op","track","inst"].includes(k)).map(([k,v])=>k+"="+v).join(" · "));
  }
  function arrangeBlank(x,a){
    require(x.tracks.every(l=>!l.notes.length&&!l.takes.length&&!Object.keys(l.auto||{}).length&&!l.regions?.length)&&!Object.values(x.lyrics||{}).some(Boolean),
      "Аранжування доступне лише для порожнього проєкту.","Arrangement resizing is only available for an empty project.");
    require(Array.isArray(a.sections)&&a.sections.length>=1&&a.sections.length<=32&&a.sections.every(z=>obj(z)&&Object.keys(z).length===2&&["i","v","h","d","b","f"].includes(z.id)&&integer(z.bars,1,128)),
      "Секції: 1–32, id i/v/h/d/b/f, довжина в тактах.","Sections: 1–32, id i/v/h/d/b/f, length in bars.");
    const size=a.sections.reduce((n,z)=>n+z.bars,0),before=bars(x);
    require(size<=128,"Максимум 128 тактів.","Maximum 128 bars.");
    let start=0;x.sections=a.sections.map(z=>{const out={id:z.id,start,bars:z.bars};start+=z.bars;return out;});
    return summary(t("Аранжування","Arrangement"),before+" "+t("тактів","bars"),size+" "+t("тактів","bars"),a.sections.map(z=>z.id+":"+z.bars).join(" · "));
  }
  function drums(x,a){
    const {track:lane,name}=channel(x,a.track);
    require(lane.inst==="drum","Потрібна барабанна доріжка.","A drum track is required.");
    require(a.kit!==undefined||a.map!==undefined||a.mix!==undefined,"Вкажи kit, map або mix.","Choose kit, map or mix.");
    if(a.kit!==undefined)require(integer(a.kit,0,5),"Kit 0–5.","Kit 0–5.");
    if(a.mix!==undefined)require(number(a.mix,0,1),"Mix 0–1.","Mix 0–1.");
    if(a.map!==undefined)require(obj(a.map)&&Object.keys(a.map).length<=128&&Object.entries(a.map).every(([k,v])=>/^\d+$/.test(k)&&integer(+k,0,127)&&typeof v==="string"&&/^v\d+$/.test(v)&&Object.hasOwn(bank,v)),
      "Мапа барабанів: MIDI 0–127, вбудовані семпли.","Drum map: MIDI 0–127, built-in samples.");
    const before=Object.keys(lane.map).length;
    if(a.kit!==undefined)lane.map=kit(a.kit);
    if(a.map!==undefined)lane.map={...lane.map,...a.map};
    if(a.mix!==undefined)lane.mix=a.mix;
    return summary(name+" · Drums",before+" "+t("семплів","samples"),Object.keys(lane.map).length+" "+t("семплів","samples"),Object.entries(a).filter(([k])=>!["op","track"].includes(k)).map(([k,v])=>k+"="+JSON.stringify(v)).join(" · "));
  }
  function soundProfile(x,a){
    require(a.profile==="dark-trap"&&typeof applyTrapSound==="function",
      "Цей профіль недоступний у поточній збірці.","This sound profile is unavailable in this build.");
    require(x.tracks.length>=6&&x.tracks.slice(0,6).every(l=>!l.notes.length&&!l.takes.length&&!l.lock&&l.inst!=="audio")&&!x.master.lock,
      "Профіль потребує шести порожніх незаблокованих MIDI-доріжок.","Profile requires six empty, unlocked MIDI tracks.");
    applyTrapSound(x,[0,1,2,3,4,5],true);
    return summary(t("Профіль звучання","Sound profile"),t("Налаштування порожніх доріжок","Empty-track settings"),"Dark trap",t("Перші 6 доріжок та master: інструменти, мікс і FX. MIDI не створюється.","First six tracks and master: instruments, mix and FX. No MIDI generated."));
  }
  function preview(input,extended=false) {
    const ops=parse(input,extended),project=documentStore.project,state=JSON.stringify(project),next=copy(project),changes=[];
    for(const a of ops){
      const old=JSON.stringify(next),result=["tempo","key","swing"].includes(a.op)?settings(next,a):a.op==="track"?addTrack(next,a):a.op==="clip"?clip(next,a):a.op==="notes"?batchNotes(next,a):a.op==="instrument"?instrument(next,a):a.op==="arrangement"?arrangeBlank(next,a):a.op==="drums"?drums(next,a):a.op==="soundprofile"?soundProfile(next,a):["mix","fx","automation"].includes(a.op)?controls(next,a):editNotes(next,a);
      if(JSON.stringify(next)!==old)changes.push(Object.freeze(result));
    }
    require(changes.length&&JSON.stringify(next)!==state,"Команди не змінюють проєкт.","The commands make no project changes.");
    require(next.tracks.every(l=>l.notes.length<=100000&&l.takes.length<=10000)&&next.tracks.reduce((n,l)=>n+l.notes.length+l.takes.length,0)<=250000,"Забагато подій у проєкті.","Too many events in the project.");
    for(let i=0;i<project.tracks.length;i++)if(project.tracks[i].lock)require(same(project.tracks[i],next.tracks[i]),"Заблоковані доріжки не можна змінювати.","Locked tracks cannot be changed.");
    const plan=Object.freeze({summary:Object.freeze(changes),changes:changes.length});
    pending.set(plan,{project,revision:documentStore.revision,who:session(),state,next,extended});return plan;
  }
  function isCurrent(plan) {
    const a=plan&&pending.get(plan);
    return !!a&&documentStore.project===a.project&&documentStore.revision===a.revision&&session()===a.who&&JSON.stringify(documentStore.project)===a.state;
  }
  function cancel(plan) {if(plan)pending.delete(plan);}
  function apply(plan) {
    require(isCurrent(plan),"Проєкт змінився або план уже використано. Створіть новий перегляд.","The project changed or the plan was already used. Preview again.");
    require(typeof rec==="undefined"||rec?.state!=="recording","Завершіть запис перед застосуванням.","Finish recording before applying edits.");
    const a=pending.get(plan),next=copy(a.next),before=documentStore.revision;
    pending.delete(plan);
    const armed=typeof armedTrack!=="undefined"?documentStore.project.tracks.indexOf(armedTrack):-1;
    commit(a.extended?t("Keks · локальні правки","Keks · local edits"):t("CoProducer · правки студії","CoProducer · studio edits"),target=>{
      if(typeof armedTrack!=="undefined")armedTrack=target.tracks[armed]||null;
      editorSelection.reset(editorSelection.track);
    },false,next);
    require(documentStore.project===next&&documentStore.revision===before+1,"Не вдалося застосувати зміни.","Could not apply the changes.");
    return true;
  }
  return {parse,preview,isCurrent,cancel,apply};
})();
