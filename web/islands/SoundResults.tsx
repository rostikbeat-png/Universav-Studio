import type { CSSProperties } from 'react';
import { bridge } from '../bridge';
import { IconButton } from '../StudioIcon';

const { actions, tr } = bridge;

export function SoundResults() {
  const { page, pages, total, items } = actions.soundResults();
  return <>
    <div className="row">
      <span className="grow">{total + ' ' + tr("збігів")}</span>
      <IconButton name="left" label={tr("Назад")} disabled={!page} onClick={() => actions.soundPage(page - 1)} />
      {page + 1} / {pages}
      <IconButton name="right" label={tr("Далі")} disabled={page + 1 >= pages} onClick={() => actions.soundPage(page + 1)} />
    </div>
    <div className="grid">{items.map(e =>
      <div className="card v" key={e.id}>
        <div className="flex">
          <IconButton name="play" label={tr("Слухати")} onClick={() => actions.hearSound(e.id)} />
          <div className="grow"><b>{e.category}</b><br /><small>{e.note + ' · ' + e.tempo}</small></div>
          <IconButton name="heart" label={tr("Улюблені")} active={e.favorite} onClick={() => actions.favorite(e.id)} />
        </div>
        <div className="art sample" data-sound={e.id} style={{ '--c': e.color } as CSSProperties} />
        <div>{e.name}</div>
        <div className="row bottom">
          <button onClick={() => actions.place(e.id)}>{tr("+ Кліп")}</button>
          <button className="ghost" onClick={() => actions.assign(e.id)}>{tr("На клавіші")}</button>
          <button className="ghost" onClick={() => actions.info(e.id)}>{tr("Деталі")}</button>
        </div>
      </div>
    )}</div>
  </>;
}
