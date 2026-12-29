function layerMenu(){
  if(!guard())return;
  modal(tr('Аудіошари'),'<studio-audio-layers style="display:contents"></studio-audio-layers>');
}
async function processLayers(mode,progress){
  const dialog=$('modal').querySelector('studio-audio-layers');
  const source=documentStore.project,stamp=documentStore.revision,index=editorSelection.track,clip=editorSelection.clip;
  const t=source?.tracks[index],note=t?.notes[clip];
  const valid=()=>dialog?.isConnected && $('modal').open && documentStore.active &&
    documentStore.project===source && documentStore.revision===stamp &&
    source.tracks[index]===t && !t.lock && t.notes[clip]===note;
  if(!note?.src||!valid())return;
  try {
    await renderAudioLayers(mode,t,note,progress,valid);
  } catch(error) {
    // A canceled render must not put an error in a newer dialog.
    if(valid() || (dialog.isConnected && !$('modal').open))throw error;
  }
}
async function renderAudioLayers(mode,t,note,progress,valid){
  const doubles=mode==='double',zip=mode==='zip';
  if(!zip&&p.tracks.length+(doubles?2:4)>80)throw Error(tr('Досягнуто 80 доріжок'));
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
  if(buf.duration>180)throw Error(tr("Вибери кліп до 180 с"));
  if(!zip&&hosted&&!localDesk.fits(p,buf.length*4*4))
    throw Error(tr("Перевищено розмір проєкту. Обери WAV · ZIP або офлайн-версію."));
  const samples=await separateSignal(buf.getChannelData(0),buf.getChannelData(buf.numberOfChannels>1?1:0),buf.sampleRate,async value=>{
    if(!valid())throw Error(tr("Обробку скасовано"));
    progress(value);await new Promise(resolve=>setTimeout(resolve,1));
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
  commit(tr("Розділити запис"),()=>{
    note.muted=true;
    editorSelection.track=p.tracks.length;editorSelection.clip=0;
    p.tracks.push(...result);
  });
  document.querySelectorAll('.trackRow:not(.ruler)')[editorSelection.track]?.scrollIntoView({block:'nearest'});
}
