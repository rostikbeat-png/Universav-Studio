import { localDesk } from './account.js';
import { cache, clipBuf, decode, decoded, delaysOf, graph, schedule, warm } from './audio.js';
import { language } from './i18n.js';
import { addAsset, commit, db, rec, request, store } from './io.js';
import { bank, copy, soundName, track } from './music.js';
import { analyzeMix, audioWav, bars, masteringMetrics, removeDelay, secAt, signalAnalysis, unit } from './offline-core.ts';
import { documentStore, editorNavigation, editorSelection, hosted } from './state.js';

// Local signal tools. No audio or project data leaves the browser.
// Confidence values are heuristic signal scores, not calibrated probabilities.
const audioTools = (() => {
  const MAX_RENDER=90, MAX_PITCH=30, MAX_MEASURE=600;
  const { round, mean, signalStats, tempo, spectrum, pitchFrames, segments } = signalAnalysis;
  const uk={
    'Open a project first.':'Спочатку відкрийте проєкт.',
    'Select an imported audio clip in an audio track.':'Оберіть імпортований аудіокліп на аудіодоріжці.',
    'The source track is locked.':'Вихідна доріжка заблокована.',
    'The project already has 80 tracks.':'У проєкті вже 80 доріжок.',
    'Invalid audio clip range.':'Некоректний діапазон кліпу.',
    'The project or clip changed. Run the tool again.':'Проєкт або кліп змінився. Запустіть інструмент знову.',
    'Trim the source before processing this long transformed clip.':'Обріжте вихідний запис перед обробкою цього довгого зміненого кліпу.',
    'The selected clip has no playable audio.':'Вибраний кліп не містить доступного для відтворення звуку.',
    'Select a track.':'Виберіть доріжку.',
    'Select a section.':'Виберіть секцію.',
    'This selection is too dense for a local render. Analyze a smaller section.':'Надто багато подій для локального рендера. Проаналізуйте меншу секцію.',
    'The section render starts at its boundary; effects tails from earlier bars are not included.':'Рендер починається на межі секції; хвости ефектів із попередніх тактів не враховані.',
    'Selected track rendered in isolation with its effects and master processing; other tracks are not included.':'Вибрана доріжка відрендерена окремо зі своїми ефектами та обробкою мастера; інші доріжки не включені.',
    'Rendered output sample peak only; the engine output waveshaper may hide upstream overload. This is not true peak or LUFS.':'Виміряно лише пік семплів на виході. Вихідний обмежувач може приховувати попереднє перевантаження. Це не true peak і не LUFS.',
    'Use a mono or dual-mono recording for pitch-to-MIDI.':'Для перетворення в MIDI використайте моно або dual-mono запис.',
    'Stereo channels are not dual-mono. Use an isolated monophonic recording.':'Стереоканали відрізняються. Використайте ізольований монофонічний запис.',
    'An audio tool is already running.':'Аудіоінструмент вже працює.',
    'Choose an analysis scope.':'Виберіть область аналізу.',
    'Clip metrics are pre-fader and reflect the selected processed clip, not its mix level.':'Показники кліпу виміряні до фейдера й відображають оброблений кліп, а не його рівень у міксі.',
    'Samples near digital full scale (≥0.9999) were detected; this alone does not prove audible clipping.':'Виявлено семпли поблизу цифрового максимуму (≥0,9999); цього недостатньо для підтвердження чутного кліпінгу.',
    'Silence detected. Tempo, pitch, key and chords are undetermined.':'Виявлено тишу. Темп, висота тону, тональність та акорди не визначені.',
    'Tempo/key/chords are conservative estimates, not guaranteed transcription. Timbre uses approximate spectral energy up to 8 kHz.':'Темп, тональність та акорди є приблизними оцінками, а не гарантованою транскрипцією. Тембр оцінено за спектральною енергією до 8 кГц.',
    'Unsupported audio edit.':'Ця аудіооперація не підтримується.',
    'Finish recording before previewing an edit.':'Завершіть запис перед попереднім переглядом.',
    'Finish recording before applying edits.':'Завершіть запис перед застосуванням змін.',
    'No reliable isolated monophonic pitch. Use a clean single voice or instrument, not chords, drums or a full mix.':'Не вдалося надійно визначити висоту монофонічного сигналу. Використайте чистий окремий голос чи інструмент, не акорди, барабани або повний мікс.',
    'No stable notes long enough to transcribe. Select a smaller clean clip.':'Не знайдено достатньо довгих стабільних нот. Виберіть менший чистий кліп.',
    'Approximate monophonic transcription. Review all note pitches and timing before approving.':'Приблизна монофонічна транскрипція. Перевірте висоту та час усіх нот перед підтвердженням.',
    'Polyphonic audio and source separation are not supported. The original source and existing notes will remain unchanged.':'Поліфонічне аудіо та розділення джерел не підтримуються. Вихідний запис та наявні ноти залишаться без змін.',
    'Mid/side extraction requires a stereo source.':'Для виділення Mid/Side потрібне стереоджерело.',
    'Two empty track slots are required.':'Потрібні два вільні місця для доріжок.',
    'Stereo center (Mid)':'Стереоцентр (Mid)',
    'Stereo difference (Side)':'Стереорізниця (Side)',
    'Mathematical center/side extraction, NOT AI vocal or instrument separation.':'Математичне виділення центру та різниці, НЕ ШІ-розділення вокалу або інструментів.',
    'Mid=(L+R)/2, Side=(L−R)/2. Two new muted audio layers will be created; source and existing tracks are unchanged.':'Mid=(L+R)/2, Side=(L−R)/2. Буде створено дві нові заглушені аудіодоріжки; вихідний запис та наявні доріжки залишаться без змін.',
    'Derived layers use 16-bit PCM WAV. Center and side mix playback can differ from raw audio due to track/master effects.':'Нові шари використовують 16-бітний PCM WAV. Відтворення пари Mid/Side може відрізнятися від вихідного сигналу через ефекти доріжок і мастера.',
    'No matching pending audio preview.':'Немає відповідного попереднього перегляду.',
    'Could not apply the conversion.':'Не вдалося застосувати перетворення.'
  };
  function message(s){
    if(language==='en')return s;
    if(uk[s])return uk[s];
    let m=/^Trim the selected clip to (\d+) seconds or less\.$/.exec(s);
    if(m)return 'Обріжте вибраний кліп до '+m[1]+' секунд.';
    m=/^Only the first (\d+) seconds of this scope were rendered\./.exec(s);
    if(m)return 'Відрендерено лише перші '+m[1]+' секунд цієї області. Для повного вимірювання виберіть коротшу секцію.';
    m=/^Pitch was estimated from the first (\d+) seconds\.$/.exec(s);
    if(m)return 'Висоту тону оцінено за першими '+m[1]+' секундами.';
    return s;
  }
  const require=(ok,msg)=>{if(!ok)throw Error(message(msg));};
  let running=false,pending=null;
  function snapshot(scope) {
    const project=documentStore.project;
    require(documentStore.active && project && Array.isArray(project.tracks),'Open a project first.');
    const t=project.tracks[editorSelection.track],n=t?.notes[editorSelection.clip],asset=n?.src?bank[n.src]:null;
    const id=project.id,revision=documentStore.revision,ref=project,trackIndex=editorSelection.track,clip=editorSelection.clip,sectionBar=editorNavigation.bar,
      fingerprint=JSON.stringify(project),who=hosted?localDesk.profile()?.id:null;
    const valid=(selected=false)=>documentStore.project===ref&&project.id===id&&documentStore.revision===revision&&
      fingerprint===JSON.stringify(documentStore.project)&&(!hosted||who===localDesk.profile()?.id)&&
      (scope!=='section'||sectionBar===editorNavigation.bar)&&
      (scope!=='track'||editorSelection.track===trackIndex)&&
      (!selected||(editorSelection.track===trackIndex&&editorSelection.clip===clip&&documentStore.project.tracks[trackIndex]===t&&t.notes[clip]===n&&bank[n?.src]===asset));
    return {scope,x:copy(project),trackIndex,clip,t,n,asset,valid,sourceAudio:asset?.audio,
      clipSignature:n?JSON.stringify(n):null};
  }
  // Measuring also accepts a library sound placed as a clip, edits need an imported one.
  function ensureClip(s,edit=false,library=false) {
    require(s.t?.inst==='audio'&&(library||s.n?.src?.startsWith('u'))&&s.asset?.audio,
      'Select an imported audio clip in an audio track.');
    require(!edit||!s.t.lock,'The source track is locked.');
    require(!edit||documentStore.project.tracks.length<80,'The project already has 80 tracks.');
    require(Number.isFinite(s.n.s)&&Number.isFinite(s.n.d)&&s.n.d>0,'Invalid audio clip range.');
  }
  function still(s,selection=false) {
    require(s.valid(selection)&&(!selection||(s.sourceAudio===s.asset?.audio&&s.clipSignature===JSON.stringify(s.n))),
      'The project or clip changed. Run the tool again.');
  }
  async function clipSignal(s,max,edit=false,library=false) {
    ensureClip(s,edit,library);
    const requested=s.n.d*unit(s.x);
    require(requested<=max+.001,'Trim the selected clip to '+max+' seconds or less.');
    const original=await decode(s.n.src);
    still(s,true);
    const sourceDuration=(s.n.to||original.duration)-(s.n.from||0);
    require(sourceDuration>0&&(!s.n.sync||requested<=max)&&
      (!(s.n.rev||s.n.sync||s.n.shift)||sourceDuration<=MAX_RENDER),
      'Trim the source before processing this long transformed clip.');
    const b=await clipBuf(s.n,s.x);
    still(s,true);
    const duration=Math.min(b.duration,requested,max);
    require(duration>0,'The selected clip has no playable audio.');
    return {buffer:b,length:Math.min(b.length,Math.round(duration*b.sampleRate)),warnings:[]};
  }
  function rangeOf(s,max=MAX_RENDER) {
    let start=0,end=bars(s.x)*16,stem=-1,name=s.x.name;
    if(s.scope==='track'){
      require(s.x.tracks[s.trackIndex],'Select a track.');
      stem=s.trackIndex;name=s.x.tracks[stem].name;
    } else if(s.scope==='section'){
      const section=secAt(s.x,editorNavigation.bar);
      require(section&&section.bars>0,'Select a section.');
      start=section.start*16;end=(section.start+section.bars)*16;
      name=(language==='en'?'Bars ':'Такти ')+(section.start+1)+'–'+(section.start+section.bars);
    }
    const requested=(end-start)*unit(s.x),warnings=[];
    if(requested>max) {
      end=start+max/unit(s.x);
      warnings.push('Only the first '+max+' seconds of this scope were rendered. Select a smaller section for a full measurement.');
    }
    return {start,end,stem,name,requested,warnings};
  }
  async function renderSignal(s,r,raw=false) {
    const x=s.x, {start,end,stem}=r, warnings=[...r.warnings];
    // Warm only material intersecting the rendered time range. Keep kick events
    // for the original sidechain schedule. Other tracks remain empty for a solo render.
    let events=0;
    for(const [i,t] of x.tracks.entries()){
      t.notes=t.notes.filter(n=>Number.isFinite(n.s)&&Number.isFinite(n.d)&&n.d>0&&
        n.s<end&&n.s+n.d>start&&(stem<0||i===stem||i===0));
      events+=t.notes.length;
    }
    require(events<=12000,'This selection is too dense for a local render. Analyze a smaller section.');
    await warm(x);still(s,false);
    const rate=48000,length=Math.max(1,Math.ceil((end-start)*unit(x)*rate));
    const delay=delaysOf(x,stem,rate,raw).total,c=new OfflineAudioContext(2,length+delay,rate),g=graph(c,x,c.destination,stem,raw);
    schedule(c,x,g,start,end,0,true,false,end);
    const buffer=await c.startRendering();
    removeDelay(buffer,delay);
    still(s,false);
    if(start>0)warnings.push('The section render starts at its boundary; effects tails from earlier bars are not included.');
    if(stem>=0)warnings.push('Selected track rendered in isolation with its effects and master processing; other tracks are not included.');
    warnings.push('Rendered output sample peak only; the engine output waveshaper may hide upstream overload. This is not true peak or LUFS.');
    return {buffer,length,warnings};
  }
  function midiStats(x,start,end,stem=-1) {
    const notes=[], pitches=new Set(), pitched=new Set();
    let overlaps=0,offGrid=0,outOfKey=0,drumNotes=0;
    for(const [i,t] of x.tracks.entries()){
      if(stem>=0&&i!==stem)continue;
      const ends=new Map(),tonal=t.inst!=='drum'&&t.inst!=='audio';
      const ns=t.notes.filter(n=>!n.src&&Number.isInteger(n.n)&&n.n>=0&&n.n<=127&&
        Number.isFinite(n.d)&&n.d>0&&n.s<end&&n.s+n.d>start).sort((a,b)=>a.s-b.s);
      for(const n of ns){
        notes.push(n);pitches.add(n.n);
        if(t.inst==='drum')drumNotes++;
        else if(tonal){
          pitched.add(n.n);
          const steps=x.mode==='major'?[0,2,4,5,7,9,11]:[0,2,3,5,7,8,10];
          if(!steps.includes((n.n-x.key+120)%12))outOfKey++;
        }
        if(Math.abs(n.s-Math.round(n.s))>.001)offGrid++;
        if((ends.get(n.n)??-Infinity)>n.s+.001)overlaps++;
        ends.set(n.n,Math.max(ends.get(n.n)??-Infinity,n.s+n.d));
      }
    }
    const a=[...pitches],b=[...pitched];
    return {count:notes.length,min:a.length?Math.min(...a):null,max:a.length?Math.max(...a):null,
      uniquePitches:a.length,tonalPitches:b.length,drumNotes,overlaps,offGrid,outOfKey,
      meanVelocity:notes.length?round(mean(notes.map(n=>n.v)),3):null};
  }
  function monoSource(b,length,strict=false) {
    const a=b.getChannelData(0).subarray(0,length);
    if(b.numberOfChannels===1)return a;
    require(b.numberOfChannels===2||!strict,'Use a mono or dual-mono recording for pitch-to-MIDI.');
    const z=b.getChannelData(1);let x=0,y=0,dot=0;
    for(let i=0;i<length;i+=8){x+=a[i]*a[i];y+=z[i]*z[i];dot+=a[i]*z[i];}
    require(!strict||(Math.min(x,y)>0&&dot/Math.sqrt(x*y)>.93),
      'Stereo channels are not dual-mono. Use an isolated monophonic recording.');
    const out=new Float32Array(length);
    for(let i=0;i<length;i++)out[i]=(a[i]+z[i])*.5;
    return out;
  }
  async function guarded(fn) {
    require(!running,'An audio tool is already running.');
    running=true;try{return await fn();}finally{running=false;}
  }
  async function analyze({scope='clip'}={}) {return guarded(async()=>{
    require(['clip','track','section','mix'].includes(scope),'Choose an analysis scope.');
    const s=snapshot(scope),r=scope==='clip'?null:rangeOf(s),
      {buffer,length,warnings}=scope==='clip'?await clipSignal(s,MAX_RENDER):await renderSignal(s,r),
      stats=signalStats(buffer,length),a=buffer.getChannelData(stats.dominant).subarray(0,length);
    const t=tempo(a,buffer.sampleRate),spec=spectrum(a,buffer.sampleRate);
    let pitch=null;
    if(scope==='clip'){
      const part=a.subarray(0,Math.min(a.length,buffer.sampleRate*MAX_PITCH));
      pitch=pitchFrames(part,buffer.sampleRate).pitch;
      if(a.length>part.length)warnings.push('Pitch was estimated from the first '+MAX_PITCH+' seconds.');
      warnings.push('Clip metrics are pre-fader and reflect the selected processed clip, not its mix level.');
    }
    if(stats.clippedSamples)warnings.push('Samples near digital full scale (≥0.9999) were detected; this alone does not prove audible clipping.');
    if(!stats.peak)warnings.push('Silence detected. Tempo, pitch, key and chords are undetermined.');
    else warnings.push('Tempo/key/chords are conservative estimates, not guaranteed transcription. Timbre uses approximate spectral energy up to 8 kHz.');
    const {dominant,...out}=stats;
    return {scope,name:scope==='clip'?s.asset.name:r.name,duration:stats.duration,
      audio:{...out,tempo:t,key:spec.key,chords:spec.chords,pitch,timbre:spec.timbre},
      midi:r?midiStats(s.x,r.start,r.end,r.stem):null,warnings:warnings.map(message)};
  });}
  // Loudness needs 48 kHz and two channels. A mono clip plays in both.
  async function standardSignal(b,length) {
    if(b.sampleRate===48000&&b.numberOfChannels===2&&b.length===length)return b;
    const c=new OfflineAudioContext(2,Math.max(1,Math.round(length/b.sampleRate*48000)),48000),source=c.createBufferSource();
    source.buffer=b;source.connect(c.destination);source.start();
    return c.startRendering();
  }
  // Loudness, peak, balance, tempo and key together. The project is only read.
  async function measure({scope='mix'}={}) {return guarded(async()=>{
    require(['clip','track','mix'].includes(scope),'Choose an analysis scope.');
    const s=snapshot(scope),clip=scope==='clip',r=clip?null:rangeOf(s,MAX_MEASURE);
    // The output protection hides an overload, so the peak is taken before it. Both renders run together.
    const [taken,open]=clip?[await clipSignal(s,MAX_MEASURE,false,true)]:await Promise.all([renderSignal(s,r),renderSignal(s,r,true)]),
      b=await standardSignal(taken.buffer,taken.length),bare=clip?b:open.buffer;
    still(s,clip);
    const stats=signalStats(b,b.length),before=clip?stats:signalStats(bare,bare.length),loud=analyzeMix(b);
    const levels=Number.isFinite(loud.lufs)&&loud.lufs>=-65?masteringMetrics(b,()=>Error(message('The selected clip has no playable audio.'))):null;
    const part=b.getChannelData(stats.dominant).subarray(0,MAX_RENDER*b.sampleRate);
    return {scope,name:clip?soundName(s.asset):r.name,duration:round(taken.length/taken.buffer.sampleRate),
      lufs:levels?.lufs??null,peak:before.peakDb,outputPeak:stats.peakDb,crest:levels?.crest??null,
      low:levels?.low??null,mid:levels?.mid??null,high:levels?.high??null,
      tempo:tempo(part,b.sampleRate),key:spectrum(part,b.sampleRate).key,projectBpm:s.x.bpm,
      estimated:round(Math.min(MAX_RENDER,b.length/b.sampleRate),1),warnings:clip?[]:r.warnings.map(message)};
  });}
  async function preview({operation='pitch-to-midi'}={}) {return guarded(async()=>{
    require(['pitch-to-midi','mid-side'].includes(operation),'Unsupported audio edit.');
    pending=null;
    require(rec?.state!=='recording','Finish recording before previewing an edit.');
    const s=snapshot('clip'),{buffer,length}=await clipSignal(s,MAX_PITCH,true);
    if(operation==='mid-side'){
      require(buffer.numberOfChannels===2,'Mid/side extraction requires a stereo source.');
      require(documentStore.project.tracks.length<=78,'Two empty track slots are required.');
      const left=buffer.getChannelData(0),right=buffer.getChannelData(1),
        center=new AudioBuffer({numberOfChannels:2,length,sampleRate:buffer.sampleRate}),
        side=new AudioBuffer({numberOfChannels:2,length,sampleRate:buffer.sampleRate});
      const c0=center.getChannelData(0),c1=center.getChannelData(1),s0=side.getChannelData(0),s1=side.getChannelData(1);
      for(let i=0;i<length;i++){c0[i]=c1[i]=(left[i]+right[i])*.5;s0[i]=(left[i]-right[i])*.5;s1[i]=-s0[i];}
      const id=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
      const layers=[center,side].map((b,i)=>{
        const stats=signalStats(b,length);
        return {name:message(i?'Stereo difference (Side)':'Stereo center (Mid)'),peakDb:stats.peakDb,rmsDb:stats.rmsDb};
      });
      const plan={id,operation,name:s.asset.name,notes:[],layers,requiresApproval:true,
        warnings:['Mathematical center/side extraction, NOT AI vocal or instrument separation.',
          'Mid=(L+R)/2, Side=(L−R)/2. Two new muted audio layers will be created; source and existing tracks are unchanged.',
          'Derived layers use 16-bit PCM WAV. Center and side mix playback can differ from raw audio due to track/master effects.']};
      plan.warnings=plan.warnings.map(message);still(s,true);ensureClip(s,true);pending={s,plan,buffers:[center,side]};
      return copy(plan);
    }
    const a=monoSource(buffer,length,true),result=pitchFrames(a,buffer.sampleRate);
    require(result.pitch&&result.active>=4&&result.uncertain/Math.max(1,result.active)<.28,
      'No reliable isolated monophonic pitch. Use a clean single voice or instrument, not chords, drums or a full mix.');
    const notes=segments(result,s.n.s,unit(s.x),Math.min(s.n.s+s.n.d,bars(s.x)*16));
    require(notes.length&&notes.length<=512,'No stable notes long enough to transcribe. Select a smaller clean clip.');
    still(s,true);ensureClip(s,true);
    const id=Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
    const plan={id,operation,name:s.asset.name,notes,confidence:result.pitch.confidence,
      voicedFraction:result.pitch.voicedFraction,requiresApproval:true,
      warnings:['Approximate monophonic transcription. Review all note pitches and timing before approving.',
        'Polyphonic audio and source separation are not supported. The original source and existing notes will remain unchanged.']};
    plan.warnings=plan.warnings.map(message);pending={s,plan};return copy(plan);
  });}
  // `dress` can give the new MIDI track another instrument in the same undo step.
  async function apply(id,dress) {
    require(!running&&pending?.plan.id===id,'No matching pending audio preview.');
    const {s,plan,buffers}=pending;
    pending=null;
    return guarded(async()=>{
      require(rec?.state!=='recording','Finish recording before applying edits.');
      still(s,true);ensureClip(s,true);
      if(plan.operation==='mid-side'){
        require(documentStore.project.tracks.length<=78,'Two empty track slots are required.');
        const added=[],layers=[],names=language==='en'?['Stereo center (Mid)','Stereo difference (Side)']:['Стереоцентр (Mid)','Стереорізниця (Side)'];
        const valid=()=>s.valid(true)&&s.sourceAudio===s.asset.audio&&s.clipSignature===JSON.stringify(s.n)&&!s.t.lock&&rec?.state!=='recording';
        let applied=false;
        try{
          for(const [i,b] of buffers.entries()){
            require(valid(),'The project or clip changed. Run the tool again.');
            const a=await addAsset(names[i]+' · '+s.asset.name,new Uint8Array(audioWav(b)),{valid});
            require(a,'The project or clip changed. Run the tool again.');added.push(a);
            still(s,true);ensureClip(s,true);
            const t=track(7,names[i]+' · '+s.t.name,'audio');
            t.mute=true;t.vol=1;
            t.notes=[{s:s.n.s,n:60,d:Math.min(s.n.d,b.duration/unit(s.x)),v:1,src:a.id}];
            layers.push(t);
          }
          require(valid(),'The project or clip changed. Run the tool again.');
          const before=documentStore.revision;
          commit(language==='en'?'Stereo center/side extraction':'Виділення стереоцентру та різниці',()=>{
            editorSelection.track=documentStore.project.tracks.push(...layers)-2;editorNavigation.pane='audio';editorSelection.clip=0;editorSelection.note=null;
          });
          require(documentStore.revision===before+1&&layers.every(t=>documentStore.project.tracks.includes(t)),'Could not apply the conversion.');
          applied=true;return {applied:true,tracks:layers.length,track:editorSelection.track};
        } finally{
          if(!applied)for(const a of added){
            delete bank[a.id];decoded.delete(a.id);delete cache[a.id];
            if(!hosted&&db)try{await request(store('audio','readwrite').delete(a.id));}catch{}
          }
        }
      }
      const layer=track(3,(language==='en'?'Pitch to MIDI':'Аудіо в MIDI')+' · '+s.t.name,'synth');
      layer.notes=copy(plan.notes);
      layer.wave='sine';layer.second='sine';layer.detune=0;
      dress?.(layer);
      const before=documentStore.revision;
      commit(language==='en'?'Pitch to MIDI':'Аудіо в MIDI',()=>{
        editorSelection.track=documentStore.project.tracks.push(layer)-1;editorNavigation.pane='notes';editorSelection.clip=0;editorSelection.note=null;
      });
      require(documentStore.revision===before+1&&documentStore.project.tracks.includes(layer),'Could not apply the conversion.');
      return {applied:true,notes:plan.notes.length,track:editorSelection.track};
    });
  }
  function cancel(id) {if(pending?.plan.id===id){pending=null;return true;}return false;}
  return Object.freeze({analyze,measure,standardSignal,preview,apply,cancel,supports:operation=>['pitch-to-midi','mid-side'].includes(operation),message});
})();

export { audioTools };
