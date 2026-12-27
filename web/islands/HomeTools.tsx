import { bridge } from '../bridge';
import { IconButton, StudioIcon } from '../StudioIcon';

const { actions, tr } = bridge;

export function HomeTools() {
  return <div className="shelfTop">
    <h1>{tr("Мої проєкти")}</h1>
    <div className="shelfTools">
      {actions.hasEditor() && <button className="homeReturn" onClick={actions.returnToEditor}>
        <StudioIcon name="studio" size={16} /><span>{tr("Повернутися до редактора")}</span>
      </button>}
      <button className="ghost" onClick={actions.importFiles}>
        <StudioIcon name="upload" size={16} /><span>{tr("Імпорт")}</span>
      </button>
      <button className="ghost" onClick={actions.openStems}>
        <StudioIcon name="layers" size={16} /><span>{tr("Стеми")}</span>
      </button>
      <IconButton name="stop" label={tr("Зупинити прослуховування")} onClick={actions.stopPreview} />
      <IconButton name="trash" label={tr("Кошик")} onClick={actions.showBin} />
    </div>
  </div>;
}
