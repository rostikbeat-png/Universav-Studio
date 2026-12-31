import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { ProjectFile } from '../src/core/project.d.ts';
import {effectIds, validEffectFields, validStripFields} from '../src/core/effects.ts';
import {validMasterProcessing} from '../src/mix-plan.mjs';
import {measureParts, partName, useParts} from './audio.ts';

type Owner = number | string;
type Fields = Record<string, unknown>;

export function check(ok: unknown, status = 400, message = 'Перевірте дані'): asserts ok {
  if (!ok) throw Object.assign(new Error(message), { status });
}
export const text = (s: unknown, max: number) => typeof s === 'string' && s.trim().length &&
  s.length <= max && !/[\x00-\x1f\x7f]/.test(s);
const within = (n: unknown, min: number, max: number): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;
const list = (a: unknown, max: number): a is unknown[] => Array.isArray(a) && a.length <= max;
const record = (v: unknown): v is Fields => !!v && typeof v === 'object' && !Array.isArray(v);
const waves = ['sine','square','triangle','sawtooth'];
const volume = (t: unknown): t is Fields & {vol: number} => record(t) && within(t.vol, 0, 1.35) && list(t.rack, 128) &&
  t.rack.every(f => record(f) && typeof f.id === 'string' && effectIds.includes(f.id) && within(f.v,-12,12) && typeof f.on === 'boolean' && (f.smooth===undefined||typeof f.smooth==='boolean') && (f.gains===undefined||list(f.gains,8)&&f.gains.length===8&&f.gains.every(g=>within(g,-12,12))) && validEffectFields(f)) && validStripFields(t);

function validate(x: Fields): Pick<ProjectFile, 'name' | 'bpm'> & { bars: number; tracks: number; parts: Set<string> } {
  check(x.v === 2 && (x.memo===undefined || typeof x.memo==='string' && x.memo.length<=16000) && typeof x.name === 'string' && text(x.name, 160) && within(x.bpm, 35, 300) &&
    Number.isInteger(x.key) && within(x.key, 0, 11) && typeof x.mode === 'string' && ['major','minor'].includes(x.mode) &&
    list(x.sections, 512) && list(x.tracks, 80) && x.tracks.length >= 6 &&
    list(x.assets, 1024) && list(x.log, 200) && volume(x.master) && (x.master.processing===undefined||validMasterProcessing(x.master.processing)) &&
    list(x.dna, 32) && x.dna.every(Number.isFinite) && Number.isInteger(x.seed) &&
    within(x.swing,0,1) && record(x.lyrics) && Object.values(x.lyrics).every(v=>typeof v==='string') &&
    x.log.every(v=>typeof v==='string'));
  for (const [k,max] of Object.entries({style:14,groove:14,scheme:6,harm:5,kit:5,form:4,variant:100000}))
    check(Number.isInteger(x[k]) && within(x[k],0,max));
  let bars = 0, events = 0;
  for (const s of x.sections) {
    check(record(s) && (s.title===undefined||typeof s.title==='string'&&s.title.length<=50) && typeof s.id === 'string' && /^[ivhdbf]$/.test(s.id) && s.start === bars && typeof s.bars === 'number' && Number.isInteger(s.bars) && s.bars > 0);
    bars += s.bars;
  }
  check(within(bars, 1, 512));
  // Audio is either embedded as base64 (all projects before step 6.4) or named by its stored parts.
  const assets = new Set<ProjectFile['assets'][number]['id']>(), parts = new Set<string>();
  for (const a of x.assets) {
    check(record(a) && typeof a.id === 'string' && /^u[a-z0-9]{5,40}$/.test(a.id) && !assets.has(a.id) &&
      within(a.bpm,0,300) && within(a.n,0,127) && typeof a.cat === 'string' &&
      text(a.name, 1024));
    if (a.parts === undefined) check(typeof a.audio === 'string' && a.audio.length % 4 === 0 &&
      /^[A-Za-z0-9+/]+=*$/.test(a.audio) && !a.audio.endsWith('==='));
    else {
      check(a.audio === undefined && list(a.parts, 64) && a.parts.length);
      for (const part of a.parts) {
        check(typeof part === 'string' && partName.test(part));
        parts.add(part);
      }
    }
    assets.add(a.id);
  }
  check(parts.size <= 2048);
  for (const t of x.tracks) {
    check(volume(t) && typeof t.name === 'string' && t.name.length <= 512 &&
      list(t.notes, 100000) && list(t.takes, 10000) && record(t.map) && record(t.auto) &&
      Object.values(t.auto).every(v=>within(v,0,1.5)) && within(t.pan,-1,1) &&
      typeof t.wave==='string' && waves.includes(t.wave) && typeof t.second==='string' && waves.includes(t.second) &&
      typeof t.inst==='string' && ['drum','synth','sample','audio','fm'].includes(t.inst) &&
      (t.soundProfile===undefined||typeof t.soundProfile==='string' && ['trap-drums','trap-808','upright-multisample','trap-pluck','trap-pad','trap-percussion'].includes(t.soundProfile)) &&
      Number.isInteger(t.kind) && within(t.kind, 0, 7));
    events += t.notes.length + t.takes.length;
    check(events <= 250000);
    const ref = (id: unknown) => typeof id === 'string' && (/^v\d+$/.test(id) || assets.has(id));
    check((t.sample == null || ref(t.sample)) && Object.values(t.map).every(ref));
    for (const group of [t.notes, t.takes]) for (const n of group)
      check(record(n) && Number.isInteger(n.n) && within(n.n, 0, 127) && within(n.s, 0, 8192) &&
        within(n.d, 0, 8192) && n.d > 0 && ['fadeIn','fadeOut'].every(k=>n[k]===undefined||within(n[k],0,30)) && (n.cross===undefined||typeof n.cross==='boolean') && (n.muted===undefined||typeof n.muted==='boolean') && within(n.v, 0, 1) &&
        (n.src == null ? t.inst !== 'audio' : ref(n.src)));
  }
  return {bars, name:x.name, bpm:x.bpm, tracks:x.tracks.length, parts};
}

