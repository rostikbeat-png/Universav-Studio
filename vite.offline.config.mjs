import { readFileSync, existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const root = fileURLToPath(new URL('.', import.meta.url));
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n?/g, '\n');
const embed = (id, path) => `<script type="application/json" id="${id}">${read(path).replaceAll('</', '<\\/')}</script>`;

async function inlineBundle() {
  const bundle = await build({
    configFile: false,
    logLevel: 'warn',
    plugins: [react()],
    define: { 'process.env.NODE_ENV': '"production"' },
    build: {
      write: false,
      minify: false,
      lib: { entry: fileURLToPath(new URL('src/main.js', import.meta.url)), formats: ['iife'], name: 'studioApp' },
    },
  });
  const outputs = Array.isArray(bundle) ? bundle.flatMap(result => result.output) : bundle.output;
  if (outputs.length !== 1 || outputs[0].type !== 'chunk') {
    throw new Error(`Expected one inline script for the studio`);
  }
  return outputs[0].code.replaceAll('</script', '<\\/script').replaceAll('<script>', '\\x3cscript>');
}

export default defineConfig(async () => {
  const application = await inlineBundle();
  const licenses = ['Lucide', 'Manrope', 'fflate'].map(name => read(name + '-LICENSE.txt')).join('');
  const reactLicense = '/* React, React DOM, Scheduler\n' + // Also found from a worktree, where node_modules is in a folder above.
    readFileSync(join(dirname(createRequire(import.meta.url).resolve('react/package.json')), 'LICENSE'), 'utf8').replace(/\r\n?/g, '\n') + '*/\n';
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
          `<script>/*${licenses}*/${reactLicense}${application}</script>`,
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
