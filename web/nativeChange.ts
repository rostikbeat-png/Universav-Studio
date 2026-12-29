type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

// Panels stay in the page after an edit, but a field keeps its own value. So set it again on every refresh.
// A field in use is left alone: a refresh must not erase a half typed value or move a fader under the finger.
export function show(field: Field | null, value: string | number) {
  if (field && field !== document.activeElement) field.value = String(value);
}

// Use the browser's change event for one undo entry after typing or dragging.
// `shown` is the saved value, for a field in a panel that stays in the page.
export function nativeChange(commit: (value: string) => void, shown?: string | number) {
  return (node: Field | null) => {
    if (!node) return;
    if (shown !== undefined) show(node, shown);
    const change = () => commit(node.value);
    node.addEventListener('change', change);
    return () => node.removeEventListener('change', change);
  };
}
