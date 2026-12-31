import { studio } from '../studio';
import { show } from '../nativeChange';
import { IconButton } from '../StudioIcon';

const { actions, tr } = studio;

export function PlaybackButtons() {
  const playLabel = tr("Грати / пауза · Пробіл"), { cycle, range } = actions.cycleView();
  return <div className="buttons">
    <IconButton id="rewind" name="back" label={tr("На початок")} onClick={actions.rewind} />
    {/* transportUI owns the play/pause SVG and toggle states during playback. */}
    <button id="play" className="square play" type="button" title={playLabel}
      aria-label={playLabel} onClick={actions.togglePlay} />
    <IconButton id="transportStop" name="stop" label={tr("Стоп")} onClick={actions.stopTransport} />
    <IconButton id="recordTake" name="rec" label={tr("Записати дубль / завершити")} extra="record" onClick={actions.recordTake} />
    <span className="loopGroup">
      <IconButton id="loop" name="loop" label={tr("Цикл · L")} onClick={actions.toggleLoop} />
      <select className="loopScope" title={tr("Межі циклу")} aria-label={tr("Межі циклу")} defaultValue={cycle} ref={node => show(node, cycle)}
        onChange={event => {
          const value = event.currentTarget.value;
          event.currentTarget.value = cycle;
          if (value === 'choose') actions.cycleDialog(); else actions.setCycle(value);
        }}>
        <option value="project">{tr("Проєкт")}</option><option value="section">{tr("Секція")}</option>
        <option value="bar">{tr("Такт")}</option>
        {range && <option value="range">{tr("Такти ") + range}</option>}
        <option value="choose">{tr("Вибрати такти…")}</option>
      </select>
    </span>
  </div>;
}
