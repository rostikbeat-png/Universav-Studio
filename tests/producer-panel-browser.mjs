import assert from 'node:assert/strict';
import { E, check, send, withStudio } from './sound-page.mjs';

// The CoProducer panel with built-in rules: head, tools, plan, report, variations, style DNA and the task field.
const is = async (expression, expected, why) => assert.equal(JSON.stringify(await E(expression)), JSON.stringify(expected), why ?? expression);

await withStudio(async () => {
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 950, deviceScaleFactor: 1, mobile: false });
  await E(`(async()=>{
    window.press=text=>{const b=[...$('aside').querySelectorAll('button')].find(b=>[b.textContent.trim(),b.title].includes(tr(text)));if(!b)throw Error('no button '+text);b.click()};
    window.past=()=>editHistory.past.length;
    window.fresh=()=>{const x=song([]);x.name='<b>Song</b>';x.tracks[3].name='<i>Lead</i>';
      x.tracks.forEach(t=>{if(t.inst!=='audio')t.notes=Array.from({length:16},(_,k)=>({s:k*4,n:t.inst==='drum'?36:60+k%12,d:2,v:.7}))});
      message='';proposal=null;draft='';scope='all';
      switchTo(x,[],true);tab='studio';side=true;focusTrack(3,1);coProducer.select('');};
    window.heard=[];previewPart=(x,a,b)=>heard.push([x===p,x===proposal.x,a,b]);
    fresh();await new Promise(r=>setTimeout(r,200))})()`);

  await check('head, tools and the place', async () => {
    await is("$('aside').querySelector('.head h3').textContent", 'CoProducer');
    await is("$('aside').querySelector('.contextLine').innerText.split('\\n')", ['Доріжка 4 · <i>Lead</i>', 'Такт 2 / 4 · ' + await E('ton(p)') + ' · 120 BPM']);
    await is("$('aside').querySelectorAll('i>i,b>b').length", 0, 'names are text');
    await is("[$('aside').querySelectorAll('svg').length>10,$('aside').innerHTML.includes('d=\"undefined\"')]", [true, false], 'every icon exists');
    for (const [button, title] of [['Історія', 'Історія сеансу'], ['Нотатки', null], ['Доступ', null], ['Текстовий бриф', 'Бриф проєкту']]) {
      await E(`press('${button}')`);
      await is("$('modal').open", true, button);
      if (title) await is(`$('modal').textContent.includes('${title}')`, true, title);
      await E("$('modal').close()");
    }
    await is("(()=>{const at=()=>document.querySelector('.workspace').classList.contains('flip'),a=at();press('Змінити бік');const b=at();press('Змінити бік');return [a,b,at()]})()", [false, true, false]);
    await is("(()=>{press('Згорнути');const hidden=!$('aside').offsetWidth;producerToggle();return [hidden,$('aside').offsetWidth>200]})()", [true, true]);
    await is("(()=>{focusTrack(1,0);return $('aside').querySelector('.contextLine').textContent.startsWith('Доріжка 2')})()", true);
  });

  await check('a suggestion makes a plan, nothing changes before it is accepted, one undo', async () => {
    await E("fresh();window.before=JSON.stringify(p.tracks);press('Зроби темніше')");
    await is("[!!proposal,JSON.stringify(p.tracks)===before,past(),$('aside').querySelector('.bubble b').textContent]", [true, true, 0, 'План · такти 1–4']);
    await is("(()=>{heard=[];press('До');press('Після');return heard})()", [[true, false, 0, 64], [false, true, 0, 64]]);
    await E("press('Прийняти')");
    await is("[proposal,JSON.stringify(p.tracks)===before,past(),/^Готово · /.test($('aside').querySelector('.bubble').textContent),draft]", [null, false, 1, true, '']);
    await E("press('Скасувати зміну')");
    await is("[JSON.stringify(p.tracks)===before,past(),message,!!$('aside').querySelector('.intro')]", [true, 0, '', true]);
  });

  await check('reject and hide leave the project alone', async () => {
    await E("fresh();window.before=JSON.stringify(p.tracks);press('Додай піску');press('Відхилити')");
    await is("[proposal,JSON.stringify(p.tracks)===before,past()]", [null, true, 0]);
    await E("message='<img src=x onerror=heard.push(1)>';drawProducer()");
    await is("[$('aside').querySelector('.bubble').textContent.includes('<img'),$('aside').querySelectorAll('.bubble img').length]", [true, 0]);
    await E("press('Приховати звіт')");
    await is("[message,$('aside').querySelectorAll('.bubble').length]", ['', 0]);
  });

  await check('genre fragments keep melody edits in the current project', async () => {
    for (const prompt of ['зміни мелодію у попередньому такті', 'new melody with average velocity']) {
      await E(`fresh();window.before=JSON.stringify(p);ask(${JSON.stringify(prompt)})`);
      await is('[!!proposal,!!proposal?.fresh,proposal?.x.id===p.id,JSON.stringify(p)===before,past()]',
        [true,false,true,true,0], prompt);
      await E("press('Відхилити')");
    }
  });

  await check('variations', async () => {
    for (const name of ['Інша схема', 'Інші звуки', 'Здивуй мене']) {
      await E(`fresh();window.before=JSON.stringify(p.tracks);press('${name}')`);
      await is("[!!proposal,JSON.stringify(p.tracks)===before,past()]", [true, true, 0], name);
      await E("press('Прийняти')");
      await is('[past(),proposal]', [1, null], name);
    }
  });

  await check('style DNA: one undo step, the panel stays', async () => {
    await is(`(()=>{fresh();const d=$('aside').querySelector('#talk details:has(input[type=range])'),input=d.querySelector('input');d.open=true;
      input.value=12;input.dispatchEvent(new Event('input',{bubbles:true}));const shown=input.nextElementSibling.value;
      input.dispatchEvent(new Event('change',{bubbles:true}));return [shown,p.dna[0],past(),d.isConnected&&d.open]})()`, ['12', 12, 1, true]);
  });

  await check('task field: the draft stays, Enter sends, Shift and Enter does not', async () => {
    const field = "$('aside').querySelector('.prompt textarea')";
    const enter = shift => `(()=>{const e=new KeyboardEvent('keydown',{key:'Enter',shiftKey:${shift},bubbles:true,cancelable:true});${field}.dispatchEvent(e);return e.defaultPrevented})()`;
    await E(`fresh();${field}.focus();document.execCommand('insertText',false,'зроби темніше');drawProducer()`);
    await is(`[draft,${field}.value]`, ['зроби темніше', 'зроби темніше']);
    await is(enter(true), false);
    await is('proposal', null);
    await is(enter(false), true);
    await is('[!!proposal,past()]', [true, 0]);
    await is(`(()=>{const s=$('aside').querySelector('.prompt select');s.value='bar';s.dispatchEvent(new Event('change',{bubbles:true}));
      return [scope,proposal,$('aside').querySelector('.prompt select').value]})()`, ['bar', null, 'bar']);
    await E("press('Підготувати план')");
    await is('[proposal.a,proposal.b]', [16, 32]);
    await is("(()=>{busy=true;drawProducer();const b=$('aside').querySelector('.prompt button').disabled;busy=false;drawProducer();return b})()", true);
  });

  await check('English', async () => {
    await E('fresh();p.name="Song";p.tracks.forEach((t,i)=>t.name="T"+i);toggleLanguage();document.querySelectorAll("#talk details").forEach(d=>d.open=true)');
    await is("[...new Set(($('aside').innerText+[...$('aside').querySelectorAll('[aria-label],[title],[placeholder]')].map(e=>[e.ariaLabel,e.title,e.placeholder].join(' ')).join(' ')).match(/[а-яіїєґ]+/gi)||[])]", []);
    await is("[...$('aside').querySelectorAll('.cpTools button')].map(b=>b.textContent.trim())", ['⇄', 'History', 'Notes', 'Share']);
    await E("press('Зроби темніше')");
    await is("/^Plan · /.test($('aside').querySelector('.bubble b').textContent)", true);
    await E('toggleLanguage()');
  });
});
