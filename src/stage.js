import { audible, live } from './audio.js';
import { inSight } from './mixing.js';
import { $ } from './music.js';
import { nextPart, songPlace, strongestHit } from './offline-core.ts';
import { heardSong, phrasePart } from './trial.js';

// The song moves the page. A clip is lit while the playhead is inside it, notes strike the playhead, the icon of a track
// answers every hit and Play beats with the kick. All of it is written in the frames that the playhead and the levels
// need anyway: animations of the browser asked for more frames, and a frame of a large song costs more than its lights.
// A note that was drawn late burns at least for one frame.
const AHEAD = 12, GLOW = 200, LATE = 50, KICK = 36;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
let view = null, lanes = null, song = null, seen = 0;
const beat = { at: -Infinity };

// The timeline, or the picture of the start page (null), has drawn its tracks. Its elements are looked up when the song plays.
function timelineDrawn(next) {
  view = next;
  lanes = null;
}
// The picture has its clips and the notes of its dock: web/islands/StudioPicture.tsx.
function pictureLanes() {
  return [...document.querySelectorAll(".hm-line .strike")].map((mark, i) => ({ audible: true, mark, at: -Infinity, force: 0,
    clips: [...document.querySelectorAll('.hm-studio [data-track="' + i + '"] [data-from]')].map((el) =>
      ({ el, from: +el.dataset.from, to: +el.dataset.to, on: "now" in el.dataset })) }));
}
function findLanes() {
  const rows = $("arr")?.querySelectorAll(".trackRow[data-track]") ?? [], marks = $("playline")?.querySelectorAll(".strike") ?? [];
  if (!view) return pictureLanes();
  const list = [...rows].map((row, i) => {
    const { track, regions, audible } = view.lanes[i], clips = row.querySelectorAll(".strip > .region"),
      places = track.inst === "audio" ? track.notes.map(({ s, d }) => [s, s + d]) : regions.map(({ start, bars }) => [16 * start, 16 * (start + bars)]);
    return { audible, mark: marks[i], icon: row.querySelector(".trackPick svg"), meter: $("meter" + i),
      at: -Infinity, force: 0,
      clips: places.map(([from, to], j) => ({ el: clips[j], from, to, on: "now" in clips[j].dataset })) };
  });
  // The part that would get a new track.
  if (view.ghost?.track === list.length) list.push({ audible: true, mark: marks[list.length], at: -Infinity, force: 0, clips: [] });
  return list;
}
// How much is left of a light, from 1 to 0.
const glow = ({ at }, now) => Math.max(0, Math.min(1, 1 - (now - at) / GLOW));
function shine(el, name, value) {
  if (!el || el.style[name] === value) return;
  el.style[name] = value;
  // A page that was updated looks like a new one.
  if (!el.getAttribute("style")) el.removeAttribute("style");
}
const grown = (size, part) => part ? "scale(" + (1 + size * part).toFixed(3) + ")" : "";
function showLights(now) {
  for (const lane of lanes ?? []) {
    const part = glow(lane, now);
    shine(lane.mark, "opacity", part ? (lane.force * part).toFixed(2) : "");
    shine(lane.icon, "transform", grown(.25, part));
  }
  shine($("play") ?? $("demoPlay"), "transform", grown(.06, glow(beat, now)));
}
function rest() {
  song = null;
  for (const el of document.querySelectorAll(".region[data-now], .hm-studio [data-now]")) delete el.dataset.now;
  for (const clip of lanes?.flatMap((lane) => lane.clips) ?? []) clip.on = false;
  showLights(Infinity);
}
// `began` is the moment of the first sound on the clock of the page, null while nothing plays.
function showStage(began) {
  if (began === null) {
    if (song) rest();
    return;
  }
  const { path, x } = live, time = performance.now(), now = songPlace(path, began, time), line = $("trialLine");
  if (line) line.style.transform = "translateX(" + (100 * phrasePart(now)).toFixed(1) + "%)";
  if (!heardSong(x)) {
    if (song) rest();
    return;
  }
  if (song !== live) {
    if (song) rest();
    song = live;
    seen = path.from;
  }
  lanes ??= findLanes();
  for (const { clips } of lanes)
    for (const clip of clips) {
      const on = now >= clip.from && now < clip.to;
      if (on === clip.on) continue;
      clip.on = on;
      clip.el.toggleAttribute("data-now", on);
    }
  const part = nextPart(path, seen, now, AHEAD / path.step), hit = (notes, pitch) =>
    strongestHit(notes, live.near(notes, ...part, x.swing), x.swing, part, pitch), moment = ({ at }) => time + Math.max(-LATE, (at - now) * path.step);
  seen = part[1];
  if (part[1] > part[0] && !calm()) {
    for (const [i, lane] of lanes.entries()) {
      const note = lane.audible && inSight(lane.meter) && hit(x.tracks[i].notes);
      if (note) Object.assign(lane, { at: moment(note), force: .35 + .65 * Math.min(1, note.force) });
    }
    const kick = x.tracks.filter((t) => t.inst === "drum" && audible(x, t)).map((t) => hit(t.notes, KICK)).find(Boolean);
    if (kick) beat.at = moment(kick);
  }
  showLights(time);
}
// New music from the producer opens from left to right.
function drawIn(index, from, to) {
  const clips = $("arr")?.querySelectorAll('[data-track="' + index + '"] > .strip > .region');
  if (!clips || calm()) return;
  for (const [i, { start }] of view.lanes[index].regions.entries())
    if (start >= from && start < to) clips[i].animate({ clipPath: ["inset(0 100% 0 0)", "inset(0 0 0 0)"] }, { duration: 420, easing: "ease-out" });
}

export { drawIn, showStage, timelineDrawn };
