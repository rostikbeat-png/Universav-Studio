import { readFileSync, existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { stripTypeScriptTypes } from 'node:module';

const root = fileURLToPath(new URL('.', import.meta.url));
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n?/g, '\n');
const typed = ['core/edit-history', 'core/document-store', 'core/project-rows', 'core/editor-selection', 'core/editor-navigation', 'core/section-edits', 'core/midi', 'core/project-json', 'core/music-theory', 'core/composition', 'core/producer-plan', 'core/project-commands', 'core/project-report', 'core/part-options', 'core/beat-sounds', 'core/beat', 'core/producer-talk', 'core/reference-analysis', 'core/vocal-pitch', 'core/project-similarity', 'core/audio-buffer', 'core/limiter', 'core/audio-timing', 'core/time-stretch', 'core/signal-analysis', 'core/sound-search', 'core/mix-advice', 'separate-signal'];
const modules = 'icons english i18n music audio io producer ui editor panels desk desktop roll mixing analysis audio-tools mastering limiter-compare producer-actions producer-sounds producer-talk coproducer producer-beat producer-parts online separate session bridge account'.split(' ');
const embed = (id, path) => `<script type="application/json" id="${id}">${read(path).replaceAll('</', '<\\/')}</script>`;

async function inlineBundle(entry, name, options = {}) {
  const bundle = await build({
    configFile: false,
    logLevel: 'warn',
    ...options,
    build: {
      write: false,
      lib: { entry: fileURLToPath(new URL(entry, import.meta.url)), formats: ['iife'], name },
    },
  });
  const outputs = Array.isArray(bundle) ? bundle.flatMap(result => result.output) : bundle.output;
  if (outputs.length !== 1 || outputs[0].type !== 'chunk') {
    throw new Error(`Expected one inline script for ${entry}`);
  }
  return outputs[0].code.replaceAll('</script', '<\\/script').replaceAll('<script>', '\\x3cscript>');
}

export default defineConfig(async () => {
  const reactCode = '/* React, React DOM, Scheduler\n' + read('node_modules/react/LICENSE') + '*/\n' +
    await inlineBundle('web/main.tsx', 'studioWeb', {
      plugins: [react()],
      define: { 'process.env.NODE_ENV': '"production"' },
    });
  const coreCode = await inlineBundle('src/offline-core.ts', 'studioCore');
  const licenses = ['Lucide', 'Manrope', 'fflate'].map(name => read(name + '-LICENSE.txt')).join('');
  // Keep the original global bindings for legacy callers until they import these modules.
  // Function declarations were window properties, the const helpers were not.
  const legacy = coreCode + `
const { bars, unit, projectSecs, secAt, projectCycleRange, containsBar } = studioCore;
var { trackRegions, splitAudioClip, moveSectionBack, copySectionToEnd } = studioCore;
` + read('src/mix-plan.mjs').replace(/^export /gm, '') +
    // Only the remaining text-based sources still need import and export stripping.
    typed.map(name => stripTypeScriptTypes(read(`src/${name}.ts`).replace(/^import \{[^}]*\} from '(?:\.\/[\w-]+\.ts|\.\.\/mix-plan\.mjs)';\n/gm, ''))
      .trimStart().replace(/^export /gm, '')).join('\n') +
    modules.map(name => read(`src/${name}.js`)).join('\n');

  return {
    root,
    plugins: [{
      name: 'universal-studio-offline',
      // Vite leaves other whitespace around removed tags when the entry has CRLF. Same bytes on every system.
      transformIndexHtml: { order: 'pre', handler: html => html.replace(/\r\n?/g, '\n') },
      writeBundle(options) {
        const outDir = options.dir;
        const htmlPath = join(outDir, 'offline', 'index.html');
        if (!existsSync(htmlPath)) throw new Error('Vite did not emit offline index.html');
        let html = readFileSync(htmlPath, 'utf8');
        const injected = [
          `<script type="text/plain" id="project-worker">${read('src/project-worker.js').replaceAll('</', '<\\/')}</script>`,
          embed('pack', 'src/pack.json'),
          `<script>/*${licenses}*/${read('src/fflate.js')}</script>`,
          `<script>${legacy}</script>`,
          `<script data-web>${reactCode}</script>`,
        ].join('\n');
        const assetsDir = join(outDir, 'assets');
        const css = existsSync(assetsDir)
          ? readdirSync(assetsDir).filter(name => name.endsWith('.css')).map(name => readFileSync(join(assetsDir, name), 'utf8')).join('\n')
          : '';
        html = html.replace(/<link\b[^>]*rel=["']stylesheet["'][^>]*>/gi, '');
        html = html.replace(/<script[^>]+(?:src=["'][^"']+["']|type=["']module["'])[^\>]*><\/script>/gi, '');
        html = html.replace('<!--studio-injected-->', () => injected);
        html = html.replace('</head>', `<style>${css}</style></head>`);
        html = html.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n');
        writeFileSync(join(outDir, 'Studio.html'), html);
        rmSync(join(outDir, 'offline'), { recursive: true, force: true });
        rmSync(assetsDir, { recursive: true, force: true });
      },
    }],
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      rollupOptions: { input: 'offline/index.html' },
    },
  };
});
