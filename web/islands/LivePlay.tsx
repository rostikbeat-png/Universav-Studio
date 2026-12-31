import { useId, useRef } from 'react';
import { studio, useStudioSelector } from '../studio';
import { show } from '../nativeChange';
import { StudioIcon } from '../StudioIcon';

const { actions, tr } = studio;
// These controls show state of the browser session, so they follow every notification.
const useNews = () => useStudioSelector(view => view);

export function PlayKeys() {
  useNews();
  const { on, first, track } = actions.playKeysView();
  const label = tr("Грати з клавіатури комп’ютера");
  const hint = label + ' · ' + tr("ряди A–' і W–], октава Z / X") + (track ? ' · ' + track : '');
  return <div className="lp-row">
    <button type="button" className={on ? 'square on' : 'square ghost'} title={hint} aria-label={label} aria-pressed={on}
      onClick={event => { actions.setPlayKeys(!on); event.currentTarget.blur(); }}><StudioIcon name="keyboard" /></button>
    {on && <>
      <button type="button" className="ghost lp-step" aria-label={tr("Октава вниз · Z")} title={tr("Октава вниз · Z")}
        onClick={() => actions.movePlayOctave(-1)}>−</button>
      <output className="lp-octave" title={tr("Нота клавіші A")}>{first}</output>
      <button type="button" className="ghost lp-step" aria-label={tr("Октава вгору · X")} title={tr("Октава вгору · X")}
        onClick={() => actions.movePlayOctave(1)}>+</button>
    </>}
  </div>;
}

export function MidiInput() {
  useNews();
  const { state, chosen, inputs, text } = actions.midiInputView();
  if (state !== 'on') return <div className="lp-row">
    <button type="button" className={state === 'off' ? 'ghost' : 'ghost lp-trouble'} disabled={state === 'asking'}
      title={text || tr("Під’єднати MIDI-клавіатуру")} onClick={actions.connectMidi}>
      <StudioIcon name="cable" />MIDI</button>
    <span className="lp-hidden" role="status">{text}</span>
  </div>;
  return <div className="lp-row">
    <select className="lp-device" aria-label={tr("MIDI-пристрій")} title={text || tr("MIDI-пристрій")} value={inputs.length ? chosen : 'none'}
      onChange={event => { actions.chooseMidi(event.currentTarget.value); event.currentTarget.blur(); }}>
      {inputs.length ? <option value="all">{tr("Усі MIDI-пристрої")}</option> : <option value="none" disabled>{tr("Немає MIDI-пристрою")}</option>}
      {inputs.map(input => <option key={input.id} value={input.id}>{input.name}</option>)}
      <option value="off">{tr("Від’єднати MIDI")}</option>
    </select>
    <span className="lp-hidden" role="status">{text}</span>
  </div>;
}

const steps: Record<number, string> = { 4: '1/4', 2: '1/8', 1: '1/16', .5: '1/32' };

export function CountIn() {
  useNews();
  const id = useId(), panel = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null);
  const { countIn, volume, accent, grid, step, tapped, bpm } = actions.metronomeView();
  const label = tr("Метроном і відлік");
  // The panel is above the page, so the bar cannot cut it off. Its place is set when it opens.
  const place = () => {
    const box = button.current!.getBoundingClientRect(), menu = panel.current!;
    menu.style.top = box.bottom + 6 + 'px';
    menu.style.left = Math.max(8, Math.min(box.left, innerWidth - 268)) + 'px';
  };
  return <div className="lp-row">
    <button ref={button} type="button" className={countIn ? 'lp-menu on' : 'ghost lp-menu'} popoverTarget={id} aria-label={label}
      title={countIn ? label + ' · ' + countIn : label}>{countIn > 0 && <b>{countIn}</b>}<StudioIcon name="chevron-down" size={14} /></button>
    <div ref={panel} id={id} popover="auto" className="lp-panel" onBeforeToggle={place}>
      <fieldset>
        <legend>{tr("Відлік перед записом")}</legend>
        <div className="lp-choice">{[0, 1, 2].map(count =>
          <button key={count} type="button" aria-pressed={count === countIn} className={count === countIn ? 'on' : 'ghost'}
            onClick={() => actions.setCountIn(count)}>{[tr("Без відліку"), tr("1 такт"), tr("2 такти")][count]}</button>)}</div>
      </fieldset>
      <label className="lp-line">{tr("Гучність клацання")}
        <input type="range" min=".1" max="1" step=".01" defaultValue={volume} ref={field => show(field, volume)}
          onInput={event => actions.setClick({ volume: event.currentTarget.valueAsNumber })} /></label>
      <label className="lp-line">{tr("Виділяти першу долю")}
        <input type="checkbox" checked={accent} onChange={event => actions.setClick({ accent: event.currentTarget.checked })} /></label>
      <label className="lp-line">{tr("Рівняти записані ноти за сіткою") + ' · ' + (steps[step] ?? step)}
        <input type="checkbox" checked={grid} onChange={event => actions.setNoteGrid(event.currentTarget.checked)} /></label>
      <div className="lp-line">
        <span role="status">{tapped ? '≈ ' + tapped + ' BPM' : bpm + ' BPM'}</span>
        <button type="button" onPointerDown={event => actions.tapBeat(event.timeStamp)}
          onKeyDown={event => { if (!event.repeat && (event.key === ' ' || event.key === 'Enter')) actions.tapBeat(event.timeStamp); }}
          title={tr("Натискайте в темпі, щонайменше тричі")}>{tr("Тап-темп")}</button>
      </div>
    </div>
  </div>;
}
