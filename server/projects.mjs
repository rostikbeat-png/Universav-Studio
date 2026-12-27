import { randomUUID } from 'node:crypto';
import {validMasterProcessing} from '../src/mix-plan.mjs';

export function check(ok, status = 400, message = 'Перевірте дані') {
  if (!ok) throw Object.assign(new Error(message), { status });
}
export const text = (s, max) => typeof s === 'string' && s.trim().length &&
  s.length <= max && !/[\x00-\x1f\x7f]/.test(s);
const within = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;
const list = (a, max) => Array.isArray(a) && a.length <= max;
const record = v => v && typeof v === 'object' && !Array.isArray(v);
const waves = ['sine','square','triangle','sawtooth'];
const effects = ['eq8','highpass','lowpass','eq','comp','drive','crush','chorus','flanger','phaser','delay','verb','limit'];
const volume = t => t && within(t.vol, 0, 1.35) && list(t.rack, 128) &&
  t.rack.every(f => f && effects.includes(f.id) && within(f.v,-12,12) && typeof f.on === 'boolean' && (f.gains===undefined||list(f.gains,8)&&f.gains.length===8&&f.gains.every(g=>within(g,-12,12))));

function validate(x) {
  check(x?.v === 2 && (x.memo===undefined || typeof x.memo==='string' && x.memo.length<=16000) && text(x.name, 160) && within(x.bpm, 35, 300) &&
    Number.isInteger(x.key) && within(x.key, 0, 11) && ['major','minor'].includes(x.mode) &&
    list(x.sections, 512) && list(x.tracks, 80) && x.tracks.length >= 6 &&
    list(x.assets, 1024) && list(x.log, 200) && volume(x.master) && (x.master.processing===undefined||validMasterProcessing(x.master.processing)) &&
    list(x.dna, 32) && x.dna.every(Number.isFinite) && Number.isInteger(x.seed) &&
    within(x.swing,0,1) && record(x.lyrics) && Object.values(x.lyrics).every(v=>typeof v==='string') &&
    x.log.every(v=>typeof v==='string'));
  for (const [k,max] of Object.entries({style:14,groove:14,scheme:6,harm:5,kit:5,form:4,variant:100000}))
    check(Number.isInteger(x[k]) && within(x[k],0,max));
  let bars = 0, events = 0;
  for (const s of x.sections) {
    check(s && (s.title===undefined||typeof s.title==='string'&&s.title.length<=50) && typeof s.id === 'string' && /^[ivhdbf]$/.test(s.id) && s.start === bars && Number.isInteger(s.bars) && s.bars > 0);
    bars += s.bars;
  }
  check(within(bars, 1, 512));
  const assets = new Set();
  for (const a of x.assets) {
    check(a && typeof a.id === 'string' && /^u[a-z0-9]{5,40}$/.test(a.id) && !assets.has(a.id) &&
      within(a.bpm,0,300) && within(a.n,0,127) && typeof a.cat === 'string' &&
      text(a.name, 1024) && typeof a.audio === 'string' && a.audio.length % 4 === 0 &&
      /^[A-Za-z0-9+/]+=*$/.test(a.audio) && !a.audio.endsWith('==='));
    assets.add(a.id);
  }
  for (const t of x.tracks) {
    check(volume(t) && typeof t.name === 'string' && t.name.length <= 512 &&
      list(t.notes, 100000) && list(t.takes, 10000) && record(t.map) && record(t.auto) &&
      Object.values(t.auto).every(v=>within(v,0,1.5)) && within(t.pan,-1,1) &&
      waves.includes(t.wave) && waves.includes(t.second) &&
      ['drum','synth','sample','audio','fm'].includes(t.inst) &&
      (t.soundProfile===undefined||['trap-drums','trap-808','upright-multisample','trap-pluck','trap-pad','trap-percussion'].includes(t.soundProfile)) &&
      Number.isInteger(t.kind) && within(t.kind, 0, 7));
    events += t.notes.length + t.takes.length;
    check(events <= 250000);
    const ref = id => typeof id === 'string' && (/^v\d+$/.test(id) || assets.has(id));
    check((t.sample == null || ref(t.sample)) && Object.values(t.map).every(ref));
    for (const group of [t.notes, t.takes]) for (const n of group)
      check(n && Number.isInteger(n.n) && within(n.n, 0, 127) && within(n.s, 0, 8192) &&
        within(n.d, 0, 8192) && n.d > 0 && ['fadeIn','fadeOut'].every(k=>n[k]===undefined||within(n[k],0,30)) && (n.muted===undefined||typeof n.muted==='boolean') && within(n.v, 0, 1) &&
        (n.src == null ? t.inst !== 'audio' : ref(n.src)));
  }
  return bars;
}

