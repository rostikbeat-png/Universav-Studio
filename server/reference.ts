// What Wikipedia says about the sound of an artist or a genre, for a model that writes a beat. Models of the free plans
// have no internet of their own. Only the name leaves the server, no account and no project data.
// https://www.mediawiki.org/wiki/API:Etiquette: one request after another, an own User-Agent, answers are kept.
// https://www.mediawiki.org/wiki/Wikimedia_APIs/Rate_limits: 10 requests a minute for a client without a contact address.
// The studio gives no address, so it stays under that number for all accounts together.
import { check } from './projects.ts';
import { safeBrief } from './brief.ts';
import { beatFacts } from '../src/core/beat.ts';

export type Reference = { title: string; text: string };
const wiki = 'https://en.wikipedia.org/w/api.php', maxBytes = 2_000_000, keep = 86400000, aMinute = 8;
const headers = { 'User-Agent': 'music-studio-reference/1.0 (style lookup on request of a user)', Accept: 'application/json' };
// The best heading first.
const headings = [/(?:music|vocal|production|lyric)\w* style|musicianship/i, /artistry/i, /characteristic|\bsound\b/i, /style|instrumentation/i, /influences/i];
const about = /\b(?:rapper|singer|songwriter|musician|record producer|producer|band|duo|DJ|composer|music|hip[- ]hop|guitarist|drummer|pianist)\b/i;
const telling = /\b(?:beats?|drum\w*|percussion|808s?|hi-hats?|snares?|bass\w*|synth\w*|sampl\w+|melod\w+|harmon\w+|tempos?|bpm|rhythm\w*|piano|guitars?|flutes?|organs?|strings|auto-?tune|reverb|distort\w*|psychedelic|ambient|atmospher\w+|minimal\w*|dark\w*|gothic|cinematic|trap|drill|sub-?genre|sounds?|soundscapes?|instrumentals?|instrumentation|chords?|swing|groove\w*|production|style)\b/gi;
const career = /\b(?:albums?|charts?|billboard|singles?|awards?|signed|contract|interview|released|magazine|reviews?|tour|million)\b/gi;

// A public name as the title of an article. Anything else is not sent.
export function referenceName(value: unknown): string {
  const name = typeof value === 'string' ? value.normalize('NFKC').replace(/\s+/g, ' ').trim() : '';
  return /^[\p{L}\p{M}\p{N}$][\p{L}\p{M}\p{N} .,'’&()$!:+/-]{0,79}$/u.test(name) && safeBrief(name) ? name : '';
}

// Sentences about the sound, first from the section about the style, then from the introduction.
export function soundFacts(article: string): string {
  const parts = article.split(/^(={2,6})[ \t]*(.+?)[ \t]*\1[ \t]*$/m), intro = parts[0];
  if (!about.test(intro.slice(0, 700)) || /\b(?:magazine|disambiguation|may refer to)\b/i.test(intro.slice(0, 300))) return '';
  const sections: { level: number; title: string; text: string }[] = [];
  for (let i = 1; i + 2 < parts.length; i += 3) sections.push({ level: parts[i].length, title: parts[i + 1], text: parts[i + 2] });
  let style = '';
  for (const heading of headings) {
    const at = sections.findIndex(s => heading.test(s.title));
    if (at < 0) continue;
    const end = sections.findIndex((s, i) => i > at && s.level <= sections[at].level);
    style = sections.slice(at, end < 0 ? undefined : end).map(s => s.text).join('\n');
    if (style.match(telling)) break;
  }
  const found: { plain: string; score: number }[] = [];
  for (const text of [style, intro]) for (const line of text.split('\n')) for (const sentence of line.split(/(?<=[.!?]["”]?)\s+(?=[\p{Lu}\d"“])/u)) {
    const plain = sentence.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim();
    // The words about the sound against the words about a career.
    const score = new Set(plain.toLowerCase().match(telling)).size - 1.5 * (plain.match(career)?.length ?? 0);
    if (score > 0 && /[.!?]["”]?$/.test(plain) && !found.some(f => f.plain === plain)) found.push({ plain, score });
  }
  let room = beatFacts;
  // Weak sentences only when there is nothing better.
  const good = found.filter(f => f.score >= 2);
  const chosen = new Set([...good.length ? good : found].sort((a, b) => b.score - a.score).filter(({ plain }) => plain.length < room && (room -= plain.length + 1)));
  return found.filter(f => chosen.has(f)).map(f => f.plain).join(' ');
}

export function references({ send = fetch, clock = Date.now, timeout = 6000 }: { send?: typeof fetch; clock?: () => number; timeout?: number } = {}) {
  const known = new Map<string, { until: number; value: Reference | null }>(), asked = new Map<number, number[]>();
  let last: Promise<unknown> = Promise.resolve(), sent: number[] = [], quietUntil = 0;
  async function page(query: Record<string, string>): Promise<{ title: string; extract: string } | null> {
    const now = clock();
    sent = sent.filter(at => at > now - 60000);
    if (now < quietUntil || sent.length >= aMinute) throw Error();
    sent.push(now);
    const url = wiki + '?' + new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', prop: 'extracts', explaintext: '1', exlimit: '1', redirects: '1', ...query });
    const answer = await send(url, { headers, redirect: 'error', signal: AbortSignal.timeout(timeout) });
    if (answer.status === 429) quietUntil = now + Math.max(5, Math.min(3600, Number(answer.headers.get('retry-after')) || 60)) * 1000;
    if (!answer.ok || !answer.body) throw Error();
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of answer.body as unknown as AsyncIterable<Uint8Array>) {
      if ((size += chunk.length) > maxBytes) throw Error();
      chunks.push(chunk);
    }
    const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (data?.error) throw Error();
    const found = data?.query?.pages?.[0];
    return typeof found?.title === 'string' && found.title.length <= 200 && typeof found.extract === 'string' && !found.missing ? found : null;
  }
  async function look(name: string): Promise<Reference | null> {
    // The model usually knows the title. A name that is several things ("Future") needs the search.
    const words = name.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
    for (const query of [{ titles: name }, { generator: 'search', gsrsearch: name + ' rapper OR singer OR musician OR "music genre"', gsrlimit: '1' }] as Record<string, string>[]) {
      const found = await page(query), text = found && soundFacts(found.extract);
      // The search always finds something. Facts about another artist are worse than none.
      if (text && ('titles' in query || words.every(word => found.title.toLowerCase().includes(word)))) return { title: found.title, text };
    }
    return null;
  }
  return async function find(user: number, asking: unknown): Promise<Reference | null> {
    const name = referenceName(asking), key = name.toLowerCase(), now = clock();
    check(name, 400, 'Для довідки потрібне ім’я артиста або назва жанру, без посилань.');
    const ready = known.get(key);
    if (ready && ready.until > now) return ready.value;
    const recent = (asked.get(user) ?? []).filter(at => at > now - 60000);
    check(recent.length < 6, 429, 'До 6 запитів на хвилину');
    asked.set(user, [...recent, now]);
    const work = last.then(() => look(name));
    last = work.catch(() => {});
    const value = await work.catch(() => check(false, 502, 'Вікіпедія не відповіла.') as never);
    if (known.size >= 200) known.delete(known.keys().next().value!);
    known.set(key, { until: now + keep, value });
    return value;
  };
}
