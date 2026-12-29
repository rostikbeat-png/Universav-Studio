import { useRef } from 'react';
import { bridge } from '../bridge';
import { IconButton, StudioIcon } from '../StudioIcon';

const { actions, tr } = bridge;

export function ProjectIdentity() {
  const { name, saveState } = actions.projectIdentity();
  return <div className="identity">
    <div className="grow">
      <button className="projectTitle" title={tr("Змінити назву")} onClick={actions.renameProject}>
        {name}<StudioIcon name="pen" size={13} />
      </button>
      <div className="saveStatus"><span className="dot" />
        {/* status() in io.js also writes this text, so React must not own it. */}
        <span id="save" ref={node => { if (node) node.textContent = tr(saveState); }} />
      </div>
    </div>
    {/* updateUndo also runs on edits that preserve the mounted editor. */}
    <div className="flex undo">
      <IconButton id="undo" name="undo" label={tr("Скасувати")} onClick={actions.undo} />
      <IconButton id="redo" name="redo" label={tr("Повторити")} onClick={actions.redo} />
    </div>
  </div>;
}

export function RenameProject() {
  const input = useRef<HTMLInputElement>(null);
  function accept() {
    const title = input.current?.value.trim();
    if (!title) return;
    actions.closeRename();
    bridge.commit(tr("Назва проєкту"), project => { project.name = title; });
  }
  return <>
    <input id="pname" ref={input} maxLength={140} defaultValue={actions.projectIdentity().name}
      aria-label={tr("Назва проєкту")} onKeyDown={e => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
          e.preventDefault();
          accept();
        }
      }} />
    <button className="primary" onClick={accept}>{tr("Зберегти")}</button>
  </>;
}
