// Node 26 equivalent of build.py. Keep the same asset order and HTML template.
import { existsSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
const typed = ['core/edit-history', 'core/document-store', 'core/editor-selection', 'core/project-time', 'core/midi', 'core/project-json', 'core/music-theory', 'core/composition', 'core/project-similarity', 'core/audio-buffer', 'core/signal-analysis', 'separate-signal'];
const file = path => new URL(path,import.meta.url);
const read = path => readFileSync(file(path),'utf8').replace(/\r\n?/g,'\n');
const embed = (id,path) => `<script type="application/json" id="${id}">${read(path).replaceAll('</','<\\/')}</script>`;
const styles = 'font style workspace local desk session'.split(' ');
const modules = 'icons english i18n music audio io producer ui editor panels desk desktop roll mixing analysis audio-tools mastering producer-actions handoff coproducer online separate session bridge account'.split(' ');
const licenses = ['Lucide','Manrope','fflate'].map(name=>read(name+'-LICENSE.txt')).join('');
const bundle = await build({
  configFile: false, logLevel: 'warn', plugins: [react()],
  define: {'process.env.NODE_ENV': '"production"'},
  build: {write: false, lib: {entry: fileURLToPath(file('web/main.tsx')), formats: ['iife'], name: 'studioWeb'}},
});
// Keep the embedded script safe for HTML and preserve legacy script delimiters.
const web = '/* React, React DOM, Scheduler\n'+read('node_modules/react/LICENSE')+'*/\n'+[bundle].flat()[0].output[0].code
  .replaceAll('</script', '<\\/script').replaceAll('<script>', '\\x3cscript>');
const parts = [
  `<!doctype html><html lang="uk"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="connect-src 'none'; form-action 'none'; base-uri 'none'">
<meta name="theme-color" content="#151b25"><title>Universal Studio 0.18 · Offline</title>
<style>`,
  ...styles.map(name=>read(`src/${name}.css`)),
  `</style><body><div id="app"></div><div id="toast" role="status"></div>
<dialog id="modal"></dialog><input type="file" id="files" hidden multiple
accept=".wav,.mp3,.ogg,.flac,.m4a,.mp4,.webm,.mov,.zip,.mid,.midi,.json" onchange="importFiles(this).catch(fail)">`,
  `<script type="text/plain" id="project-worker">${read('src/project-worker.js').replaceAll('</','<\\/')}</script>`,
  embed('pack','src/pack.json'),
  '<script>/*'+licenses+'*/'+read('src/fflate.js')+'</script><script>',
  read('src/mix-plan.mjs').replace(/^export /gm,''),
  ...typed.map(name=>stripTypeScriptTypes(read(`src/${name}.ts`)).trimStart().replace(/^export /gm,'')),
  ...modules.map(name=>read(`src/${name}.js`)),
  '</script><script data-web>'+web+'</script></body></html>'
];
mkdirSync(file('dist'),{recursive:true});
const output = file('dist/Studio.html');
const html = Buffer.from(parts.join('\n'));
if (!existsSync(output) || !readFileSync(output).equals(html)) writeFileSync(output, html);
