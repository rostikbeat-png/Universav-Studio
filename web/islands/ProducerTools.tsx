import { useRef } from 'react';
import { studio } from '../studio';
import type { ToolsView } from '../producer';
import { IconButton } from '../StudioIcon';
import { ChangeList, NotDone, OutcomeReport } from './OutcomeReport';
import { CommandEngine, onSelection } from './ProducerSelector';
import { ProducerSounds, soundTools } from './ProducerSounds';
import { ProducerTalk } from './ProducerTalk';

const { actions, tr } = studio;

function Metrics({ items }: { items: [string, string][] }) {
  return <ul>{items.map(([label, value], i) => <li key={i}><b>{label}</b><br />{value}</li>)}</ul>;
}

function ToolPreview({ plan }: { plan: NonNullable<ToolsView['plan']> }) {
  if (plan.kind === 'changes') return <><ChangeList changes={plan.changes} /><NotDone title={tr("Не буде зроблено")} items={plan.notDone} /></>;
  return <>
    <Metrics items={plan.items} />
    <small>{plan.kind === 'pitch' ? tr("Нова MIDI-доріжка; вихідний кліп залишиться без змін.") :
      tr("Дві нові доріжки; вихідний кліп не зміниться. Не є поділом на вокал/інструменти.")}</small>
    {plan.warnings.map((w, i) => <small key={i}>{w}</small>)}
    {plan.kind === 'pitch' && <details>
      <summary>{tr("Виявлені ноти й позиції")}</summary><pre>{plan.notes}</pre>
    </details>}
  </>;
}

function ToolForm({ view }: { view: ToolsView }) {
  const consent = useRef<HTMLInputElement>(null);
  const { fields, remote, pending, talk } = view;
  return <form className="v" id="studioForm" onSubmit={e => { e.preventDefault(); actions.requestTool(new FormData(e.currentTarget)); }}>
    {fields.length > 0 && <div className="creationFields">{fields.map(f => {
      const id = 'studio-' + f.id;
      const props = { id, name: f.id, defaultValue: f.value, disabled: pending,
        onInputCapture: (e: React.FormEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
          if (consent.current) consent.current.checked = false;
          actions.editTool(f.id, e.currentTarget.value);
        } };
      return <label key={id} htmlFor={id} style={f.type === 'textarea' ? { gridColumn: '1/-1' } : undefined}>
        {f.label}
        {f.options ? <select {...props}>
          {f.options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select> : f.type === 'textarea' ?
          <textarea {...props} rows={4} maxLength={400} placeholder={tr("темп 128; 3 gain 75")} /> :
          f.type === 'number' ? <input {...props} type="number" min={f.min} max={f.max} step={f.step} required /> :
          <input {...props} type="text" maxLength={120} />}
      </label>;
    })}</div>}
    <small>{view.hint || tr("План показує точні зміни; замкнені доріжки, невідповідні об’єкти й застарілі плани відхиляються.")}</small>
    {view.choice === 'command' && !remote && <details>
      <summary>{tr("Точні команди (приклади)")}</summary>
      <pre>{"tempo 128\nkey D minor\nswing 15\nadd track synth Warm keys\nclip 3 copy 5 to 9\n3 quantize 1 bars 5-8\n3 transpose -12\n3 velocity 80\n3 variation humanize\n3 gain 75; 2 pan -20; master gain 85\n3 fx verb 30\n3 automation 5 85"}</pre>
      <b>{tr("Секції, партії та звук")}</b>
      <pre>{tr("секція 2 перенеси на 4\nсекція 2 копіюй на 5 гуманізація\nсекція 3 видали\nсекція 1 довжина 8\nсекція 2 тип приспів\nсекція 2 назва Перший приспів\nдодай секцію бридж 8 на 3\n1 вимкни такти 5-8\n1 поверни такти 5-8\n3 інструмент піаніно\n1 набір 2\n7 поява 1.5 такт 5\n7 згасання 2 такт 5\nназви проєкт Нічна дорога\n3 назва Теплі клавіші")}</pre>
      <small>{tr("Типи секцій: вступ, куплет, приспів, дроп, бридж, фінал. Інструменти: синтезатор, fm, піаніно, орган, дзвони, арфа, флейта, труба, струнні, скрипка, віолончель, контрабас. Набори барабанів: 0–5.")}</small>
      <small>{tr("Номери доріжок і тактів починаються з 1. Команди розділяються ; або новим рядком.")}</small>
    </details>}
    {talk && <ProducerTalk talk={talk} pending={pending} />}
    {remote && <>
      <div className="row"><b>{tr("Кредити ·")} {remote.remaining} / {remote.daily}</b>
        <IconButton name="activity" label={tr("Оновити")} disabled={pending} onClick={actions.refreshProjects} />
      </div>
      <label className="mixConsent"><input key={remote.consent + (talk?.sent ?? '')} id="studio-consent" name="consent" ref={consent} required disabled={pending} type="checkbox" />{remote.consent}</label>
    </>}
    <button className="primary" id="studio-send" disabled={view.disabled}>{view.label}</button>
  </form>;
}

export function ProducerTools() {
  const view = actions.toolsView();
  const { choice, pending, plan, report, outcome } = view;
  return <section className="mixDesk v studioDesk">
    <div className="creationIntro">
      <small className="creationEyebrow">{tr("КЕРУВАННЯ СТУДІЄЮ")}</small>
      <h2>{tr("Інструменти CoProducer")}</h2>
      <p>{tr("Зміни MIDI, звуку, ефектів і проєкту. Перевір план, потім застосуй.")}</p>
    </div>
    <label htmlFor="studio-op">{tr("Що зробити?")}</label>
    <select id="studio-op" disabled={pending} defaultValue={choice} ref={onSelection(actions.chooseTool)}>
      {view.groups.map(([group, items]) => <optgroup key={group} label={group}>
        {items.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </optgroup>)}
    </select>
    {choice === 'command' && <CommandEngine />}
    <div id="studio-status" role="status">{view.status}</div>
    {plan && <div className="bubble v" id="studioPlan">
      <b>{tr("План · без змін до підтвердження")}</b>
      <ToolPreview plan={plan} />
      <button type="button" className="primary" id="studio-approve" disabled={pending}
        onClick={actions.applyTool}>{tr("Застосувати · один крок Undo")}</button>
      <button type="button" id="studio-reject" disabled={pending} onClick={actions.rejectTool}>{tr("Відхилити")}</button>
    </div>}
    {outcome && <OutcomeReport outcome={outcome} />}
    {report && <div className="bubble v" id="studioReport">
      <b>{tr("Результати аналізу")} · {report.name}</b>
      <Metrics items={report.items} />
      {report.warnings.map((w, i) => <small key={i}>{w}</small>)}
    </div>}
    {Object.hasOwn(soundTools, choice) ? <ProducerSounds tool={choice} /> : <ToolForm view={view} />}
    <small>{tr("Створення оригінальних частин, зареєстровані команди та локальні інструменти. Розділення готового аудіоміксу на вокал/інструменти не підтримано.")}</small>
  </section>;
}
