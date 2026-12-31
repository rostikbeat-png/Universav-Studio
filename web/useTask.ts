import { useState } from 'react';

// One request of a dialog at a time, with its error in the place where the user pressed the button.
export function useTask() {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await task(); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  return { busy, error, run };
}
