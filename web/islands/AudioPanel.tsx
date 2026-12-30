import { studio } from '../studio';
import { nativeChange } from '../nativeChange';
import { EditorSlider } from '../EditorSlider';
import type { AudioView } from '../editor';

const { actions, tr } = studio;

function ClipControls({ view }: { view: AudioView }) {
  const { clip, index, clips, takes, fadeIn, fadeOut } = view;
  if (!clip) return tr("Виберіть аудіокліп на таймлайні або додайте звук із бібліотеки.");
  return <>
    <select aria-label={tr("Вибір")} defaultValue={index} ref={nativeChange(value => actions.selectClip(+value))}>
      {clips.map((name, i) => <option key={i} value={i}>{name}</option>)}
    </select>
    <div className="clipWave"/>
    <div className="row">
      <button className="primary" onClick={actions.layerMenu}>{tr("Аудіошари")}</button>
      <button onClick={actions.previewClip}>{tr("Прослухати")}</button>
      <button className={clip.rev ? 'on' : ''} aria-pressed={!!clip.rev}
        onClick={() => actions.clipEdit('rev', !clip.rev)}>{tr("Реверс")}</button>
      <button onClick={actions.syncClip}>{tr("До темпу й ладу")}</button>
      <button onClick={actions.removeClip}>{tr("Прибрати кліп")}</button>
    </div>
    <div className="grid">
      <EditorSlider label="Fade in · s" value={fadeIn} min={0} max={30} step={.001}
        onCommit={value => actions.clipEdit('fadeIn', value)}/>
      <EditorSlider label="Fade out · s" value={fadeOut} min={0} max={30} step={.001}
        onCommit={value => actions.clipEdit('fadeOut', value)}/>
    </div>
    <div className="grid">
      <EditorSlider label={tr("Висота · півтони")} value={clip.shift || 0} min={-12} max={12} step={1}
        onCommit={value => actions.clipEdit('shift', value)}/>
      <label>{tr("Старт у кроках")} <input type="number" min={0} step={.01} defaultValue={clip.s.toFixed(2)}
        ref={nativeChange(value => actions.clipEdit('s', +value))}/></label>
      <label>{tr("Довжина")} <input type="number" min={.1} step={.25} defaultValue={clip.d.toFixed(2)}
        ref={nativeChange(value => actions.clipEdit('d', +value))}/> {tr("кроків")}</label>
    </div>
    <div className="row">{Array.from({ length: takes }, (_, i) =>
      <button key={i} onClick={() => actions.selectTake(i)}>{tr("Дубль ") + (i + 1)}</button>)}</div>
    <div className="row">
      <button onClick={() => actions.vocalTool(false)}>{tr("Наспів → MIDI")}</button>
      <button onClick={() => actions.vocalTool(true)}>{tr("Корекція у лад")}</button>
      <small>{tr("Експериментально · один голос без акомпанементу, до 150 с. Результат на новій доріжці.")}</small>
    </div>
    <details><summary>{tr("Слайсер")}</summary><div className="v">
      <div className="row">
        <button onClick={() => actions.sliceAudio(0)}>{tr("За атаками")}</button>
        <button onClick={() => actions.sliceAudio(8)}>{tr("8 частин")}</button>
      </div>
      <div id="pads" className="row"/>
    </div></details>
  </>;
}

export function AudioPanel() {
  const view = actions.audioView();
  return <>
    <div className="padded row">
      <button onClick={actions.importFiles}>{tr("Імпорт аудіо")}</button>
      <button className="record" onClick={actions.recordTake}>
        {view.recording ? tr("Завершити запис") : tr("Записати дубль")}
      </button>
      <button onClick={actions.openLibrary}>{tr("Бібліотека")}</button>
      {!!view.latency && <small>{tr("Оцінка браузера ≈")} {view.latency.toFixed(1)} {tr("мс")}</small>}
    </div>
    <div id="clips" className="v padded"><ClipControls view={view}/></div>
  </>;
}
