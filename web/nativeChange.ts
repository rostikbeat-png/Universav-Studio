// Use the browser's change event for one undo entry after typing or dragging.
export function nativeChange(commit: (value: string) => void) {
  return (node: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null) => {
    if (!node) return;
    const change = () => commit(node.value);
    node.addEventListener('change', change);
    return () => node.removeEventListener('change', change);
  };
}
