import { studio } from '../studio';
import { nativeChange } from '../nativeChange';

const { actions, tr } = studio;

export function LyricsPanel() {
  const { start, sections, words } = actions.lyricsView();
  return <div className="v padded">
    <select aria-label={tr("Вибір")} defaultValue={start} ref={nativeChange(value => actions.editorBar(+value), start)}>
      {sections.map(s => <option key={s.start} value={s.start}>{s.label}</option>)}
    </select>
    <textarea id="words" placeholder={tr("Текст секції…")} defaultValue={words}
      ref={nativeChange(value => studio.commit(tr("Текст"), project => { project.lyrics[start] = value; }, true), words)} />
    <button onClick={actions.hookIdea}>{tr("Додати ідею хука")}</button>
  </div>;
}
