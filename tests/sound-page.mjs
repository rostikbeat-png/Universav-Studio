import { testFile } from './studio-fixture.mjs';
import { CHROME_PATH as chromeExe } from './chrome.mjs';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

// The offline studio in a real Chrome with helpers for test signals. Used by the sound tests.
const dir = mkdtempSync(resolve('tests/sound-chrome-'));
const chrome = spawn(chromeExe, ['--headless=new', '--remote-debugging-pipe', '--no-first-run', '--disable-sync',
  '--disable-background-networking', '--disable-component-update', '--disable-default-apps', '--disable-extensions',
  '--mute-audio', '--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND',
  '--autoplay-policy=no-user-gesture-required',
  // A page that asks for a microphone gets the test tone of Chrome, never a real device.
  '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--user-data-dir=' + resolve(dir, 'profile'), 'about:blank'],
{ stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'], env: { ...process.env, TMP: dir, TEMP: dir } });
let seq = 0, stream = '', sessionId;
const pending = new Map();
chrome.stderr.resume();
chrome.stdio[4].setEncoding('utf8').on('data', chunk => {
  stream += chunk;
  const parts = stream.split('\0');
  stream = parts.pop();
  for (const part of parts) { const m = JSON.parse(part); if (m.id) pending.get(m.id)?.(m); }
});
export function send(method, params = {}) {
  return new Promise((ok, no) => {
    const id = ++seq, timer = setTimeout(() => no(Error('timeout ' + method)), 60000);
    pending.set(id, m => { clearTimeout(timer); pending.delete(id); m.error ? no(Error(m.error.message)) : ok(m.result); });
    chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
  });
}
export async function E(expression) {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
  if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
const failures = [];
export async function check(name, fn) {
  try { const note = await fn(); console.log('PASS ' + name + (note ? ': ' + note : '')); }
  catch (e) { failures.push(name); console.log('FAIL ' + name + ': ' + e.message.split('\n')[0]); }
}
export const near = (values, limit, what) => {
  const text = what + ' ' + values.map(v => v.toFixed(2)).join(', ') + ' ms';
  assert.ok(values.length && values.every(v => Math.abs(v) <= limit), text);
  return text;
};


// Chrome can block navigation with beforeunload while IndexedDB is still writing.
// Exercise the same save guard as the editor instead of dismissing the dialog.
export async function openHostedPage(page) {
  const result = await E(`(async () => {
    while (offlineWrites.size) await Promise.all([...offlineWrites]);
    return [offlineWrites.size, offlineFailures.size];
  })()`);
  assert.deepEqual(result, [0, 0], 'offline save unfinished or failed before opening hosted studio');
  await send('Page.navigate', { url: pathToFileURL(page).href });
}

export async function withStudio(run) {
  try {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    sessionId = (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
    await send('Runtime.enable');
    await send('Page.navigate', { url: pathToFileURL(testFile(dir)).href });
    for (let j = 0; j < 100 && !await E("document.readyState==='complete' && typeof tab!=='undefined' && tab==='projects' && !!$('newLocal')").catch(() => false); j++) await new Promise(r => setTimeout(r, 150));

    await E(`(async()=>{
      // One cycle-aligned burst with a hard start: its onset is easy to find after a compressor and after Opus.
      window.tone=(level=.5,length=.03,rate=48000)=>{const b=new AudioBuffer({length:Math.round(rate*length),sampleRate:rate,numberOfChannels:1});
        b.getChannelData(0).forEach((_,i,a)=>a[i]=level*Math.cos(2*Math.PI*1000*i/rate));return b};
      window.pulse=await addAsset('Timing pulse.wav',new Uint8Array(audioWav(tone())));
      window.loud=await addAsset('Loud tone.wav',new Uint8Array(audioWav(tone(.9,1))));
      window.clip=(asset,s,extra={})=>({n:60,s,d:bank[asset.id]===loud?8:.24,v:1,src:asset.id,fadeIn:.001,...extra});
      window.audio=(name,notes,rack=[])=>{const t=track(7,name,'audio');t.notes=notes;t.rack=rack;t.vol=1;t.pan=0;t.cut=20000;return t};
      window.song=(tracks,master=[])=>{const x=blankProject();x.bpm=120;x.sections=[{id:'i',start:0,bars:4,section:'Intro'}];
        x.tracks.forEach(t=>{t.notes=[];t.rack=[];t.takes=[]});x.tracks.push(...tracks);x.master.rack=master;x.master.vol=1;return x};
      // Onset: the first sample above 30% of the peak in a window around the expected time.
      // The 1 ms fade-in of the clip puts it 0.4 ms after the true start.
      window.onset=(b,at,span=.12)=>{const a=b.getChannelData(0),r=b.sampleRate,from=Math.max(0,Math.round((at-span)*r)),to=Math.min(a.length,Math.round((at+span)*r));
        let top=0;for(let i=from;i<to;i++)top=Math.max(top,Math.abs(a[i]));if(top<.001)return 999;
        for(let i=from;i<to;i++)if(Math.abs(a[i])>top*.3)return 1000*(i/r-at);};
      window.peak=(b,from=0,to=b.duration)=>{let v=0;for(let c=0;c<b.numberOfChannels;c++){const a=b.getChannelData(c);
        for(let i=Math.round(from*b.sampleRate);i<Math.min(a.length,Math.round(to*b.sampleRate));i++)v=Math.max(v,Math.abs(a[i]))}return v};
      // Everything a user can see in a panel, to compare a panel updated in place with a new one.
      // The order of attributes and of style declarations is not a difference. Neither is the value a field
      // had when it was made (selected, value, text of a textarea): the value it shows is compared separately. Autosave can end between two pictures,
      // so the save status is compared with the real state.
      const markup=e=>[e.nodeName,...[...e.attributes].filter(a=>a.name!=='selected'&&!(a.name==='value'&&e.nodeName==='INPUT')).map(a=>a.name+'='+(a.name==='style'?a.value.split(';').map(x=>x.trim()).sort().join(';'):a.value)).sort(),
        ...(e.id==='save'?[e.id,e.textContent===tr(saveState)]:e.nodeName==='TEXTAREA'?[]:[...e.childNodes].map(c=>c.nodeType===1?markup(c):c.data))].join('\\n')+'\\n/';
      window.picture=x=>markup(x)+[...x.querySelectorAll('input,select,textarea')].map(e=>e.value+e.title).join()+[...x.querySelectorAll('button')].map(e=>e.disabled).join();
      window.until=async(test,ms=8000)=>{for(const end=performance.now()+ms;!test();){if(performance.now()>end)throw Error('timeout '+test);await new Promise(r=>setTimeout(r,20))}};
    })()`);

    await run();
    assert.deepEqual(failures, [], 'failed checks');
  } finally {
    const closed = new Promise(r => chrome.once('exit', r));
    sessionId = undefined;
    send('Browser.close').catch(() => {});
    await Promise.race([closed, new Promise(r => setTimeout(r, 5000))]);
    try { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch {}
  }
}
