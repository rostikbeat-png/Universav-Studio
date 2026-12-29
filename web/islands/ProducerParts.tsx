import type { CSSProperties, FormEvent } from 'react';
import { bridge } from '../bridge';
import type { PartsView } from '../producer';
import { IconButton } from '../StudioIcon';
import { OutcomeReport } from './OutcomeReport';
import { PartEngine } from './ProducerSelector';
import { ProducerTalk } from './ProducerTalk';
import { MidiPreview } from './TimelineTracks';

const { actions, tr } = bridge;

function Options({ options, pending }: { options: NonNullable<PartsView['options']>; pending: boolean }) {
  return <div className="bubble v" id="partOptions" role="group" tabIndex={-1} aria-label={tr("Варіанти партії")}
    style={{ '--c': options.color } as CSSProperties}>
    <b>{options.title}</b>
    {options.replaced > 0 && <small className="warn">{tr("Вибраний варіант замінить наявні ноти доріжки в цих тактах:")} {options.replaced}</small>}
    <small>{options.rules ? tr("Створено правилами студії, без ШІ.") : tr("Створила модель") + ' ' + options.model + '.'}
      {' ' + tr("Проєкт не зміниться, доки ви не оберете варіант.")}</small>
    <div className="row">
      <button type="button" id="partBefore" disabled={pending} onClick={() => actions.listenPart(null)}>{tr("Слухати без партії")}</button>
      <IconButton name="stop" label={tr("Зупинити")} disabled={pending} onClick={actions.stopPlan} />
    </div>
    {options.items.map(({ name, notes, low, high }, i) => <div className="partOption v" key={i} role="group" aria-label={name}>
      <div className="flex spread"><b>{name}</b><small>{tr("Нот:")} {notes.length} · {tr("фраза, тактів:")} {options.phrase}</small></div>
      <div className="partNotes" role="img" aria-label={tr("Ноти варіанта") + ': ' + low + ' – ' + high}>
        <MidiPreview notes={notes} start={0} end={options.phrase * 16} drum={options.drum} />
      </div>
      <div className="row">
        <button type="button" disabled={pending} aria-label={tr("Слухати") + ': ' + name} onClick={() => actions.listenPart(i)}>{tr("Слухати")}</button>
        <button type="button" disabled={pending} aria-label={tr("Зупинити") + ': ' + name} onClick={actions.stopPlan}>{tr("Зупинити")}</button>
        <button type="button" className="primary" disabled={pending} aria-label={tr("Обрати") + ': ' + name}
          onClick={() => actions.choosePart(i)}>{tr("Обрати")}</button>
      </div>
    </div>)}
    <button type="button" id="partReject" disabled={pending} onClick={actions.rejectParts}>{tr("Відхилити всі")}</button>
  </div>;
}

const marks = { done: '✓ ', skipped: '– ', current: '▸ ', todo: '' };

function Song({ song, pending }: { song: PartsView['song']; pending: boolean }) {
  if (!song) return <div className="v partSong">
    <button type="button" id="songStart" disabled={pending} onClick={() => actions.songStep('start')}>{tr("Побудувати пісню крок за кроком")}</button>
    <small>{tr("Проведе секціями пісні: барабани, бас, акорди, мелодія, атмосфера, перкусія. Кожен запит надсилаєте ви, кожен вибір скасовується окремо.")}</small>
  </div>;
  return <div className="bubble v partSong" id="songSteps" role="group" aria-label={tr("Пісня крок за кроком")}>
    <b>{tr("Пісня крок за кроком")} · {song.done} / {song.total}</b>
    <ol className="sectionPlan">{song.rows.map(row => <li key={row.from}>
      <span className="sectionBars">{row.from}–{row.to}</span>
      <div><b>{row.label}</b><div className="creationRoles" role="list">{row.parts.map(part =>
        <span key={part.label} role="listitem" className={part.state} title={part.note}
          aria-label={part.label + ': ' + part.note} aria-current={part.state === 'current' ? 'step' : undefined}>
          {marks[part.state] + part.label}
        </span>)}</div></div>
    </li>)}</ol>
    <div className="row">
      <button type="button" id="songSkip" disabled={pending || song.done === song.total} onClick={() => actions.songStep('skip')}>{tr("Пропустити крок")}</button>
      <button type="button" id="songStop" disabled={pending} onClick={() => actions.songStep('stop')}>{tr("Зупинити побудову")}</button>
    </div>
  </div>;
}

