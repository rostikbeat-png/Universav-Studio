// Local signal tools. No audio or project data leaves the browser.
// Confidence values are heuristic signal scores, not calibrated probabilities.
const audioTools = (() => {
  const NAMES=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
  const MAX_RENDER=90, MAX_PITCH=30, FULL_SCALE=.9999;
  const round=(n,d=3)=>Number.isFinite(n)?Number(n.toFixed(d)):null;
  const cap=(n,a,b)=>Math.max(a,Math.min(b,n));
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
  const db=v=>v>0?round(20*Math.log10(v),2):null;
  const mean=a=>a.length?a.reduce((s,n)=>s+n,0)/a.length:0;
  const median=a=>{const b=[...a].sort((a,b)=>a-b);return b.length?(b[(b.length-1)>>1]+b[b.length>>1])/2:null;};
  let running=false,pending=null;
  function snapshot(scope) {
    require(p && Array.isArray(p.tracks),'Open a project first.');
    const t=p.tracks[sel],n=t?.notes[clipIndex],asset=n?.src?bank[n.src]:null;
    const id=p.id,revision=rev,ref=p,trackIndex=sel,clip=clipIndex,sectionBar=bar,
      fingerprint=JSON.stringify(p),who=hosted?localDesk.profile()?.id:null;
    const valid=(selected=false)=>p===ref&&p.id===id&&rev===revision&&
      fingerprint===JSON.stringify(p)&&(!hosted||who===localDesk.profile()?.id)&&
      (scope!=='section'||sectionBar===bar)&&
      (scope!=='track'||sel===trackIndex)&&
      (!selected||(sel===trackIndex&&clipIndex===clip&&p.tracks[trackIndex]===t&&t.notes[clip]===n&&bank[n?.src]===asset));
    return {scope,x:copy(p),trackIndex,clip,t,n,asset,valid,sourceAudio:asset?.audio,
      clipSignature:n?JSON.stringify(n):null};
  }
  function ensureClip(s,edit=false) {
    require(s.t?.inst==='audio'&&s.n?.src?.startsWith('u')&&s.asset?.audio,
      'Select an imported audio clip in an audio track.');
    require(!edit||!s.t.lock,'The source track is locked.');
    require(!edit||p.tracks.length<80,'The project already has 80 tracks.');
    require(Number.isFinite(s.n.s)&&Number.isFinite(s.n.d)&&s.n.d>0,'Invalid audio clip range.');
  }
  function still(s,selection=false) {
    require(s.valid(selection)&&(!selection||(s.sourceAudio===s.asset?.audio&&s.clipSignature===JSON.stringify(s.n))),
      'The project or clip changed. Run the tool again.');
  }
  async function clipSignal(s,max,edit=false) {
    ensureClip(s,edit);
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
  function rangeOf(s) {
    let start=0,end=bars(s.x)*16,stem=-1,name=s.x.name;
    if(s.scope==='track'){
      require(s.x.tracks[s.trackIndex],'Select a track.');
      stem=s.trackIndex;name=s.x.tracks[stem].name;
    } else if(s.scope==='section'){
      const section=secAt(s.x,bar);
      require(section&&section.bars>0,'Select a section.');
      start=section.start*16;end=(section.start+section.bars)*16;
      name=(language==='en'?'Bars ':'Такти ')+(section.start+1)+'–'+(section.start+section.bars);
    }
    const requested=(end-start)*unit(s.x),warnings=[];
    if(requested>MAX_RENDER) {
      end=start+MAX_RENDER/unit(s.x);
      warnings.push('Only the first '+MAX_RENDER+' seconds of this scope were rendered. Select a smaller section for a full measurement.');
    }
    return {start,end,stem,name,requested,warnings};
  }
  async function renderSignal(s,r) {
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
    const c=new OfflineAudioContext(2,length,rate),g=graph(c,x,c.destination,stem);
    schedule(c,x,g,start,end,0,true,false,end);
    const buffer=await c.startRendering();
    still(s,false);
    if(start>0)warnings.push('The section render starts at its boundary; effects tails from earlier bars are not included.');
    if(stem>=0)warnings.push('Selected track rendered in isolation with its effects and master processing; other tracks are not included.');
    warnings.push('Rendered output sample peak only; the engine output waveshaper may hide upstream overload. This is not true peak or LUFS.');
    return {buffer,length:buffer.length,warnings};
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
  function signalStats(buffer,length) {
    const channels=buffer.numberOfChannels,sr=buffer.sampleRate;
    let peak=0,power=0,clippedSamples=0,bestPower=-1,dominant=0;
    for(let ch=0;ch<channels;ch++){
      const a=buffer.getChannelData(ch);let e=0;
      for(let i=0;i<length;i++){
        const v=Number.isFinite(a[i])?a[i]:0,abs=Math.abs(v);
        peak=Math.max(peak,abs);e+=v*v;
        if(abs>=FULL_SCALE)clippedSamples++;
      }
      power+=e;
      if(e>bestPower){bestPower=e;dominant=ch;}
    }
    const rms=Math.sqrt(power/(Math.max(1,length)*channels));
    return {duration:round(length/sr),sampleRate:sr,channels,peak:round(peak,5),peakDb:db(peak),
      rms:round(rms,5),rmsDb:db(rms),clippedSamples,clipPercent:round(100*clippedSamples/(Math.max(1,length)*channels),4),dominant};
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
  // Anti-aliasing via local averaging before analysis. No playback/resampling edit.
  function reduceRate(a,sr,target=16000) {
    if(sr<=target)return {a,sr};
    const rate=sr/target,len=Math.floor(a.length/rate),out=new Float32Array(len);
    for(let i=0;i<len;i++){
      const begin=Math.floor(i*rate),end=Math.max(begin+1,Math.floor((i+1)*rate));
      let sum=0;for(let j=begin;j<end;j++)sum+=a[j];
      out[i]=sum/(end-begin);
    }
    return {a:out,sr:target};
  }
  function fft(a,start,size) {
    const re=new Float64Array(size),im=new Float64Array(size);
    for(let i=0;i<size;i++)re[i]=(a[start+i]||0)*(.5-.5*Math.cos(2*Math.PI*i/(size-1)));
    for(let i=1,j=0;i<size;i++){
      let k=size>>1;for(;j&k;k>>=1)j^=k;j^=k;
      if(i<j){const t=re[i];re[i]=re[j];re[j]=t;}
    }
    for(let len=2;len<=size;len*=2){
      const theta=-2*Math.PI/len,ur=Math.cos(theta),ui=Math.sin(theta);
      for(let i=0;i<size;i+=len){
        let wr=1,wi=0;
        for(let j=0;j<len/2;j++){
          const l=i+j,r=l+len/2,vr=re[r]*wr-im[r]*wi,vi=re[r]*wi+im[r]*wr;
          re[r]=re[l]-vr;im[r]=im[l]-vi;re[l]+=vr;im[l]+=vi;
          const z=wr*ur-wi*ui;wi=wr*ui+wi*ur;wr=z;
        }
      }
    }
    return Float64Array.from({length:size/2},(_,i)=>re[i]**2+im[i]**2);
  }
  const interpolation=(s,k)=>{
    const l=Math.log(s[k-1]+1e-20),m=Math.log(s[k]+1e-20),r=Math.log(s[k+1]+1e-20);
    return k+cap(.5*(l-r)/(l-2*m+r||1),-.5,.5);
  };
  function tempo(a,sr) {
    if(a.length/sr<2)return null;
    const hop=Math.max(1,Math.round(sr*.01)),env=[];
    for(let i=0;i+hop<=a.length;i+=hop){
      let e=0;for(let j=i;j<i+hop;j++)e+=a[j]*a[j];
      env.push(Math.sqrt(e/hop));
    }
    const novelty=env.map((v,i)=>Math.max(0,v-(env[i-2]||0))),max=novelty.reduce((m,v)=>Math.max(m,v),0);
    if(max<.006)return null;
    const threshold=Math.max(.006,max*.13,mean(novelty)*2.5), peaks=[];
    for(let i=1;i<novelty.length-1;i++){
      if(novelty[i]<threshold||novelty[i]<novelty[i-1]||novelty[i]<novelty[i+1])continue;
      const pos=i*hop/sr,last=peaks.at(-1);
      if(last&&pos-last.t<.09){if(novelty[i]>last.strength)peaks[peaks.length-1]={t:pos,strength:novelty[i]};}
      else peaks.push({t:pos,strength:novelty[i]});
    }
    if(peaks.length<5)return null;
    const intervals=peaks.slice(1).map((v,i)=>v.t-peaks[i].t).filter(v=>v>=.18&&v<=2);
    if(intervals.length<4||intervals.length<.6*(peaks.length-1))return null;
    let period=median(intervals),bpm=60/period;
    if(bpm<55||bpm>200)return null;
    const fits=intervals.filter(v=>Math.abs(v-period)<=.08*period).length/intervals.length;
    if(fits<.72)return null;
    return {bpm:round(bpm,1),confidence:round(fits*cap(intervals.length/8,.5,1),2)};
  }
  const major=[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88],
    minor=[6.33,2.68,3.52,5.38,2.6,3.53,2.54,4.75,3.98,2.69,3.34,3.17];
  function correlation(a,b) {
    const x=mean(a),y=mean(b);
    let dot=0,pa=0,pb=0;
    for(let i=0;i<a.length;i++){const u=a[i]-x,v=b[i]-y;dot+=u*v;pa+=u*u;pb+=v*v;}
    return pa&&pb?dot/Math.sqrt(pa*pb):0;
  }
  function keyEstimate(ch,duration) {
    const max=Math.max(...ch);
    if(duration<3||max<=0||ch.filter(v=>v>.12*max).length<4)return null;
    const scores=[];
    for(let root=0;root<12;root++)for(const [mode,profile] of [['major',major],['minor',minor]])
      scores.push({name:NAMES[root],mode,score:correlation(ch,ch.map((_,i)=>profile[(i-root+12)%12]))});
    scores.sort((a,b)=>b.score-a.score);
    const a=scores[0],margin=a.score-scores[1].score;
    if(a.score<.68||margin<.045)return null;
    return {name:a.name,mode:a.mode,confidence:round(cap(a.score*cap(margin/.25,0,1),0,1),2)};
  }
  function chordEstimate(ch) {
    const sum=ch.reduce((x,y)=>x+y,0),max=Math.max(...ch);
    if(sum<=0||ch.filter(v=>v>.11*max).length<3)return null;
    const scores=[];
    for(let root=0;root<12;root++)for(const [mode,third] of [['',4],['m',3]]){
      const tones=[ch[root],ch[(root+third)%12],ch[(root+7)%12]],coverage=tones.reduce((x,y)=>x+y,0)/sum;
      if(Math.min(...tones)<.075*max)continue;
      scores.push({name:NAMES[root]+mode,score:coverage*(.85+.15*Math.min(...tones)/max)});
    }
    scores.sort((a,b)=>b.score-a.score);
    if(!scores.length||scores[0].score<.66||scores[0].score-(scores[1]?.score||0)<.06)return null;
    return {name:scores[0].name,confidence:round(scores[0].score,2)};
  }
  function spectrum(a,sr) {
    const reduced=reduceRate(a,sr,16000);a=reduced.a;sr=reduced.sr;
    const N=4096,hop=Math.round(sr*.28),all=Array(12).fill(0),windows=[];
    let low=0,mid=0,high=0,weighted=0,total=0;
    for(let i=0;i+N<=a.length;i+=hop){
      const spec=fft(a,i,N),ch=Array(12).fill(0);
      let top=0;for(let j=1;j<spec.length;j++)top=Math.max(top,spec[j]);
      if(top<.01)continue;
      for(let j=1;j<spec.length;j++){
        const f=j*sr/N,q=spec[j];
        if(f<20)continue;
        if(f<250)low+=q;else if(f<2500)mid+=q;else high+=q;
        total+=q;weighted+=f*q;
        if(f<55||f>2500||q<top*.025||j===spec.length-1||q<spec[j-1]||q<=spec[j+1])continue;
        const freq=interpolation(spec,j)*sr/N,n=69+12*Math.log2(freq/440),pitch=Math.round(n);
        if(Math.abs(n-pitch)>.48)continue;
        ch[(pitch%12+12)%12]+=Math.sqrt(q);
      }
      const idx=Math.floor(i/sr/2),w=windows[idx]??=(Array(12).fill(0));
      ch.forEach((v,k)=>{all[k]+=v;w[k]+=v;});
    }
    const chords=[];
    windows.forEach((w,i)=>{
      const c=chordEstimate(w);
      if(c)chords.push({...c,start:i*2,end:round(Math.min((i+1)*2,a.length/sr),2)});
    });
    return {key:keyEstimate(all,a.length/sr),chords,
      timbre:total>0?{low:round(low/total*100,1),mid:round(mid/total*100,1),high:round(high/total*100,1),
        centroidHz:round(weighted/total,1),upperHz:sr/2}:null};
  }
  // Local pitch estimator: normalized autocorrelation plus spectral fundamental/
  // non-harmonic-peak checks, avoiding chromatic "snapping" to the project key.
  // Can decline uncertain clips; it is not a polyphonic transcription system.
  function pitchFrames(input,sr) {
    const reduced=reduceRate(input,sr,8000),a=reduced.a;sr=reduced.sr;
    const hop=Math.max(1,Math.round(sr*.02)),size=Math.round(sr*.064),minLag=Math.max(2,Math.floor(sr/1200)),
      maxLag=Math.min(Math.floor(sr/55),size>>1);
    let active=0,uncertain=0,voiced=0;const frames=[];
    for(let h=0;h<a.length;h+=hop){
      const frameStart=Math.max(0,Math.floor(h+hop/2-size/2)),end=Math.min(a.length,frameStart+size);
      let sum=0,mu=0;for(let i=frameStart;i<end;i++)mu+=a[i];mu/=end-frameStart;
      for(let i=frameStart;i<end;i++)sum+=(a[i]-mu)**2;
      const rms=Math.sqrt(sum/(end-frameStart));
      let f={start:h/sr,end:Math.min(h+hop,a.length)/sr,midi:null,hz:null,confidence:0,rms};
      if(rms>.005&&end-frameStart>=maxLag*2){
        active++;
        const score=new Float64Array(maxLag+2);let best=0;
        for(let d=minLag;d<=maxLag+1;d++){
          let x=0,y=0,xy=0;
          for(let i=frameStart;i+d<end;i++){
            const l=a[i]-mu,r=a[i+d]-mu;x+=l*l;y+=r*r;xy+=l*r;
          }
          score[d]=xy/Math.sqrt(x*y+1e-20);
          if(score[d]>best)best=score[d];
        }
        let lag=0;
        for(let d=minLag+1;d<=maxLag;d++){
          if(score[d]>=.8&&score[d]>=best-.055&&score[d]>=score[d-1]&&score[d]>score[d+1]){lag=d;break;}
        }
        if(lag){
          const l=score[lag-1],m=score[lag],r=score[lag+1],precise=lag+cap(.5*(l-r)/(l-2*m+r||1),-.5,.5),
            freq=sr/precise,n=69+12*Math.log2(freq/440),midi=Math.round(n);
          const spec=fft(a,frameStart,512),binHz=sr/512;
          let top=0;for(let i=1;i+1<spec.length;i++)top=Math.max(top,spec[i]);
          let fundamental=false,nonharmonic=false;
          for(let i=2;i+1<spec.length;i++){
            if(spec[i]<top*.07||spec[i]<spec[i-1]||spec[i]<=spec[i+1])continue;
            const peak=interpolation(spec,i)*binHz,ratio=peak/freq,near=Math.round(ratio),tol=Math.max(.075,binHz*.82/freq);
            if(Math.abs(ratio-1)<=tol)fundamental=true;
            if(near<1||Math.abs(ratio-near)>tol)nonharmonic=true;
          }
          if(fundamental&&!nonharmonic&&midi>=33&&midi<=86&&Math.abs(n-midi)<.49){
            Object.assign(f,{midi,hz:freq,confidence:m});voiced++;
          }else uncertain++;
        }else uncertain++;
      }
      frames.push(f);
    }
    const good=frames.filter(f=>f.midi!==null),freq=median(good.map(f=>f.hz));
    const pitch=freq?{midi:Math.round(69+12*Math.log2(freq/440)),hz:round(freq,1),confidence:round(mean(good.map(f=>f.confidence)),2),
      voicedFraction:round(voiced/Math.max(1,frames.length),3)}:null;
    return {frames,pitch,active,uncertain};
  }
  function segments(result,offset,u,maxEnd) {
    const groups=[];let last=null;
    for(const f of result.frames){
      if(f.midi===null){last=null;continue;}
      if(last&&last.n===f.midi&&Math.abs(last.end-f.start)<.003){last.end=f.end;last.rms.push(f.rms);}
      else{last={n:f.midi,start:f.start,end:f.end,rms:[f.rms]};groups.push(last);}
    }
    return groups.filter(g=>g.end-g.start>=.075).map(g=>{
      const s=offset+g.start/u,d=Math.min(maxEnd-s,(g.end-g.start)/u);
      return {n:g.n,s:round(s,5),d:round(d,5),v:round(cap(Math.sqrt(mean(g.rms))*.95,.12,.95),3)};
    }).filter(n=>n.d>0);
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
  async function preview({operation='pitch-to-midi'}={}) {return guarded(async()=>{
    require(['pitch-to-midi','mid-side'].includes(operation),'Unsupported audio edit.');
    pending=null;
    require(rec?.state!=='recording','Finish recording before previewing an edit.');
    const s=snapshot('clip'),{buffer,length}=await clipSignal(s,MAX_PITCH,true);
    if(operation==='mid-side'){
      require(buffer.numberOfChannels===2,'Mid/side extraction requires a stereo source.');
      require(p.tracks.length<=78,'Two empty track slots are required.');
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
  async function apply(id) {
    require(!running&&pending?.plan.id===id,'No matching pending audio preview.');
    const {s,plan,buffers}=pending;
    pending=null;
    return guarded(async()=>{
      require(rec?.state!=='recording','Finish recording before applying edits.');
      still(s,true);ensureClip(s,true);
      if(plan.operation==='mid-side'){
        require(p.tracks.length<=78,'Two empty track slots are required.');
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
          const before=rev;
          commit(language==='en'?'Stereo center/side extraction':'Виділення стереоцентру та різниці',()=>{
            sel=p.tracks.push(...layers)-2;pane='audio';clipIndex=0;focused=null;
          });
          require(rev===before+1&&layers.every(t=>p.tracks.includes(t)),'Could not apply the conversion.');
          applied=true;return {applied:true,tracks:layers.length,track:sel};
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
      const before=rev;
      commit(language==='en'?'Pitch to MIDI':'Аудіо в MIDI',()=>{
        sel=p.tracks.push(layer)-1;pane='notes';clipIndex=0;focused=null;
      });
      require(rev===before+1&&p.tracks.includes(layer),'Could not apply the conversion.');
      return {applied:true,notes:plan.notes.length,track:sel};
    });
  }
  function cancel(id) {if(pending?.plan.id===id){pending=null;return true;}return false;}
  return Object.freeze({analyze,preview,apply,cancel,supports:operation=>['pitch-to-midi','mid-side'].includes(operation),message});
})();

