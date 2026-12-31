import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { chatHelpers } from './chat-page.mjs';
import { E, send, check, withStudio } from './sound-page.mjs';

// The producer finds sounds, measures and gives a melody another instrument, all on cards of the chat.
// Runs with test:audio. The verifier leaves it out like the other CHROME_PATH tests, its time limit is too short for a slow machine.
// STUDIO_TEST_SLOW=4 slows the processor down, STUDIO_TEST_SHOTS=folder saves pictures.
const { STUDIO_TEST_SLOW: slow, STUDIO_TEST_SHOTS: shots } = process.env;
const wait = async (condition, ms = 60000) => {
  for (const end = Date.now() + ms; !await E(`Boolean(${condition})`);) {
    if (Date.now() > end) throw Error('timeout ' + condition);
    await new Promise(r => setTimeout(r, 40));
  }
};
const is = async (expression, expected, message) => assert.deepEqual(await E(expression), expected, message ?? expression);
const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
const shot = async name => {
  if (!shots) return;
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(shots + '/' + name + '.png', Buffer.from(data, 'base64'));
};
// The words that open a tool in the chat, and what is on its card.
const words = { 'find-sound': ['знайди звук', 'find-text'], measure: ['виміряй гучність', 'level-send'], 'clip-tools': ['оброби аудіокліп', 'clip-choice'] };
const tool = async id => {
  await E(`say('${words[id][0]}')`);
  await wait(`done()&&!!$('${words[id][1]}')`);
};
const search = async text => {
  await E(`$('find-text').value=${JSON.stringify(text)};$('find-text').dispatchEvent(new Event('input',{bubbles:true}));$('find-send').click()`);
  await wait("!$('find-send').disabled");
};
const measure = async scope => {
  await E(`$('level-scope').value='${scope}';$('level-send').click()`);
  await wait("!$('level-send').disabled");
};
const report = () => E("[...document.querySelectorAll('#level-report dd')].map(e=>e.textContent)");
const advice = () => E("[...document.querySelectorAll('#level-advice li')].map(e=>e.textContent)");
const state = 'JSON.stringify([p,editHistory.past.length,documentStore.revision])';