export const capacity = 128 * 1024 * 1024;
export const maxBody = 32 * 1024 * 1024;
const columns = 'id,name,bpm,bars,tracks,updated,version,bytes';
function storedProject(data: unknown): Fields {
  check(typeof data === 'string', 500);
  const project: unknown = JSON.parse(data);
  check(record(project), 500);
  return project;
}

// Each project shows its full size. Charge its metadata in full but count a
// stored part only once among live projects, and once separately in the bin.
// Exclude the old version and price the proposed replacement before writing.
export function storageUsage(db: DatabaseSync, owner: Owner, bin = false,
  exclude = '', incoming?: {bytes: number; parts: ReadonlySet<string>}) {
  const table = bin ? 'bin' : 'projects';
  const totals = db.prepare(`SELECT count(*) n,coalesce(sum(bytes),0) used
    FROM ${table} WHERE owner=? AND id<>?`).get(owner,exclude);
  check(totals && typeof totals.n === 'number' && typeof totals.used === 'number', 500);
  let used = totals.used + (incoming?.bytes ?? 0);
  const parts = db.prepare(`SELECT u.hash,a.bytes,count(*) refs FROM audio_use u
    JOIN ${table} p ON p.id=u.project AND p.owner=u.owner
    JOIN audio a ON a.owner=u.owner AND a.hash=u.hash
    WHERE u.owner=? AND u.project<>? GROUP BY u.hash`);
  for (const {hash,bytes,refs} of parts.iterate(owner,exclude)) {
    check(typeof hash === 'string' && typeof bytes === 'number' && typeof refs === 'number', 500);
    used -= bytes * (refs - 1 + (incoming?.parts.has(hash) ? 1 : 0));
  }
  return {count:totals.n, used};
}

