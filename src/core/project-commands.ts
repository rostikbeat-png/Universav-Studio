import { keys, nearest } from './music-theory.ts';
import { bars, secAt, unit } from './project-time.ts';
import { copySectionToEnd } from './clip-regions.ts';
import { crossesBar, cutAudioAt, deleteSection, insertBars, keepInSong, resizeSection, shiftSection } from './section-edits.ts';

type Song = import('./project.d.ts').Project;
type Section = import('./project.d.ts').Section;
type Track = import('./project.d.ts').Track;
type Note = import('./project.d.ts').Note;
type Span = { start: number; bars: number };
// Commands come from text, from a model or from a file, so nothing is known about the values.
type Command = { op: string } & Partial<Record<
  'action' | 'bar' | 'bars' | 'effect' | 'field' | 'from' | 'grid' | 'inst' | 'key' | 'kind' | 'kit' | 'mode' | 'name' | 'notes' | 'on' |
  'seconds' | 'section' | 'sections' | 'semitones' | 'side' | 'sound' | 'title' | 'to' | 'track' | 'value' | 'variation', unknown>>;

// Text commands and the edits of notes, clips, tempo and key that they make. An edit changes the project
// that it gets, so give it a copy. `t` returns the text in the language of the interface.
export function createProjectCommands(t: (uk: string, en: string) => string) {
  function require(condition: unknown,uk: string,en: string): asserts condition {if(!condition)throw Error(t(uk,en));}
  const integer = (n: unknown,min: number,max: number): n is number => typeof n==="number"&&Number.isInteger(n)&&n>=min&&n<=max;
  const number = (n: unknown,min: number,max: number): n is number => typeof n==="number"&&Number.isFinite(n)&&n>=min&&n<=max;
  const obj = (v: unknown): v is Record<string,unknown> => !!v&&typeof v==="object"&&!Array.isArray(v);
  const pct = (n: number) => `${Math.round(n*10000)/100}%`;
  const barText = (n: number) => `${t("такт","bar")} ${n}`;
  const summary = (title: string,before: string|number,after: string|number,detail="") => ({title,before:String(before),after:String(after),detail:String(detail)});
  const unknown = () => Error(t("Невідома команда. Оберіть дію або використайте показаний формат.","Unknown command. Choose an action or use the displayed format."));
  const projectLength = (x: Song) => bars(x)*16;
  const rules: Record<string,string[]> = {
    tempo:["value"],key:["key","mode"],swing:["value"],track:["inst","name"],
    clip:["action","track","bar","to"],quantize:["track","grid","from","to"],
    transpose:["track","semitones","from","to"],velocity:["track","value","from","to"],
    variation:["track","kind","from","to"],mix:["track","field","value"],
    fx:["track","effect","value","on"],automation:["track","bar","value"],
    section:["action","section","to","bars","kind","variation","title"],dropout:["track","action","from","to"],
    sound:["track","sound"],kit:["track","kit"],fade:["track","bar","side","seconds"],rename:["track","name"]
  };
  // A word that is not in a list must stay unknown, also "constructor".
  const words = (list: Record<string,string>): Record<string,string> => Object.assign(Object.create(null),list);
  const short = words({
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
  });
  const kindWords = words({intro:"intro",вступ:"intro",verse:"verse",куплет:"verse",chorus:"chorus",hook:"chorus",приспів:"chorus",
    drop:"drop",дроп:"drop",bridge:"bridge",бридж:"bridge",outro:"outro",фінал:"outro"});
  const soundWords = words({synth:"synth",синтезатор:"synth",fm:"fm",piano:"piano",піаніно:"piano",organ:"organ",орган:"organ",
    bells:"bells",дзвони:"bells",harp:"harp",арфа:"harp",flute:"flute",флейта:"flute",trumpet:"trumpet",труба:"trumpet",
    strings:"strings",струнні:"strings",violin:"violin",скрипка:"violin",cello:"cello",віолончель:"cello",
    contrabass:"contrabass",контрабас:"contrabass"});
  const fxAliases = words({eq:"eq",еквалайзер:"eq",comp:"comp",compressor:"comp",компресор:"comp",drive:"drive",saturation:"drive",сатурація:"drive",
    crush:"crush",bitcrush:"crush",chorus:"chorus",хорус:"chorus",flanger:"flanger",фленжер:"flanger",phaser:"phaser",фейзер:"phaser",
    delay:"delay",дилей:"delay",verb:"verb",reverb:"verb",реверберація:"verb",limit:"limit",limiter:"limit",лімітер:"limit"});
  const unquoted = (name: string) => name.trim().replace(/^["«“](.*)["»”]$/u,"$1");
  function sectionLine(section: number,body: string): Command {
    const base={op:"section",section};
    let m=/^(?:move|перенеси)\s+(?:(?:to|at|на|в|у)\s+)?(\d+)$/iu.exec(body);
    if(m)return {...base,action:"move",to:+m[1]};
    m=/^(?:copy|duplicate|копіюй|дублюй)(?:\s+(?:(?:to|at|на|в|у)\s+)?(\d+))?(?:\s+(humanize|гуманізація|octave|октава))?$/iu.exec(body);
    if(m)return {...base,action:"copy",to:m[1]?+m[1]:section+1,variation:m[2]?short[m[2].toLowerCase()]:"none"};
    if(/^(?:remove|delete|видали|прибери)$/iu.test(body))return {...base,action:"remove"};
    m=/^(?:resize|length|bars|довжина|такти)\s+(?:(?:to|на|до)\s+)?(\d+)$/iu.exec(body);
    if(m)return {...base,action:"resize",bars:+m[1]};
    m=/^(?:kind|type|тип)\s+(\S+)$/iu.exec(body);
    if(m)return {...base,action:"kind",kind:kindWords[m[1].toLowerCase()]};
    m=/^(?:rename|назва|назви|перейменуй)\s+(.+)$/iu.exec(body);
    if(m)return {...base,action:"title",title:unquoted(m[1])};
    throw unknown();
  }
  function parseLine(text: string): Command {
    let line=text.trim().replace(/^(?:set|change|встанови|зміни|зроби)\s+/iu,"");
    let m=/^(tempo|bpm|темп|swing|свінг)\s+(?:(?:to|на|до)\s+)?(\d+(?:\.\d+)?)\s*(?:bpm|%)?$/iu.exec(line);
    if(m)return {op:short[m[1].toLowerCase()],value:+m[2]};
    m=/^(?:key|тональність)\s+(?:(?:to|на|до)\s+)?([a-g][#♯b♭]?)\s+(minor|major|мінор|мажор)$/iu.exec(line);
    if(m)return {op:"key",key:m[1],mode:/^(?:major|мажор)$/iu.test(m[2])?"major":"minor"};
    m=/^(?:add\s+track|додай\s+доріжку)\s+(\S+)(?:\s+(.+))?$/iu.exec(line);
    if(m)return {op:"track",inst:short[m[1].toLowerCase()],name:m[2]||""};
    m=/^(?:clip|кліп)\s+#?(\d+)\s+(move|copy|split|перенеси|копіюй|розріж)\s+(\d+)\s+(?:to|at|у|на|до|в)\s+(\d+)$/iu.exec(line);
    if(m)return {op:"clip",action:short[m[2].toLowerCase()],track:+m[1],bar:+m[3],to:+m[4]};
    m=/^(?:add|insert|додай|встав)\s+(?:section|секцію)\s+(\S+)\s+(\d+)(?:\s+(?:bars?|такти?|тактів))?(?:\s+(?:at|to|на|в|у)\s+(\d+))?$/iu.exec(line);
    if(m)return {op:"section",action:"insert",kind:kindWords[m[1].toLowerCase()],bars:+m[2],...(m[3]?{to:+m[3]}:{})};
    // "Move section 2 to 4" is the same command as "section 2 move to 4".
    m=/^(move|copy|duplicate|remove|delete|resize|rename|перенеси|копіюй|дублюй|видали|прибери|назви|перейменуй)\s+(?:section|секцію)\s+#?(\d+)(?:\s+(.+))?$/iu.exec(line);
    if(m)return sectionLine(+m[2],m[1]+(m[3]?" "+m[3]:""));
    m=/^(?:section|секція|секцію)\s+#?(\d+)\s+(.+)$/iu.exec(line);
    if(m)return sectionLine(+m[1],m[2]);
    m=/^(?:rename|назви|перейменуй)\s+(?:(project|проєкт)|(?:track|доріжку)\s+#?(\d+))\s+(.+)$/iu.exec(line);
    if(m)return {op:"rename",track:m[1]?"project":+m[2],name:unquoted(m[3])};
    m=/^(?:(?:track|доріжка)\s+)?#?(\d{1,2}|master|майстер)\s+(.+)$/iu.exec(line);
    if(!m)throw unknown();
    const target=short[m[1].toLowerCase()]==="master"?"master":+m[1];
    let body=m[2], span: {from?: number; to?: number}={};
    m=/^(?:rename|назва|назви)\s+(.+)$/iu.exec(body);
    if(m)return {op:"rename",track:target,name:unquoted(m[1])};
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
    m=/^(?:(drop\s*out|вимкни)|bring\s+back|поверни)$/iu.exec(body);
    if(m)return {op:"dropout",track:target,action:m[1]?"drop":"restore",...span};
    m=/^(?:instrument|інструмент)\s+(\S+)$/iu.exec(body);
    if(m&&!range)return {op:"sound",track:target,sound:soundWords[m[1].toLowerCase()]};
    m=/^(?:kit|кіт|набір)\s+(\d+)$/iu.exec(body);
    if(m&&!range)return {op:"kit",track:target,kit:+m[1]};
    m=/^(?:fade\s+(?:(in)|out)|(поява)|згасання)\s+(\d+(?:\.\d+)?)\s*(?:s|с)?$/iu.exec(body);
    if(m&&span.from===span.to)return {op:"fade",track:target,bar:span.from,side:m[1]||m[2]?"in":"out",seconds:+m[3]};
    throw unknown();
  }
  const handoffRules: Record<string,string[]>={soundprofile:["profile"],arrangement:["sections"],drums:["track","kit","map","mix"],notes:["track","from","to","mode","notes"],instrument:["track","inst","sample","wave","second","cut","detune","attack","release"]};
  // Every field name is checked here. The values are checked by the edit that uses them.
  const allowed = (a: unknown,extended: boolean): a is Command => {
    if(!obj(a))return false;
    const op=String(a.op),permitted=extended&&Object.hasOwn(handoffRules,op)?handoffRules:rules;
    return Object.hasOwn(permitted,op)&&!Object.keys(a).some(k=>k!=="op"&&!permitted[op].includes(k));
  };
  function parse(input: unknown,extended=false): Command[] {
    let list: unknown[];
    if(typeof input==="string"){
      require(input.length<=1600,"Скоротіть команди до 1600 символів.","Shorten the commands to 1600 characters.");
      list=input.split(/[;\n]+/).filter(s=>s.trim()).map(parseLine);
    } else list=Array.isArray(input)?[...input]:[input];
    require(list.length>0&&list.length<=16,"Вкажіть 1–16 команд.","Enter 1–16 commands.");
    if(!list.every((a): a is Command=>allowed(a,extended)))throw unknown();
    return structuredClone(list);
  }
  function channel(x: Song,index: unknown): {track: Track; name: string};
  function channel(x: Song,index: unknown,allowMaster: boolean): {track: Track|Song["master"]; name: string};
  function channel(x: Song,index: unknown,allowMaster=false) {
    if(index==="master"&&allowMaster)return {track:x.master,name:t("Майстер","Master")};
    require(integer(index,1,x.tracks.length),"Вкажіть дійсний номер доріжки.","Choose a valid track number.");
    const track=x.tracks[index-1],name=`${index} · ${track.name}`;
    require(!track.lock,`Доріжку заблоковано: ${name}`,`Locked track: ${name}`);
    return {track,name};
  }
  function midi(x: Song,a: Command) {
    const {track,name}=channel(x,a.track);
    require(track.inst!=="audio","Ця дія доступна лише для MIDI-доріжки.","This action requires a MIDI track.");
    const first=a.from??1,last=a.to??bars(x);
    require(integer(first,1,bars(x))&&integer(last,first,bars(x)),"Вкажіть дійсний діапазон тактів.","Choose a valid bar range.");
    const notes=track.notes.filter(n=>!n.src&&n.s>=(first-1)*16&&n.s<last*16);
    require(notes.length,"У цьому діапазоні немає MIDI-нот.","No MIDI notes in this range.");
    return {track,name,notes,range:`${t("Такти","Bars")} ${first}–${last}`};
  }
  const naturals: Record<string,number> = {C:0,D:2,E:4,F:5,G:7,A:9,B:11};
  function keyNumber(k: unknown) {
    const m=/^([A-G])([#♯b♭]?)$/i.exec(String(k??""));
    require(m,"Тональність: C–B, дієз або бемоль.","Key: C–B, optionally sharp or flat.");
    const offset=m[2]==="#"||m[2]==="♯"?1:m[2]?-1:0;
    return (naturals[m[1].toUpperCase()]+offset+12)%12;
  }
  const keyName = (k: number,m: Song["mode"]) => `${keys[k]} ${m==="major"?t("мажор","major"):t("мінор","minor")}`;
  function settings(x: Song,a: Command) {
    if(a.op==="tempo"){
      require(number(a.value,40,240),"Темп: 40–240 BPM.","Tempo: 40–240 BPM.");
      const old=x.bpm, ratio=a.value/old, affected: Note[]=[],length=projectLength(x);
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
    require(a.mode==="major"||a.mode==="minor","Оберіть major або minor.","Choose major or minor.");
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
  // Same explicit/implicit MIDI-region boundaries as the arrangement view; pure
  // version accepts a cloned project rather than using the live global p.
  function regions(x: Song,lane: Track) {
    const list: Span[]=[],occupied=new Set(lane.notes.map(n=>Math.floor(n.s/16)));
    const saved=new Map((Array.isArray(lane.regions)?lane.regions:[]).filter(r=>integer(r?.start,0,bars(x)-1)&&integer(r.bars,1,bars(x))).map(r=>[r.start,r.bars]));
    for(const z of x.sections){
      const end=z.start+z.bars;
      for(let start=z.start;start<end;){
        let next=start+1;
        if(saved.has(start))next=Math.min(end,start+saved.get(start)!);
        else if(occupied.has(start))while(next<end&&occupied.has(next)&&!saved.has(next))next++;
        else{start++;continue;}
        list.push({start,bars:next-start});start=next;
      }
    }
    return list;
  }
  const intersects = (a: number,b: number,c: number,d: number) => a<d-1e-6&&b>c+1e-6;
  function clip(x: Song,a: Command) {
    const {track:lane,name}=channel(x,a.track), max=bars(x), audio=lane.inst==="audio";
    require((a.action==="move"||a.action==="copy"||a.action==="split")&&integer(a.bar,1,max)&&integer(a.to,1,max),"Вкажіть дію та існуючі такти.","Choose an action and valid bars.");
    const point=(a.bar-1)*16,dest=(a.to-1)*16;
    const list: {s: number; e: number; note?: Note; region?: Span}[]=audio?lane.notes.map(note=>({s:note.s,e:note.s+note.d,note})):
      regions(x,lane).map(region=>({s:region.start*16,e:(region.start+region.bars)*16,region}));
    const found=list.filter(({s,e})=>audio?intersects(s,e,point,point+16):s<=point&&point<e);
    require(found.length===1,found.length?"У цьому такті кілька аудіокліпів. Оберіть однозначний такт.":"У вказаному такті немає кліпу.",found.length?"Multiple audio clips share that bar. Choose an unambiguous bar.":"No clip at the specified bar.");
    const r=found[0],{s,e,note,region}=r,title=`${name} · ${t("кліп","clip")}`;
    const inside=(n: Note)=>audio?n===note:n.s>=s&&n.s<e;
    const group=lane.notes.filter(inside),other=list.filter(z=>z!==r),
      areas=(clips: typeof list)=>clips.flatMap(z=>z.region??[]),oldStart=Math.floor(s/16)+1,oldEnd=Math.ceil(e/16);
    const from=`${barText(oldStart)}–${oldEnd}`;
    if(a.action==="split"){
      require(dest>s&&dest<e,"Місце розрізу має бути всередині кліпу.","Split point must be inside the clip.");
      if(note){
        const begin=note.from||0,end=note.to??(!note.sync?begin+note.d*unit(x):null);
        require(number(begin,0,3600)&&number(end,begin+1e-8,3600),"Спочатку задайте межі джерела синхронізованого аудіо.","Set source bounds for synchronized audio first.");
        const cut=begin+(end-begin)*(note.rev?e-dest:dest-s)/(e-s),right: Note={...note,s:dest,d:e-dest};
        note.d=dest-s;
        if(note.rev){note.from=cut;right.to=cut;}else{note.to=cut;right.from=cut;}
        lane.notes.push(right);
      }else if(region)lane.regions=[...areas(other),{start:region.start,bars:dest/16-region.start},{start:dest/16,bars:region.start+region.bars-dest/16}];
      return summary(title,from,`${t("Два кліпи; розріз на","Two clips; split at")} ${barText(a.to)}`,t("Матеріал збережено.","Material preserved."));
    }
    const duplicate=a.action==="copy",shift=dest-s,newEnd=e+shift;
    require(shift!==0&&dest>=0&&newEnd<=projectLength(x)+1e-6,"Потрібне інше вільне місце в проєкті.","Choose a different free location inside the project.");
    if(!audio)require(secAt(x,dest/16)===secAt(x,(newEnd-1e-6)/16),"MIDI-кліп має міститися в одній секції.","MIDI clip must fit in one section.");
    const occupied=duplicate?list:other;
    require(!occupied.some(z=>intersects(dest,newEnd,z.s,z.e)),"У місці призначення вже є кліп.","A clip occupies that destination.");
    if(region){
      // Do not truncate sustained notes or overwrite another note. Keep the
      // exact original lengths, even where they extend beyond the visual clip.
      const excluded=new Set(duplicate?[]:group), existing=lane.notes.filter(n=>!excluded.has(n));
      require(!group.some(n=>n.s+shift<0||n.s+shift+n.d>projectLength(x)+1e-6),"Ноти вийдуть за межі проєкту.","Notes would extend past the project.");
      const byPitch=new Map<number,Note[]>(),busy=new Map<number,{s: number; end: number}[]>();for(const n of existing){const a=byPitch.get(n.n)||[];a.push(n);byPitch.set(n.n,a);}
      for(const [pitch,list] of byPitch){
        list.sort((a,b)=>a.s-b.s);let max=-Infinity;
        busy.set(pitch,list.map(n=>({s:n.s,end:max=Math.max(max,n.s+n.d)})));
      }
      for(const n of group){
        const existing=busy.get(n.n)||[],start=n.s+shift,end=start+n.d;
        let lo=0,hi=existing.length;
        while(lo<hi){const mid=(lo+hi)>>1;if(existing[mid].s<end-1e-6)lo=mid+1;else hi=mid;}
        require(lo===0||existing[lo-1].end<=start+1e-6,"Перенесення накладе ноти на наявні.","The destination would overlap existing notes.");
      }
      lane.regions=[...areas(duplicate?list:other),{start:dest/16,bars:region.bars}];
    }
    if(duplicate)for(const n of group)lane.notes.push({...n,s:n.s+shift});else for(const n of group)n.s+=shift;
    return summary(title,from,`${t(duplicate?"Копія на":"Перенесено до",duplicate?"Copy at":"Moved to")} ${barText(a.to)}`,t(`${group.length} ${audio?"аудіоподій (дублі не змінено)":"MIDI-нот"}; наявні події не перезаписані.`,`${group.length} ${audio?"audio events (alternate takes unchanged)":"MIDI notes"}; no existing events overwritten.`));
  }
  const sectionKinds: Record<string,Section["id"]> = {intro:"i",verse:"v",chorus:"h",drop:"d",bridge:"b",outro:"f"};
  const kindNames: Record<Section["id"],[string,string]> = {i:["Вступ","Intro"],v:["Куплет","Verse"],h:["Приспів","Chorus"],
    d:["Дроп","Drop"],b:["Бридж","Bridge"],f:["Фінал","Outro"]};
  const sectionName = (z: Section) => z.title||(z.plain?t("Аранжування","Arrangement"):t(...kindNames[z.id]));
  const sectionFields: Record<string,string[]> = {move:["section","to"],copy:["section","to","variation"],remove:["section"],
    resize:["section","bars"],insert:["to","bars","kind"],kind:["section","kind"],title:["section","title"]};
  // Sections of the song. Whatever starts in a section goes with it, audio clips are cut at its edges.
  function section(x: Song,a: Command) {
    const count=x.sections.length,total=bars(x),action=String(a.action);
    require(Object.hasOwn(sectionFields,action)&&Object.keys(a).every(k=>k==="op"||k==="action"||sectionFields[action].includes(k)),
      "Секція: перенести, копіювати, видалити, змінити довжину, тип чи назву, вставити.","Section: move, copy, remove, resize, change its kind or name, insert.");
    const locked=x.tracks.flatMap((lane,i)=>lane.lock?[{lane,name:`${i+1} · ${lane.name}`,state:JSON.stringify(lane)}]:[]);
    const span=(z: Section)=>`${z.start+1}–${z.start+z.bars}`,place=(z: Section)=>`№ ${x.sections.indexOf(z)+1} · ${t("такти","bars")} ${span(z)}`;
    const cutAt=(...edges: number[])=>edges.reduce((sum,edge)=>{
      if(edge<=0||edge>=bars(x))return sum;
      for(const lane of x.tracks)checkCut(lane,edge);
      return sum+cutAudioAt(x,edge);
    },0);
    const enough=(more: number)=>require(total+more<=512&&count<512,"Максимум 512 тактів у проєкті.","A project has at most 512 bars.");
    const position=(n: unknown,max: number)=>{
      require(integer(n,1,max),`Місце секції: 1–${max}.`,`Section position: 1–${max}.`);return n-1;
    };
    const finish=(title: string,before: string,after: string,notes: (string|false)[])=>{
      for(const {lane,name,state} of locked)
        require(JSON.stringify(lane)===state,`Зміна секцій змінить заблоковану доріжку: ${name}.`,`The section change would alter a locked track: ${name}.`);
      return summary(title,before,after,notes.filter(Boolean).join(" "));
    };
    const cutText=(n: number)=>n>0&&t(`Розрізано аудіокліпів на межах: ${n}, звук той самий.`,`Audio clips cut at the edges: ${n}, the sound stays the same.`);
    const heldText=(n: number)=>n>0&&t(`Скорочено довгих нот: ${n}.`,`Held notes shortened: ${n}.`);
    if(action==="insert"){
      require(typeof a.kind==="string"&&Object.hasOwn(sectionKinds,a.kind),"Тип секції: вступ, куплет, приспів, дроп, бридж, фінал.","Section kind: intro, verse, chorus, drop, bridge, outro.");
      require(integer(a.bars,1,512),"Довжина секції: 1–512 тактів.","Section length: 1–512 bars.");
      const at=position(a.to??count+1,count+1),size=a.bars;
      enough(size);
      const cuts=cutAt(x.sections[at]?.start??total);
      insertBars(x,at,sectionKinds[a.kind],size);
      const z=x.sections[at];
      return finish(`${t("Нова порожня секція","New empty section")} · ${sectionName(z)}`,`${total} ${t("тактів","bars")}`,`${bars(x)} ${t("тактів","bars")}`,[place(z)+".",cutText(cuts)]);
    }
    require(integer(a.section,1,count),`Секція: 1–${count}.`,`Section: 1–${count}.`);
    const i=a.section-1,z=x.sections[i],title=`${t("Секція","Section")} ${i+1} · ${sectionName(z)}`,before=place(z);
    if(action==="kind"){
      require(typeof a.kind==="string"&&Object.hasOwn(sectionKinds,a.kind),"Тип секції: вступ, куплет, приспів, дроп, бридж, фінал.","Section kind: intro, verse, chorus, drop, bridge, outro.");
      const old=sectionName(z);z.id=sectionKinds[a.kind];
      if(z.plain)z.plain=false;
      return finish(`${title} · ${t("тип","kind")}`,old,t(...kindNames[z.id]),[!!z.title&&t("Власна назва секції залишиться.","The section keeps its own name.")]);
    }
    if(action==="title"){
      const old=sectionName(z);z.title=label(a.title,50);
      return finish(`${title} · ${t("назва","name")}`,old,z.title,[]);
    }
    if(action==="move"){
      const to=position(a.to,count);
      if(to===i)return finish(title,before,before,[]);
      const cuts=cutAt(z.start,z.start+z.bars,x.sections[to].start+(to>i?x.sections[to].bars:0));
      const {held}=keepInSong(x,()=>shiftSection(x,i,to));
      return finish(`${title} · ${t("перенести","move")}`,before,place(z),[t("Ноти, кліпи, гучність і текст переносяться разом.","Notes, clips, volume and lyrics move with it."),cutText(cuts),heldText(held)]);
    }
    if(action==="copy"){
      const to=position(a.to??i+2,count+1),variation=a.variation??"none";
      require(variation==="none"||variation==="humanize"||variation==="octave","Варіація: humanize або octave.","Variation: humanize or octave.");
      enough(z.bars);
      const cuts=cutAt(z.start,z.start+z.bars,x.sections[to]?.start??total);
      const {held}=keepInSong(x,()=>{copySectionToEnd(x,i);shiftSection(x,count,to);});
      const made=x.sections[to],from=made.start*16,end=from+made.bars*16,plain: string[]=[];
      let changed=0;
      if(variation!=="none")x.tracks.forEach((lane,k)=>{
        if(lane.lock||lane.inst==="audio"||!lane.notes.some(n=>!n.src&&n.s>=from&&n.s<end))return;
        const kept=lane.notes;lane.notes=structuredClone(kept);
        try{editNotes(x,{op:"variation",track:k+1,kind:variation,from:made.start+1,to:made.start+made.bars});changed++;}
        catch{lane.notes=kept;plain.push(`${k+1} · ${lane.name}`);}
      });
      return finish(`${title} · ${t("копія","copy")}`,before,`${t("копія","copy")}: ${place(made)}`,[
        t("Оригінал залишається.","The original stays."),cutText(cuts),heldText(held),
        changed>0&&`${t("Варіація","Variation")} ${variation==="octave"?t("октава","octave"):t("гуманізація","humanize")}: ${changed} ${t("доріжок","tracks")}.`,
        plain.length>0&&`${t("Без варіації","Without variation")}: ${plain.join(", ")}.`]);
    }
    const deleted=({lost,shorter,words}: ReturnType<typeof deleteSection>)=>{
      const list=lost.flatMap(({notes,takes},k)=>notes||takes?[`${k+1} · ${x.tracks[k].name} — ${[
        notes&&`${x.tracks[k].inst==="audio"?t("аудіокліпи","audio clips"):t("ноти","notes")}: ${notes}`,takes&&`${t("дублі","takes")}: ${takes}`].filter(Boolean).join(", ")}`]:[]);
      return [list.length?`${t("Буде видалено","To be deleted")}: ${list.join("; ")}.`:t("Нот і кліпів тут немає, нічого не видаляється.","No notes or clips here, nothing is deleted."),
        words&&t("Текст секції теж буде видалено.","The lyrics of the section are deleted too."),heldText(shorter)];
    };
    if(action==="remove"){
      require(count>1,"Остання секція має залишитися.","The last section has to stay.");
      const cuts=cutAt(z.start,z.start+z.bars),{result,held}=keepInSong(x,()=>deleteSection(x,i));
      return finish(`${title} · ${t("видалити","remove")}`,before,`${bars(x)} ${t("тактів у проєкті","bars in the project")}`,[...deleted(result),heldText(held),cutText(cuts)]);
    }
    require(integer(a.bars,1,512),"Довжина секції: 1–512 тактів.","Section length: 1–512 bars.");
    const size=a.bars,old=z.bars;
    if(size===old)return finish(title,before,before,[]);
    require(total+size-old<=512,"Максимум 512 тактів у проєкті.","A project has at most 512 bars.");
    const cuts=cutAt(z.start+Math.min(size,old),z.start+old),{result,held}=keepInSong(x,()=>resizeSection(x,i,size));
    return finish(`${title} · ${t("довжина","length")}`,`${old} ${t("тактів","bars")}`,`${size} ${t("тактів","bars")}`,[
      ...(size<old?deleted(result):[t("Нові такти порожні.","The new bars are empty.")]),heldText(held),cutText(cuts)]);
  }
  function checkCut(lane: Track,bar: number) {
    require(!lane.notes.some(n=>crossesBar(n,bar)&&n.sync&&n.to===undefined),
      `Спочатку задайте межі джерела синхронізованого аудіо: ${lane.name}.`,`Set source bounds for synchronized audio first: ${lane.name}.`);
  }
  function label(name: unknown,max: number) {
    require(typeof name==="string"&&name.trim()&&name.trim().length<=max&&!/[\x00-\x1f\x7f]/.test(name),`Назва: 1–${max} символів.`,`Name: 1–${max} characters.`);
    return name.trim();
  }
  // Silences what starts in the bars and brings it back. Nothing is deleted.
  function dropout(x: Song,a: Command) {
    const {track:lane,name}=channel(x,a.track),total=bars(x),restore=a.action==="restore";
    const first=a.from??(restore?1:undefined),last=a.to??(restore?total:undefined);
    require(restore||a.action==="drop","Вкажіть: вимкнути партію чи повернути.","Choose to drop the part out or to bring it back.");
    require(integer(first,1,total)&&integer(last,first,total),"Вкажіть дійсний діапазон тактів.","Choose a valid bar range.");
    const start=(first-1)*16,end=last*16;
    let cuts=0;
    if(!restore)for(const edge of [first-1,last])if(edge>0&&edge<total){checkCut(lane,edge);cuts+=cutAudioAt(x,edge,[lane]);}
    const events=lane.notes.filter(n=>n.s>=start&&n.s<end&&!!n.muted===restore),held=lane.notes.filter(n=>!n.muted&&n.s<start&&n.s+n.d>start+1e-6).length;
    for(const n of events)if(restore)delete n.muted;else n.muted=true;
    const what=lane.inst==="audio"?t("аудіокліпів","audio clips"):t("нот","notes");
    return summary(`${name} · ${t("Такти","Bars")} ${first}–${last}`,restore?t("Без звуку","Silent"):t("Грає","Plays"),restore?t("Грає","Plays"):t("Без звуку","Silent"),[
      `${events.length} ${what}; ${t("нічого не видалено","nothing is deleted")}.`,
      cuts>0&&t(`Розрізано аудіокліпів на межах: ${cuts}, звук той самий.`,`Audio clips cut at the edges: ${cuts}, the sound stays the same.`),
      !restore&&held>0&&t(`Почалися раніше й дозвучать: ${held}.`,`Started earlier and ring on: ${held}.`)].filter(Boolean).join(" "));
  }
  function fade(x: Song,a: Command) {
    const {track:lane,name}=channel(x,a.track);
    require(lane.inst==="audio","Поява і згасання доступні лише для аудіокліпів.","Fades are available for audio clips only.");
    require((a.side==="in"||a.side==="out")&&number(a.seconds,0,30)&&integer(a.bar,1,bars(x)),"Вкажіть такт кліпу та 0–30 секунд.","Choose the bar of the clip and 0–30 seconds.");
    const point=(a.bar-1)*16,found=lane.notes.filter(n=>n.s<point+16-1e-6&&n.s+n.d>point+1e-6);
    require(found.length===1,found.length?"У цьому такті кілька аудіокліпів. Оберіть однозначний такт.":"У вказаному такті немає кліпу.",found.length?"Multiple audio clips share that bar. Choose an unambiguous bar.":"No clip at the specified bar.");
    const n=found[0],key=a.side==="in"?"fadeIn":"fadeOut",old=n[key]??(a.side==="in"?.003:.006),half=n.d*unit(x)/2;
    n[key]=a.seconds;
    return summary(`${name} · ${a.side==="in"?t("Поява","Fade in"):t("Згасання","Fade out")} · ${barText(a.bar)}`,`${old} ${t("с","s")}`,`${a.seconds} ${t("с","s")}`,
      a.seconds>half?t(`Кліп короткий: звучатиме не більше ${half.toFixed(1)} с.`,`Short clip: at most ${half.toFixed(1)} s will be heard.`):"");
  }
  function rename(x: Song,a: Command) {
    const project=a.track==="project",target=project?x:channel(x,a.track).track,old=target.name;
    target.name=label(a.name,project?140:60);
    return summary(project?t("Назва проєкту","Project name"):`${t("Назва доріжки","Track name")} ${a.track}`,old,target.name);
  }
  function noNewNoteCollisions(lane: Track, before: Map<Note,Pick<Note,"s"|"n"|"d">>) {
    // Chords/polyphony are intentional. Detect only newly introduced same-pitch
    // overlaps, leaving any preexisting overlaps untouched; bound dense cases.
    const groups=new Map<number,Note[]>();let pairs=0;
    for(const n of lane.notes.filter(n=>!n.src)){const a=groups.get(n.n)||[];a.push(n);groups.set(n.n,a);}
    for(const group of groups.values()){
      if(!group.some(n=>{const b=before.get(n)!;return b.s!==n.s||b.n!==n.n;}))continue;
      group.sort((a,b)=>a.s-b.s);
      let active: Note[]=[];
      for(const n of group){
        active=active.filter(m=>m.s+m.d>n.s+1e-6);
        for(const m of active){
          const a=before.get(n)!,b=before.get(m)!;
          require(++pairs<=500000,"Надто багато накладень. Звузьте діапазон.","Too many overlaps to validate. Narrow the range.");
          require(a.n===b.n&&intersects(a.s,a.s+a.d,b.s,b.s+b.d),"Ця дія створить накладання однакових нот. Змініть діапазон або сітку.","This edit would introduce same-pitch overlap. Change the range or grid.");
        }
        active.push(n);
      }
    }
  }
  function editNotes(x: Song,a: Command) {
    const {track:lane,name,notes,range}=midi(x,a),length=projectLength(x),n=notes.length;
    const original=new Map(lane.notes.map(n=>[n,{s:n.s,n:n.n,d:n.d}]));
    let changed=0,detail: string, title: string;
    if(a.op==="quantize"){
      require(number(a.grid,.5,4)&&[.5,1,2,4].includes(a.grid),"Сітка: 0.5, 1, 2 або 4 кроки.","Grid: 0.5, 1, 2 or 4 steps.");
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
      const semitones=a.semitones;
      require(notes.every(n=>integer(n.n+semitones,0,127)),"Нота вийде за межі MIDI 0–127.","A note would exceed MIDI 0–127.");
      for(const note of notes){note.n+=semitones;changed++;}
      detail=`${semitones>0?"+":""}${semitones} ${t("півтонів","semitones")}`;title=t("Транспозиція","Transpose");
    } else if(a.op==="velocity"){
      require(number(a.value,1,100),"Сила нот: 1–100%.","Velocity: 1–100%.");
      for(const note of notes)if(note.v!==a.value/100){note.v=a.value/100;changed++;}
      detail=t(`Сила вибраних нот: ${a.value}%.`,`Selected note velocity: ${a.value}%.`);title=t("Сила нот","Velocity");
    }else{
      require(a.kind==="humanize"||a.kind==="octave","Варіація: humanize або octave.","Variation: humanize or octave.");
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
  // Only the explicit local handoff preview can invoke these exact note and
  // instrument operations. Remote model schemas and text commands stay unchanged.
  function batchNotes(x: Song,a: Command){
    const {track:lane,name}=channel(x,a.track);
    require(lane.inst!=="audio", "Потрібна MIDI-доріжка.", "A MIDI track is required.");
    require(integer(a.from,1,bars(x))&&integer(a.to,a.from,bars(x))&&(a.mode==="append"||a.mode==="replace")&&Array.isArray(a.notes)&&a.notes.length<=2048,
      "Потрібен діапазон, append/replace, до 2048 нот.","Choose range, append/replace, up to 2048 notes.");
    const start=(a.from-1)*16,end=a.to*16;
    const valid=(n: unknown): n is Note=>obj(n)&&Object.keys(n).length===4&&["s","n","d","v"].every(k=>Object.hasOwn(n,k))&&integer(n.n,0,127)&&number(n.s,start,end-1e-6)&&number(n.d,.01,end-start)&&n.s+n.d<=end+1e-6&&number(n.v,.01,1);
    require(a.notes.every(valid)&& (a.notes.length||a.mode==="replace"),"Некоректна нота: MIDI 0–127, абсолютні кроки, тривалість і velocity 0.01–1.","Invalid note: MIDI 0–127, absolute steps, duration, velocity 0.01–1.");
    const removed=a.mode==="replace"?lane.notes.filter(n=>!n.src&&n.s>=start&&n.s<end):[];
    require(!removed.some(n=>n.s+n.d>end+1e-6),"Нота перетинає праву межу: розшир діапазон.","A note crosses the end boundary; expand the range.");
    const removedSet=new Set(removed), prior=lane.notes.filter(n=>!removedSet.has(n)), incoming: Note[]=structuredClone(a.notes), groups=new Map<number,Note[]>();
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
  function arrangeBlank(x: Song,a: Command){
    const ids: unknown[]=["i","v","h","d","b","f"];
    const valid=(z: unknown): z is Pick<Section,"id"|"bars">=>obj(z)&&Object.keys(z).length===2&&ids.includes(z.id)&&integer(z.bars,1,128);
    require(x.tracks.every(l=>!l.notes.length&&!l.takes.length&&!Object.keys(l.auto||{}).length&&!l.regions?.length)&&!Object.values(x.lyrics||{}).some(Boolean),
      "Аранжування доступне лише для порожнього проєкту.","Arrangement resizing is only available for an empty project.");
    require(Array.isArray(a.sections)&&a.sections.length>=1&&a.sections.length<=32&&a.sections.every(valid),
      "Секції: 1–32, id i/v/h/d/b/f, довжина в тактах.","Sections: 1–32, id i/v/h/d/b/f, length in bars.");
    const parts: Pick<Section,"id"|"bars">[]=a.sections,size=parts.reduce((n,z)=>n+z.bars,0),before=bars(x);
    require(size<=128,"Максимум 128 тактів.","Maximum 128 bars.");
    let start=0;x.sections=parts.map(z=>{const out={id:z.id,start,bars:z.bars};start+=z.bars;return out;});
    return summary(t("Аранжування","Arrangement"),before+" "+t("тактів","bars"),size+" "+t("тактів","bars"),parts.map(z=>z.id+":"+z.bars).join(" · "));
  }
  return {parse,settings,clip,section,dropout,fade,rename,sectionName,editNotes,batchNotes,arrangeBlank,channel,require,integer,number,obj,pct,summary};
}