await withStudio(async () => {
  await send('Runtime.enable');
  if (slow) await send('Emulation.setCPUThrottlingRate', { rate: +slow });
  await size(1440, 950);
  await E(chatHelpers);
  await E(`(async()=>{
    if(language!=='uk')toggleLanguage();
    const wave=async(name,seconds,fn,bits)=>{const rate=48000,b=new AudioBuffer({length:Math.round(rate*seconds),sampleRate:rate,numberOfChannels:1}),a=b.getChannelData(0);
      for(let i=0;i<a.length;i++)a[i]=fn(i/rate);return (await addAsset(name,new Uint8Array(audioWav(b,bits)))).id};
    const sine=(f,t)=>Math.sin(2*Math.PI*f*t);
    window.found={
      steady:await wave('Steady 1 kHz.wav',5,t=>.1*sine(1000,t)),
      over:await wave('Too loud.wav',2,t=>1.189*sine(1000,t),32),
      deep:await wave('Deep.wav',2,t=>.3*sine(55,t)),
      silent:await wave('Silent.wav',1,()=>0),
      // Four notes of half a second: A4, C5, E5, A4.
      melody:await wave('Melody.wav',2,t=>{const k=t%.5,f=[440,523.2511,659.2551,440][Math.floor(t/.5)];return .4*Math.max(0,k<.4?Math.min(1,k/.008,(.4-k)/.012):0)*sine(f,t)}),
    };
    const x=blankProject(8);x.bpm=120;
    x.tracks.push({...track(7,'Записи','audio'),rack:[],notes:Object.values(found).map((src,i)=>({n:60,v:1,s:i*16,d:[40,16,16,8,16][i],src}))});
    switchTo(x,[],false);focusTrack(2,2);side=true;refreshProject();
    window.card=(i=0)=>document.querySelectorAll('#find-cards article')[i];
    window.buttons=(i=0)=>[...card(i).querySelectorAll('button')];
    window.add=(i=0)=>card(i).querySelector('.remoteClip');
    window.clip=i=>focusTrack(7,p.tracks[7].notes[i].s/16,i);
  })()`);

  await check('find by description in both languages', async () => {
    await tool('find-sound');
    const before = await E(state);
    await search('темний бас');
    await is("document.querySelectorAll('#find-cards article').length", 10);
    assert.ok(await E("[...document.querySelectorAll('#find-cards small')].every(e=>/^Контрабас · [A-G]#?\\d · \\d\\.\\d\\d с · центр спектра ≈\\d+ Гц$/.test(e.textContent))"));
    const bright = "[...document.querySelectorAll('#find-cards small')].map(e=>+/≈(\\d+)/.exec(e.textContent)[1])";
    const dark = await E(bright);
    assert.deepEqual(dark, [...dark].sort((a, b) => a - b), 'the darkest first');
    const ids = await E("[...document.querySelectorAll('#find-cards article')].map(e=>e.dataset.sound)");
    await search('dark bass');
    await is("[...document.querySelectorAll('#find-cards article')].map(e=>e.dataset.sound)", ids, 'the same order in English');
    await shot('find');
    await search('попередньому');
    await is("[document.querySelectorAll('#find-cards article').length,/Нічого не підійшло/.test($('find-notes').textContent),$('find-notes').textContent.includes('«попередньому»')]", [0, true, true]);
    await search('808');
    assert.ok(await E("$('find-notes').textContent.includes('Точного запису немає: «808»') && card().textContent.includes('схожий')"));
    assert.equal(await E(state), before, 'a search changes nothing');
    await is("!!$('find-online')", false, 'no online search without a server');
  });

  await check('listening changes nothing', async () => {
    await search('скрипка');
    const before = await E(state);
    // The sounds are shorter than a second, a slow machine would miss them.
    await E("window.realPreview=preview;preview=b=>{realPreview(b);previewNode.loop=true}");
    await E('buttons()[0].click()');
    await wait("previewNode && buttons()[0].getAttribute('aria-pressed')==='true'");
    await E('buttons(1)[0].click()');
    await wait("buttons(1)[0].getAttribute('aria-pressed')==='true' && buttons()[0].getAttribute('aria-pressed')==='false'");
    await E('buttons(1)[0].click()');
    await wait("!previewNode && buttons(1)[0].getAttribute('aria-pressed')==='false'");
    await E('preview=realPreview;delete window.realPreview');
    assert.equal(await E(state), before);
  });

  await check('add a clip or an instrument, one exact undo', async () => {
    await E('focusTrack(3,2)');
    await is("[current().inst,buttons().length]", ['fm', 2], 'an instrument button only on a sample track');
    const whole = await E('JSON.stringify(p.tracks)'), steps = await E('editHistory.past.length'), id = await E('card().dataset.sound');
    // Two fast clicks are one sound.
    await E('add().click();add().click()');
    await wait(`editHistory.past.length===${steps + 1} && lines('done').length`);
    assert.match(await E("lines('done').join()"), /^9 · Скрипка: — → Нова доріжка$/);
    await is('[p.tracks.length,current().inst,current().notes.map(n=>[n.src,n.s])]', [9, 'audio', [[id, 32]]]);
    await E('recall()');
    assert.equal(await E('JSON.stringify(p.tracks)'), whole);
    await is("[lines('done').length,lines('undone').length,last().querySelectorAll('.pc-undo').length]", [0, 1, 0], 'the report says that the change is undone');
    await E('focusTrack(2,2)');
    await is("[current().inst,buttons().length]", ['sample', 3]);
    await E('buttons()[1].click()');
    await wait(`editHistory.past.length===${steps + 1}`);
    await is('[p.tracks.length,p.tracks[2].inst,p.tracks[2].sample]', [8, 'sample', id]);
    await E('recall()');
    assert.equal(await E('JSON.stringify(p.tracks)'), whole);
    await E('current().lock=true;refreshProject();add().click();current().lock=false;refreshProject()');
    await is(`[editHistory.past.length,p.tracks.length]`, [steps, 8], 'a locked track is refused');
  });

  await check('measure known signals', async () => {
    await tool('measure');
    await E('clip(0)');
    const before = await E(state);
    await measure('clip');
    let [loudness, peak, balance, tempo, key] = await report();
    // A 1 kHz sine of -20 dBFS in both channels is -20 LUFS by definition.
    assert.ok(/^−(19\.9|20\.0|20\.1) LUFS$/.test(loudness) && peak === '−20.0 dBFS', loudness + ' ' + peak);
    assert.ok(+/\/ (\d+)% \//.exec(balance)[1] > 60, balance);
    assert.deepEqual([tempo, key], ['не визначено', 'не визначено'], 'a steady tone has no tempo and no key');
    assert.ok((await advice()).some(text => text.includes('Пік −20.0 dBFS')));
    await E('clip(1)');
    await measure('clip');
    assert.equal((await report())[1], '+1.5 dBFS');
    assert.match((await advice())[0], /Пік \+1\.5 dBFS вищий за 0: зменште гучність хоча б на 2\.5 дБ/);
    await E('clip(2)');
    await measure('clip');
    assert.match((await advice()).join(), /Низьких частот багато порівняно з рештою: \d\d%, межа 78%/);
    await E('clip(3)');
    await measure('clip');
    assert.deepEqual(await advice(), ['Сигналу немає: тиша.']);
    assert.equal((await report())[0], 'не визначено');
    for (const scope of ['track', 'mix']) {
      await measure(scope);
      assert.match((await report())[0], /^[+−]?\d+\.\d LUFS$/);
      assert.ok((await advice()).length >= 2 && (await advice()).length <= 3);
    }
    assert.match(await E("$('level-report').textContent"), /Пік семплів до захисту виходу/);
    assert.equal(await E(state), before, 'measuring changes nothing');
    await shot('measure');
    await E('focusTrack(2,0)');
    await measure('clip');
    await is("[!!$('level-report'),!!$('level-error').textContent]", [false, true], 'no clip is said plainly');
    await measure('mix');
    await E("commit('Test',()=>p.name='Changed')");
    assert.match(await E("$('level-report').textContent"), /Проєкт змінився після вимірювання/);
    await E('recall()');
  });

  await check('another instrument for a recorded melody', async () => {
    await tool('clip-tools');
    await E("$('clip-choice').value='7:4';$('clip-choice').dispatchEvent(new Event('change'))");
    await wait("$('clip-choice').value==='7:4' && !$('clip-prepare').disabled");
    const before = await E('JSON.stringify(p.tracks)'), steps = await E('editHistory.past.length');
    await E("$('clip-instrument').value='violin';$('clip-instrument').dispatchEvent(new Event('change'));$('clip-prepare').click()");
    await wait("$('clip-plan')");
    assert.deepEqual([await E('JSON.stringify(p.tracks)'), await E('editHistory.past.length')], [before, steps], 'a plan changes nothing');
    await E("[...$('clip-plan').querySelectorAll('button')][0].click()");
    await wait('playing');
    await E("[...$('clip-plan').querySelectorAll('button')][1].click()");
    assert.deepEqual([await E('playing'), await E('JSON.stringify(p.tracks)')], [false, before]);
    await E("$('clip-apply').click()");
    await wait(`editHistory.past.length===${steps + 1} && lines('done').length`);
    assert.match(await E("lines('done').join()"), /^9 · Скрипка · Записи: — → Нова доріжка$/);
    await is('[p.tracks.length,p.tracks[8].inst,bank[p.tracks[8].sample].cat,p.tracks[8].notes.map(n=>n.n)]', [9, 'sample', 'Скрипка', [69, 72, 76, 69]]);
    assert.ok(await E('p.tracks[8].notes.every((n,i)=>Math.abs(n.s-(64+i*4))<.3)'), 'the notes keep their time');
    assert.equal(await E('JSON.stringify(p.tracks.slice(0,8))'), before, 'the recording is untouched');
    await E('recall()');
    assert.equal(await E('JSON.stringify(p.tracks)'), before);
    await E("clip(4);$('clip-prepare').click()");
    await wait("$('clip-plan')");
    await E("commit('Test',()=>p.name='Changed');$('clip-apply').click()");
    await wait("$('clip-note') && !$('clip-plan')");
    assert.match(await E("$('clip-note').textContent"), /змінився/);
    await is('p.tracks.length', 8, 'an old plan is refused');
    await E('recall()');
  });

  await check('cut a clip into beats and open the layers', async () => {
    await E('clip(4)');
    await E("$('clip-slice').click()");
    await wait("$('pads')?.querySelectorAll('button').length>4");
    // Two seconds at 120 BPM are four beats. A browser that plays at 44.1 kHz decodes the file into 1.99998 s.
    await is('[slices.map(x=>Math.round(x*1000)/1000),$("pads").closest("details").open]', [[0, .5, 1, 1.5, 2], true]);
    await E("$('clip-layers').click()");
    await is("[$('modal').open,!!$('splitLayers')]", [true, true]);
    await E("$('modal').close()");
  });

  await check('English and 390 px', async () => {
    await E('toggleLanguage()');
    const cyrillic = "/[а-яіїєґ]/i.test([...document.querySelectorAll('.producerSounds *')].filter(e=>!e.closest('option,select')).map(e=>[...e.childNodes].filter(n=>n.nodeType===3).map(n=>n.data)).join(''))";
    await is(cyrillic, false, 'clip tools in English');
    await size(390, 844);
    await E('if(!mobileOpen)producerToggle()');
    for (const id of ['clip-tools', 'measure', 'find-sound']) {
      await tool(id);
      if (id === 'measure') await measure('mix');
      if (id === 'find-sound') await search('short clap');
      await is(cyrillic, false, id + ' in English');
      const wide = await E("[...document.querySelectorAll('#chatLog,.producerSounds,.producerSounds *')].filter(e=>e.scrollWidth>e.clientWidth+1&&!['INPUT','SELECT','OPTION','SPAN','B','SUMMARY'].includes(e.tagName)&&getComputedStyle(e).display!=='inline'||e.getBoundingClientRect().right>391).map(e=>e.tagName+'.'+e.className)");
      assert.deepEqual(wide, [], id + ' fits');
      await shot(id + '-390');
    }
    assert.ok(await E("$('find-notes').textContent.includes('There is no exact recording of: “clap”')"));
    await size(1440, 950);
    await E('toggleLanguage()');
  });
  await check('nothing went online', () => is("performance.getEntriesByType('resource').filter(e=>/^https?:/.test(e.name)).length", 0));
});
