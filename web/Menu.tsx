import { useId, useRef, type KeyboardEvent, type ToggleEvent } from 'react';
import { StudioIcon } from './StudioIcon';

type IconName = Parameters<typeof StudioIcon>[0]['name'];
export interface MenuItem { id: string; icon: IconName; text: string; run: () => void; danger?: boolean }

// A button with a menu. The browser closes the menu after Escape or a press outside of it.
export function Menu({ label, items }: { label: string; items: MenuItem[] }) {
  const id = useId(), button = useRef<HTMLButtonElement>(null), list = useRef<HTMLDivElement>(null);
  const choices = () => Array.from(list.current!.querySelectorAll('button'));

  function place(event: ToggleEvent<HTMLDivElement>) {
    if (event.newState !== 'open') return;
    const menu = list.current!, at = button.current!.getBoundingClientRect();
    const below = innerHeight - at.bottom > menu.offsetHeight + 8;
    menu.style.left = Math.max(8, Math.min(at.right - menu.offsetWidth, innerWidth - menu.offsetWidth - 8)) + 'px';
    menu.style.top = Math.max(8, below ? at.bottom + 4 : at.top - menu.offsetHeight - 4) + 'px';
    choices()[0].focus();
    // The menu does not follow its button.
    document.addEventListener('scroll', () => menu.isConnected && menu.hidePopover(), { capture: true, once: true });
  }
  function move(event: KeyboardEvent) {
    const all = choices(), at = all.indexOf(document.activeElement as HTMLButtonElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[event.key];
    if (event.key === 'Tab') list.current!.hidePopover();
    if (next === undefined) return;
    event.preventDefault();
    all.at(next % all.length)!.focus();
  }
  return <>
    <button type="button" ref={button} className="square ghost hm-more" popoverTarget={id} aria-haspopup="menu"
      aria-label={label} title={label}><StudioIcon name="ellipsis" /></button>
    <div id={id} ref={list} popover="auto" role="menu" aria-label={label} className="hm-menu" onToggle={place} onKeyDown={move}>
      {items.map(item => <button type="button" role="menuitem" tabIndex={-1} key={item.id} data-do={item.id}
        className={item.danger ? 'danger' : ''} onClick={() => {
          list.current!.hidePopover();
          item.run();
        }}><StudioIcon name={item.icon} size={16} /><span>{item.text}</span></button>)}
    </div>
  </>;
}
