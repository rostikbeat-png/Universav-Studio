import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { DragEvent, KeyboardEvent } from 'react';
import { studio } from '../studio';
import { IconButton, StudioIcon } from '../StudioIcon';
import type { ChatView } from '../producer';
import { ChatMessages } from './ChatMessages';
import { ChatPrompt } from './ChatPrompt';
import { ProducerBeat } from './ProducerBeat';

const { actions, tr } = studio;
const clipType = 'application/x-studio-clip';

function Tip({ tips }: { tips: string[] }) {
  const [at, setAt] = useState(0);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => setAt(n => n + 1), 12000);
    return () => clearInterval(timer);
  }, []);
  // One tip stays readable when a reader comes to it, so it is not announced.
  return <button type="button" className="pc-tip" title={tr("Наступна порада")} onClick={() => setAt(at + 1)}>{tips[at % tips.length]}</button>;
}

function Head({ view }: { view: ChatView }) {
  const [asking, ask] = useState(false);
  return <>
    <div className="pc-head">
      <h3>{tr("Продюсер")}</h3>
      <IconButton id="chatClear" name="trash" label={tr("Очистити чат")} disabled={!view.messages.length} onClick={() => ask(!asking)} />
      <button type="button" className="square ghost pc-swap" title={tr("Змінити бік")} aria-label={tr("Змінити бік")} onClick={actions.swapSides}>⇄</button>
      <IconButton name="close" label={tr("Згорнути")} onClick={actions.toggleProducer} />
    </div>
    {asking && <div className="pc-ask" role="group" aria-label={tr("Очистити чат")}>
      <span>{tr("Стерти всі повідомлення цього проєкту? Музика не зміниться.")}</span>
      <button type="button" id="chatClearYes" onClick={() => { ask(false); actions.chatClear(); }}>{tr("Стерти")}</button>
      <button type="button" className="ghost" onClick={() => ask(false)}>{tr("Ні")}</button>
    </div>}
  </>;
}

function Welcome({ view }: { view: ChatView }) {
  return <div className="pc-welcome">
    <StudioIcon name="spark" size={22} />
    <b>{tr("Що робимо з музикою?")}</b>
    <p>{tr("Напишіть своїми словами. Я покажу варіанти, ви послухаєте й оберете. Без вашої згоди нічого не зміниться.")}</p>
    <div className="pc-chips">{view.examples.map(text =>
      <button type="button" key={text} onClick={() => actions.chatExample(text)}>{text}</button>)}</div>
  </div>;
}

function Queue({ view }: { view: ChatView }) {
  return view.queue.length > 0 && <div className="pc-queue" role="group" aria-label={tr("Далі в черзі")}>
    <b>{tr("Далі")}</b>
    {view.queue.map(({ key, text }) => <div key={key}><span>{text}</span>
      {view.state !== 'work' && <IconButton name="send" label={tr("Надіслати зараз") + ': ' + text} onClick={() => actions.chatRunQueued(key)} />}
      <IconButton name="close" label={tr("Прибрати з черги") + ': ' + text} onClick={() => actions.chatDequeue(key)} />
    </div>)}
  </div>;
}

export function ProducerChat() {
  const view = actions.chatView();
  const box = useRef<HTMLElement>(null), log = useRef<HTMLDivElement>(null), beat = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState(false);
  // The place in the messages survives a new element: the shell of the page is sometimes built again.
  useLayoutEffect(() => {
    const node = log.current!, saved = actions.chatScrolled();
    node.scrollTop = !saved || saved.end ? node.scrollHeight : saved.top;
  });
  // A long card begins at its first line.
  const show = (card: HTMLElement) => card.scrollIntoView({ block: card.offsetHeight > log.current!.clientHeight ? 'start' : 'nearest' });
  useEffect(() => {
    if (!view.focus) return;
    actions.chatFocused();
    const card = box.current?.querySelector<HTMLElement>(`[data-card="${view.focus}"]`), now = document.activeElement;
    // Somebody who writes the next wish keeps the prompt.
    if (card && (now === document.body || box.current!.contains(now)) && !(now instanceof HTMLTextAreaElement && now.value)) card.focus({ preventScroll: true });
    if (card) show(card);
  }, [view.focus]);
  const state = view.beat?.state ?? 'none', stage = ['none', 'ready', 'stopped'].includes(state) ? state : 'work';
  const scroll = () => {
    const node = log.current!;
    actions.chatScroll({ top: node.scrollTop, end: node.scrollHeight - node.scrollTop - node.clientHeight < 40, beat: stage });
  };
  // A beat comes into view when its work starts, stops or is finished, unless the user reads something far above it.
  // In a closed panel that waits until it is opened.
  useEffect(() => {
    const node = log.current!, card = beat.current, was = actions.chatScrolled()?.beat ?? 'none';
    if (was === stage || !node.clientHeight) return;
    if (card && (was === 'none' || card.getBoundingClientRect().top < node.getBoundingClientRect().bottom)) show(card);
    scroll();
  });
  const keys = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || view.state === 'idle' && !view.queue.length) return;
    e.preventDefault();
    e.stopPropagation();
    actions.chatStop();
  };
  const drag = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes(clipType)) return;
    e.preventDefault();
    e.stopPropagation();
    setOver(true);
  };
  const drop = (e: DragEvent) => {
    setOver(false);
    if (!e.dataTransfer.types.includes(clipType)) return;
    e.preventDefault();
    e.stopPropagation();
    let place: unknown = null;
    try { place = JSON.parse(e.dataTransfer.getData(clipType)); } catch { /* not a clip */ }
    if (actions.chatDrop(place)) box.current?.querySelector('textarea')?.focus();
  };
  return <section ref={box} id="producerChat" className={over ? 'pc over' : 'pc'} aria-label={tr("Чат із продюсером")} onKeyDown={keys}
    onDragOver={drag} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false); }} onDrop={drop}>
    <Head view={view} />
    <Tip tips={view.tips} />
    <div className="pc-log" id="chatLog" ref={log} onScroll={scroll} tabIndex={-1}>
      {view.earlier > 0 && <button type="button" className="ghost" onClick={actions.chatEarlier}>{tr("Показати раніші повідомлення:")} {view.earlier}</button>}
      {view.loading && <small className="pc-status" role="status">{tr("Завантажую історію чату…")}</small>}
      {view.trouble && <div className="pc-error" role="alert">{view.trouble} <button type="button" onClick={actions.chatReload}>{tr("Завантажити ще раз")}</button></div>}
      {!view.messages.length && !view.loading && <Welcome view={view} />}
      <ChatMessages messages={view.messages} />
      {view.beat && <div className="pc-card" ref={beat}><ProducerBeat beat={view.beat} /></div>}
    </div>
    <Queue view={view} />
    <ChatPrompt view={view} />
  </section>;
}
