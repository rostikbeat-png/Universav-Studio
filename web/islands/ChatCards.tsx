import { useEffect, useRef } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent, ReactNode } from 'react';
import { studio } from '../studio';
import { IconButton, StudioIcon } from '../StudioIcon';
import type { ArrangementPlan, CardAnswer, ChatCard as Card, SongSteps } from '../producer';
import { MidiPreview } from './TimelineTracks';
import { ClipTools, Levels, SoundFinder } from './ProducerSounds';

const { actions, tr } = studio;
type Kind<K extends Card['kind']> = Extract<Card, { kind: K }>;

// The card goes away with the answer, so the keyboard returns to the prompt.
function answer(card: string, value: CardAnswer) {
  actions.chatAnswer(card, value);
  if (matchMedia('(pointer: fine)').matches) setTimeout(() => {
    if (document.activeElement === document.body) document.getElementById('chatInput')?.focus();
  });
}
const Box = ({ card, label, className = '', children }: { card: Card; label: string; className?: string; children: ReactNode }) =>
  <div className={'pc-card ' + className} data-card={card.id} data-kind={card.kind} role="group" aria-label={label} tabIndex={-1}>{children}</div>;
const Stale = () => <small className="pc-warn" role="status">{tr("Проєкт змінився після підготовки. Надішліть побажання ще раз.")}</small>;

function Consent({ card }: { card: Kind<'consent'> }) {
  const title = card.about === 'history' ? tr("Передати й попередні побажання?") : card.about === 'parts' ? tr("Дозвіл на передачу нот") : tr("Дозвіл на передачу даних");
  return <Box card={card} label={title} className="pc-consent">
    <b>{title} · {card.service}</b>
    <p id="chatConsent">{card.text}</p>
    <small>{tr("Відповідь запам’ятається для цього сервісу й цього проєкту. Відкликати її можна під полем вводу.")}</small>
    <div className="pc-actions">
      <button type="button" className="primary" id="consentYes" onClick={() => answer(card.id, 'yes')}>{tr("Дозволити")}</button>
      {card.rules && <button type="button" id="consentRules" onClick={() => answer(card.id, 'rules')}>{tr("Нехай напишуть правила · 0 кр.")}</button>}
      <button type="button" className="ghost" id="consentNo" onClick={() => answer(card.id, 'no')}>{tr("Не дозволяти")}</button>
    </div>
  </Box>;
}

function Edit({ card }: { card: Kind<'edit'> }) {
  return <Box card={card} label={card.title}>
    <b>{card.title}</b>
    <ul className="pc-changes" id="editChanges">{card.changes.map((c, i) => <li key={i}><b>{c.title}</b><span>{c.before} → {c.after}</span>{c.detail && <small>{c.detail}</small>}</li>)}
      {card.items.map(([name, value], i) => <li key={'i' + i}><b>{name}</b><span>{value}</span></li>)}</ul>
    {card.notDone.map((text, i) => <small key={i}>{text}</small>)}
    {card.warnings.map((text, i) => <small key={i}>{text}</small>)}
    {card.stale && <Stale />}
    {card.canListen && <div className="pc-actions">
      <button type="button" id="editBefore" disabled={card.stale} onClick={() => actions.chatListen(card.id, false)}>{tr("Слухати до")}</button>
      <button type="button" id="editAfter" disabled={card.stale} onClick={() => actions.chatListen(card.id, true)}>{tr("Слухати після")}</button>
      <IconButton name="stop" label={tr("Зупинити звук")} onClick={actions.stopListening} />
    </div>}
    <div className="pc-actions">
      <button type="button" className="primary" id="editApply" disabled={card.stale} onClick={() => answer(card.id, 'yes')}>{tr("Застосувати")}</button>
      <button type="button" className="ghost" id="editCancel" onClick={() => answer(card.id, 'no')}>{tr("Не змінювати")}</button>
    </div>
  </Box>;
}