export const capacity = 128 * 1024 * 1024;
export const maxBody = 32 * 1024 * 1024;
const columns = 'id,name,bpm,bars,tracks,updated,version,bytes';
export function projectRoute(db, owner, id, method, body, now) {
  const query = sql => db.prepare(sql);
  if (!id && method === 'GET')
    return query(`SELECT ${columns} FROM projects WHERE owner=? ORDER BY updated DESC`).all(owner);
  let row;
  if (id) {
    const fields = method === 'GET' || method === 'PATCH' ? 'version,data' : 'version';
    row = query(`SELECT ${fields},bytes FROM projects WHERE owner=? AND id=?`).get(owner, id);
    check(row, 404, 'Проєкт недоступний');
    if (method === 'GET') return { project: JSON.parse(row.data), version: row.version };
    check(body.version === row.version, 409, 'Інша версія. Експортуйте JSON і оновіть сторінку');
    if (method === 'DELETE') {
      query('DELETE FROM projects WHERE owner=? AND id=?').run(owner, id);
      return {};
    }
    check(['PUT','PATCH'].includes(method), 405);
  } else check(method === 'POST', 405);
  const x = method === 'PATCH' ? { ...JSON.parse(row.data), name: body.name } : body.project;
  const bars = validate(x);
  x.id = id || randomUUID();
  x.name = x.name.trim();
  const data = JSON.stringify(x), bytes = Buffer.byteLength(data);
  const totals = query('SELECT count(*) n,coalesce(sum(bytes),0) used FROM projects WHERE owner=?').get(owner);
  check((id || totals.n < 64) && bytes <= maxBody - 64 &&
    totals.used + bytes - (row?.bytes || 0) <= capacity, 413, 'Ліміт сховища. Експортуйте JSON');
  const values = [x.name, x.bpm, bars, x.tracks.length, now, bytes, data, owner, x.id];
  if (id) query(`UPDATE projects SET name=?,bpm=?,bars=?,tracks=?,updated=?,bytes=?,data=?,
    version=version+1 WHERE owner=? AND id=?`).run(...values);
  else query(`INSERT INTO projects(name,bpm,bars,tracks,updated,bytes,data,owner,id)
    VALUES(?,?,?,?,?,?,?,?,?)`).run(...values);
  return query(`SELECT ${columns} FROM projects WHERE owner=? AND id=?`).get(owner, x.id);
}

export function report(db, owner, id, version) {
  const row = db.prepare('SELECT data,version,bars FROM projects WHERE owner=? AND id=?').get(owner,id);
  check(row, 404);
  check(row.version === version, 409, 'Оновіть версію проєкту');
  const x = JSON.parse(row.data), solo = x.tracks.some(t => t.solo);
  const active = x.tracks.filter(t => t.notes.length && !t.mute && (!solo || t.solo) && t.vol > 0);
  const occupied = new Uint8Array(row.bars);
  for (const t of active) for (const n of t.notes)
    occupied.fill(1, Math.floor(n.s / 16), Math.ceil((n.s + n.d) / 16));
  return { active: active.length, total: x.tracks.length, empty: occupied.filter(v => !v).length,
    bars: row.bars, master: Math.round(x.master.vol * 100),
    high: active.filter(t => t.vol > 1).length };
}
