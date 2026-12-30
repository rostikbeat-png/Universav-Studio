import { clipBuf, context } from './audio.js';
import { current } from './editor.js';
import { tr } from './i18n.js';
import { addAsset, commit } from './io.js';
import { $, bank, copy, ton, track } from './music.js';
import { analyzeRef, audioWav, bars, tuneVoice, voicePitch } from './offline-core.ts';
import { documentStore, editorNavigation, editorSelection } from './state.js';
import { notifyViews } from './view-store.js';

let analysisResult = null;
function referencePanel() {
  notifyViews();
  $("main").innerHTML = '<studio-reference class="v padded"></studio-reference>';
}
async function analyzeFile(el) {
  let file = el.files[0];
  if (!file) return;
  $("reading").textContent = tr("Аналізую…");
  let res = analyzeRef(
    await context().decodeAudioData(await file.arrayBuffer()),
    () => Error(tr("Замало ритмічного матеріалу")),
  );
  analysisResult = { name: file.name, ...res };
  if (editorNavigation.tab === "reference") referencePanel();
}

function tuneMono(buf, frames) {
  const v = tuneVoice(buf.getChannelData(0), buf.sampleRate, frames),
    b = new AudioBuffer({ sampleRate: buf.sampleRate, numberOfChannels: 2, length: v.length });
  b.copyToChannel(v, 0);
  b.copyToChannel(v, 1);
  return b;
}
async function vocalTool(tune) {
  let t = current(),
    n = t.notes[editorSelection.clip],
    id = documentStore.project.id,
    version = documentStore.revision,
    b = await clipBuf(n, documentStore.project);
  if (b.duration > 150) throw Error(tr("Для аналізу потрібен фрагмент до 150 с"));
  let { notes, frames } = voicePitch(b, documentStore.project, n.s);
  if (!notes.length)
    throw Error(tr("Не знайдено стійких нот. Спробуйте чистий голос."));
  if (id !== documentStore.project.id || documentStore.revision !== version) return;
  if (tune) {
    let v = tuneMono(b, frames),
      asset = await addAsset(
        tr("Корекція · ") + bank[n.src].name,
        new Uint8Array(audioWav(v)),
      );
    if (id !== documentStore.project.id || documentStore.revision !== version) return;
    let layer = track(6, tr("Корекція"), "audio");
    layer.rack = copy(t.rack);
    layer.notes = [{ s: n.s, n: 60, d: n.d, v: n.v, src: asset.id }];
    commit(tr("Корекція · ") + ton(documentStore.project), () => {
      if (!t.lock) t.mute = true;
      editorSelection.track = documentStore.project.tracks.push(layer) - 1;
      editorSelection.clip = 0;
    });
  } else {
    let layer = track(3, tr("Наспів"), "synth");
    layer.notes = notes.filter((a) => a.s < bars(documentStore.project) * 16);
    commit(tr("Наспів у MIDI"), () => {
      editorSelection.track = documentStore.project.tracks.push(layer) - 1;
      editorNavigation.pane = "notes";
      editorSelection.note = null;
    });
  }
}

export { analysisResult, analyzeFile, referencePanel, vocalTool };
