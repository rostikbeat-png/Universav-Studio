// Some existing integrations dispatch non-bubbling change events.
export function onSelection(select: (value: string) => void) {
  return (node: HTMLSelectElement | null) => {
    if (!node) return;
    const change = () => select(node.value);
    node.addEventListener('change', change);
    return () => node.removeEventListener('change', change);
  };
}
