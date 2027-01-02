import assert from 'node:assert/strict';
import { E, check, send, withStudio } from './sound-page.mjs';

// The first look at the studio: the song has the room, and the bar above it fits in every window.
await withStudio(async () => {
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await E(`(async()=>{window.wait=ms=>new Promise(r=>setTimeout(r,ms));switchTo(create(0,7),[],false);tab='studio';refreshProject();await wait(300)})()`);

  await check('the library is closed at the first start, opens from the rail and the choice is kept', async () => {
    const r = await E(`(async()=>{
      const look=()=>[!!$('browser'),localStorage.getItem('us2.browser8')],room=()=>$('arr').clientWidth-document.querySelector('.trackRow .label').offsetWidth,press=async()=>{$('browserToggle').click();await wait(200)};
      const first=look(),wide=room();await press();const open=look(),narrow=room();await press();return {first,open,closed:look(),wide,narrow}})()`);
    assert.deepEqual([r.first, r.open, r.closed], [[false, null], [true, 'true'], [false, 'false']]);
    assert.ok(r.wide > r.narrow + 200, JSON.stringify(r));
    return `clips get ${Math.round(r.wide / 14.4)}% of the window, with the library ${Math.round(r.narrow / 14.4)}%`;
  });

  await check('the bar fits in every window, shows the level of the song and has one blue button', async () => {
    // The clock of Linux is wider than the one of Windows. The last two have wider letters everywhere.
    await E("{const s=document.createElement('style');s.textContent=\"#app .chron * { font-family: 'Courier New', monospace; }\";document.head.append(s)}0");
    for (const [width, height, letters = 0] of [[1920, 1080], [1440, 900], [1366, 768], [1280, 720], [1180, 820], [1060, 768], [1050, 768], [780, 768], [390, 844], [375, 667], [320, 640], [780, 768, .5], [390, 844, .5]]) {
      await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 740 });
      const r = await E(`(async()=>{document.querySelector('.transport').style.letterSpacing='${letters}px';await wait(200);const out=[],box=e=>e.getBoundingClientRect(),bar=document.querySelector('.transport');
        const seen=[...bar.querySelectorAll('button,input,select,time,.projectTitle')].filter(e=>e.offsetWidth).map(e=>[e.id||e.getAttribute('aria-label')||e.className,box(e)]);
        seen.forEach(([n,a],i)=>{if(a.left<-.5)out.push(n+' is outside');for(const [m,b] of seen.slice(i+1))if(a.left<b.right-.5&&b.left<a.right-.5&&a.top<b.bottom-.5&&b.top<a.bottom-.5)out.push(n+' lies on '+m)});
        for(const e of bar.querySelectorAll('.barRight :is(button,.masterMeter)'))if(e.offsetWidth&&box(e).right>innerWidth+.5)out.push((e.id||e.className)+' is outside');
        // Plain letters need no scrolling.
        const row=bar.querySelector('.transportCore');if(${letters}===0&&row.scrollWidth>row.clientWidth+1)out.push('the row is '+(row.scrollWidth-row.clientWidth)+' px too long');
        const play=box($('play'));if(Math.abs(play.width-play.height)>.5)out.push('Play is not round');
        const blue=[...bar.querySelectorAll('button')].filter(e=>e.offsetWidth&&getComputedStyle(e).backgroundColor===getComputedStyle(bar.querySelector('.exportBtn')).backgroundColor).map(e=>e.className);
        return {out,blue,meters:[...bar.querySelectorAll('.masterMeter')].map(e=>e.offsetWidth),title:bar.querySelector('.projectTitle').offsetWidth}})()`);
      assert.deepEqual(r.out, [], width + ' px: ' + r.out.join('; '));
      assert.deepEqual(r.blue, ['primary exportBtn'], width + ' px: ' + r.blue);
      assert.ok(r.meters.length === 2 && r.meters.every(v => v >= 30), width + ' px, the level: ' + r.meters);
      assert.ok(r.title >= 24, width + ' px, the name of the project: ' + r.title);
    }
  });
});
