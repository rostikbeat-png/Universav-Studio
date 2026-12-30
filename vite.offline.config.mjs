import { readFileSync, existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const root = fileURLToPath(new URL('.', import.meta.url));
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n?/g, '\n');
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
  // Compatibility bindings for the remaining scripts, outside the bundled module scope.
  const legacy = coreCode + `
const {
  mixModels, qwenModels, gptModels, paidConsent, externalFreeConsent, externalNotesConsent, paidNotesConsent, externalBeatConsent, talkConsent, aiTasks, modelLevels, freeEngines, originalGenres, originalParts, originalFocus, blueprintSchema, blueprintAnswerSchema, validateBlueprint, trackRole, mixSnapshot, validateMix, applyMix, masterTargets, masterModelSchema, masterModelInstruction, validMasterTone, validMasterProcessing, validMasterMetrics,
  bars, unit, projectSecs, secAt, projectCycleRange,
  trackRegions, containsBar, splitAudioClip, moveSectionBack, copySectionToEnd,
  createEditHistory,
  createDocumentStore,
  rowStamp, createProjectRows,
  createEditorSelection,
  createEditorNavigation,
  crossesBar, cutAudioAt, shiftSection, insertBars, deleteSection, resizeSection, keepInSong,
  midi, parseMidi,
  projectAssetIds, projectWithAssets, isNote, readProjectSections, prepareProjectImport, finishProjectImport,
  keys, pitch, scale, schemes, sections, mid, nearest,
  pick, rand, grooves, progress, createComposer,
  patterns, parseKey, parseRequest, transpose, ruleEdits, noteChanges, followSections,
  createProjectCommands,
  projectChanges,
  partRoles, partFeels, partSchema, partWindows, partDrums, isPartDrum, partCheck, partFields, partLoop, validatePartRequest, validatePartNotes, validateParts, partThin, partContext, applyPartOption,
  beatSounds, beatToneSchema, beatTone, validateBeatTone, beatSoundList, applyBeatTone, applyBeatSounds,
  beatSteps, beatKinds, beatLoop, beatFill, beatBridges, beatBridgesOf, beatFacts, beatSchema, beatPitches, planSections, planPlace, planVelocity, validateBeatRequest, validateBeat, beatContext, applyBeat,
  talkLimits, talkResult, talkFits, talkContext, talkChanges, talkPart, talkMoved, nextSteps,
  estimateTempo, analyzeRef,
  voicePitch, tuneVoice,
  timbre, projectFingerprint, similarity,
  audioWav, analyzeMix, roundMasterValue, masteringMetrics, masteringRule,
  limiterFrames, isSmoothLimit, finalLimit,
  compressorFrames, mixDelays, removeDelay, codecDelay, PROBE_STEP, blockStart, sameStart, takeLead,
  stretch,
  signalAnalysis,
  soundFinder,
  adviceLimits, mixAdvice,
  separateSignal,
} = studioCore;
let { createLimiter } = studioCore;
` +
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
