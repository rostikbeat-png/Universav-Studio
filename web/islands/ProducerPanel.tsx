import { bridge } from '../bridge';
import { IconButton, StudioIcon } from '../StudioIcon';
import { LocalProducer, LocalTask } from './LocalProducer';
import { ProducerParts } from './ProducerParts';
import { ProducerPlan } from './ProducerPlan';
import { ProducerSelector } from './ProducerSelector';
import { ProducerTools } from './ProducerTools';

const { actions, tr } = bridge;
const bodies = { parts: ProducerParts, tools: ProducerTools, plan: ProducerPlan, local: LocalProducer };

export function ProducerPanel() {
  const { remote, hosted, body, track, name, bar, bars, tone, bpm } = actions.producerPanel();
  const Body = bodies[body];
  return <>
    <div className="head">
      <div className="spark"><StudioIcon name="spark" size={21}/></div>
      <div className="grow"><h3>CoProducer</h3>
        <small>{remote ? tr("ШІ · план") : tr("Локально · за правилами")}</small></div>
      <IconButton name="folder" label={hosted ? tr("Акаунт і кредити") : tr("Проєкти")} onClick={() => actions.navigate('projects')}/>
      <IconButton name="close" label={tr("Згорнути")} onClick={actions.toggleProducer}/>
    </div>
    <div id="talk">
      <div className="cpTools">
        <button className="tiny swapSide" title={tr("Змінити бік")} onClick={actions.swapSides}>⇄</button>
        <button className="ghost" onClick={actions.openHistory}>{tr("Історія")}</button>
        <button className="ghost" onClick={actions.journal}>{tr("Нотатки")}</button>
        <button className="ghost" onClick={actions.shareProject}>{tr("Доступ")}</button>
      </div>
      <div className="contextLine">{tr("Доріжка")} {track} · {name}<br/>{tr("Такт ")}{bar} / {bars} · {tone} · {bpm} BPM</div>
      <ProducerSelector/>
      <Body/>
    </div>
    {body === 'local' && <LocalTask/>}
  </>;
}