function Parts({ card }: { card: Kind<'parts'> }) {
  const box = useRef<HTMLDivElement>(null), timer = useRef(0), hovered = useRef(false);
  useEffect(() => () => clearTimeout(timer.current), []);
  const enter = (e: PointerEvent, i: number) => {
    if (e.pointerType !== 'mouse' || card.stale) return;
    timer.current = window.setTimeout(() => { hovered.current = true; actions.chatListen(card.id, i); }, 350);
  };
  const leave = () => {
    clearTimeout(timer.current);
    if (hovered.current) actions.stopListening();
    hovered.current = false;
  };
  const listen = (i: number) => { clearTimeout(timer.current); hovered.current = false; actions.chatListen(card.id, i); };
  const keys = (e: KeyboardEvent, i: number) => {
    const move = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (e.key === 'Enter' && !card.stale) { e.preventDefault(); answer(card.id, i); }
    if (!move) return;
    e.preventDefault();
    const next = (i + move + card.items.length) % card.items.length;
    box.current!.querySelectorAll<HTMLElement>('.pc-hear')[next].focus();
    if (!card.stale) listen(next);
  };
  return <Box card={card} label={tr("Варіанти партії") + ': ' + card.title}>
    <b>{card.title}</b>
    <small>{card.target} · {card.rules ? tr("правила студії, вони не читають побажання") : card.model}</small>
    {card.replaced > 0 && <small className="pc-warn">{tr("Вибраний варіант замінить наявні ноти доріжки в цих тактах:")} {card.replaced}</small>}
    {card.stale && <Stale />}
    <div ref={box} className="pc-options" style={{ '--c': card.color } as CSSProperties}>{card.items.map(({ name, notes, low, high }, i) =>
      <div className="pc-option" key={i} role="group" aria-label={name} onPointerEnter={e => enter(e, i)} onPointerLeave={leave}>
        <button type="button" className="pc-hear" disabled={card.stale} title={tr("Слухати. Стрілки вибирають, Enter додає")}
          aria-label={tr("Слухати") + ': ' + name} onKeyDown={e => keys(e, i)} onClick={() => listen(i)}>
          <span><b><StudioIcon name="play" size={12}/>{name}</b><small>{tr("Нот:")} {notes.length} · {low}–{high}</small></span>
          <span className="pc-notes" aria-hidden="true"><MidiPreview notes={notes} start={0} end={card.phrase * 16} drum={card.drum} /></span>
        </button>
        <button type="button" className="pc-add" disabled={card.stale} aria-label={tr("Додати") + ': ' + name} onClick={() => answer(card.id, i)}>{tr("Додати")}</button>
      </div>)}</div>
    <div className="pc-actions">
      <button type="button" id="partBefore" className="ghost" disabled={card.stale} onClick={() => actions.chatListen(card.id, null)}>{tr("Слухати без партії")}</button>
      <IconButton name="stop" label={tr("Зупинити звук")} onClick={actions.stopListening} />
      <button type="button" id="partMore" onClick={() => answer(card.id, 'more')}>{tr("Ще варіанти")} · {card.cost} {tr("кр.")}</button>
      <button type="button" id="partSkip" className="ghost" onClick={() => answer(card.id, 'skip')}>{tr("Пропустити")}</button>
    </div>
  </Box>;
}

export function Arrangement({ plan }: { plan: ArrangementPlan }) {
  return <>
    <b>{plan.style}</b>
    <small>{plan.tempo + ' BPM · ' + plan.key + ' · ' + plan.bars + ' ' + tr("тактів") + ' · ' + plan.duration}</small>
    <ol className="pc-sections">{plan.sections.map(s => <li key={s.start} style={{ '--units': s.bars, '--level': s.level + '%' } as CSSProperties}>
      <span aria-hidden="true" /><b>{s.label}</b><small>{s.start + 1}–{s.start + s.bars} · {s.energy} · {s.focus}</small></li>)}</ol>
  </>;
}

