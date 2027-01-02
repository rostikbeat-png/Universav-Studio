import type { CSSProperties, PointerEvent } from 'react';
import { studio, useStudioSelector } from '../studio';
import { IconButton } from '../StudioIcon';

const { actions, tr } = studio;

// The pads of an empty project: src/hand-pads.js keeps what was played. The map shows it, the line runs with the loop.
export function HandPads() {
  useStudioSelector(view => view);
  const view = actions.padsView();
  if (!view) return null;
  const names = { kick: tr("Бочка"), snare: tr("Малий"), hat: tr("Хет"), bass: tr("Бас"), chord: tr("Акорд"), melody: tr("Мелодія") };
  const steps = view.bars * 16;
  const down = (e: PointerEvent<HTMLButtonElement>, id: keyof typeof names) => {
    if (e.button) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    actions.pressPad(id, e.timeStamp / 1000);
  };
  return <div className="tp" role="group" aria-label={tr("Педи для перших нот")} onPointerEnter={actions.preparePads}>
    <div className="tp-keys">{view.pads.map(({ id, color, ready, on }, i) =>
      <button type="button" key={id} data-pad={id} disabled={!ready} className={on ? 'tp-key on' : 'tp-key'} style={{ '--c': color } as CSSProperties}
        onPointerDown={e => down(e, id)} onLostPointerCapture={e => actions.releasePad(id, e.timeStamp / 1000)}
        onClick={e => { if (!e.detail) { actions.pressPad(id); setTimeout(() => actions.releasePad(id), 150); } }}>
        <b>{names[id]}</b><small>{i + 1}</small></button>)}</div>
    <div className="tp-map" aria-hidden="true" style={{ '--bars': view.bars } as CSSProperties}>
      {view.pads.map(({ id, color, notes }) => <div key={id} className="tp-lane" style={{ '--c': color } as CSSProperties}>{notes.map(({ s, d }, i) =>
        <i key={i} style={{ left: 100 * s / steps + '%', width: 100 * d / steps + '%' }} />)}</div>)}
      {view.heard && <div className="tp-line"><i id="trialLine" /></div>}</div>
    <div className="tp-end">
      {view.count > 0 ? <><button type="button" id="padsKeep" className="primary" onClick={actions.keepPads}>{tr("Залишити")}</button>
        <IconButton id="padsClear" name="trash" label={tr("Стерти зігране")} onClick={actions.clearPads} /></>
        : <small>{tr("Натискайте педи або клавіші 1–6: чотири такти йдуть по колу, і зігране повторюється")}</small>}
      <IconButton id="padsHide" name="close" label={tr("Сховати педи")} onClick={actions.hidePads} />
    </div>
  </div>;
}
