import { useEffect, useState } from 'react';
import { studio } from '../studio';
import { StudioIcon } from '../StudioIcon';
import type { ChatMessage, ProducerMessage } from '../producer';
import { ChatCard } from './ChatCards';

const { actions, tr } = studio;

function Seconds({ since, worked }: { since: number; worked: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!since) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [since]);
  const seconds = Math.round((worked + (since ? Math.max(0, now - since) : 0)) / 1000);
  // A reader would say every second.
  return <span aria-hidden="true">{seconds > 0 && ' · ' + seconds + tr(" с")}</span>;
}

function Status({ m }: { m: ProducerMessage }) {
  const words = { work: m.phase ? m.phase + '…' : tr("Думаю…"), wait: tr("Чекаю на ваше рішення"), stopped: tr("Зупинено"), failed: tr("Не вийшло"), done: '' };
  if (m.state === 'done' && !m.model && m.worked < 1000) return null;
  return <div className="pc-status"><span role="status">{words[m.state]}</span>{m.model && <span>{words[m.state] && ' · '}{m.model}</span>}
    <Seconds since={m.since} worked={m.worked} /></div>;
}

function Steps({ steps }: { steps: ProducerMessage['steps'] }) {
  const marks = { done: '✓', now: '▸', todo: '·', skipped: '–', left: '–' };
  const names = { done: tr("зроблено"), now: tr("зараз"), todo: tr("далі"), skipped: tr("пропущено"), left: tr("не зроблено") };
  return <div className="pc-steps"><b>{tr("Кроки")} {steps.filter(s => s.state === 'done' || s.state === 'skipped').length}/{steps.length}</b>
    <ol>{steps.map((s, i) => <li key={i} className={s.state} aria-current={s.state === 'now' ? 'step' : undefined}>
      <span aria-hidden="true">{marks[s.state]}</span> {s.label} <small>{names[s.state]}</small></li>)}</ol>
  </div>;
}

function Lines({ m }: { m: ProducerMessage }) {
  const done = m.lines.filter(l => l.state === 'done' || l.state === 'undone'), left = m.lines.filter(l => l.state === 'skipped');
  const list = (lines: typeof done) => <ul>{lines.map((l, i) => <li key={i} className={l.state}>{l.text}{l.state === 'undone' && <small> · {tr("скасовано")}</small>}</li>)}</ul>;
  return <>
    {done.length > 0 && <div className="pc-report done"><b>{tr("Зроблено")}</b>{list(done)}</div>}
    {left.length > 0 && <div className="pc-report"><b>{tr("Не зроблено")}</b>{list(left)}</div>}
    {m.lines.filter(l => l.state === 'info').map((l, i) => <small key={i} className="pc-info">{l.text}</small>)}
  </>;
}

function Producer({ m }: { m: ProducerMessage }) {
  return <article className="pc-producer" data-state={m.state} aria-label={tr("Продюсер")}>
    <Status m={m} />
    {m.sent.length > 0 && <details className="pc-sent"><summary>{tr("Що надіслано")}</summary>
      {m.sent.map((s, i) => <div key={i}><small>{s.service} · {s.model}</small><pre>{s.data}</pre>{s.more && <small>{s.more}</small>}</div>)}
    </details>}
    {m.text && <p className="pc-text">{m.text}</p>}
    {m.steps.length > 0 && <Steps steps={m.steps} />}
    {m.cards.map(card => <ChatCard key={card.id} card={card} message={m.id} />)}
    <Lines m={m} />
    {m.changes.map((c, i) => c.state === 'applied' && <button type="button" key={i} className="pc-undo" disabled={!c.newest} onClick={() => actions.chatUndo(m.id, i)}
      title={c.newest ? undefined : tr("Спершу скасуйте пізніші зміни")}><StudioIcon name="undo" size={14} />{tr("Скасувати:")} {c.title}</button>)}
    {m.error && <div className="pc-error" role="alert">{m.error}</div>}
    {m.question && <div className="pc-question"><b>{m.question.text}</b><div className="pc-chips">{m.question.choices.map((text, i) =>
      <button type="button" key={text} onClick={() => actions.chatChoose(m.id, i)}>{text}</button>)}</div></div>}
    {m.retry && <button type="button" className="pc-retry" onClick={() => actions.chatRetry(m.id)}>{tr("Спробувати ще раз")}</button>}
    {m.next.length > 0 && m.state !== 'work' && m.state !== 'wait' && <div className="pc-chips pc-next" role="group" aria-label={tr("Що далі")}>{m.next.map((text, i) =>
      <button type="button" key={i} onClick={() => actions.chatNext(m.id, i)}>{text}</button>)}</div>}
  </article>;
}

export function ChatMessages({ messages }: { messages: ChatMessage[] }) {
  return <>{messages.map(m => m.role === 'producer' ? <Producer key={m.id} m={m} /> :
    <article key={m.id} className="pc-user" aria-label={m.mine ? tr("Ви") : tr("Інший учасник")}>
      <p className="pc-text">{m.text}</p>
      {(m.place || !m.mine) && <small>{[m.mine ? '' : tr("Інший учасник"), m.place].filter(Boolean).join(' · ')}</small>}
    </article>)}</>;
}
