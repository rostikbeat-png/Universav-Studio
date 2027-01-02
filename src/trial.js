import { colors, icons } from './music.js';
import { documentStore } from './state.js';

// The option of a part that is heard now. It stands as a ghost at its place in the timeline and goes away with the sound:
// the song does not have it. `x` is the copy of the song that plays, `track` the track of the part in it, or -1 when the
// song is heard without the part. `other`: another song plays, a beat that a model writes now or a card of the home page.
const places = '#main > studio-timeline, studio-producer, studio-home, studio-new-project, studio-sign-in';
let trial = null;
function tryOn(next) {
  trial = next;
  for (const part of document.querySelectorAll(places)) part.refresh();
}
const endTrial = () => { if (trial) tryOn(null); };
// The open song, or its copy with an option.
const heardSong = x => x === documentStore.project || x === trial?.x && !trial.other;
const heardOption = options => trial?.options === options ? trial.index : -1;
// How far the song is in the picture on its card, from 0 to 1. The phrase of an option repeats in all bars.
const phrasePart = step => trial ? Math.max(0, step / 16 - trial.start) % trial.phrase / trial.phrase : 0;

function ghostView() {
  if (!(trial?.track >= 0)) return null;
  const { x, track, start, bars, name } = trial, lane = x.tracks[track], from = start * 16, to = from + bars * 16;
  return { track, start, bars, name, title: lane.name, icon: icons[lane.kind], color: colors[lane.kind], drum: lane.inst === 'drum',
    notes: lane.notes.filter(n => !n.src && n.s >= from && n.s < to) };
}

export { endTrial, ghostView, heardOption, heardSong, phrasePart, tryOn };
