import { archiveCodec } from './archive.js';
import { bounce, stop } from './audio.js';
import { tr } from './i18n.js';
import { download, projectFile } from './io.js';
import { copy, credits } from './music.js';
import { analyzeMix, audioWav, midi } from './offline-core.ts';
import { documentStore } from './state.js';

// Files of the open project. web/islands/ExportDialog.tsx draws the dialog.
const plain = name => name.replace(/[^\p{L}\p{N} _-]/gu, '').trim();
const text = value => new TextEncoder().encode(value);

function exportView() {
  const { project } = documentStore;
  return {
    name: project.name,
    tracks: project.tracks.map((t, index) => ({ index, name: t.name, audio: t.inst === 'audio', empty: !t.notes.length })),
    credits: credits(project),
  };
}
function measured(buffer) {
  const { lufs, peak, clip } = analyzeMix(buffer);
  return { lufs, peak, clip, duration: buffer.duration };
}
// The project is copied first: edits made during the render do not get into the file.
// `alive` turns false when the user closes the dialog. The current render cannot be interrupted, its result is dropped.
async function renderTracks(x, tracks, alive, progress, each) {
  let done = 0;
  for (const index of tracks) {
    progress(index < 0 ? tr('Рендер…') : tr('Рендер · ') + x.tracks[index].name, done++, tracks.length);
    const buffer = await bounce(x, index);
    if (!alive()) return false;
    await each(index, buffer);
  }
  return true;
}
async function checkMix(progress, alive = () => true) {
  stop();
  let result = null;
  await renderTracks(copy(documentStore.project), [-1], alive, progress, (_, buffer) => { result = measured(buffer); });
  return result;
}
// `tracks` is null for the whole song. Returns the measured mix, or null when there is nothing to measure.
async function exportFiles({ kind, tracks, bits = 24, name }, progress, alive = () => true) {
  const x = copy(documentStore.project), title = name.trim() || x.name;
  if (kind === 'json') {
    download(title + '.json', projectFile(x), 'application/json');
    return null;
  }
  const chosen = tracks ?? [-1], type = kind === 'midi' ? 'audio/midi' : 'audio/wav', ending = kind === 'midi' ? '.mid' : '.wav';
  const files = {}, fileOf = index => index + 1 + '-' + (plain(x.tracks[index].name) || tr('Доріжка')) + ending;
  let result = null, single;
  if (kind === 'midi') for (const index of chosen) {
    single = midi(x, index);
    if (tracks) files[fileOf(index)] = new Uint8Array(single);
  } else {
    stop();
    const complete = await renderTracks(x, chosen, alive, progress, (index, buffer) => {
      single = audioWav(buffer, bits);
      if (tracks) files[fileOf(index)] = new Uint8Array(single);
      if (chosen.length === 1) result = measured(buffer);
    });
    if (!complete) return null;
  }
  if (chosen.length === 1) {
    download(title + (tracks ? ' - ' + (plain(x.tracks[chosen[0]].name) || tr('Доріжка')) : '') + ending, single, type);
    return result;
  }
  progress(tr('Збираю архів…'), chosen.length, chosen.length);
  files['Credits.txt'] = text(credits(x));
  download(title + (kind === 'midi' ? '-MIDI.zip' : '-Stems.zip'), archiveCodec.zipSync(files, { level: 0 }), 'application/zip');
  return null;
}

export { checkMix, exportFiles, exportView };
