import { studio } from '../studio';
import { IconButton } from '../StudioIcon';

const { actions, tr } = studio;

export function PlaybackButtons() {
  const playLabel = tr("Грати / пауза · Пробіл");
  return <div className="buttons">
    <IconButton id="rewind" name="back" label={tr("На початок")} onClick={actions.rewind} />
    {/* transportUI owns the play/pause SVG and toggle states during playback. */}
    <button id="play" className="square play" type="button" title={playLabel}
      aria-label={playLabel} onClick={actions.togglePlay} />
    <IconButton id="transportStop" name="stop" label={tr("Стоп")} onClick={actions.stopTransport} />
    <IconButton id="recordTake" name="rec" label={tr("Записати дубль / завершити")} extra="record" onClick={actions.recordTake} />
    <IconButton id="loop" name="loop" label={tr("Цикл · L")} onClick={actions.toggleLoop} />
    <IconButton id="metro" name="metro" label={tr("Метроном · M")} onClick={actions.toggleMetronome} />
  </div>;
}
