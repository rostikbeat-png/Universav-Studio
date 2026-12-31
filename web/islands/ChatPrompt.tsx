import { useEffect, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { studio } from '../studio';
import { IconButton, StudioIcon } from '../StudioIcon';
import type { ChatView } from '../producer';

const { actions, tr } = studio;

function Models({ engine }: { engine: ChatView['engine'] }) {
  return <select id="chatModel" value={engine.current} aria-label={tr("Хто відповідає")} title={tr("Хто відповідає")}
    onChange={e => actions.chatModel(e.currentTarget.value)}>
    <option value="">{tr("Правила студії (без мережі) · 0 кр.")}</option>
    {engine.groups.map(group => <optgroup label={group.label} key={group.label}>
      {group.items.map(item => <option key={item.id} value={item.id} disabled={!item.enabled}>
        {item.label + (item.enabled || item.locked ? '' : ' · ' + tr("недоступно"))}
      </option>)}
    </optgroup>)}
  </select>;
}

// What the chosen model is, what is left of the credits and which permissions were given.
function About({ view: { engine, permissions } }: { view: ChatView }) {
  const { quota, shared } = engine;
  return <details className="pc-about">
    <summary>{engine.notice || engine.unavailable ? tr("Зверніть увагу: модель") : tr("Модель і дозволи")}
      {quota && <span id="chatCredits"> · {tr("кредити")} {quota.remaining} / {quota.daily}</span>}</summary>
    {engine.notice && <p role="status">{engine.notice}</p>}
    {engine.unavailable && <p>{tr("Вибрана модель наразі недоступна. Оберіть інший рушій вручну.")}</p>}
    <p>{engine.about}</p>
    {engine.reason && <p>{engine.reason}</p>}
    {shared && <p>{tr("Спільний ліміт студії на сьогодні:")} {shared.remaining} / {shared.limit}</p>}
    {permissions > 0 && <button type="button" id="chatRevoke" onClick={actions.chatRevoke}>{tr("Відкликати дозволи на передачу:")} {permissions}</button>}
  </details>;
}

export function ChatPrompt({ view }: { view: ChatView }) {
  const input = useRef<HTMLTextAreaElement>(null), { talk, state, engine } = view;
  const grow = (node: HTMLTextAreaElement) => {
    node.style.height = '0';
    node.style.height = Math.min(160, node.scrollHeight + 2) + 'px';
  };
  // The text belongs to the person who types. It is set only when the chat itself changed it.
  useEffect(() => {
    input.current!.value = view.draft;
    grow(input.current!);
  }, [view.key, view.typed]);
  const keys = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    actions.chatSubmit();
  };
  return <form id="chatForm" className="pc-prompt" onSubmit={e => { e.preventDefault(); actions.chatSubmit(); }}>
    <label className="pc-place"><StudioIcon name="crosshair" size={14} />
      <select id="chatPlace" value={talk.place} aria-label={tr("Про що говоримо")}
        onChange={e => actions.chatPlace(e.currentTarget.value)}>
        {talk.places.map(p => <option key={p.id} value={p.id} disabled={p.locked}>{p.label}</option>)}
      </select></label>
    <textarea id="chatInput" ref={input} rows={2} maxLength={view.longest} aria-label={tr("Повідомлення продюсеру")}
      placeholder={tr("Напишіть, що змінити або створити…")} onKeyDown={keys}
      onInput={e => { actions.chatDraft(e.currentTarget.value); grow(e.currentTarget); }} />
    <div className="pc-row">
      <Models engine={engine} />
      <small id="chatCost">{view.cost ? tr("1 кр.") : '0 ' + tr("кр.")}</small>
      {(state !== 'idle' || view.queue.length > 0) && <IconButton id="chatStop" name="stop" label={tr("Зупинити")} onClick={actions.chatStop} />}
      <button id="chatSend" className="primary square" title={state === 'work' ? tr("Поставити в чергу") : tr("Надіслати")}
        aria-label={state === 'work' ? tr("Поставити в чергу") : tr("Надіслати")}><StudioIcon name="send" size={16} /></button>
    </div>
    <About view={view} />
  </form>;
}

// The foot of a narrow page: the wish goes to the chat and the chat opens above the page.
export function ProducerPrompt() {
  const view = actions.chatView(), input = useRef<HTMLInputElement>(null);
  const status = view.state === 'work' ? tr("Продюсер працює…") : view.state === 'wait' ? tr("Продюсер чекає на ваше рішення") : '';
  return <form className="pc-foot" onSubmit={e => {
    e.preventDefault();
    const text = input.current!.value;
    input.current!.value = '';
    actions.openChat(text);
  }}>
    <input ref={input} type="text" maxLength={view.longest} aria-label={tr("Повідомлення продюсеру")} placeholder={status || tr("Напишіть, що змінити або створити…")} />
    <button className="primary square" title={tr("Відкрити чат")} aria-label={tr("Надіслати або відкрити чат")}><StudioIcon name="spark" size={16} /></button>
  </form>;
}