function RequestForm({ view }: { view: PartsView }) {
  const { request, pending, remote, talk } = view;
  const field = (name: Parameters<typeof actions.editPart>[0]) => ({
    id: 'part-' + name, name, disabled: pending,
    onChange: (e: FormEvent<HTMLInputElement | HTMLSelectElement>) => actions.editPart(name, e.currentTarget.value),
  });
  const choices = (list: [string, string][]) => list.map(([value, name]) => <option key={value} value={value}>{name}</option>);
  return <form className="v" id="partForm" onSubmit={e => { e.preventDefault(); actions.requestParts(new FormData(e.currentTarget)); }}>
    <div className="row partPlaces" role="group" aria-label={tr("Де в пісні")}>{view.places.map(z =>
      <button key={z.label + z.from + '-' + z.to} type="button" className={z.active ? 'tiny on' : 'tiny'} aria-pressed={z.active}
        disabled={pending} onClick={() => actions.partPlace(z.from, z.to)}>{z.label} {z.from}–{z.to}</button>)}
    </div>
    <div className="creationFields">
      <label htmlFor="part-role">{tr("Партія")}<select {...field('role')} value={request.role}>{choices(view.roles)}</select></label>
      <label htmlFor="part-track">{tr("Доріжка")}<select {...field('track')} value={String(request.track)}>{choices(view.tracks)}</select></label>
      <label htmlFor="part-from">{tr("Від такту")}<input {...field('from')} value={view.from} type="number" min={1} max={view.last} step={1} required /></label>
      <label htmlFor="part-to">{tr("До такту (включно)")}<input {...field('to')} value={view.to} type="number" min={1} max={view.last} step={1} required /></label>
    </div>
    {view.replaced > 0 && <small id="partReplaced">{tr("Вибраний варіант замінить наявні ноти доріжки в цих тактах:")} {view.replaced}</small>}
    <label htmlFor="partPrompt">{tr("Побажання своїми словами (необов’язково)")}</label>
    <textarea key={view.formKey} id="partPrompt" name="prompt" rows={3} maxLength={400} disabled={pending} defaultValue={view.prompt}
      placeholder={tr("Наприклад: рідкі удари, пауза в кінці фрази")} onInputCapture={e => actions.editPart('prompt', e.currentTarget.value)} />
    <PartEngine />
    {talk && <ProducerTalk talk={talk} pending={pending} />}
    {remote ? <>
      <div className="row"><b>{tr("Кредити ·")} {remote.remaining} / {remote.daily}</b>
        <IconButton name="activity" label={tr("Оновити")} disabled={pending} onClick={actions.refreshProjects} />
      </div>
      <label className="mixConsent"><input key={view.consentKey + (talk?.sent ?? '')} id="partConsent" name="consent" type="checkbox" required disabled={pending} /> {remote.consent}</label>
    </> : <small>{tr("Правила беруть темп, тональність і бочку проєкту, але не читають побажання.")}</small>}
    <button className="primary" id="partSend" disabled={view.disabled}>{view.submit}</button>
  </form>;
}

export function ProducerParts() {
  const view = actions.partsView();
  const { pending, options, song, next } = view;
  return <section className="mixDesk v studioDesk" aria-label={tr("Написати партію")}>
    <div id="partStatus" tabIndex={-1} className={view.error ? 'producerError' : ''} role={view.error ? 'alert' : 'status'}>{view.status}</div>
    {view.outcome && <OutcomeReport outcome={view.outcome} />}
    {options && <Options options={options} pending={pending} />}
    {next && <button type="button" className="primary" id="partNext" onClick={actions.nextPart}>{tr("Далі:")} {next}</button>}
    {song && <Song song={song} pending={pending} />}
    <RequestForm view={view} />
    {!song && <Song song={song} pending={pending} />}
  </section>;
}
