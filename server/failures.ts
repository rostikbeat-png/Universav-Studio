// Failures that nobody expected (status 500) for the log of the server, `docker compose logs`. One line each.
// The text of an error can quote a project, a password or a key of an AI service, so it never gets here: only the
// kind of the error and the place in the code. SQLite is the exception, it names tables and columns, not values.
const perMinute = 20, frames = 6;
const code = (v: unknown) => typeof v === 'string' && /^[A-Z][A-Z0-9_]{1,40}$/.test(v) ? v : '';

// The names of a route without the ids, hashes and answers of a sign-in that an address can hold.
const route = (url: string) => url.split('?')[0].split('/').slice(0,8)
  .map(part => !part || /^[a-z][a-z-]{0,20}$/.test(part) ? part : ':id').join('/');
function places(error: Error) {
  const lines = typeof error.stack === 'string' ? error.stack.split('\n') : [];
  // The text of the error comes before the last unbroken group of places.
  let first = lines.length;
  while (first && /^ {4}at .+$/.test(lines[first-1])) first--;
  return lines.slice(first).map(line => /([\w.-]+\/[\w.-]+:\d+:\d+)\)?$/.exec(line)?.[1] ?? '')
    .filter(Boolean).slice(0,frames);
}
export function describeFailure(error: unknown) {
  if (!(error instanceof Error)) return 'not an error';
  const kind = /^[A-Za-z]{1,40}$/.test(error.name) ? error.name : 'Error', own = code((error as {code?: unknown}).code);
  const reason = code((error.cause as {code?: unknown} | undefined)?.code);
  const words = own === 'ERR_SQLITE_ERROR' ? error.message.replace(/[\x00-\x1f\x7f]+/g,' ').slice(0,200) : '';
  return [kind,own,reason,words && `"${words}"`].filter(Boolean).join(' ') + ' at ' + (places(error).join(' < ') || 'unknown place');
}
// A page that repeats a failing request must not fill the disk.
export function failureLog(write: (line: string) => void, clock: () => number) {
  let minute = -1, count = 0;
  return (method: string, url: string, error: unknown) => {
    const now = clock(), current = Math.floor(now/60000);
    if (current !== minute) {
      if (count > perMinute) write(`${new Date(now).toISOString()} 500 and ${count-perMinute} more before`);
      minute = current;
      count = 0;
    }
    if (++count <= perMinute) write(`${new Date(now).toISOString()} 500 ${method} ${route(url)} ${describeFailure(error)}`);
  };
}
