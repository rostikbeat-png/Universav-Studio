type SignalBuffer = import('./audio-buffer.ts').PcmBuffer;
type PitchFrame = {
  start: number; end: number; midi: number | null; hz: number | null;
  confidence: number; rms: number;
};
type PitchGroup = { n: number; start: number; end: number; rms: number[] };

// Analysis runs at the decoded clip rate. Confidence scores are heuristic.
export const signalAnalysis = (() => {
  const NAMES=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
  const FULL_SCALE=.9999;
  const round=(n: number,d=3)=>Number.isFinite(n)?Number(n.toFixed(d)):null;
  const cap=(n: number,a: number,b: number)=>Math.max(a,Math.min(b,n));
  const db=(v: number)=>v>0?round(20*Math.log10(v),2):null;
  const mean=(a: number[])=>a.length?a.reduce((s,n)=>s+n,0)/a.length:0;
  const median=(a: number[])=>{const b=[...a].sort((a,b)=>a-b);return b.length?(b[(b.length-1)>>1]+b[b.length>>1])/2:null;};
  function signalStats(buffer: SignalBuffer,length: number) {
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
  // Anti-aliasing via local averaging before analysis. No playback/resampling edit.
  function reduceRate(a: Float32Array,sr: number,target=16000) {
    if(sr<=target)return {a,sr};
    const rate=sr/target,len=Math.floor(a.length/rate),out=new Float32Array(len);
    for(let i=0;i<len;i++){
      const begin=Math.floor(i*rate),end=Math.max(begin+1,Math.floor((i+1)*rate));
      let sum=0;for(let j=begin;j<end;j++)sum+=a[j];
      out[i]=sum/(end-begin);
    }
    return {a:out,sr:target};
  }
  function fft(a: Float32Array,start: number,size: number) {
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
  const interpolation=(s: Float64Array,k: number)=>{
    const l=Math.log(s[k-1]+1e-20),m=Math.log(s[k]+1e-20),r=Math.log(s[k+1]+1e-20);
    return k+cap(.5*(l-r)/(l-2*m+r||1),-.5,.5);
  };
  function tempo(a: Float32Array,sr: number) {
    if(a.length/sr<2)return null;
    const hop=Math.max(1,Math.round(sr*.01)),env: number[]=[];
    for(let i=0;i+hop<=a.length;i+=hop){
      let e=0;for(let j=i;j<i+hop;j++)e+=a[j]*a[j];
      env.push(Math.sqrt(e/hop));
    }
    const novelty=env.map((v,i)=>Math.max(0,v-(env[i-2]||0))),max=novelty.reduce((m,v)=>Math.max(m,v),0);
    if(max<.006)return null;
    const threshold=Math.max(.006,max*.13,mean(novelty)*2.5), peaks: {t:number; strength:number}[]=[];
    for(let i=1;i<novelty.length-1;i++){
      if(novelty[i]<threshold||novelty[i]<novelty[i-1]||novelty[i]<novelty[i+1])continue;
      const pos=i*hop/sr,last=peaks.at(-1);
      if(last&&pos-last.t<.09){if(novelty[i]>last.strength)peaks[peaks.length-1]={t:pos,strength:novelty[i]};}
      else peaks.push({t:pos,strength:novelty[i]});
    }
    if(peaks.length<5)return null;
    const intervals=peaks.slice(1).map((v,i)=>v.t-peaks[i].t).filter(v=>v>=.18&&v<=2);
    if(intervals.length<4||intervals.length<.6*(peaks.length-1))return null;
    let period=median(intervals)!,bpm=60/period;
    if(bpm<55||bpm>200)return null;
    const fits=intervals.filter(v=>Math.abs(v-period)<=.08*period).length/intervals.length;
    if(fits<.72)return null;
    return {bpm:round(bpm,1),confidence:round(fits*cap(intervals.length/8,.5,1),2)};
  }
  const major=[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88],
    minor=[6.33,2.68,3.52,5.38,2.6,3.53,2.54,4.75,3.98,2.69,3.34,3.17];
  function correlation(a: number[],b: number[]) {
    const x=mean(a),y=mean(b);
    let dot=0,pa=0,pb=0;
    for(let i=0;i<a.length;i++){const u=a[i]-x,v=b[i]-y;dot+=u*v;pa+=u*u;pb+=v*v;}
    return pa&&pb?dot/Math.sqrt(pa*pb):0;
  }
  function keyEstimate(ch: number[],duration: number) {
    const max=Math.max(...ch);
    if(duration<3||max<=0||ch.filter(v=>v>.12*max).length<4)return null;
    const scores=[];
    for(let root=0;root<12;root++)for(const [mode,profile] of [['major',major],['minor',minor]] as const)
      scores.push({name:NAMES[root],mode,score:correlation(ch,ch.map((_,i)=>profile[(i-root+12)%12]))});
    scores.sort((a,b)=>b.score-a.score);
    const a=scores[0],margin=a.score-scores[1].score;
    if(a.score<.68||margin<.045)return null;
    return {name:a.name,mode:a.mode,confidence:round(cap(a.score*cap(margin/.25,0,1),0,1),2)};
  }
  function chordEstimate(ch: number[]) {
    const sum=ch.reduce((x,y)=>x+y,0),max=Math.max(...ch);
    if(sum<=0||ch.filter(v=>v>.11*max).length<3)return null;
    const scores=[];
    for(let root=0;root<12;root++)for(const [mode,third] of [['',4],['m',3]] as const){
      const tones=[ch[root],ch[(root+third)%12],ch[(root+7)%12]],coverage=tones.reduce((x,y)=>x+y,0)/sum;
      if(Math.min(...tones)<.075*max)continue;
      scores.push({name:NAMES[root]+mode,score:coverage*(.85+.15*Math.min(...tones)/max)});
    }
    scores.sort((a,b)=>b.score-a.score);
    if(!scores.length||scores[0].score<.66||scores[0].score-(scores[1]?.score||0)<.06)return null;
    return {name:scores[0].name,confidence:round(scores[0].score,2)};
  }
  function spectrum(a: Float32Array,sr: number) {
    const reduced=reduceRate(a,sr,16000);a=reduced.a;sr=reduced.sr;
    const N=4096,hop=Math.round(sr*.28),all: number[]=Array(12).fill(0),windows: number[][]=[];
    let low=0,mid=0,high=0,weighted=0,total=0;
    for(let i=0;i+N<=a.length;i+=hop){
      const spec=fft(a,i,N),ch: number[]=Array(12).fill(0);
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
    const chords: {name:string;confidence:number|null;start:number;end:number|null}[]=[];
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
  function pitchFrames(input: Float32Array,sr: number) {
    const reduced=reduceRate(input,sr,8000),a=reduced.a;sr=reduced.sr;
    const hop=Math.max(1,Math.round(sr*.02)),size=Math.round(sr*.064),minLag=Math.max(2,Math.floor(sr/1200)),
      maxLag=Math.min(Math.floor(sr/55),size>>1);
    let active=0,uncertain=0,voiced=0;const frames=[];
    for(let h=0;h<a.length;h+=hop){
      const frameStart=Math.max(0,Math.floor(h+hop/2-size/2)),end=Math.min(a.length,frameStart+size);
      let sum=0,mu=0;for(let i=frameStart;i<end;i++)mu+=a[i];mu/=end-frameStart;
      for(let i=frameStart;i<end;i++)sum+=(a[i]-mu)**2;
      const rms=Math.sqrt(sum/(end-frameStart));
      let f: PitchFrame={start:h/sr,end:Math.min(h+hop,a.length)/sr,midi:null,hz:null,confidence:0,rms};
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
    const good=frames.filter(f=>f.midi!==null),freq=median(good.map(f=>f.hz!));
    const pitch=freq?{midi:Math.round(69+12*Math.log2(freq/440)),hz:round(freq,1),confidence:round(mean(good.map(f=>f.confidence)),2),
      voicedFraction:round(voiced/Math.max(1,frames.length),3)}:null;
    return {frames,pitch,active,uncertain};
  }
  function segments(result: ReturnType<typeof pitchFrames>,offset: number,u: number,maxEnd: number) {
    const groups: PitchGroup[]=[];let last: PitchGroup|null=null;
    for(const f of result.frames){
      if(f.midi===null){last=null;continue;}
      if(last&&last.n===f.midi&&Math.abs(last.end-f.start)<.003){last.end=f.end;last.rms.push(f.rms);}
      else{last={n:f.midi,start:f.start,end:f.end,rms:[f.rms]};groups.push(last);}
    }
    return groups.filter(g=>g.end-g.start>=.075).map(g=>{
      const s=offset+g.start/u,d=Math.min(maxEnd-s,(g.end-g.start)/u);
      return {n:g.n,s:round(s,5),d:round(d,5),v:round(cap(Math.sqrt(mean(g.rms))*.95,.12,.95),3)};
    }).filter(n=>n.d!==null && n.d>0);
  }
  return { fft, round, mean, signalStats, tempo, spectrum, pitchFrames, segments };
})();
