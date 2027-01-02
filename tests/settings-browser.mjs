import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { testPage } from './studio-fixture.mjs';
import { chatHelpers, chatSong, fakeServer } from './chat-page.mjs';
import { E, check, openHostedPage, send, withStudio } from './sound-page.mjs';

// What the browser of a signed-in user keeps when the page is opened again. The server is a fake one.
const dir = mkdtempSync(resolve('tests/chrome-')), page = resolve(dir, 'hosted.html');
writeFileSync(page, testPage().replace(/<html/, '<html data-local').replace('<script', `<script>${fakeServer}</script><script`));

async function open() {
  await openHostedPage(page);
  // The old page can still answer for a moment.
  for (const end = Date.now() + 15000; ; await new Promise(ok => setTimeout(ok, 40))) {
    if (await E("document.readyState==='complete'&&typeof hosted!=='undefined'&&hosted&&!!$('newLocal')&&!window.seen").catch(() => false)) break;
    if (Date.now() > end) throw Error('the page did not open');
  }
  await E(chatHelpers);
  await E(chatSong);
  await E('window.seen=true;switchTo(fixture(),[],false)');
}

try {
  await withStudio(async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 950, deviceScaleFactor: 1, mobile: false });
    await open();
    await check('the height of tracks stays', async () => {
      const height = () => E("(()=>{navTo('studio');return [document.querySelector('.trackRow[data-track]').offsetHeight,document.querySelector('.desk').dataset.lanes]})()");
      assert.deepEqual(await height(), [96, 'medium']);
      await E("document.querySelector('.laneSize').click()");
      await open();
      assert.deepEqual(await height(), [168, 'high']);
    });
    await check('a heart on a sound stays, only for its person', async () => {
      const hearts = () => E("(()=>{navTo('library');return studio.actions.soundResults().items.slice(0,3).map(e=>e.favorite)})()");
      assert.deepEqual(await hearts(), [false, false, false]);
      // The second sound gets a heart and loses it again.
      await E('for(const i of [0,1,1])studio.actions.favorite(studio.actions.soundResults().items[i].id)');
      assert.deepEqual(await hearts(), [true, false, false]);
      await open();
      assert.deepEqual(await hearts(), [true, false, false], 'after the page was opened again');
      await E("window.me=localDesk.profile().id;localDesk.profile().id='another'");
      assert.deepEqual(await hearts(), [false, false, false], 'another person');
      await E('localDesk.profile().id=me');
      assert.deepEqual(await hearts(), [true, false, false], 'the first person again');
    });
  });
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
