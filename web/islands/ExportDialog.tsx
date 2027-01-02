import { useEffect, useRef, useState } from 'react';
import type { ExportKind, MixCheck } from '../home';
import { studio } from '../studio';
import { useTask } from '../useTask';

const { actions, tr } = studio;

const kinds: [ExportKind, string, string][] = [
  ['wav', "WAV", "Звук для платформ і друзів"],
  ['midi', "MIDI", "Ноти для іншої програми"],
  ['json', "Файл проєкту", "Копія зі звуками, щоб продовжити роботу"],
];

function Measured({ mix }: { mix: MixCheck }) {
  const numbers: [string, string][] = [
    [tr("Гучність"), Number.isFinite(mix.lufs) ? mix.lufs.toFixed(1) + ' LUFS' : tr("тиша")],
    [tr("Пік"), Number.isFinite(mix.peak) ? mix.peak.toFixed(2) + ' dBFS' : '–'],
    [tr("Тривалість"), mix.duration.toFixed(1) + tr(" с")],
    [tr("Кліпінг"), mix.clip ? mix.clip + tr(" відліків") : tr("немає")],
  ];
  return <dl id="qc" className={mix.clip ? 'ac-mix bad' : 'ac-mix'}>{numbers.map(([name, text]) =>
    <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}</dl>;
}

export function ExportDialog() {
  const project = actions.exportView();
  const ready = project.tracks.filter(track => !track.empty);
  const [kind, setKind] = useState<ExportKind>('wav'), [split, setSplit] = useState(false), [bits, setBits] = useState(24);
  const [skipped, setSkipped] = useState<number[]>([]), [name, setName] = useState(project.name);
  const [step, setStep] = useState<{ text: string; done: number; total: number } | null>(null);
  const [mix, setMix] = useState<MixCheck | null>(null), [saved, setSaved] = useState(false);
  const { busy, error, run } = useTask();
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const choices = ready.filter(track => kind !== 'midi' || !track.audio);
  const tracks = kind !== 'json' && split ? choices.map(track => track.index).filter(index => !skipped.includes(index)) : null;
  const progress = (text: string, done: number, total: number) => setStep({ text, done, total });
  const work = (task: () => Promise<MixCheck | null>, file: boolean) => run(async () => {
    setMix(null);
    setSaved(false);
    try {
      const result = await task();
      if (result) setMix(result);
      setSaved(file);
    } finally { setStep(null); }
  });

  return <div className="ac-dialog ac-export">
    <fieldset className="ac-kinds" disabled={busy}><legend>{tr("Формат")}</legend>
      {kinds.map(([id, title, text]) => <label key={id} className={kind === id ? 'on' : ''}>
        <input type="radio" name="kind" value={id} checked={kind === id} onChange={() => setKind(id)} />
        <b>{tr(title)}</b><small>{tr(text)}</small></label>)}
    </fieldset>
    {kind !== 'json' && <fieldset className="ac-scope" disabled={busy}><legend>{tr("Що зберегти")}</legend>
      <label><input type="radio" name="scope" value="song" checked={!split} onChange={() => setSplit(false)} />{tr("Уся пісня")}</label>
      <label><input type="radio" name="scope" value="tracks" checked={split} onChange={() => setSplit(true)} />{tr("Окремі доріжки (кілька файлів у ZIP)")}</label>
      {split && <div className="ac-tracks">{choices.map(track => <label key={track.index}>
        <input type="checkbox" checked={!skipped.includes(track.index)} onChange={e => setSkipped(e.currentTarget.checked
          ? skipped.filter(index => index !== track.index) : [...skipped, track.index])} />{track.name}</label>)}
        {!choices.length && <small>{tr("Немає доріжок із нотами.")}</small>}</div>}
    </fieldset>}
    <div className="ac-line">
      <label className="grow">{tr("Назва файлу")}<input id="exportName" maxLength={140} value={name} disabled={busy}
        onChange={e => setName(e.currentTarget.value)} /></label>
      {kind === 'wav' && <label>WAV · 48 kHz · Stereo<select id="wavBits" value={bits} disabled={busy}
        onChange={e => setBits(+e.currentTarget.value)}>
        <option value="16">16-bit PCM</option>
        <option value="24">24-bit PCM</option>
        <option value="32">32-bit Float</option>
      </select></label>}
    </div>
    <div className="ac-line">
      <button id="exportFile" className="primary" disabled={busy || tracks?.length === 0}
        onClick={() => void work(() => actions.exportFiles({ kind, tracks, bits, name }, progress, () => alive.current), true)}>{tr("Завантажити")}</button>
      <button id="checkMix" disabled={busy} onClick={() => void work(() => actions.checkMix(progress, () => alive.current), false)}>{tr("Виміряти гучність")}</button>
    </div>
    <div role="status" className="ac-progress">{step ? <><span>{step.text}</span><progress value={step.total > 1 ? step.done : undefined} max={step.total} /></>
      : saved && tr("Файл передано браузеру для завантаження.")}</div>
    <div className="ac-error" role="alert">{tr(error)}</div>
    {mix && <Measured mix={mix} />}
    {kind === 'wav' && split && <small>{tr("Експорт WAV по доріжках без окремої стадії мастерингу. Сума може відрізнятися від міксу.")}</small>}
    <details>
      <summary>{tr("Автори й джерела")}</summary>
      <div className="ac-sources">{project.credits}</div>
      <button onClick={actions.saveCredits}>{tr("Зберегти список авторів")}</button>
    </details>
  </div>;
}
