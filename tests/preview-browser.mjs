import assert from 'node:assert/strict';
import { E, check, send, withStudio } from './sound-page.mjs';

// The pages without an editor play too: the picture of the start page, the cards of projects and templates. The line over
// a picture stands where the sound is. The start page is shown in the offline studio; browser.mjs opens the real one.
await withStudio(async () => {
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 950, deviceScaleFactor: 1, mobile: false });
  await E(`(()=>{
    window.wait=ms=>new Promise(r=>setTimeout(r,ms));
    window.frame=()=>new Promise(r=>requestAnimationFrame(r));
    window.errors=[];addEventListener('error',e=>errors.push(e.message));
    window.sounds=()=>until(()=>playing&&live);
    window.lines=()=>document.querySelectorAll('#trialLine').length;
    // The place of the line over its picture, from 0 to 1.
    window.line=()=>new DOMMatrix(getComputedStyle($('trialLine')).transform).m41/$('trialLine').offsetWidth;
    // The greatest distance between the line and the sound in this time.
    window.apart=async(ms,place)=>{let worst=0;for(const end=performance.now()+ms;performance.now()<end;){await frame();if($('trialLine'))worst=Math.max(worst,Math.abs(line()-place(live.position())))}return worst};
  })()`);

  await check('a card of a project: a line over its picture, one sound at a time, both end together', async () => {
    const r = await E(`(async()=>{
      for(const [name,bars] of [['Long',16],['Short',1]]){const x=blankProject(bars);x.name=name;x.bpm=name==='Long'?120:240;x.sections=[{id:'v',start:0,bars}];
        x.tracks[0].notes=Array.from({length:4*bars},(_,i)=>({s:4*i,n:36,d:1,v:.9}));switchTo(x);commit('Named',()=>{})}
      await until(()=>!offlineWrites.size);closeProject();await until(()=>document.querySelectorAll('.hm-card[data-id]').length===2);
      const card=name=>[...document.querySelectorAll('.hm-card[data-id]')].find(c=>c.querySelector('.hm-name').textContent===name),
        button=name=>card(name).querySelector('.hm-controls button'),on=()=>['Long','Short'].map(n=>button(n).classList.contains('on'));
      const out={before:[lines(),on()]};
      button('Long').click();out.click=on();await sounds();await wait(100);
      out.place=[lines(),card('Long').contains($('trialLine'))];out.off=await apart(1200,s=>s/256);out.moved=line();
      button('Short').click();await until(()=>playing&&live?.x.name==='Short');out.other=[lines(),card('Short').contains($('trialLine')),on()];
      await until(()=>!playing);out.ended=[lines(),on()];
      button('Long').click();await sounds();button('Long').click();out.stopped=[playing,lines(),on()];return out})()`);
    const text = JSON.stringify(r);
    assert.deepEqual([r.before, r.click, r.place], [[0, [false, false]], [true, false], [1, true]], text);
    assert.ok(r.off < .01 && r.moved > .03, 'the line is where the sound is: ' + text);
    assert.deepEqual([r.other, r.ended, r.stopped], [[1, true, [false, true]], [0, [false, false]], [false, 0, [false, false]]], text);
  });

  await check('the first card offers three ways, the beats first and the empty project last', async () => {
    const r = await E(`(()=>{const doors=()=>[...document.querySelectorAll('.hm-door')].map(e=>e.id),out=[doors(),$('shelf').firstElementChild.className];
      const mine=projects;projects=[];document.querySelector('studio-home').refresh();
      const first=$('shelf').firstElementChild;out.push(doors(),first.className,$('shelf').children.length,first.querySelectorAll('.hm-map rect').length>10);
      homeState.search='x';document.querySelector('studio-home').refresh();out.push($('shelf').firstElementChild.className);
      homeState.search='';projects=mine;document.querySelector('studio-home').refresh();return out})()`);
    const ways = ['templates', 'tellProducer', 'newLocal'];
    assert.deepEqual(r, [ways, 'hm-card hm-doors', ways, 'hm-doors hm-first', 1, true, 'hm-card hm-doors']);
  });

  await check('the bar of the projects page stays in one row on a phone', async () => {
    for (const width of [360, 390, 640]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 700, deviceScaleFactor: 1, mobile: false });
      const r = await E(`(()=>{const boxes=[...document.querySelectorAll('.hm-bar :is(strong,button,small)')].filter(e=>e.offsetWidth).map(e=>e.getBoundingClientRect()),bar=document.querySelector('.hm-bar').getBoundingClientRect();
        return [boxes.every(b=>b.top>=bar.top&&b.bottom<=bar.bottom&&b.right<=innerWidth),boxes.every((b,i)=>!i||b.left>=boxes[i-1].right)]})()`);
      assert.deepEqual(r, [true, true], 'at ' + width);
    }
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 950, deviceScaleFactor: 1, mobile: false });
  });

  await check('a template plays under a resting mouse and stops without it', async () => {
    await E("$('templates').click()");
    const middle = (id, part) => E(`(()=>{const b=document.querySelector('[data-template=${id}]').closest('.hm-card').querySelector('${part}');b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`);
    const move = ([x, y]) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    const press = async ([x, y]) => { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
    const on = () => E("[...document.querySelectorAll('.hm-templates .hm-controls .on')].map(e=>e.closest('.hm-card').querySelector('[data-template]').dataset.template)");
    const empty = await middle('blank', '.hm-name'), play = await middle('trap', '.hm-controls button');
    await move(empty);
    await move(play);
    await E("until(()=>playing&&live)");
    assert.deepEqual(await on(), ['trap'], 'plays by itself');
    await move(empty);
    await E('until(()=>!playing)');
    assert.deepEqual(await on(), [], 'the mouse has left');
    // The sound began by itself a moment before the click on Play: it goes on, also without the mouse.
    await move(play);
    await E("until(()=>document.querySelector('.hm-templates .hm-controls .on'))");
    await press(play);
    await move(empty);
    await E("until(()=>playing&&live)");
    await E('wait(450)');
    assert.deepEqual([await on(), await E('playing')], [['trap'], true], 'a click keeps it');
    await move(play);
    await E('wait(450)');
    assert.equal(await E('playing'), true, 'the mouse does not switch off what was switched on by hand');
    await press(play);
    assert.deepEqual([await on(), await E('playing')], [[], false]);
    await move(empty);
    await E("$('modal').close()");
  });

  await check('a template plays with its line, closing nothing and changing nothing', async () => {
    const r = await E(`(async()=>{
      $('templates').click();const button=id=>document.querySelector('[data-template='+id+']').closest('.hm-card').querySelector('.hm-controls button');
      button('trap').click();await sounds();await wait(150);const out={line:[lines(),button('trap').closest('.hm-card').contains($('trialLine')),$('modal').open]};
      const length=studio.actions.templatesView().find(t=>t.id==='trap').bars*16;out.off=await apart(600,s=>s/length);
      button('lofi').click();await until(()=>playing&&live&&button('lofi').closest('.hm-card').contains($('trialLine')));out.one=[lines(),button('trap').classList.contains('on')];
      stop();out.end=[lines(),button('lofi').classList.contains('on')];$('modal').close();return out})()`);
    const text = JSON.stringify(r);
    assert.deepEqual([r.line, r.one, r.end], [[1, true, true], [1, false], [0, false]], text);
    assert.ok(r.off < .01, text);
  });

  await check('the picture of the start page plays its own notes and lights them', async () => {
    const r = await E(`(async()=>{
      Object.assign(studio.actions,{authView:()=>({register:true,publicSite:false,outcome:''}),googleEnabled:()=>Promise.resolve(false)});
      $('app').innerHTML='<studio-sign-in style="display:contents"></studio-sign-in>';await wait(50);
      const view=studio.actions.demoView(),button=$('demoPlay'),text=()=>button.textContent.trim(),box=e=>e.getBoundingClientRect();
      const lit=()=>['.s-region','.s-note'].map(q=>document.querySelectorAll('.hm-studio '+q+'[data-now]').length);
      $('access').elements.email.value='typed@studio.invalid';
      const out={before:[text(),line(),lit()],drawn:document.querySelectorAll('.s-note').length,wanted:view.lanes[3].notes.length};
      button.click();out.click=text();await sounds();await wait(100);
      // The same notes: every note of the picture is in the song that plays.
      out.same=view.lanes.every((lane,i)=>lane.notes.length>7&&lane.notes.every(n=>live.x.tracks[i].notes.some(m=>m.s===n.s+view.start&&m.n===n.n)));
      // The left side of a note is where the line is when the note sounds.
      const note=[...document.querySelectorAll('.s-note')].at(-1),area=box($('trialLine').parentElement);
      out.aligned=Math.abs((box(note).left-area.left)/area.width-(+note.dataset.from-view.start)/128);
      out.off=await apart(700,s=>(s-view.start)/128);
      let bright=0,beat=0,notes=0;for(const end=performance.now()+1800;performance.now()<end;){await frame();
        bright=Math.max(bright,...[...document.querySelectorAll('.hm-line .strike')].map(e=>+e.style.opacity));if(button.style.transform)beat++;notes=Math.max(notes,lit()[1])}
      Object.assign(out,{bright,beat,notes,regions:lit()[0],form:$('access').elements.email.value});
      button.click();out.after=[text(),line(),lit(),playing,button.style.transform];
      button.click();await sounds();await until(()=>document.querySelectorAll('.s-region[data-now]').length);stop();out.again=lit();return out})()`);
    const text = JSON.stringify(r);
    assert.deepEqual([r.before, r.click], [['Послухати біт', 0, [0, 0]], 'Зупинити'], text);
    assert.ok(r.drawn === r.wanted && r.drawn > 20 && r.same, 'the notes of the song: ' + text);
    assert.ok(r.aligned < .004 && r.off < .01, 'the line, the notes and the sound agree: ' + text);
    // Four tracks have notes in the verse, the atmosphere enters in the chorus.
    assert.ok(r.bright > .3 && r.beat > 0 && r.notes > 0 && r.regions === 4, 'lights: ' + text);
    assert.equal(r.form, 'typed@studio.invalid', 'what was typed stays');
    assert.deepEqual([r.after, r.again], [['Послухати біт', 0, [0, 0], false, ''], [0, 0]], text);
  });

  await check('the sign-in through Google: hidden where it is not set up, explained on the public site', async () => {
    const r = await E(`(async()=>{const out=[];
      for(const [publicSite,enabled] of [[false,false],[false,true],[true,false],[true,true]]){
        Object.assign(studio.actions,{authView:()=>({register:false,publicSite,outcome:''}),googleEnabled:()=>Promise.resolve(enabled)});
        $('app').innerHTML='<studio-sign-in style="display:contents"></studio-sign-in>';await wait(60);
        out.push([$('google')?!$('google').disabled:null,$('googleHint')?.textContent.slice(0,14)??'',document.querySelectorAll('.hm-start a').length,document.querySelectorAll('.hm-pitch li button').length])}
      const asked=[];Object.assign(studio.actions,{signInFor:next=>asked.push(next),authMode(){}});
      document.querySelectorAll('.hm-pitch li button')[2].click();out.push([asked.join(),document.activeElement.name]);
      Object.assign(studio.actions,{authView:()=>({register:false,publicSite:false,outcome:''})});document.querySelector('studio-sign-in').refresh();return out})()`);
    assert.deepEqual(r, [[null, '', 6, 0], [true, 'Перший вхід ст', 6, 0], [false, 'Не налаштовано', 0, 4], [true, 'Перший вхід ст', 0, 4], ['wish-2', 'email']]);
  });

  await check('the line fits at every width', async () => {
    for (const width of [360, 390, 768, 1440]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
      const r = await E(`(()=>{const area=$('trialLine').parentElement.getBoundingClientRect(),frame=document.querySelector('.hm-frame').getBoundingClientRect(),button=$('demoPlay').getBoundingClientRect();
        return [area.left>=frame.left,area.right<=frame.right+2,button.width<frame.width&&button.height>=36,document.querySelector('.hm-start').scrollWidth<=document.querySelector('.hm-start').clientWidth]})()`);
      assert.deepEqual(r, [true, true, true, true], 'at ' + width);
    }
  });

  // Opens the page again at a link of the start page.
  const open = async hash => {
      await E(`(async()=>{stop();while(offlineWrites.size)await Promise.all([...offlineWrites]);location.hash='${hash}'})()`);
      await send('Page.reload');
      await new Promise(r => setTimeout(r, 300));
      for (let i = 0; i < 100 && !await E("document.readyState==='complete'&&typeof documentStore!=='undefined'&&!!($('arr')||$('newLocal'))").catch(() => false); i++) await new Promise(r => setTimeout(r, 100));
  };
  await check('a link opens the same beat once', async () => {
    await open('beat');
    assert.deepEqual(await E("[documentStore.active,p.name,location.hash,JSON.stringify(p.tracks.map(t=>t.notes))===JSON.stringify(create(0,2027).tracks.map(t=>t.notes))]"), [true, 'Нічний ескіз', '', true]);
    await open('');
    assert.equal(await E('documentStore.active'), false, 'a reload shows the projects');
  });

  await check('a wish opens the producer, who plans the beat without a model', async () => {
    const wishes = await E('studio.actions.startWishes()');
    for (const [i, bpm] of [[0, 82], [1, null], [3, 80]]) {
      await open('wish-' + i);
      const r = await E(`(async()=>{const until=async test=>{for(const end=performance.now()+9000;!test();){if(performance.now()>end)throw Error('timeout '+test+document.querySelector('studio-producer')?.innerText);await new Promise(r=>setTimeout(r,20))}};
        await until(()=>document.querySelector('.pc-card[data-kind=plan]'));const card=document.querySelector('.pc-card[data-kind=plan]');
        return [document.querySelector('.pc-user').innerText,card.textContent,location.hash]})()`);
      assert.ok(r[0].includes(wishes[i]) && r[2] === '', JSON.stringify(r));
      if (bpm) assert.ok(r[1].includes(bpm + ' BPM'), JSON.stringify(r));
    }
    await open('wish-7');
    assert.equal(await E('documentStore.active'), false, 'an unknown wish is not a wish');
    await E("$('tellProducer').click()");
    assert.deepEqual(await E("[documentStore.active,tab,document.activeElement===$('chatInput'),$('chatInput').value]"), [true, 'studio', true, '']);
  });
  assert.deepEqual(await E('window.errors??[]'), []);
});
