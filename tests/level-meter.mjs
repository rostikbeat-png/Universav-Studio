import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { createMeter, meterPlace, moveMeter } from '../src/core/level-meter.ts';

after(() => console.log('PASS level meters: the scale, an even fall, the mark of the highest level, overload, rest'));

const near = (a, b, text) => assert.ok(Math.abs(a - b) < 1e-9, `${text}: ${a} instead of ${b}`);
const dB = value => 10 ** (value / 20);

test('the scale goes from -54 dB to 0 dB', () => {
  for (const [level, place] of [[0, 0], [dB(-60), 0], [dB(-27), .5], [1, 1], [4, 1], [NaN, 0]]) near(meterPlace(level), place, String(level));
});

test('a hit is shown at once and falls 30 dB a second, however often one looks', () => {
  for (const looks of [5, 50]) {
    const meter = createMeter();
    moveMeter(meter, 1, 10);
    near(meter.place, 1, 'at once');
    for (let i = 1; i <= looks; i++) moveMeter(meter, 0, 10 + i * .9 / looks);
    near(meter.place, .5, '27 dB after 0.9 s, looks: ' + looks);
    moveMeter(meter, dB(-5.4), 10.91);
    near(meter.place, .9, 'the next hit');
  }
});

test('the mark keeps the highest level for 1.5 s and then falls down to the bar', () => {
  for (const step of [.01, .1]) {
    const meter = createMeter();
    moveMeter(meter, dB(-5.4), 5);
    const at = time => { while (meter.time < time - 1e-9) moveMeter(meter, dB(-43.2), Math.min(time, meter.time + step)); return meter; };
    near(at(6.5).mark, .9, 'kept');
    near(at(6.95).mark, .65, 'half a second of falling, step ' + step);
    near(at(9).mark, .2, 'on the bar, which shows the quiet sound');
    near(meter.place, .2, 'the bar');
  }
});

test('an overload is seen for 1.5 s, and a meter without sound comes to rest', () => {
  const meter = createMeter();
  assert.equal(moveMeter(meter, 0, 3), false, 'nothing to show');
  assert.equal(moveMeter(meter, 1.2, 3), true);
  moveMeter(meter, .1, 4.4);
  assert.ok(meter.overUntil > 4.4);
  moveMeter(meter, .1, 4.6);
  assert.ok(meter.overUntil < 4.6);
  let time = 4.6;
  while (moveMeter(meter, 0, time += .05)) assert.ok(time < 9, 'never at rest');
  assert.deepEqual([meter.place, meter.mark], [0, 0]);
});
