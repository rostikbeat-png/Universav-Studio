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
  const source=p,t=current(),note=t.notes[editorSelection.clip],stamp=rev,el=$('splitPct');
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
    editorSelection.track=p.tracks.length;editorSelection.clip=0;
    p.tracks.push(...result);
  });
  document.querySelectorAll('.trackRow:not(.ruler)')[editorSelection.track]?.scrollIntoView({block:'nearest'});
}
