import { testFile } from '../../../../tests/studio-fixture.mjs';
// Opens the built app in headless Chrome and walks through every main screen.
// Fails on any uncaught exception, any external request, or a missing screen.
// Usage (repo root):
//   node .agents/skills/verify/scripts/smoke.mjs
//   node .agents/skills/verify/scripts/smoke.mjs --eval "p.tracks.length"   run JS in the open editor, print result
//   node .agents/skills/verify/scripts/smoke.mjs --shot /tmp/studio.png     save a screenshot of the editor
//   node .agents/skills/verify/scripts/smoke.mjs --url http://127.0.0.1:8767/   only check that a running server serves the login page
// Chrome is found automatically; set CHROME_PATH if it is not. Exit 3 = Chrome not found.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const arg = name => { const i = process.argv.indexOf('--' + name); return i < 0 ? undefined : process.argv[i + 1]; };
const exe = [process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => p && existsSync(p));
if (!exe) { console.log('Chrome not found, set CHROME_PATH'); process.exit(3); }

const dir = mkdtempSync(join(tmpdir(), 'studio-smoke-'));
const chrome = spawn(exe, ['--headless=new', '--remote-debugging-pipe', '--no-first-run', '--disable-sync',
  '--disable-background-networking', '--disable-component-update', '--disable-extensions', '--mute-audio',
  '--autoplay-policy=no-user-gesture-required', '--user-data-dir=' + dir, 'about:blank'],
  { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
const pending = new Map(), errors = [];
const url = arg('url');
let seq = 0, stream = '', sessionId, step = 'start';
chrome.stdio[4].setEncoding('utf8').on('data', chunk => {
  stream += chunk;
  const parts = stream.split('\0');
  stream = parts.pop();
  for (const part of parts) {
    const m = JSON.parse(part);
    if (m.id) { pending.get(m.id)?.(m); pending.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('console.error: ' + m.params.args.map(a => a.description ?? a.value).join(' '));
    if (m.method === 'Network.requestWillBeSent' && /^https?:/.test(m.params.request.url) &&
      !(url && m.params.request.url.startsWith(new URL(url).origin))) errors.push('external request: ' + m.params.request.url);
  }
});
const send = (method, params = {}) => new Promise((ok, no) => {
  const id = ++seq;
  pending.set(id, m => m.error ? no(Error(m.error.message)) : ok(m.result));
  chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
});
async function E(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
}
async function wait(condition) {
  for (const end = Date.now() + 10000; Date.now() < end;) {
    if (await E(`Boolean(${condition})`).catch(() => false)) return;
    await new Promise(r => setTimeout(r, 50));
  }
  throw Error('timed out waiting for: ' + condition);
}
async function check(name, action, condition) {
  step = name;
  if (action) await E(`(async()=>{${action}})()`);
  await wait(condition);
  // A typo inside onclick="..." throws only when a user clicks. Check every handler on screen now.
  const broken = await E(`(()=>{
    const skip=/^(if|for|while|switch|catch|return|function|typeof|await|new|event|void)$/, bad=new Set();
    for(const el of document.querySelectorAll('*'))for(const a of el.attributes){
      if(!a.name.startsWith('on'))continue;
      try{new Function('event',a.value)}catch(e){bad.add(a.name+'="'+a.value.slice(0,90)+'" '+e.message);continue}
      const code=a.value.replace(/'(?:[^'\\\\]|\\\\.)*'|"(?:[^"\\\\]|\\\\.)*"/g,'""');
      for(const [,n] of code.matchAll(/(?<![\\w$.])([A-Za-z_$][\\w$]*)\\s*[(.]/g)){
        if(skip.test(n)||n==='this')continue;
        try{(0,eval)(n)}catch(e){if(/is not defined/.test(e.message)&&!new RegExp('\\\\b'+n+'\\\\s*=>').test(code))bad.add(n+' is not defined, used in '+a.name+'="'+a.value.slice(0,90)+'"')}
      }
    }
    return [...bad];
  })()`);
  if (broken.length) throw Error('broken inline handlers:\n' + broken.join('\n'));
  if (errors.length) throw Error(errors.join('\n'));
}
const limit = setTimeout(() => finish(Error('smoke took longer than 80 s')), 80000);
function finish(error) {
  clearTimeout(limit);
  if (error) console.log(`FAIL at "${step}": ${error.message}`);
  chrome.once('exit', () => {
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch {}
    process.exit(error ? 1 : 0);
  });
  chrome.kill();
}
try {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  sessionId = (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
  await send('Runtime.enable');
  await send('Network.enable');
  const size = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await size(1440, 950);
  await send('Page.navigate', { url: url ?? pathToFileURL(resolve('dist/Studio.html')).href });
  if (url) await check('login page', '', `document.readyState==='complete' && document.getElementById('access')`);
  else {
    await check('isolated production page', '', `document.readyState==='complete' && document.getElementById('newLocal') &&
      typeof p==='undefined' && typeof documentStore==='undefined' && typeof studioBridge==='undefined' && typeof render==='undefined' &&
      typeof studio==='undefined' && typeof refreshProject==='undefined' && typeof fflate==='undefined'`);
    await check('production editor', "document.getElementById('newLocal').click()", "document.getElementById('arr') && document.getElementById('editor')");
    await wait("document.getElementById('save')?.textContent==='Saved'");
    await check('English only', '', `document.documentElement.lang==='en' && !document.getElementById('language')`);
    await send('Page.navigate', {url:pathToFileURL(testFile(dir)).href});
    await check('home', '', `document.readyState==='complete' && tab==='projects' && $('main')`);
    await check('open editor', `switchTo(blankProject(16))`, `documentStore.active && $('arr') && $('editor') && $('aside')`);
    await check('commit', `commit('smoke',()=>{p.bpm=117})`, `p.bpm===117 && editHistory.past.length===1`);
    await check('undo', `recall()`, `p.bpm!==117 && editHistory.future.length===1`);
    for (const pane of ['notes', 'fx', 'mix'])
      await check('pane ' + pane, `pane='${pane}';refreshProject()`, `$('body') && $('body').innerHTML.length>100`);
    for (const page of ['library', 'reference', 'projects', 'studio'])
      await check('page ' + page, `navTo('${page}')`, `tab==='${page}' && $('main').innerHTML.length>100`);
    for (const dialog of ['exportsPanel', 'helpPanel', 'editSections', 'trackOptions'])
      await check('dialog ' + dialog, `if($('modal').open)$('modal').close();${dialog}()`, `$('modal').open`);
    await check('close dialog', `$('modal').close()`, `!$('modal').open`);
    await check('English', `toggleLanguage()`, `language==='en' && $('arr')`);
    await check('Ukrainian', `toggleLanguage()`, `language==='uk' && $('arr')`);
    await check('save and reload format', `window.back=await fromJSON(JSON.parse(projectFile(p)))`, `back.tracks.length===p.tracks.length`);
    await size(390, 844);
    await check('mobile width', `refreshProject()`, `document.body.scrollWidth<=390`);
    await size(1440, 950);
    await check('desktop again', `refreshProject()`, `$('arr')`);
  }
  step = 'eval';
  if (arg('eval')) console.log(JSON.stringify(await E(arg('eval')), null, 1));
  if (arg('shot')) {
    const { data } = await send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(arg('shot'), Buffer.from(data, 'base64'));
    console.log('saved ' + arg('shot'));
  }
  if (errors.length) throw Error(errors.join('\n'));
  console.log('PASS browser smoke');
  finish();
} catch (e) { finish(e); }
