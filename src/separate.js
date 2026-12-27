// Four complementary masks. Percussive transients are estimated by spectral
// flux and local flatness. A centre mask uses stereo coherence, not voice ID.
async function separateSignal(left,right,sr,progress=()=>{}){
  if(left.length!==right.length||!left.length||!Number.isFinite(sr)||sr<=0)throw Error('Invalid PCM');
  const N=2048,H=N/4,F=N/2,sz=left.length;
  const slice=()=>new Float64Array(N);
  const win=slice(),cos=slice(),sin=slice(),swap=new Uint16Array(N);
  for(let i=0;i<N;i++){
    win[i]=.5-.5*Math.cos(i*2*Math.PI/N);
    cos[i]=Math.cos(i*2*Math.PI/N);sin[i]=Math.sin(i*2*Math.PI/N);
    swap[i]=(swap[i>>1]>>1)|((i&1)<<10);
  }
  function fft(re,im,dir){
    for(let i=0;i<N;i++){
      const j=swap[i];
      if(i<j){
        const a=re[i],b=im[i];re[i]=re[j];im[i]=im[j];re[j]=a;im[j]=b;
      }
    }
    for(let step=2;step<=N;step*=2){
      const half=step/2;
      for(let i=0;i<N;i+=step)for(let k=0;k<half;k++){
        const j=i+k,h=j+half,w=k*N/step;
        const a=re[h]*cos[w]-im[h]*dir*sin[w],b=im[h]*cos[w]+re[h]*dir*sin[w];
        re[h]=re[j]-a;re[j]+=a;im[h]=im[j]-b;im[j]+=b;
      }
    }
  }
  const out=Array.from({length:4},()=>[new Float32Array(sz),new Float32Array(sz)]);
  const re=[slice(),slice()],im=[slice(),slice()],ar=slice(),ai=slice();
  const mag=slice(),avg=slice(),masks=[slice(),slice(),slice()];
  const clamp01=x=>Math.max(0,Math.min(1,x));
  for(let start=H-N,frame=0;start<sz;start+=H,frame++){
    if(frame%48===0)await progress(clamp01(start/sz));
    for(let c=0;c<2;c++){
      const source=c?right:left;
      im[c].fill(0);
      for(let i=0;i<N;i++)re[c][i]=(source[start+i]||0)*win[i];
      fft(re[c],im[c],-1);
    }
    for(let k=0;k<=F;k++)mag[k]=Math.hypot(re[0][k],re[1][k],im[0][k],im[1][k]);
    for(let k=0;k<=F;k++){
      const hz=k*sr/N,m=mag[k]+1e-10;
      let floor=0;
      for(let j=-4;j<=4;j++)floor+=mag[Math.max(0,Math.min(F,k+j))];
      const flat=clamp01(floor/(9*m));
      const onset=clamp01((m-1.6*avg[k])/m);
      avg[k]=.8*avg[k]+.2*m;
      const side=Math.hypot(re[0][k]-re[1][k],im[0][k]-im[1][k])/(Math.SQRT2*m);
      const drum=clamp01(onset*.83+flat**3*.25)*(hz<135?.38:1);
      const low=clamp01((235-hz)/115)*(1-drum);
      const centre=(1-drum-low)*clamp01(1-2.2*side)*clamp01((7600-hz)/2800)*clamp01((hz-110)/160);
      masks[0][k]=drum;masks[1][k]=low;masks[2][k]=centre;
    }
    for(let part=0;part<3;part++)for(let c=0;c<2;c++){
      for(let i=0;i<N;i++){
        const weight=masks[part][i<=F?i:N-i];
        ar[i]=re[c][i]*weight;ai[i]=im[c][i]*weight;
      }
      fft(ar,ai,1);
      const lane=out[part][c];
      for(let i=Math.max(0,-start);i<Math.min(N,sz-start);i++)lane[start+i]+=ar[i]*win[i]/(1.5*N);
    }
  }
  for(let c=0;c<2;c++)for(let i=0;i<sz;i++)
    out[3][c][i]=(c?right:left)[i]-out[0][c][i]-out[1][c][i]-out[2][c][i];
  await progress(1);
  return out;
}
function layerMenu(){
  if(!guard())return;
  modal(txt('Аудіошари','Audio layers'),`<p>${txt('Розділення на атаки, бас, центр і залишок. Алгоритм аналізує частоти та стерео. У центрі можуть залишитися інструменти. До 180 с.','Separate transients, bass, centre and residual using spectrum and stereo. Instruments can remain in the centre. Up to 180 s.')}</p>
   <div class="row"><button id="splitLayers" class="primary">${txt('На доріжки','To tracks')}</button><button id="saveLayers">WAV · ZIP</button></div>
   <p>${txt('Для окремого вокалу можна додати два тихих дублі зі зміщенням у часі й висоті.','For isolated vocals add two quiet doubles with small pitch and time offsets.')}</p>
   <button id="doubleVox">${txt('Стереодубль','Stereo double')}</button><progress hidden id="splitPct" max="1"></progress>`);
  for(const id of ['splitLayers','saveLayers','doubleVox'])$(id).onclick=()=>processLayers(id).catch(e=>{
    if($('splitPct'))for(const b of $('modal').querySelectorAll('button[id]'))b.disabled=false;fail(e);
  });
}
async function processLayers(id){
  const source=p,t=current(),note=t.notes[clipIndex],stamp=rev,el=$('splitPct');
  const valid=()=>p===source && rev===stamp && el.isConnected && $('modal').open && !t.lock;
  if(!valid()||!note?.src)return;
  const doubles=id==='doubleVox',zip=id==='saveLayers';
  if(!zip&&p.tracks.length+(doubles?2:4)>80)throw Error(tr('Досягнуто 80 доріжок'));
  for(const b of $('modal').querySelectorAll('button[id]'))b.disabled=true;
  const buf=await clipBuf(note,p);
  if(!valid())return;
  if(doubles){
    $('modal').close();
    return commit('Stereo double',()=>{
      for(const sign of [-1,1]){
        const lane=track(6,t.name.slice(0,120)+(sign<0?' · L':' · R'),'audio');
        lane.vol=t.vol*.29;lane.pan=sign*.75;
        const s=note.s+(sign<0?.016:.029)/unit(p);
        if(s>=bars(p)*16)throw Error(tr('Некоректна тривалість кліпу'));
        lane.notes=[{...note,s,shift:clamp((note.shift||0)+sign*.08,-24,24),muted:false}];
        p.tracks.push(lane);
      }
    });
  }
  if(buf.duration>180)throw Error(txt('Вибери кліп до 180 с','Choose a clip up to 180 s'));
  if(!zip&&hosted&&projectFile(p).length+buf.length*4*4*4/3>31*1048576)
    throw Error(txt('Перевищено розмір проєкту. Обери WAV · ZIP або офлайн-версію.','Project size limit. Choose WAV · ZIP or offline mode.'));
  el.hidden=false;
  const samples=await separateSignal(buf.getChannelData(0),buf.getChannelData(buf.numberOfChannels>1?1:0),buf.sampleRate,async value=>{
    if(!valid())throw Error(txt('Обробку скасовано','Processing cancelled'));
    el.value=value;await new Promise(resolve=>setTimeout(resolve,1));
  });
  const result=[],files={};
  for(let i=0;i<4;i++){
    if(!valid())return;
    const b=new AudioBuffer({length:buf.length,numberOfChannels:2,sampleRate:buf.sampleRate});
    samples[i].forEach((a,ch)=>b.copyToChannel(a,ch));
    const name=['Transients','Bass','Centre','Residual'][i];
    const wav=new Uint8Array(audioWav(b,zip?32:16));
    if(zip)files[name+'.wav']=wav;
    else{
      const asset=await addAsset(name+'.wav',wav,{valid});
      if(!asset||!valid())return;
      const lane=track([0,1,6,7][i],name,'audio');
      lane.vol=t.vol;lane.pan=t.pan;lane.rack=[];lane.cut=20000;lane.solo=t.solo;lane.mute=t.mute;
      lane.notes=[{n:60,v:note.v,s:note.s,d:buf.duration/unit(p),src:asset.id,shift:0,sync:false}];
      result.push(lane);
    }
  }
  if(!valid())return;
  $('modal').close();
  if(zip)return download('Layers.zip',fflate.zipSync(files,{level:0}),'application/zip');
  commit(txt('Розділити запис','Separate recording'),()=>{
    note.muted=true;
    sel=p.tracks.length;clipIndex=0;
    p.tracks.push(...result);
  });
  document.querySelectorAll('.trackRow:not(.ruler)')[sel]?.scrollIntoView({block:'nearest'});
}
