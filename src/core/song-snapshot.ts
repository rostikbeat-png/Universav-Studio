import { keys } from './music-theory.ts';
import { trackRole } from '../mix-plan.mjs';

type SongInNumbers = import('./project.d.ts').Project;

const numberedSections = { i: 'intro', v: 'verse', h: 'chorus', d: 'drop', b: 'bridge', f: 'outro' };

// Bars where a track plays: "1-4, 9". Of a long list only the beginning, a model does not need more.
function playedBars(track: SongInNumbers['tracks'][number]) {
  const played = new Set<number>();
  for (const n of track.notes) {
    if (n.muted) continue;
    const last = n.src ? Math.ceil((n.s + n.d) / 16 - 1e-6) : Math.floor(n.s / 16) + 1;
    for (let bar = Math.floor(n.s / 16) + 1; bar <= last; bar++) played.add(bar);
  }
  const spans: [number, number][] = [];
  for (const bar of [...played].sort((a, b) => a - b))
    if (spans.at(-1)?.[1] === bar - 1) spans.at(-1)![1] = bar; else spans.push([bar, bar]);
  return spans.slice(0, 6).map(([a, b]) => a === b ? String(a) : a + '-' + b).join(', ') + (spans.length > 6 ? ', ...' : '');
}

// What the chat sends about the song. The server builds it, the browser shows the same text to the user.
// Numbers and fixed words only. No notes, names, titles, lyrics, samples or locked tracks.
const snapshotRoom = 2600;
export function assistantSnapshot(x: SongInNumbers) {
  let at = 1, omittedTracks = 0;
  const percent = (n: number) => Math.round(n * 100);
  const sections = x.sections.map(z => `${z.plain ? 'plain' : numberedSections[z.id]} ${at}-${(at += z.bars) - 1}`);
  const tracks = x.tracks.flatMap((t, i) => t.lock ? [] : [{
    track: i + 1, role: trackRole(t), instrument: t.inst, bars: playedBars(t), gain: percent(t.vol),
    ...(percent(t.pan) ? { pan: percent(t.pan) } : {}), ...(t.mute ? { mute: true } : {}), ...(t.solo ? { solo: true } : {}),
    ...(t.rack.some(f => f.on) ? { effects: t.rack.filter(f => f.on).map(f => f.id + ' ' + (f.id === 'eq' ? f.v : percent(f.v))).join(', ') } : {}),
  }]);
  const snapshot = {
    tempo: x.bpm, key: keys[x.key], mode: x.mode, swing: percent(x.swing || 0), bars: at - 1,
    sections: sections.slice(0, 40), ...(sections.length > 40 ? { omittedSections: sections.length - 40 } : {}),
    tracks, lockedCount: x.tracks.filter(t => t.lock).length,
  };
  // The quietest news first: tracks without notes at the end of the list say the least.
  while (tracks.length > 1 && JSON.stringify(snapshot).length > snapshotRoom) {
    const empty = tracks.findLastIndex(t => !t.bars);
    tracks.splice(empty < 0 ? tracks.length - 1 : empty, 1);
    omittedTracks++;
  }
  return omittedTracks ? { ...snapshot, omittedTracks } : snapshot;
}
