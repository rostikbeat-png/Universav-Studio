// Failures that nobody expected (status 500) and sign-ins with Google that did not work, for the log of the server,
// `docker compose logs`. One line each.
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
type Write = (line: string) => void;
// A page that repeats a failing request must not fill the disk. Every kind of line has a limit of its own.
function limited(write: Write, clock: () => number, title: string, more: (n: number) => string) {
  let minute = -1, count = 0;
  return (line: () => string) => {
    const now = clock(), current = Math.floor(now/60000), start = `${new Date(now).toISOString()} ${title} `;
    if (current !== minute) {
      if (count > perMinute) write(start+more(count-perMinute));
      minute = current;
      count = 0;
    }
    if (++count <= perMinute) write(start+line());
  };
}
export function failureLog(write: Write, clock: () => number) {
  const add = limited(write,clock,'500',n => `and ${n} more before`);
  return (method: string, url: string, error: unknown) => add(() => `${method} ${route(url)} ${describeFailure(error)}`);
}

// Why a sign-in failed, in fixed words: nothing that the browser or Google sent, except a code from a known list.
export type SignInReason = 'unknown or expired attempt' | 'no cookie of this attempt in the browser' | 'refused by Google' |
  'no usable code from Google' | 'too many sign-ins at once' | 'token request' | 'request for signing keys' | 'unusable answer of Google' |
  'form of the token' | 'unknown signing key' | 'signature of the token' | 'issuer of the token' | 'token is for another client' |
  'time of the token, check the clock of the server' | 'token of another attempt' | 'no usable profile in the token' |
  'email is not verified by Google';
const googleCodes = ['access_denied','admin_policy_enforced','consent_required','deleted_client','disabled_client','disallowed_useragent',
  'interaction_required','invalid_client','invalid_grant','invalid_request','invalid_scope','login_required','org_internal',
  'redirect_uri_mismatch','server_error','temporarily_unavailable','unauthorized_client','unsupported_grant_type','unsupported_response_type'];
export class SignInError extends Error {
  constructor(reason: SignInReason, status = 0, code: unknown = '') {
    super([reason,status && `status ${status}`].filter(Boolean).join(', ')+
      (googleCodes.includes(code as string) ? (status ? ', ' : ': ')+code : ''));
  }
}
export function signInLog(write: Write, clock: () => number) {
  const add = limited(write,clock,'Google sign-in failed:',n => `${n} more before`);
  return (error: unknown) => add(() => error instanceof SignInError ? error.message : describeFailure(error));
}
