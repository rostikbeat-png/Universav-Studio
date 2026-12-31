import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { instrument } from './studio-fixture.mjs';
import { E, check, openHostedPage, send, withStudio } from './sound-page.mjs';

// The studio as it is given to people: English only. Other tests switch the hidden Ukrainian interface on.
const dir = mkdtempSync(join(tmpdir(), 'studio-english-')), file = join(dir, 'Studio.html');
writeFileSync(file, instrument(readFileSync(new URL('../dist/Studio.html', import.meta.url), 'utf8')));

// Every visible text, hint and name for a screen reader that has Ukrainian letters.
const ukrainian = () => E(`(()=>{
  const found=new Set(),add=s=>/[а-яіїєґ]/i.test(s||'')&&found.add(s.trim().slice(0,90));
  const walk=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  for(let n;n=walk.nextNode();)if(!n.parentElement.closest('script,style,template'))add(n.data);
  for(const e of document.querySelectorAll('*'))for(const a of ['title','aria-label','placeholder'])add(e.getAttribute(a));
  for(const e of document.querySelectorAll('input:not([type=hidden]),textarea'))add(e.value);
  return [...found];
})()`);

await withStudio(async () => {
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 950, deviceScaleFactor: 1, mobile: false });
  // An old visitor who had chosen Ukrainian gets English too.
  await E("localStorage.setItem('us.language','uk')");
  await openHostedPage(file);
  for (const end = Date.now() + 15000; Date.now() < end;) {
    if (await E("document.readyState==='complete' && !!document.getElementById('newLocal')").catch(() => false)) break;
    await new Promise(done => setTimeout(done, 50));
  }
  await check('English from the start, no language button', async () => {
    assert.deepEqual(await E("[language,document.documentElement.lang,!!$('language')]"), ['en', 'en', false]);
  });
  const screens = {
    'start page': '0',
    'studio': "$('newLocal').click();side=true;refreshProject()",
    'beat': "panelState='both';pane='notes';focusTrack(0,0)",
    'piano roll': 'focusTrack(3,0);noteClick(60,0)',
    'mixer': "pane='mix';refreshProject()",
    'effects': "pane='fx';current().rack=[fx('eq',2),fx('verb',.3)];refreshProject()",
    'lyrics': "pane='lyrics';refreshProject()",
    'instruments': 'studio.actions.openInstruments()',
    'help': "$('modal').close();studio.actions.help()",
    'export': "$('modal').close();exportsPanel()",
    'track options': "$('modal').close();trackOptions(3)",
    'mastering': "$('modal').close();studio.actions.railView();pane='fx';masterEdit=true;refreshProject()",
    'library': "$('modal').close();navTo('library')",
    'notes': "navTo('studio');$('modal').close();navTo('notes')",
  };
  for (const [name, open] of Object.entries(screens)) {
    await check(name + ' has no Ukrainian text', async () => {
      await E(`(async()=>{${open};await new Promise(r=>setTimeout(r,250))})()`);
      const left = await ukrainian();
      assert.ok(!left.length, left.join(' | ').replaceAll('\n', ' '));
    });
  }
});
rmSync(dir, { recursive: true, force: true });
