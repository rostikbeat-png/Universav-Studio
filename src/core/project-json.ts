import { amountRange, readEffectFields, readStripFields, tidyLinks } from './effects.ts';

type JsonTrack = import('./project.d.ts').Track;
type JsonAsset = import('./project.d.ts').ProjectFile['assets'][number];
type JsonSection = import('./project.d.ts').Section;

type JsonProject = import('./project.d.ts').Project;
type JsonNote = import('./project.d.ts').Note;
type JsonNumber = (value: unknown, min: number, max: number, fallback?: number) => number;
type JsonTranslate = (message: string) => string;

interface ProjectDefaults {
  scale: object;
  sectionNames: object;
  styleNames: readonly unknown[];
  schemeNames: readonly unknown[];
  progress: readonly unknown[];
  grooves: readonly unknown[];
  projectBase: (style: number, seed: number, variation: boolean, options: object) => JsonProject;
  uid: () => string;
  num: JsonNumber;
  tr: JsonTranslate;
}

interface ImportTools {
  bank: object;
  num: JsonNumber;
  tr: JsonTranslate;
  fx: (id: string, value?: number) => JsonTrack['rack'][number];
  fxnames: object;
  instruments: Record<string, string>;
  waveforms: readonly string[];
  soundProfiles: readonly string[];
  idsOf: (track: JsonTrack) => string[];
  track: (index: number, name: string, instrument: JsonTrack['inst']) => JsonTrack;
  kit: (index: number) => JsonTrack['map'];
  validMasterProcessing: (value: unknown) => boolean;
}

export function projectAssetIds(x: { tracks: JsonTrack[] }, idsOf: (track: JsonTrack) => string[]) {
  return new Set(
    x.tracks.flatMap((t) => [
      ...idsOf(t),
      ...t.takes.map((n) => n.src),
      ...Object.values(t.map),
      t.sample,
    ]).filter((i): i is string => !!i && i.startsWith("u")),
  );
}

// Keep the editor's sample resolver and asset store outside the file format.
export function projectWithAssets<T extends { tracks: JsonTrack[] }>(
  x: T, bank: Record<string, JsonAsset | undefined>, idsOf: (track: JsonTrack) => string[],
) {
  return { ...x, assets: Array.from(projectAssetIds(x, idsOf), (i) => bank[i]) };
}

export function isNote(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const n = value as Record<string, unknown>;
  return typeof n.n === "number" && Number.isInteger(n.n) && n.n >= 0 && n.n < 128 &&
    typeof n.s === "number" && Number.isFinite(n.s) && n.s >= 0 && n.s < 8192 &&
    typeof n.d === "number" && Number.isFinite(n.d) && n.d > 0 && n.d <= 8192 &&
    typeof n.v === "number" && Number.isFinite(n.v) && n.v > 0 && n.v <= 1;
}

export function readProjectSections(
  input: unknown, old: boolean, sectionNames: object, tr: (message: string) => string,
) {
  let start = 0;
  if (!Array.isArray(input)) throw Error(tr("Секції пошкоджено"));
  const sections = input.map((value: unknown) => {
    if (!value || typeof value !== "object") throw Error(tr("Секції пошкоджено"));
    const z = value as Record<string, unknown>;
    const id = old ? String(z.name)[0] : z.id;
    if (!Object.hasOwn(sectionNames, id as PropertyKey) ||
        typeof z.bars !== "number" || !Number.isInteger(z.bars) || z.bars <= 0)
      throw Error(tr("Секції пошкоджено"));
    const a: JsonSection = { id: id as JsonSection["id"], start, bars: z.bars };
    if (z.plain === true) a.plain = true;
    if (typeof z.title === "string") a.title = z.title.slice(0, 50);
    start += z.bars;
    return a;
  });
  if (start < 1 || start > 512) throw Error(tr("Довжина поза межами"));
  return { sections, bars: start };
}

