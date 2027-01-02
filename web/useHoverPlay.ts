import { useEffect, useRef, type PointerEvent } from 'react';
import { studio } from './studio';

// A mouse that rests on a card plays it, and the sound ends when the mouse leaves. A finger and the keyboard have the
// button of the card: `click` takes the sound over, so it goes on without the mouse. It answers true when the sound
// began only a moment ago: this click was still meant to start it.
export function useHoverPlay<Id>(play: (id: Id) => void) {
  const timer = useRef(0), since = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const own = () => {
    clearTimeout(timer.current);
    const began = since.current;
    since.current = 0;
    return began;
  };
  return {
    enter(e: PointerEvent, id: Id) {
      if (e.pointerType === 'mouse') timer.current = window.setTimeout(() => { since.current = performance.now(); play(id); }, 350);
    },
    leave() { if (own()) studio.actions.stopListening(); },
    click() { const began = own(); return began > 0 && performance.now() - began < 700; },
  };
}
