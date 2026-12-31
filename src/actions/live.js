import { livePlay } from '../live-play.js';
import { fail } from '../ui.js';

const liveControls = {
  playKeysView: () => livePlay.keysView(),
  setPlayKeys: on => livePlay.setKeys(on),
  movePlayOctave: by => livePlay.moveOctave(by),
  midiInputView: () => livePlay.midiView(),
  connectMidi: () => livePlay.connectMidi().catch(fail),
  chooseMidi: id => livePlay.chooseMidi(id),
  metronomeView: () => livePlay.clickView(),
  setClick: change => livePlay.setClick(change),
  setCountIn: count => livePlay.setCountIn(count),
  setNoteGrid: on => livePlay.setNoteGrid(on),
  tapBeat: time => livePlay.tapBeat(time),
};

export { liveControls };
