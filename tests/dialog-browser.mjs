import assert from 'node:assert/strict';
import { E, check, send, withStudio } from './sound-page.mjs';

// Every dialog starts at the control its work starts with, and the page behind it is not blurred.
// The type of the control or, for a button, its words in the language of the page.
const dialogs = {
  'rename()': 'text', 'trackOptions(3)': 'text', 'editSections()': 'text', 'cycleDialog()': 'number', 'journal()': 'textarea', 'exportsPanel()': 'radio',
  'addTrack()': 'select-one', 'studio.actions.openInstruments()': { words: 'Синт-плак' }, 'showTemplates()': { words: 'Порожній проєкт' }, 'mixMaster.open()': { words: 'Партії' }, "studio.actions.openAutomation(3,'vol')": { words: 'Гучність' },
};
await withStudio(async () => {
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await E(`(async()=>{window.wait=ms=>new Promise(r=>setTimeout(r,ms));switchTo(create(0,7),[],false);tab='studio';panelState='both';pane='notes';focusTrack(3,0);refreshProject();await wait(300);
    window.start=async run=>{if($('modal').open)$('modal').close();await run();await wait(100);if(!$('modal').open)return 'not open';
      const e=document.activeElement,box=$('modal');return {inside:box.contains(e),close:e===box.querySelector('button'),type:e.type,words:e.textContent.trim(),checked:e.type!=='radio'||e.checked,
        name:document.getElementById(box.getAttribute('aria-labelledby'))?.textContent||'',blur:getComputedStyle(box,'::backdrop').backdropFilter}}})()`);

  await check('a dialog starts at its first field or chosen option, has a name and no blur behind it', async () => {
    const seen = [];
    for (const [run, wanted] of Object.entries(dialogs)) {
      const r = await E(`start(()=>${run})`), text = run + ': ' + JSON.stringify(r);
      assert.ok(r.inside && !r.close && r.checked && r.name.length > 2 && r.blur === 'none', text);
      if (wanted.words) assert.ok(r.words.includes(await E(`tr('${wanted.words}')`)), text); else assert.equal(r.type, wanted, text);
      seen.push(wanted.words ? r.words.slice(0, 16) : r.type);
    }
    return seen.join(', ');
  });

  await check('a dialog without controls starts at Close, and Escape brings the focus back', async () => {
    const before = await E(`(async()=>{$('modal').close();$('browserToggle').focus();const r=await start(()=>helpPanel());return [r.close,r.name===tr('Робота у студії')]})()`);
    assert.deepEqual(before, [true, true]);
    for (const type of ['rawKeyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    assert.deepEqual(await E("[$('modal').open,document.activeElement.id]"), [false, 'browserToggle']);
  });

  await check('a key that is still held presses nothing in a new dialog, a new press does', async () => {
    const enter = (type, autoRepeat = false) => send('Input.dispatchKeyEvent', { type, autoRepeat, key: 'Enter', code: 'Enter', text: type === 'keyDown' ? '\r' : undefined, windowsVirtualKeyCode: 13 });
    await E(`start(()=>studio.actions.openAutomation(3,'vol')).then(()=>{window.pressed=0;document.activeElement.addEventListener('click',()=>{pressed++})})`);
    await enter('keyDown', true); await enter('keyDown', true);
    assert.equal(await E('pressed'), 0);
    await enter('keyUp'); await enter('keyDown'); await enter('keyUp');
    assert.equal(await E('pressed'), 1);
  });

  await check('on a phone no dialog brings up the keyboard by itself', async () => {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await send('Emulation.setTouchEmulationEnabled', { enabled: true });
    assert.equal(await E("matchMedia('(pointer: coarse)').matches"), true);
    for (const run of ['trackOptions(3)', 'editSections()', 'cycleDialog()', 'journal()'])
      assert.equal((await E(`start(()=>${run})`)).close, true, run);
    assert.equal((await E('start(()=>exportsPanel())')).type, 'radio');
  });
});
