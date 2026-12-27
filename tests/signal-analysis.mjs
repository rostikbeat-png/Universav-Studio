import assert from 'node:assert/strict';
import {signalAnalysis as tools} from '../src/core/signal-analysis.ts';

for (const rate of [44100,48000]) {
  const silence = new Float32Array(rate);
  const sine = Float32Array.from(silence, (_,i)=>.5*Math.sin(2*Math.PI*440*i/rate));
  const stats = tools.signalStats({
    numberOfChannels:2, sampleRate:rate, getChannelData:i=>i?sine:silence,
  },rate);
  assert.equal(stats.duration,1);
  assert.equal(stats.dominant,1);
  assert.equal(stats.rms,.25);
  assert.equal(stats.clippedSamples,0);
  assert.equal(tools.pitchFrames(silence,rate).pitch,null);
  assert.equal(tools.spectrum(silence,rate).timbre,null);
  assert.equal(tools.tempo(silence,rate),null);
  const result = tools.pitchFrames(sine,rate);
  assert.equal(result.pitch.midi,69);
  assert.ok(Math.abs(result.pitch.hz-440)<1);
  const notes = tools.segments(result,4,.125,10);
  assert.equal(notes.length,1);
  assert.equal(notes[0].s,4);
  assert.equal(notes[0].d,6);
  assert.ok(tools.spectrum(sine,rate).timbre.mid>90);
  const pulses = Float32Array.from({length:rate*4},(_,i)=>i%(rate/2)<rate*.1?sine[i%rate]:0);
  assert.equal(tools.tempo(pulses,rate).bpm,120);
}
console.log('PASS 44.1/48 kHz clip levels, silence, spectrum, pitch, MIDI boundaries and tempo');
