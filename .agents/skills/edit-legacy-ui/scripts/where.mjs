// Who defines a legacy global and who uses it? All src/*.js files share ONE scope,
// so plain search misses that a name comes from another file.
// Usage (repo root):
//   node .agents/skills/edit-legacy-ui/scripts/where.mjs commit      one name: definition + every use
//   node .agents/skills/edit-legacy-ui/scripts/where.mjs --module mixing   what a file gives to and takes from others
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { webcrypto } from 'node:crypto';

const order = /const modules = '([^']+)'/.exec(readFileSync('vite.offline.config.mjs', 'utf8'))?.[1].split(' ');
if (!order) { console.error('Cannot read the module list from vite.offline.config.mjs'); process.exit(2); }
const files = [['mix-plan', 'src/mix-plan.mjs'], ...order.map(m => [m, `src/${m}.js`])]
  .map(([name, path]) => ({ name, path, text: readFileSync(path, 'utf8').replace(/^export /gm, '') }));
const pack = readFileSync('src/pack.json', 'utf8');
const ctx = createContext({ console, crypto: webcrypto, structuredClone, TextEncoder, TextDecoder, atob, btoa,
  document: { documentElement: { hasAttribute: () => false }, addEventListener() {}, querySelector: () => null, querySelectorAll: () => [],
    getElementById: id => id === 'pack' ? { textContent: pack } : null },
  localStorage: { getItem: () => null }, window: { addEventListener() {} }, location: { protocol: 'file:' },
  innerWidth: 1366, innerHeight: 768, setTimeout, clearTimeout, clearInterval, URL, Blob });
const exists = n => { try { return runInContext(`(()=>{try{${n};return true}catch(e){return !/is not defined/.test(e.message)}})()`, ctx); } catch { return false; } };
const words = s => new Set(s.match(/(?<![\w$.])[A-Za-z_$][\w$]*/g));
const owner = new Map(), known = new Set();
const all = new Set(files.flatMap(f => [...words(f.text)]));
for (const w of all) if (exists(w)) known.add(w);
// Run files one by one: a name that appears after a file ran is defined by it.
for (const f of files) {
  const code = f.text.replace(/^\(hosted \? localDesk[^\n]*$/m, '');
  try { runInContext(code, ctx, { filename: f.path }); }
  catch (e) { console.error(`warning: ${f.path} did not load alone: ${e.message}`); }
  for (const w of words(f.text)) if (!known.has(w) && exists(w)) { known.add(w); owner.set(w, f.name); }
}
const uses = (text, name) => {
  const re = new RegExp(`(?<![\\w$.])${name.replace(/\$/g, '\\$')}(?![\\w$])`);
  return text.split('\n').flatMap((l, i) => re.test(l) ? [[i + 1, l.trim().slice(0, 130)]] : []);
};
const [first, second] = process.argv.slice(2);
if (first === '--module') {
  const f = files.find(x => x.name === second);
  if (!f) { console.error('Modules: ' + files.map(x => x.name).join(' ')); process.exit(2); }
  const own = [...owner].filter(([, m]) => m === f.name).map(([n]) => n);
  console.log(`# ${f.path}\n\nGives to other files (breaking these breaks the app):`);
  let any = false;
  for (const n of own) {
    const by = files.filter(x => x !== f && uses(x.text, n).length).map(x => x.name);
    if (by.length) { any = true; console.log(`  ${n} -> ${by.join(', ')}`); }
  }
  if (!any) console.log('  nothing');
  console.log('\nTakes from other files:');
  const taken = {};
  for (const w of words(f.text)) if (owner.has(w) && owner.get(w) !== f.name) (taken[owner.get(w)] ??= []).push(w);
  for (const [m, names] of Object.entries(taken)) console.log(`  ${m}: ${names.join(', ')}`);
  console.log('\nShort names (p, bar, sel...) can also be local variables. Check the line before trusting a match.');
} else if (first) {
  console.log(owner.has(first) ? `${first} is a shared global defined in src/${owner.get(first)}` : `${first} is NOT a shared global (local name, browser API or typo)`);
  for (const f of files) for (const [line, text] of uses(f.text, first)) console.log(`  ${f.path}:${line}  ${text}`);
} else console.log('Usage: where.mjs <name> | --module <file name without .js>');
