import { useRef } from 'react';
import { studio } from '../studio';
import type { EffectsView, InstrumentParam } from '../editor';
import { EditorSlider } from '../EditorSlider';
import { show } from '../nativeChange';

const { actions, tr } = studio;

function Instrument({ view }: { view: EffectsView }) {
  const { track, instruments, kitNames, waveforms, sampleName, section, start } = view;
  if (!track) return null;
  const synth = track.inst === 'synth' || track.inst === 'fm';
  const params: [InstrumentParam, string, number, number, number][] = [
    ['cut', tr("Фільтр"), 100, 20000, 10],
    ['duck', tr("Сайдчейн від бочки"), 0, 1, .01],
  ];
  if (synth) params.push(
    ['attack', tr("Атака"), .001, 1, .001],
    ['release', tr("Згасання"), .02, 3, .01],
    ['detune', tr("Розлад"), 0, 35, 1],
  );
  return <>
    <div className="row">
      {track.inst !== 'audio' && <select aria-label={tr("Вибір")} defaultValue={track.inst}
        ref={node => show(node, track.inst)}
        onChange={event => actions.setInstrument('inst', event.currentTarget.value)}>
        {Object.entries(instruments).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>}
      {track.inst === 'drum' && kitNames.map((name, i) =>
        <button key={name} className="ghost" onClick={() => actions.chooseKit(i)}>{name}</button>)}
      {synth && (['wave', 'second'] as const).map(key =>
        <select key={key} aria-label={tr("Вибір")} defaultValue={track[key]}
          ref={node => show(node, track[key])}
          onChange={event => actions.setInstrument(key, event.currentTarget.value)}>
          {waveforms.map(wave => <option key={wave}>{wave}</option>)}
        </select>)}
      {track.inst === 'sample' && <>{sampleName}<button onClick={actions.openLibrary}>{tr("Замінити")}</button></>}
      <button onClick={actions.renameTrack}>{tr("Назва")}</button>
    </div>
    <div className="grid">
      {params.map(([key, label, min, max, step]) =>
        <EditorSlider key={key} label={label} value={track[key] ?? min} min={min} max={max} step={step}
          onCommit={value => actions.instrumentParam(key, value)}/>)}
      <EditorSlider label={tr("Гучність · ") + section} value={track.auto[start] ?? 1} min={0} max={1.5} step={.01}
        onCommit={value => actions.sectionVolume(start, value)}/>
    </div>
  </>;
}

function EffectRack({ view: { rack, names, track } }: { view: EffectsView }) {
  const selector = useRef<HTMLSelectElement>(null);
  return <>
    <div className="grid">{rack.map(({ id, on, gains, v, smooth }, i) =>
      <div className="card v" key={i}>
        <div className="row">
          <button title={tr("Увімкнути / обійти")} className={on ? 'on' : ''} aria-pressed={on}
            onClick={() => actions.toggleEffect(i)}>{names[id]}</button>
          {i > 0 && <button className="tiny" onClick={() => actions.moveEffect(i, -1)}>↑</button>}
          {i < rack.length - 1 && <button className="tiny" onClick={() => actions.moveEffect(i, 1)}>↓</button>}
          <button className="tiny" onClick={() => actions.moveEffect(i, 0)}>×</button>
        </div>
        {id === 'eq8' ? <div className="eqBands">
          {[60,120,250,500,1000,2000,4000,8000].map((freq, j) =>
            <EditorSlider key={freq} band={freq} label={freq > 999 ? freq / 1000 + 'k' : String(freq)}
              value={gains?.[j] ?? 0} min={-12} max={12} step={.5}
              onCommit={value => actions.effectValue(i, value, j)}/>)}
        </div> : <EditorSlider label={id === 'eq' ? tr("дБ") : tr("Сила")} value={v}
          min={id === 'eq' ? -12 : id === 'limit' ? .5 : 0} max={id === 'eq' ? 12 : 1}
          step={.01} onCommit={value => actions.effectValue(i, value)}/>}
        {id === 'limit' && <div className="row">
          <small>{smooth ? tr("Плавний алгоритм") : tr("Попередній алгоритм")}</small>
          <button className="tiny compareLimiter" onClick={() => actions.compareLimiter(i)}>{tr("Порівняти A/B")}</button>
        </div>}
      </div>)}</div>
    <div className="row">
      {track && <button onClick={actions.showVst}>VST3</button>}
      <select id="addFx" ref={node => { selector.current = node; show(node, 'eq'); }} defaultValue="eq" aria-label={tr("Вибір")}>
        {Object.entries(names).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
      <button onClick={() => actions.addEffect(selector.current!.value)}>{tr("+ Ефект")}</button>
    </div>
  </>;
}

export function EffectsPanel() {
  const view = actions.effectsView();
  return <div className="v padded">
    <div className="row">
      <button className={view.track ? 'on' : ''} onClick={() => actions.fxChannel(false)}>{view.name}</button>
      <button className={view.track ? '' : 'on'} onClick={() => actions.fxChannel(true)}>{tr("Майстер")}</button>
      {[tr("Чистий"), tr("Касета"), tr("Космос")].map((name, i) =>
        <button key={name} className="ghost" onClick={() => actions.fxPreset(i)}>{name}</button>)}
    </div>
    <Instrument view={view}/>
    <EffectRack view={view}/>
  </div>;
}
