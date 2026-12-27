import { flushSync } from 'react-dom';
import type { ComponentType } from 'react';
import { createRoot, type Root } from 'react-dom/client';

// A custom element mounts itself wherever legacy innerHTML writes its tag,
// and unmounts itself when legacy code throws that HTML away.
export function defineIsland(tag: `studio-${string}`, Component: ComponentType) {
  customElements.define(tag, class extends HTMLElement {
    private root?: Root;
    private dialog: HTMLDialogElement | null = null;
    private onClose = () => {
      // A queued close event can arrive after the host has reopened.
      if (this.dialog && !this.dialog.open) this.remove();
    };
    connectedCallback() {
      this.dialog = this.closest('dialog');
      this.dialog?.addEventListener('close', this.onClose);
      this.root ??= createRoot(this);
      // Legacy callers read dialog controls immediately after opening.
      this.refresh();
    }
    refresh() {
      flushSync(() => this.root?.render(<Component />));
    }
    disconnectedCallback() {
      this.dialog?.removeEventListener('close', this.onClose);
      this.dialog = null;
      queueMicrotask(() => {
        if (this.isConnected) return;
        this.root?.unmount();
        this.root = undefined;
      });
    }
  });
}
