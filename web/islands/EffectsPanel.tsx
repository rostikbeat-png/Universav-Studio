import { useRef } from 'react';
import { amountRange, effectNumber, effectNumbers } from '../../src/core/effects.ts';
import { studio } from '../studio';
import type { EffectsView, InstrumentParam } from '../editor';
import { EditorSlider } from '../EditorSlider';
import { show } from '../nativeChange';
import { IconButton } from '../StudioIcon';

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
    <div className="fxParams">
      {params.map(([key, label, min, max, step]) =>
        <EditorSlider key={key} label={label} value={track[key] ?? min} min={min} max={max} step={step}
          onCommit={value => actions.instrumentParam(key, value)}/>)}
      <EditorSlider label={tr("Гучність · ") + section} value={track.auto[start] ?? 1} min={0} max={1.5} step={.01}
        onCommit={value => actions.sectionVolume(start, value)}/>
    </div>
  </>;
}

// The other numbers of the newer effects. The names are here because tr() needs them at read time.
const numberNames: Record<string, () => string> = {
  release: () => tr("Відновлення, с"), freq: () => tr("Від частоти, Гц"), threshold: () => tr("Поріг, dBFS"),
  res: () => tr("Резонанс"), width: () => tr("Ширина стерео"), mono: () => tr("Моно нижче, Гц"), time: () => tr("Відстань, мс"),
};
const amountName = (id: string) => id === 'eq' ? tr("дБ") : id === 'filter' ? tr("Частота") : id === 'util' ? tr("Гучність") : tr("Сила ефекту");

function EffectNumbers({ effect, index }: { effect: EffectsView['rack'][number]; index: number }) {
  return <>
    {effect.id === 'filter' && <select aria-label={tr("Тип фільтра")} defaultValue={effectNumber(effect, 'type')}
      ref={node => show(node, effectNumber(effect, 'type'))}
      onChange={event => actions.effectNumber(index, 'type', +event.currentTarget.value)}>
      <option value={0}>{tr("Нижні частоти")}</option><option value={1}>{tr("Верхні частоти")}</option><option value={2}>{tr("Смуга")}</option>
    </select>}
    {Object.entries(effectNumbers[effect.id] ?? {}).filter(([name]) => numberNames[name]).map(([name, { min, max, step }]) =>
      <EditorSlider key={name} label={numberNames[name]()} value={effectNumber(effect, name)} min={min} max={max} step={step}
        onCommit={value => actions.effectNumber(index, name, value)}/>)}
  </>;
}

function EffectRack({ view: { rack, names, track, moving, sources, sourceOf, channel } }: { view: EffectsView }) {
  const selector = useRef<HTMLSelectElement>(null);
  return <>
    <div className="grid fxChain">{rack.map((effect, i) => { const { id, on, gains, v, smooth } = effect; return (
      <div className="card v" key={i}>
        <div className="fxHead">
          <button title={tr("Увімкнути / обійти")} className={on ? 'fxSwitch on' : 'fxSwitch'} aria-pressed={on}
            onClick={() => actions.toggleEffect(i)}><i/>{names[id]}</button>
          {i > 0 && <IconButton name="left" label={tr("Раніше в ланцюгу")} onClick={() => actions.moveEffect(i, -1)}/>}
          {i < rack.length - 1 && <IconButton name="right" label={tr("Далі в ланцюгу")} onClick={() => actions.moveEffect(i, 1)}/>}
          <IconButton name="close" label={tr("Прибрати ефект")} onClick={() => actions.moveEffect(i, 0)}/>
        </div>
        {id === 'eq8' ? <div className="eqBands">
          {[60,120,250,500,1000,2000,4000,8000].map((freq, j) =>
            <EditorSlider key={freq} band={freq} label={freq > 999 ? freq / 1000 + 'k' : String(freq)}
              value={gains?.[j] ?? 0} min={-12} max={12} step={.5}
              onCommit={value => actions.effectValue(i, value, j)}/>)}
        </div> : <EditorSlider label={amountName(id)} value={v}
          min={id === 'limit' ? .5 : amountRange(id)[0]} max={amountRange(id)[1]}
          step={.01} onCommit={value => actions.effectValue(i, value)}/>}
        {id === 'limit' && <div className="row">
          <small>{smooth ? tr("Плавний алгоритм") : tr("Попередній алгоритм")}</small>
          <button className="tiny compareLimiter" onClick={() => actions.compareLimiter(i)}>{tr("Порівняти A/B")}</button>
        </div>}
        {id === 'duck' && <label className="v">{tr("Слухає доріжку")}
          <select defaultValue={sourceOf[i]} ref={node => show(node, sourceOf[i])}
            onChange={event => actions.effectSource(i, +event.currentTarget.value)}>
            <option value={-1}>{tr("Вибери доріжку")}</option>
            {sources.map(({ name, index }) => <option key={index} value={index}>{index + 1} · {name}</option>)}
          </select>
          {sourceOf[i] < 0 && <small className="warn">{tr("Без доріжки ефект нічого не робить.")}</small>}
        </label>}
        {id === 'denoise' && <small>{tr("Стишує паузи. Шум під голосом залишається.")}</small>}
        <EffectNumbers effect={effect} index={i}/>
        <div className="row"><button className={moving[i] ? 'tiny on' : 'tiny'} onClick={() => actions.openAutomation(channel, `fx:${i}`)}>{tr("Крива")}</button>
          {moving[i] && <small>{tr("Силою керує крива.")}</small>}</div>
      </div>); })}
    {!rack.length && <p className="mutedText">{tr("Ефектів ще немає. Додай перший нижче.")}</p>}</div>
    <div className="row fxAdd">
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