export function projectRoute(db: DatabaseSync, owner: Owner, id: string | null | undefined,
  method: string, body: unknown, now: number, source: Owner = owner) {
  const query = (sql: string) => db.prepare(sql);
  if (!id && method === 'GET')
    return query(`SELECT ${columns} FROM projects WHERE owner=? ORDER BY updated DESC`).all(owner);
  let row;
  if (id) {
    const fields = method === 'GET' || method === 'PATCH' ? 'version,data' : 'version';
    row = query(`SELECT ${fields},bytes FROM projects WHERE owner=? AND id=?`).get(owner, id);
    check(row, 404, 'Проєкт недоступний');
    if (method === 'GET') return { project: storedProject(row.data), version: row.version };
    check(record(body) && body.version === row.version, 409, 'Інша версія. Експортуйте JSON і оновіть сторінку');
    if (method === 'DELETE') {
      query('DELETE FROM projects WHERE owner=? AND id=?').run(owner, id);
      return {};
    }
    check(['PUT','PATCH'].includes(method), 405);
  } else check(method === 'POST', 405);
  check(record(body));
  const x = method === 'PATCH' ? { ...storedProject(row?.data), name: body.name } : body.project;
  check(record(x));
  const {bars,name,bpm,tracks,parts} = validate(x);
  let created: string | undefined;
  if (!id && typeof body.key === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(body.key)) {
    // The client repeats a create request with the same key when the answer was lost.
    const existing = query(`SELECT ${columns} FROM projects WHERE owner=? AND id=?`).get(owner, body.key);
    if (existing) return {...existing,accountBytes:storageUsage(db,owner).used};
    if (!query('SELECT 1 FROM projects WHERE id=? UNION ALL SELECT 1 FROM bin WHERE id=?').get(body.key, body.key))
      created = body.key;
  }
  const projectId = id || created || randomUUID(), savedName = name.trim();
  x.id = projectId;
  x.name = savedName;
  const data = JSON.stringify(x), size = Buffer.byteLength(data), bytes = size + measureParts(db,owner,source,projectId,parts);
  const usage = storageUsage(db, owner, false, projectId, {bytes, parts});
  check(usage.count < 64 && size <= maxBody - 64 && usage.used <= capacity,
    413, 'Ліміт сховища. Експортуйте JSON');
  const values = [savedName, bpm, bars, tracks, now, bytes, data, owner, projectId];
  if (id) query(`UPDATE projects SET name=?,bpm=?,bars=?,tracks=?,updated=?,bytes=?,data=?,
    version=version+1 WHERE owner=? AND id=?`).run(...values);
  else query(`INSERT INTO projects(name,bpm,bars,tracks,updated,bytes,data,owner,id)
    VALUES(?,?,?,?,?,?,?,?,?)`).run(...values);
  useParts(db,owner,source,projectId,parts,now);
  const saved = query(`SELECT ${columns} FROM projects WHERE owner=? AND id=?`).get(owner, projectId);
  // A collaborator must not see the owner's storage usage.
  if (saved && owner === source) saved.accountBytes = usage.used;
  return saved;
}

export function report(db: DatabaseSync, owner: Owner, id: string, version: unknown) {
  const row = db.prepare('SELECT data,version,bars FROM projects WHERE owner=? AND id=?').get(owner,id);
  check(row, 404);
  check(row.version === version, 409, 'Оновіть версію проєкту');
  const x = storedProject(row.data);
  check(typeof row.bars === 'number' && record(x.master) && typeof x.master.vol === 'number' &&
    Array.isArray(x.tracks), 500);
  const tracks: unknown[] = x.tracks;
  check(tracks.every((t): t is Fields & { notes: unknown[]; vol: number } =>
    record(t) && Array.isArray(t.notes) && typeof t.vol === 'number'), 500);
  const solo = tracks.some(t => t.solo);
  const active = tracks.filter(t => t.notes.length && !t.mute && (!solo || t.solo) && t.vol > 0);
  const occupied = new Uint8Array(row.bars);
  for (const t of active) for (const n of t.notes) {
    check(record(n) && typeof n.s === 'number' && typeof n.d === 'number', 500);
    occupied.fill(1, Math.floor(n.s / 16), Math.ceil((n.s + n.d) / 16));
  }
  return { active: active.length, total: tracks.length, empty: occupied.filter(v => !v).length,
    bars: row.bars, master: Math.round(x.master.vol * 100),
    high: active.filter(t => t.vol > 1).length };
}