// The studio always writes the list of effects, other programs may leave it out. Then the defaults of the studio apply,
// as for a file without a master. A list that is there but broken is refused: nobody knows how it should sound.
const isEffects = (rack: unknown) => rack == null ||
  Array.isArray(rack) && rack.every((f) => !!f && typeof f === "object" && !Array.isArray(f));

// Check project settings before the editor imports any embedded audio.
export function prepareProjectImport(input: unknown, defaults: ProjectDefaults) {
  const { scale, sectionNames, styleNames, schemeNames, progress, grooves, projectBase, uid, num, tr } = defaults;
  const obj = input as Record<string, unknown>;
  if (
    !Array.isArray(obj.tracks) ||
    obj.tracks.length < 6 ||
    obj.tracks.length > 80 ||
    !((obj.mode as PropertyKey) in scale) ||
    typeof obj.key !== "number" || !Number.isInteger(obj.key) ||
    obj.key < 0 ||
    obj.key > 11 ||
    typeof obj.bpm !== "number" || !Number.isFinite(obj.bpm) ||
    obj.bpm < 35 ||
    obj.bpm > 300
  )
    throw Error(tr("Невірний проєкт"));
  let old = !obj.v,
    base = projectBase(num(obj.style, 0, 14) | 0, Number(obj.seed) >>> 0, false, {}),
    x: JsonProject & { assets?: unknown; history?: unknown } = {
      ...base,
      ...obj,
      id: uid(),
      name: String(obj.name).slice(0, 140) + tr(" · копія"),
      v: 2,
      log: [tr("Імпорт проєкту")],
    };
  const damaged = (name: string) => Error(tr("Пошкоджено список ефектів:") + " " + name);
  x.master ??= base.master;
  if (typeof x.master !== "object" || Array.isArray(x.master) || !isEffects(x.master.rack)) throw damaged(tr("Майстер"));
  // A file without a master was made before the smooth limiter: keep the sound it had.
  if (!(obj.master as Partial<JsonProject["master"]> | null | undefined)?.rack) {
    base.master.rack.forEach(f => delete f.smooth);
    x.master.rack = base.master.rack;
  }
  obj.tracks.forEach((t: unknown, i) => {
    if (!t || typeof t !== "object" || !Array.isArray((t as JsonTrack).notes)) throw Error(tr("Невірний проєкт"));
    // Files of the first version have no lists, their effects are made from separate amounts.
    if (!old && !isEffects((t as JsonTrack).rack)) throw damaged(String((t as JsonTrack).name ?? i + 1).slice(0, 50));
  });
  delete x.assets;
  delete x.history;
  x.seed = base.seed;
  x.style = base.style;
  if (
    ![x.harm, x.groove, x.scheme, x.form, x.kit, x.variant].every(
      Number.isInteger,
    ) ||
    !Array.isArray(x.dna) ||
    !x.dna.every(Number.isFinite) ||
    !Array.isArray(x.log) ||
    !Object.hasOwn(scale, x.mode)
  )
    throw Error(tr("Параметри проєкту"));
  if (!Number.isFinite(x.swing)) x.swing = 0;
  x.master.vol = num(x.master.vol, 0, 1.35, 0.86);
  x.master.pan = 0;
  x.master.cut = 20000;
  for (let k of ["scheme", "style", "form", "variant", "harm", "groove", "kit"] as const)
    if (x[k] < 0 || x[k] > 100000) throw Error(tr("Параметри поза межами"));
  if (
    !styleNames[x.style] ||
    !schemeNames[x.scheme] ||
    !progress[x.harm] ||
    !grooves[x.groove]
  )
    throw Error(tr("Невідома схема"));

  const { sections, bars: start } = readProjectSections(obj.sections, old, sectionNames, tr);
  x.sections = sections;
  return { x, base, old, bars: start };
}

