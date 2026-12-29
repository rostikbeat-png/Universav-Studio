import assert from 'node:assert/strict';
import { E, withStudio } from './sound-page.mjs';

// Disposable audio and a real offline tab. Keep the download in memory.
await withStudio(async () => {
  await E(`
    window.layerFixture=()=>{
      if($('modal').open)$('modal').close();
      const x=song([audio('Take',[clip(loud,0)])]);
      switchTo(x,[],false);
      focusTrack(p.tracks.length-1,0,0);
      window.original=JSON.stringify(p);
      window.count=p.tracks.length;
      layerMenu();
    };
    window.layerButtons=()=>['splitLayers','saveLayers','doubleVox'].map(id=>$(id));
    window.waitLayers=()=>until(()=>!$('modal').open,15000);
    window.layerZip=null;
    download=(name,data,type)=>{layerZip={name,data,type}};
    0`);
  for (const lang of ['en','uk']) {
    const labels = await E(`language='${lang}';layerFixture();[...layerButtons().map(b=>b.textContent.trim()),$('splitPct').hidden]`);
    assert.deepEqual(labels, lang === 'en' ? ['To tracks','WAV · ZIP','Stereo double',true] : ['На доріжки','WAV · ZIP','Стереодубль',true]);
    assert.match(await E("$('modal').textContent"), lang === 'en' ? /Separate transients/ : /Розділення на атаки/);
  }
  await E("$('doubleVox').click();waitLayers()");
  assert.deepEqual(await E('p.tracks.slice(count).map(t=>[t.name,t.pan,t.notes[0].src===loud.id])'),
    [['Take · L',-.75,true],['Take · R',.75,true]]);
  assert.equal(await E('recall();JSON.stringify(p)===original'), true);
  console.log('PASS audio layers in both languages, stereo double and undo');

  await E("layerFixture();window.progressBar=$('splitPct');$('saveLayers').click();waitLayers()");
  assert.deepEqual(await E("[progressBar.hidden,progressBar.value]"),[false,1]);
  const archive = await E(`(()=>{
    const files=fflate.unzipSync(layerZip.data);
    return [layerZip.name,layerZip.type,Object.keys(files).sort(),Object.values(files).every(bytes=>{
      const wav=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
      return wav.getUint16(20,true)===3&&wav.getUint16(22,true)===2&&wav.getUint16(34,true)===32&&bytes.length>58;
    }),JSON.stringify(p)===original,editHistory.past.length];
  })()`);
  assert.deepEqual(archive, ['Layers.zip','application/zip',['Bass.wav','Centre.wav','Residual.wav','Transients.wav'],true,true,0]);
  console.log('PASS audio layers export four stereo float WAVs without changing the project');

  await E("layerFixture();$('splitLayers').click();waitLayers()");
  assert.deepEqual(await E(`[p.tracks[count-1].notes[0].muted,p.tracks.slice(count).map(t=>t.name),
    p.tracks.slice(count).every(t=>t.inst==='audio'&&t.notes.length===1&&!!bank[t.notes[0].src]),editHistory.past.length]`),
    [true,['Transients','Bass','Centre','Residual'],true,1]);
  assert.equal(await E('recall();JSON.stringify(p)===original'), true);
  console.log('PASS four layers, muted original and one undo');

  for (const interrupt of ['close','reopen','lock','edit','switch']) {
    const result = await E(`(async()=>{
      layerFixture();
      const before=p, lane=current(), decode=clipBuf, buffer=await decode(lane.notes[0],p);
      let resume;
      clipBuf=()=>new Promise(r=>{resume=r});
      try {
        $('doubleVox').click();
        await Promise.resolve(); // Let the click update the controls while decoding is paused.
        const disabled=layerButtons().every(b=>b.disabled);
        switch('${interrupt}') {
          case 'close': $('modal').close(); break;
          case 'reopen': $('modal').close(); layerMenu(); break;
          case 'lock': lane.lock=true; break;
          case 'edit': commit('change during decoding',()=>p.name='Changed'); break;
          case 'switch': switchTo(blankProject(),[],false); break;
        }
        const state=JSON.stringify([p,before,editHistory.past]);
        resume(buffer);
        await new Promise(r=>setTimeout(r,40));
        return [disabled,JSON.stringify([p,before,editHistory.past])===state,
          '${interrupt}'!=='reopen'||($('modal').open&&layerButtons().every(b=>!b.disabled))];
      } finally {clipBuf=decode}
    })()`);
    assert.deepEqual(result,[true,true,true],interrupt);
  }
  // An old decode error belongs to the old dialog, even if a new one is open.
  const reopened = await E(`(async()=>{
    layerFixture();
    const decode=clipBuf;
    let reject;
    clipBuf=()=>new Promise((_,no)=>{reject=no});
    try {
      $('splitLayers').click();
      $('modal').close();
      layerMenu();
      reject(Error('Late error'));
      await new Promise(r=>setTimeout(r,40));
      return [$('modal').open,$('err').textContent,layerButtons().every(b=>!b.disabled),JSON.stringify(p)===original];
    } finally {clipBuf=decode}
  })()`);
  assert.deepEqual(reopened,[true,'',true,true]);
  console.log('PASS audio layers stop after close, reopen, lock, edit and project switch');
});
