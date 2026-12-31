// The history of the chat with the producer. It belongs to the project: who can open the project can read it, and it
// goes to the trash and comes back with the project. Only what the user saw is here. The text of a message never leaves for a model from here.
import { check } from './projects.ts';
import { accessible } from './library.ts';
import type { DatabaseSync } from 'node:sqlite';

type Fields = Record<string, unknown>;
// Characters of a message, and messages and characters of one project. The oldest messages go first.
export const chatLimits = { text: 1500, lines: 16, line: 240, next: 4, message: 6000, count: 200, total: 400000 };
export const chatBytes = 12288;
const roles = ['user', 'producer'], states = ['done', 'skipped', 'undone', 'info'];

export function chatSchema(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS producer_chat(project TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
      id TEXT NOT NULL,author INTEGER NOT NULL REFERENCES users(id),at INTEGER NOT NULL,data TEXT NOT NULL,PRIMARY KEY(project,id));`);
}

const record = (v: unknown): v is Fields => !!v && typeof v === 'object' && !Array.isArray(v);
const words = (v: unknown, max: number, lines = false) => typeof v === 'string' && v.length <= max &&
  !(lines ? /[\x00-\x09\x0b-\x1f\x7f]/ : /[\x00-\x1f\x7f]/).test(v);
const list = (v: unknown, max: number, valid: (x: unknown) => boolean) => Array.isArray(v) && v.length <= max && v.every(valid);

function validMessage(m: unknown): m is Fields & { id: string } {
  if (!record(m) || typeof m.id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(m.id)) return false;
  const optional: Record<string, (v: unknown) => boolean> = {
    // The chosen place, the model, the seconds of work, what became of the wish and what can come next.
    place: v => words(v, 160), model: v => words(v, 120), seconds: v => Number.isInteger(v) && (v as number) >= 0 && (v as number) < 100000,
    lines: v => list(v, chatLimits.lines, l => record(l) && Object.keys(l).length === 2 && states.includes(l.state as string) && !!l.text && words(l.text, chatLimits.line)),
    next: v => list(v, chatLimits.next, s => !!s && words(s, 100)),
  };
  const { id: _, role, text, ...rest } = m;
  return roles.includes(role as string) && words(text, chatLimits.text, true) &&
    Object.entries(rest).every(([k, v]) => Object.hasOwn(optional, k) && optional[k](v)) &&
    !!((text as string).trim() || (Array.isArray(rest.lines) && rest.lines.length)) && JSON.stringify(m).length <= chatLimits.message;
}

export function chatRoute(db: DatabaseSync, user: number, project: string, method: string, body: unknown, now: number) {
  accessible(db, user, project);
  if (method === 'GET') {
    const rows = db.prepare('SELECT id,author,at,data FROM producer_chat WHERE project=? ORDER BY rowid').all(project) as { id: string; author: number; at: number; data: string }[];
    return { messages: rows.map(({ id, author, at, data }) => ({ ...JSON.parse(data), id, at, mine: author === user })) };
  }
  if (method === 'DELETE') {
    db.prepare('DELETE FROM producer_chat WHERE project=?').run(project);
    return {};
  }
  check(method === 'POST', 405);
  check(record(body) && Object.keys(body).length === 1 && validMessage(body.message), 400, 'Повідомлення чату не вдалося зберегти.');
  const { id, ...data } = body.message;
  // The same id again is the same message with a later state, for example after an edit was applied.
  const saved = db.prepare('SELECT author FROM producer_chat WHERE project=? AND id=?').get(project, id);
  check(!saved || saved.author === user, 403);
  db.prepare('INSERT INTO producer_chat VALUES(?,?,?,?,?) ON CONFLICT(project,id) DO UPDATE SET data=excluded.data').run(project, id, user, now, JSON.stringify(data));
  db.prepare(`DELETE FROM producer_chat WHERE rowid IN (SELECT place FROM (SELECT rowid AS place,
      row_number() OVER newest AS nth,sum(length(data)) OVER newest AS total FROM producer_chat WHERE project=?
      WINDOW newest AS (ORDER BY rowid DESC)) WHERE nth>? OR total>?)`).run(project, chatLimits.count, chatLimits.total);
  return { id };
}
