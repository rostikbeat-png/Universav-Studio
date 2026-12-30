import assert from 'node:assert/strict';
import { createPlaybackDisplay } from '../src/core/playback-display.ts';
import { connectAudio, decode, play, stop, togglePlay } from '../src/audio.js';

// The module must load in Node without a DOM, a UI framework or a real device.
const frames = new Map(), draws = [];
let nextFrame = 0;
const display = createPlaybackDisplay(
  (left, right) => draws.push([left, right]),
  paint => { frames.set(nextFrame, paint); return nextFrame++; },
  id => frames.delete(id),
);
function flush() {
  const batch = [...frames.values()];
  frames.clear();
  batch.forEach(paint => paint());
}

display.update(.75, .1);
display.update(.2, .8);
assert.equal(frames.size, 1, 'a pending frame with id zero is valid');
assert.deepEqual(draws, [], 'no painting in the scheduler');
flush();
assert.deepEqual(draws, [[.75, .8]], 'preserve both peaks on a slow frame');
display.update(.1, .2);
flush();
assert.deepEqual(draws.at(-1), [.1, .2], 'each frame starts a new peak window');
display.update(.9, .9);
display.stop();
assert.equal(frames.size, 0);
flush();
assert.deepEqual(draws, [[.75, .8], [.1, .2], [0, 0]], 'stop clears a pending frame immediately');
display.update(.2, .3);
flush();
assert.deepEqual(draws.at(-1), [.2, .3], 'restart has no stale levels');

let resumes = 0, previewsStopped = 0, selectedBar = 2;
const playback = { cursor: 9, loop: false, metro: false };
const inputs = {
  playback,
  resetPosition: () => selectedBar * 16,
  resume: () => resumes++,
  stopPreview: () => previewsStopped++,
  onStop: display.stop,
  samples: { bank: {}, idsOf: () => [] },
  utils: { tr: key => 'translated ' + key, uniq: ids => [...new Set(ids)] },
};
connectAudio(inputs);
assert.throws(() => connectAudio(inputs), /already connected/);
await assert.rejects(decode('missing'), /translated .*missing/);
togglePlay();
assert.equal(resumes, 1);
stop(false);
assert.equal(playback.cursor, 9);
stop();
assert.equal(playback.cursor, 32);
selectedBar = 4;
stop();
assert.equal(playback.cursor, 64, 'reset uses the current selection');
assert.equal(previewsStopped, 3);

// Cancel during warm-up before an audio graph is built. No real Web Audio nodes are needed.
const previous = globalThis.AudioContext;
try {
  globalThis.AudioContext = class { state = 'running'; };
  playback.cursor = 13;
  const loading = play({ tracks: [] }, 1, 16, null, true);
  stop();
  await loading;
  assert.equal(playback.cursor, 13, 'a preview restores the paused cursor');
  assert.equal(frames.size, 0, 'canceled playback cannot queue new frames');
} finally {
  if (previous === undefined) delete globalThis.AudioContext;
  else globalThis.AudioContext = previous;
}
console.log('PASS isolated audio startup, transport, preview cancellation, stereo peaks and deferred painting');