// Resolve references only after the editor has assigned local sample IDs.
export function finishProjectImport(
  prepared: ReturnType<typeof prepareProjectImport>,
  remap: Record<string, string>,
  tools: ImportTools,
) {
  const { x, base, old, bars: start } = prepared;
  const { bank, num, tr, fx, fxnames, instruments, waveforms, soundProfiles,
    idsOf, track, kit, validMasterProcessing } = tools;
  const ref = (id: string) => remap[id] || id;
  function checkNote(n: JsonNote) {
    if (!isNote(n) || n.s >= start * 16) throw Error(tr("Некоректна нота"));
    if (n.src) {
      for(const f of ["fadeIn","fadeOut"] as const)if(n[f]!==undefined)n[f]=num(n[f],0,30);
      if (n.cross !== true) delete n.cross;
      n.shift = num(n.shift, -24, 24, 0);
      n.src = ref(n.src);
      if (!Object.hasOwn(bank, n.src)) throw Error(tr("Немає семпла"));
    }
    return n;
  }
  const rack = (r: JsonTrack["rack"]) =>
    r
      .filter((f) => Object.hasOwn(fxnames, f.id))
      .map(f=>({
        ...fx(f.id,num(f.v,...(f.id==='limit'?[0,1] as const:amountRange(f.id)))),
        on:f.on!==false,
        ...(f.auto===true?{auto:true}:{}),
        ...(f.id==='limit'&&f.smooth===true?{smooth:true}:{}),
        ...(f.id==='eq8'?{gains:Array.from({length:8},(_,i)=>num(f.gains?.[i],-12,12,0))}:{}),
        ...readEffectFields(f)
      }));
  x.tracks = x.tracks.map((t: JsonTrack & { drive?: number; verb?: number; delay?: number }, i) => {
    let a: JsonTrack = old
      ? {
          ...base.tracks[Math.min(i, 6)],
          ...t,
          inst: i === 0 ? "drum" : i === 5 ? "audio" : "synth",
          rack: [
            fx("eq", 0),
            fx("drive", t.drive),
            fx("verb", t.verb),
            fx("delay", t.delay),
          ],
        }
      : t;
    if (
      !Object.hasOwn(instruments, a.inst) ||
      !waveforms.includes(a.wave) ||
      !waveforms.includes(a.second) ||
      !Number.isInteger(a.kind) ||
      a.kind < 0 ||
      a.kind > 7
    )
      throw Error(tr("Інструмент"));
    a.name = String(t.name ?? (a.inst === "audio" ? tr("Аудіо") : a.name ?? instruments[a.inst]));
    a.auto = Object.fromEntries(
      Object.entries(a.auto || {}).map(([k, v]) => [k, num(v, 0, 1.5, 1)]),
    );
    a.vol = num(a.vol, 0, 1.35);
    a.pan = num(a.pan, -1, 1);
    a.cut = num(a.cut, 100, 20000);
    a.detune = num(a.detune, 0, 35);
    if(a.soundProfile!==undefined&&!soundProfiles.includes(a.soundProfile))delete a.soundProfile;
    a.attack = num(a.attack, 0.001, 1);
    a.release = num(a.release, 0.01, 4);
    a.duck = num(a.duck, 0, 1);
    if (a.inst === "drum") a.mix = num(a.mix, 0, 1, 0.6);
    a.notes = a.notes.map(checkNote);
    a.takes = (a.takes || []).map(checkNote);
    a.rack = rack(a.rack ?? []);
    readStripFields(a);
    for (let n in a.map) {
      if (!/^\d+$/.test(n) || +n > 127) throw Error(tr("Мапа MIDI"));
      a.map[n] = ref(a.map[n]);
    }
    if (a.sample) a.sample = ref(a.sample);
    if (idsOf(a).some((id) => !Object.hasOwn(bank, id)))
      throw Error(tr("Невідомий семпл"));
    return a;
  });
  if (old) {
    let t = track(5, tr("Перкусія"), "drum");
    t.mix = 0.8;
    t.map = kit(3);
    x.tracks.splice(5, 0, t);
  }
  x.master.rack = rack(x.master.rack);
  readStripFields(x.master);
  tidyLinks(x);
  if(x.master.processing&&!validMasterProcessing(x.master.processing))delete x.master.processing;
  return x;
}
