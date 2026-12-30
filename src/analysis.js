let analysisResult = null;
function referencePanel() {
  studioBridge.notify();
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
  if (tab === "reference") referencePanel();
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
    id = p.id,
    version = documentStore.revision,
    b = await clipBuf(n, p);
  if (b.duration > 150) throw Error(tr("Для аналізу потрібен фрагмент до 150 с"));
  let { notes, frames } = voicePitch(b, p, n.s);
  if (!notes.length)
    throw Error(tr("Не знайдено стійких нот. Спробуйте чистий голос."));
  if (id !== p.id || documentStore.revision !== version) return;
  if (tune) {
    let v = tuneMono(b, frames),
      asset = await addAsset(
        tr("Корекція · ") + bank[n.src].name,
        new Uint8Array(audioWav(v)),
      );
    if (id !== p.id || documentStore.revision !== version) return;
    let layer = track(6, tr("Корекція"), "audio");
    layer.rack = copy(t.rack);
    layer.notes = [{ s: n.s, n: 60, d: n.d, v: n.v, src: asset.id }];
    commit(tr("Корекція · ") + ton(p), () => {
      if (!t.lock) t.mute = true;
      editorSelection.track = p.tracks.push(layer) - 1;
      editorSelection.clip = 0;
    });
  } else {
    let layer = track(3, tr("Наспів"), "synth");
    layer.notes = notes.filter((a) => a.s < bars(p) * 16);
    commit(tr("Наспів у MIDI"), () => {
      editorSelection.track = p.tracks.push(layer) - 1;
      pane = "notes";
      editorSelection.note = null;
    });
  }
}
