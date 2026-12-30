import { studio } from '../studio';

const { actions, tr } = studio;

export function LimiterCompare() {
  const view = actions.limiterView();
  if (view.status === 'error') return <p className="warn">{view.message}</p>;
  if (view.status === 'loading') return <p>{tr("Рендер обох варіантів…")}</p>;

  const names = { a: tr("A · Попередній"), b: tr("B · Плавний") };
  const labels = { peak: tr("Пік семплів, dBFS"), lufs: "LUFS-I", crest: tr("Крест, dB") };
  return <>
    <p className="mutedText">{tr("Попередній різко обрізає піки. Плавний завчасно зменшує гучність перед піком, тому майже не спотворює.")}</p>
    <table className="masterMetrics">
      <thead><tr><th></th><th>{names.a}</th><th>{names.b}</th></tr></thead>
      <tbody>{(['peak', 'lufs', 'crest'] as const).map(key =>
        <tr key={key}><th>{labels[key]}</th><td>{view.a[key]}</td><td>{view.b[key]}</td></tr>)}</tbody>
    </table>
    {view.same && <p>{tr("У цьому фрагменті піки не досягають лімітера: обидва варіанти однакові.")}</p>}
    <div className="flex">
      {(['a', 'b'] as const).map(key =>
        <button key={key} data-limiter={key} aria-pressed={view.playing === key} className={view.playing === key ? 'on' : ''}
          onClick={() => actions.listenLimiter(key)}>{names[key]}</button>)}
      <button onClick={actions.stopLimiter}>{tr("Стоп")}</button>
    </div>
    <small>{tr("Гучність вирівняно, перемикання не перериває звук. Такти ") +
      view.first + '–' + view.last + '. ' + tr("Обмежуються піки семплів. Це не true-peak лімітер.")}</small>
    <div className="flex">
      <button className={view.smooth ? '' : 'primary'} onClick={() => actions.chooseLimiter(false)}>{tr("Залишити попередній")}</button>
      <button className={view.smooth ? 'primary' : ''} onClick={() => actions.chooseLimiter(true)}>{tr("Використати плавний")}</button>
    </div>
  </>;
}
