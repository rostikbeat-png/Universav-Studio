import { useRef } from 'react';
import { bridge } from '../bridge';
import { ProducerTalk } from './ProducerTalk';

const { actions, tr } = bridge;

export function ProducerForm() {
  const view = actions.producerForm();
  const { original, pending, local, fields, talk } = view;
  const consent = useRef<HTMLInputElement>(null);
  function edit(e: React.FormEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) {
    if (consent.current) consent.current.checked = false;
    actions.editBrief(e.currentTarget.name, e.currentTarget.value);
  }
  const submit = local ? (original ? tr("Підготувати план треку · 0 кр.") : tr("Підготувати план · 0 кр.")) :
    !view.available ? tr("Рушій недоступний") : view.disabled && !pending ? tr("Кредити вичерпано") : tr("Підготувати план · 1 кр.");
  return <form className="v" id="mixForm" onSubmit={e => {
    e.preventDefault();
    actions.requestPlan(new FormData(e.currentTarget));
  }}>
    <label htmlFor="mixPrompt">{original ? tr("Що ти хочеш почути?") : tr("Гучність, панорама або mute")}</label>
    <textarea id="mixPrompt" name="prompt" required={!original} rows={original ? 5 : 4} maxLength={400}
      disabled={pending} placeholder={view.placeholder} defaultValue={view.promptText} onInputCapture={edit} />
    {original && <details className="creationOptions" open={fields.some(f => !!f.value)}>
      <summary>{tr("Параметри треку (необов’язково)")}</summary>
      <div className="creationFields">{fields.map(f => {
        const id = 'create-' + f.id;
        const props = { id, name: f.id, defaultValue: f.value, disabled: pending, onInputCapture: edit };
        return <label key={id} htmlFor={id}>{f.label}
          {f.id === 'tempo' ? <input {...props} type="number" min={60} max={180} step={1} placeholder={tr("Авто")} /> :
            <select {...props}><option value="">{tr("Авто")}</option>
              {f.options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
            </select>}
        </label>;
      })}</div>
    </details>}
    <small>{view.hint}</small>
    {!original && local && <button type="button" className="ghost" disabled={pending} onClick={actions.arrangementRules}>
      {tr("Інструменти аранжування за правилами")}
    </button>}
    {talk && <ProducerTalk talk={talk} pending={pending} />}
    {!local && <>
      {original ? <small>{tr("Пишіть своїми словами: жанр, настрій, стиль виконавця. 60–180 BPM, 16/24/32/48/64 такти. Жанри студії:")} {view.genres}.</small> :
        <details><summary>{tr("Дані для моделі")}</summary><pre>{view.snapshot}</pre></details>}
      <label className="mixConsent"><input key={view.consent + (talk?.sent ?? '')} id="mixConsent" name="consent" ref={consent} type="checkbox" required disabled={pending} />{view.consent}</label>
    </>}
    <button id="mixSend" className="primary" disabled={view.disabled}>{submit}</button>
  </form>;
}
