import { localDesk } from './account.js';
import { connectAudio } from './audio.js';
import { createPlaybackDisplay } from './core/playback-display.ts';
import { stopSound } from './desk.js';
import { resumeRange, transportUI } from './desktop.js';
import { handPadsDesk } from './hand-pads.js';
import { arrive } from './home.js';
import { tr } from './i18n.js';
import { importFiles, init } from './io.js';
import { livePlay } from './live-play.js';
import { measure } from './mixing.js';
import { bank, clamp, idsOf, noteSample, num, soundProfiles, trapZone, uniq } from './music.js';
import { documentStore, editorNavigation, hosted, playbackState } from './state.js';
import { endTrial } from './trial.js';
import { fail } from './ui.js';

import '../web/main.tsx';

const display = createPlaybackDisplay(
  transportUI,
  paint => requestAnimationFrame(paint),
  frame => cancelAnimationFrame(frame),
);

connectAudio({
  samples: { bank, idsOf, noteSample, soundProfiles, trapZone },
  utils: { clamp, num, uniq, tr },
  playback: playbackState,
  project: () => documentStore.project,
  resetPosition: () => editorNavigation.bar * 16,
  resume: resumeRange,
  stopPreview: stopSound,
  onError: error => fail(error),
  onLevels: (left, right) => display.update(measure(left), measure(right)),
  onStop() { livePlay.transportStopped(); handPadsDesk.stopped(); endTrial(); display.stop(); },
});

function startStudio() {
  const files = document.getElementById('files');
  files.addEventListener('change', () => importFiles(files).catch(fail));
  (hosted ? localDesk.start() : init().then(arrive)).catch(fail);
}

startStudio();
