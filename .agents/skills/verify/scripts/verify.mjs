// One command that answers "did I break something?".
// Usage (repo root): node .agents/skills/verify/scripts/verify.mjs [--no-browser]
// Exit code 0 = everything that ran is green. No dependencies.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const smoke = fileURLToPath(new URL('./smoke.mjs', import.meta.url));
if (!existsSync('vite.offline.config.mjs') || !existsSync('tests')) {
  console.error('Run this from the repository root (the folder with vite.offline.config.mjs).');
  process.exit(2);
}
function run(cmd, args, ms = 60000) {
  return new Promise(done => {
    let out = '';
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const timer = setTimeout(() => { out += '\nTIMEOUT'; child.kill('SIGKILL'); }, ms);
    child.stdout.on('data', d => out += d);
    child.stderr.on('data', d => out += d);
    child.on('error', e => { clearTimeout(timer); done({ code: -1, out: String(e) }); });
    child.on('close', code => { clearTimeout(timer); done({ code: code ?? -1, out }); });
  });
}
const hash = () => createHash('sha256').update(readFileSync('dist/Studio.html')).digest('hex').slice(0, 12);
const results = [];
const report = (name, ok, note = '') => {
  results.push(ok);
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${note ? '  ' + note : ''}`);
};
const tail = out => '\n' + out.trim().split('\n').slice(-12).map(l => '       ' + l.slice(0, 220)).join('\n');

// 1. Build. Tests read dist/Studio.html, so a stale build gives false results.
const before = existsSync('dist/Studio.html') ? hash() : 'none';
const build = await run(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--config', 'vite.offline.config.mjs']);
report('build', build.code === 0, build.code ? tail(build.out) : hash() === before ? '' : '(dist/Studio.html changed)');
if (build.code) process.exit(1);

// 2. Python builder must give the same bytes while it still exists.
if (existsSync('build.py')) {
  const node = hash();
  let py = { code: -1 };
  for (const cmd of ['python3', 'python']) if ((py = await run(cmd, ['-B', 'build.py'])).code === 0) break;
  if (py.code) console.log('skip build.py parity (Python not available)');
  else report('build.py parity', hash() === node, hash() === node ? '' : 'npm run build and build.py give different output');
  await run(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--config', 'vite.offline.config.mjs']);
}

// 3. Types, once TypeScript is installed.
if (existsSync('tsconfig.json') && existsSync('node_modules/typescript/bin/tsc')) {
  const t = await run(process.execPath, ['node_modules/typescript/bin/tsc', '--noEmit', '-p', '.']);
  report('typecheck', t.code === 0, t.code ? tail(t.out) : '');
}

// 4. Node tests. Files that export functions are helpers for browser.mjs: running
//    them directly exits 0 and checks nothing. A real test must also print PASS.
const tests = readdirSync('tests').filter(f => f.endsWith('.mjs')).filter(f => {
  const s = readFileSync('tests/' + f, 'utf8');
  return !/^export /m.test(s) && !/chrome\.exe|CHROME_PATH/.test(s);
});
// These measure real time. Next to three other tests they would measure how busy the computer is,
// so they run alone, after the rest.
// audio-storage writes more than a hundred megabytes: on a hard disk shared with the browsers it took over a minute, alone 15 s.
const ALONE = ['speed-browser.mjs', 'timing-browser.mjs', 'play-browser.mjs', 'mix-browser.mjs', 'audio-storage.mjs'];
const drain = async queue => {
  for (let f; (f = queue.shift());) {
    const r = await run(process.execPath, ['tests/' + f]);
    const ok = r.code === 0 && r.out.includes('PASS');
    // The last lines of a failure are the stack, the FAIL lines say what was measured.
    const failed = r.out.split('\n').filter(l => l.startsWith('FAIL')).map(l => '\n       ' + l.slice(0, 220)).join('');
    report('tests/' + f, ok, ok ? '' : r.code === 0 ? 'exit 0 but printed no PASS' : failed + tail(r.out));
  }
};
const together = tests.filter(f => !ALONE.includes(f));
await Promise.all(Array.from({ length: 4 }, () => drain(together)));
await drain(tests.filter(f => ALONE.includes(f)));

// 5. Real browser.
if (process.argv.includes('--no-browser')) console.log('skip browser smoke (--no-browser)');
else {
  const s = await run(process.execPath, [smoke], 90000);
  if (s.code === 3) console.log('skip browser smoke: ' + s.out.trim());
  else report('browser smoke', s.code === 0, s.code ? tail(s.out) : '');
}
const bad = results.filter(ok => !ok).length;
console.log(bad ? `\nRESULT: ${bad} FAILED` : `\nRESULT: all ${results.length} checks green`);
process.exit(bad ? 1 : 0);
