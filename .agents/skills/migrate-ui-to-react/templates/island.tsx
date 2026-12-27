import type { ComponentType } from 'react';
import { createRoot, type Root } from 'react-dom/client';

// A custom element mounts itself wherever legacy innerHTML writes its tag,
// and unmounts itself when legacy code throws that HTML away.
export function defineIsland(tag: `studio-${string}`, Component: ComponentType) {
  customElements.define(tag, class extends HTMLElement {
    private root?: Root;
    connectedCallback() {
      this.root ??= createRoot(this);
      this.root.render(<Component />);
    }
    disconnectedCallback() {
      queueMicrotask(() => {
        if (this.isConnected) return;
        this.root?.unmount();
        this.root = undefined;
      });
    }
  });
}