function Plan({ card }: { card: Kind<'plan'> }) {
  const article = useRef<HTMLInputElement>(null), { notes } = card;
  return <Box card={card} label={tr("План нового біта")}>
    <Arrangement plan={card.arrangement} />
    <small>{tr("Шість окремих партій, кожну ноту можна правити. Біт стане новим проєктом, цей не зміниться.")}</small>
    {card.stale && <Stale />}
    <div className="pc-actions">
      <button type="button" id="planListen" onClick={() => actions.chatListen(card.id, true)}>{tr("Слухати за правилами")}</button>
      <IconButton name="stop" label={tr("Зупинити звук")} onClick={actions.stopListening} />
    </div>
    {notes && <div className="pc-notesBy">
      <label>{tr("Артист, продюсер або жанр для довідки з Вікіпедії")}
        <input id="beatArticle" ref={article} defaultValue={notes.article} maxLength={80} autoComplete="off" disabled={notes.disabled} /></label>
      <small>{tr("Англійська назва. Порожнє поле означає без пошуку.")} {notes.note}</small>
      <button type="button" id="planModel" className="primary" disabled={notes.disabled || card.stale}
        onClick={() => answer(card.id, { notes: true, article: article.current!.value })}>{tr("Модель напише ноти · ") + notes.credits + tr(" кр.")}</button>
    </div>}
    <div className="pc-actions">
      <button type="button" id="planRules" className={notes ? '' : 'primary'} disabled={card.stale} onClick={() => answer(card.id, 'yes')}>
        {tr("Створити за правилами · 0 кр.")}</button>
      <button type="button" id="planCancel" className="ghost" onClick={() => answer(card.id, 'no')}>{tr("Не створювати")}</button>
    </div>
  </Box>;
}

function Guide({ card, song }: { card: Card; song: SongSteps }) {
  const marks = { done: '✓ ', skipped: '– ', current: '▸ ', todo: '' };
  return <Box card={card} label={tr("Пісня крок за кроком")}>
    <b>{tr("Пісня крок за кроком")} · {song.done} / {song.total}</b>
    <ol className="pc-song">{song.rows.map(row => <li key={row.from}><small>{row.from}–{row.to}</small><div><b>{row.label}</b>
      <div role="list">{row.parts.map(part => <span key={part.label} role="listitem" className={part.state} aria-label={part.label + ': ' + part.note}
        aria-current={part.state === 'current' ? 'step' : undefined}>{marks[part.state] + part.label}</span>)}</div></div></li>)}</ol>
    <div className="pc-actions">
      {song.next && <button type="button" className="primary" id="songNext" onClick={() => actions.chatGuide('next')}>{tr("Далі:")} {song.next}</button>}
      {song.next && <button type="button" id="songSkip" onClick={() => actions.chatGuide('skip')}>{tr("Пропустити крок")}</button>}
      <button type="button" className="ghost" id="songStop" onClick={() => actions.chatGuide('stop')}>{tr("Завершити")}</button>
    </div>
  </Box>;
}

function Report({ card }: { card: Kind<'report'> }) {
  return <Box card={card} label={tr("Аналіз")}>
    <b>{card.report.name}</b>
    <dl className="levels">{card.report.items.map(([name, value], i) => <div key={i}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
    {card.report.warnings.map((text, i) => <small key={i}>{text}</small>)}
  </Box>;
}

const tools = { sounds: SoundFinder, clip: ClipTools, levels: Levels };

export function ChatCard({ card, message }: { card: Card; message: string }) {
  switch (card.kind) {
    // A decision that was made is told by the list below the card.
    case 'consent': return card.open && <Consent card={card} />;
    case 'edit': return card.open && <Edit card={card} />;
    case 'parts': return card.open && <Parts card={card} />;
    case 'plan': return card.open && <Plan card={card} />;
    case 'guide': return card.song && <Guide card={card} song={card.song} />;
    case 'report': return <Report card={card} />;
    case 'created': return <div className="pc-actions"><button type="button" id="openCreated" onClick={() => actions.chatOpenCreated(message)}>{tr("Відкрити")}: {card.name}</button></div>;
    default: {
      const Tool = tools[card.kind];
      return card.live && <Box card={card} label={tr("Інструмент продюсера")} className="producerSounds"><Tool /></Box>;
    }
  }
}
