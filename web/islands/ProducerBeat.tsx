import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { studio } from '../studio';
import type { BeatView } from '../producer';
import { IconButton } from '../StudioIcon';
import { MidiPreview } from './TimelineTracks';

const { actions, tr } = studio;

function Countdown({ until }: { until: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  // Without a live region: a reader would say every second.
  return <small id="beatCountdown">{tr("Наступний запит через ") + Math.max(0, Math.ceil((until - now) / 1000)) + tr(" с")}</small>;
}

// The beat in small: a row of notes for every part. The status line and the list of steps say the same in words.
function BeatMap({ map: { bars, heard, rows } }: { map: BeatView['map'] }) {
  return <div className="beatMap" aria-hidden="true">{rows.map(({ label, kind, note, answer, color, drum, notes }) =>
    <div key={label} className={kind} style={{ '--c': color } as CSSProperties}><span>{label}</span>
      <div>{notes.length > 0 ? <div key={answer}><MidiPreview notes={notes} start={0} end={bars * 16} drum={drum}/></div>
        : (kind === 'writing' || kind === 'waiting') && <small>{note}</small>}</div></div>)}
    {heard && <div className="beatMapLine"><i id="trialLine"/></div>}</div>;
}

export function ProducerBeat({ beat }: { beat: BeatView }) {
  const { state, busy, steps, arrangement, heard } = beat;
  const cost = (n: number) => ' · ' + n + tr(" кр.");
  // Until the last answer the map says how far the work is. The list has the sounds and a way to write a part again.
  const writing = state === 'reading' || state === 'waiting' || state === 'writing';
  return <div id="beatCard" className="v">
    <div className="creationSummary">
      <strong>{tr("Біт від моделі ") + beat.model}</strong>
      <span>{arrangement.style + ' · ' + arrangement.tempo + ' BPM · ' + arrangement.key + ' · ' + arrangement.duration}</span>
      <span>{tr("Кредити: ") + beat.credits}</span>
    </div>
    <div id="producerStatus" role="status" aria-live="polite">{beat.status}</div>
    {beat.until > 0 && <Countdown until={beat.until} />}
    {beat.error && <div id="beatError" className="producerError" role="alert">{beat.error}</div>}
    <BeatMap map={beat.map} />
    {heard && state !== 'saving' && <>
      <div className="row beatListen">
        <button id="beatListen" onClick={() => actions.listenBeat(0, false)}>
          {state === 'ready' ? tr("Послухати біт") : tr("Послухати, що вже є")}</button>
        <IconButton name="stop" label={tr("Зупинити")} onClick={actions.stopListening} />
      </div>
      <details><summary>{tr("Послухати з секції або порівняти")}</summary>
        <div className="row beatListen">{arrangement.sections.map(s =>
          <button key={s.start} onClick={() => actions.listenBeat(s.start, false)}>{s.label + ' ' + (s.start + 1)}</button>)}</div>
        <button onClick={() => actions.listenBeat(0, true)}>{tr("Той самий план без ШІ")}</button>
      </details>
    </>}
    {state === 'ready' && <button id="beatSave" className="primary" onClick={actions.saveBeat}>{tr("Зберегти як новий проєкт")}</button>}
    {state === 'stopped' && <>
      <button id="beatContinue" className="primary" disabled={!beat.credits} onClick={actions.continueBeat}>{tr("Продовжити") + cost(beat.left)}</button>
      {heard && <button id="beatFill" onClick={actions.fillBeat}>{tr("Дописати решту без ШІ")}</button>}
    </>}
    {beat.about && <details id="beatAbout"><summary>{tr("Довідка з Вікіпедії: ") + beat.about.title}</summary>
      <p lang="en">{beat.about.text}</p>
      <small><a href={beat.about.url} target="_blank" rel="noreferrer">{beat.about.title + ' · Wikipedia'}</a> · CC BY-SA 4.0</small>
    </details>}
    {beat.alone && <small id="beatAlone">{beat.alone}</small>}
    {!writing && <ol className="beatSteps">{steps.map((s, i) => <li key={i} className={s.kind}>
      <div><b>{s.label}</b><small>{s.note}</small>{s.sounds && <small className="beatSounds">{tr("Звуки: ") + s.sounds}</small>}</div>
      {state === 'ready' && <button type="button" className="ghost" disabled={!beat.credits} onClick={() => actions.rewriteBeat(i)}
        aria-label={(s.kind === 'rules' ? tr("Нехай напише модель: ") : tr("Написати ще раз: ")) + s.label + cost(1)}>
        {(s.kind === 'rules' ? tr("Нехай напише модель") : tr("Написати ще раз")) + cost(1)}</button>}
    </li>)}</ol>}
    {(state === 'waiting' || state === 'writing') && <button id="beatPause" disabled={beat.stopping} onClick={actions.pauseBeat}>{tr("Зупинити написання")}</button>}
    {!busy && <>
      <button id="beatReject" onClick={actions.rejectBeat}>{tr("Відкинути біт")}</button>
      <small>{tr("Відкритий проєкт не зміниться. Біт зберігається окремим проєктом, де кожну ноту можна правити. Якщо закрити вкладку раніше, біт зникне.")}</small>
    </>}
  </div>;
}
