// A ref for a text or number field that saves once, when the user leaves it or presses Enter.
// React's onChange runs after every key, the native change event does not.
export const committed = (save: (value: string) => void) => (input: HTMLInputElement | null) => {
  if (!input) return;
  const change = () => save(input.value);
  input.addEventListener('change', change);
  return () => input.removeEventListener('change', change);
};
