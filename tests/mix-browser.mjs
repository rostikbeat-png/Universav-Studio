import assert from 'node:assert/strict';
import { E, check, withStudio } from './sound-page.mjs';

// The Mix & Master window in a real Chrome: rules on test signals, one undo, locked tracks, honest numbers.
const project = () => E('JSON.stringify(p)');
await withStudio(async () => {
  await E(`(()=>{
    window.lane=(name,kind,vol,notes,patch={})=>Object.assign(track(kind,name,'synth'),{rack:[],vol,pan:0,notes},patch);
    window.beats=(n,d=2)=>Array.from({length:32},(_,i)=>({n,s:i*2,d,v:.8}));
    window.openSong=()=>{
      const x=song([lane('Синт-бас',1,.1,beats(36)),lane('Клавіші',2,1.2,[60,64,67].flatMap(n=>beats(n))),
        lane('Соло тест',3,.9,beats(76,1),{rack:[{id:'delay',v:.2,on:true},{id:'verb',v:.7,on:true}]}),
        lane('Струни тест',4,.5,beats(55),{lock:true}),lane('Порожня',3,.5,[])]);
      x.master.rack=[];switchTo(x,[],false);tab='studio';refreshProject()};
    window.steps=()=>editHistory.past.length;
    window.pick=(id,value)=>{const f=$(id);f.value=value;f.dispatchEvent(new Event('change',{bubbles:true}))};
    window.at=x=>p.tracks.findIndex(t=>t.name===x);
    window.named=x=>p.tracks[at(x)];
    openSong();
  })()`);

  await check('the mixer opens the window with guessed roles that can be corrected', async () => {
    await E(`showMixer();$('masteringBtn').click()`);
    const roles = () => E(`Object.fromEntries([...document.querySelectorAll('[data-mix-role]')].map(f=>[p.tracks[f.dataset.mixRole].name,f.value]))`);
    const first = await roles();
    assert.deepEqual([first['Синт-бас'], first['Клавіші'], first['Соло тест'], first['Струни тест']], ['bass', 'chords', 'melody', 'pad']);
    const before = await project();
    await E(`(()=>{const f=document.querySelector('[data-mix-role="'+at('Соло тест')+'"]');f.value='vocal';f.dispatchEvent(new Event('change',{bubbles:true}))})()`);
    assert.equal((await roles())['Соло тест'], 'vocal');
    await E(`mixMaster.setRole(at('Соло тест'),'melody')`);
    assert.equal(await project(), before, 'a role is not a change of the project');
  });

  await check('AutoMix changes nothing before it is applied', async () => {
    const before = await project();
    await E(`document.querySelector('[data-mix-step=mix]').click();document.querySelector('[data-mix-space=hall]').click()`);
    await E(`(async()=>{$('mixRun').click();await until(()=>$('mixApply')||$('err').textContent,60000);if($('err').textContent)throw Error($('err').textContent)})()`);
    assert.equal(await project(), before);
    const rows = await E(`document.querySelectorAll('[data-mix-part]').length`);
    assert.equal(rows, 3, 'the locked and the empty track have no row');
  });

  let mixed, told;
  await check('one undo step, the locked track and the effects of the user stay', async () => {
    const before = JSON.parse(await project()), steps = await E('steps()');
    told = await E(`mixMaster.view().report`);
    await E(`$('mixApply').click()`);
    mixed = await project();
    const after = JSON.parse(mixed), by = (x, name) => x.tracks.find(t => t.name === name);
    assert.equal(await E('steps()'), steps + 1);
    for (const name of ['Струни тест', 'Порожня']) assert.deepEqual(by(after, name), by(before, name));
    assert.ok(by(after, 'Синт-бас').vol > by(before, 'Синт-бас').vol && by(after, 'Клавіші').vol < by(before, 'Клавіші').vol, 'levels');
    const solo = by(after, 'Соло тест').rack;
    assert.deepEqual(solo.filter(f => !f.auto).map(f => f.id), ['delay', 'verb']);
    assert.equal(solo.filter(f => f.id === 'verb').length, 1, 'one reverb');
    assert.notEqual(solo.find(f => f.id === 'verb').v, .7);
    assert.ok(by(after, 'Клавіші').rack.every(f => f.auto) && by(after, 'Клавіші').rack.some(f => f.id === 'verb'));
    assert.ok(!by(after, 'Синт-бас').rack.some(f => f.id === 'verb'), 'the bass stays dry');
    await E('recall()');
    assert.deepEqual(JSON.parse(await project()).tracks, before.tracks);
    await E('recall(0,true)');
    assert.deepEqual(JSON.parse(await project()).tracks, after.tracks);
  });

  await check('the shown numbers are the numbers of the applied mix', async () => {
    const real = await E(`(async()=>{const r=mixMaster.view().report,m=mastering.metrics(await bounceRange(p,...${JSON.stringify([(told.bars[0] - 1) * 16, told.bars[1] * 16])}));return m})()`);
    assert.ok(Math.abs(real.lufs - told.after.lufs) < .11, real.lufs + ' and ' + told.after.lufs);
    assert.ok(told.after.peak <= -5.9, 'room for the master: ' + told.after.peak);
    return `${told.before.lufs} -> ${told.after.lufs} LUFS, peak ${told.after.peak} dBFS`;
  });

  await check('a second run gives the same mix and no second set of effects', async () => {
    await E(`(async()=>{await mixMaster.run();$('mixApply').click()})()`);
    const again = JSON.parse(await project());
    JSON.parse(mixed).tracks.forEach((t, i) => {
      assert.deepEqual(again.tracks[i].rack.map(f => f.id), t.rack.map(f => f.id), t.name);
      assert.ok(Math.abs(20 * Math.log10(again.tracks[i].vol / t.vol)) < .5, t.name + ' ' + t.vol + ' ' + again.tracks[i].vol);
    });
  });

  await check('a solo does not change the automatic mix and stays on', async () => {
    const told = await E(`(async()=>{await mixMaster.run();const a=mixMaster.view().report.after;commit('Solo',()=>{named('Соло тест').solo=true});
      await mixMaster.run();const b=mixMaster.view().report.after;$('mixApply').click();const on=named('Соло тест').solo;recall();recall();return [a,b,on]})()`);
    assert.deepEqual(told[0], told[1]);
    assert.equal(told[2], true);
  });

  await check('an edit during the analysis makes the result invalid', async () => {
    const error = await E(`(async()=>{const run=mixMaster.run().then(()=>'',e=>e.message);commit('Edit',()=>{p.bpm=121});return run})()`);
    assert.ok(error, 'must refuse');
    assert.equal(await E(`!!$('mixApply')`), false);
    await E('recall()');
  });

  await check('all tracks locked: a plain message instead of a mix', async () => {
    const error = await E(`(async()=>{commit('Lock',()=>p.tracks.forEach(t=>{t.lock=true}));const e=await mixMaster.run().then(()=>'',e=>e.message);recall();return e})()`);
    assert.match(error, /доріжок|tracks/);
  });

  await check('the master moves the tone towards a reference file', async () => {
    // The reference has much more high end than this mix.
    const note = await E(`(async()=>{
      document.querySelector('[data-mix-step=master]').click();
      const rate=48000,b=new AudioBuffer({length:rate*4,sampleRate:rate,numberOfChannels:1}),a=b.getChannelData(0);let seed=7;
      for(let i=0;i<a.length;i++){seed=(seed*16807)%2147483647;a[i]=.3*(seed/2147483647*2-1)}
      pick('masterMatch','reference');
      const files=new DataTransfer();files.items.add(new File([audioWav(b)],'Bright.wav',{type:'audio/wav'}));
      const field=$('masterReference');field.files=files.files;field.dispatchEvent(new Event('change',{bubbles:true}));
      await until(()=>mastering.controls().reference&&!mastering.controls().busy);
      const before=await project_();
      await mastering.run();
      const r=mastering.report();
      return [r.compared.name,r.gains,r.after.lufs,r.after.peak,r.target,r.before.high,r.after.high,before===await project_()];
      async function project_(){return JSON.stringify(p)}
    })()`);
    const [name, gains, , peak, , highBefore, highAfter, same] = note;
    assert.equal(name, 'Bright.wav');
    assert.ok(same, 'nothing is applied yet');
    assert.ok(gains && gains[0] < gains[5], JSON.stringify(gains));
    assert.ok(highAfter >= highBefore, highBefore + ' to ' + highAfter);
    assert.ok(peak <= -2.5, String(peak));
    return `gains ${gains.join(' ')}, high ${highBefore}% -> ${highAfter}%`;
  });

  await check('one equalizer and one last limiter, one undo, honest result', async () => {
    const shown = await E('mastering.report().after'), before = await project(), steps = await E('steps()');
    await E(`$('masterApply').click()`);
    assert.equal(await E('steps()'), steps + 1);
    assert.deepEqual(await E(`p.master.rack.map(f=>f.id)`), ['eq8', 'limit']);
    const real = await E(`(async()=>mastering.metrics(await bounce(p)))()`);
    assert.ok(Math.abs(real.lufs - shown.lufs) < .11 && Math.abs(real.peak - shown.peak) < .11, JSON.stringify([real, shown]));
    await E(`(async()=>{mixMaster.open('master');await mastering.run();$('masterApply').click()})()`);
    assert.deepEqual(await E(`p.master.rack.map(f=>f.id)`), ['eq8', 'limit'], 'a repeat replaces');
    // A repeat with the same result is no new step.
    await E(`while(steps()>${steps})recall()`);
    assert.deepEqual(JSON.parse(await project()).master, JSON.parse(before).master);
    return `${real.lufs} LUFS, peak ${real.peak} dBFS`;
  });

  await check('the result survives export and import of the project', async () => {
    await E(`recall(0,true)`);
    assert.equal(await E(`(async()=>{const x=await fromJSON(JSON.parse(projectFile(p)));return JSON.stringify([x.master.rack,x.tracks.map(t=>t.rack)])===JSON.stringify([p.master.rack,p.tracks.map(t=>t.rack)])})()`), true);
  });

  await check('both languages, no text without a translation', async () => {
    const left = await E(`(()=>{const keep=language,out=[];language='en';for(const step of ['parts','mix','master']){mixMaster.open(step);
      const own=p.tracks.map(t=>t.name),text=[...$('masteringContent').querySelectorAll('button,label,p,small,option,summary,legend')].map(e=>e.textContent).filter(t=>/[а-яіїєґ]/i.test(t)&&!own.some(n=>t.includes(n)));out.push(...text)}
      language=keep;$('modal').close();return out})()`);
    assert.deepEqual(left, []);
  });
});
