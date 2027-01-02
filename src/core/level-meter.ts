// A level meter as in a studio: it jumps up with the sound and falls evenly, a mark keeps the highest level for a while,
// and an overload stays red long enough to be seen. Places go from 0 (-54 dB and below) to 1 (0 dB).
const FLOOR = 54, FALL = 30 / FLOOR, KEPT = 1.5;

export interface LevelMeter { place: number; mark: number; keptUntil: number; overUntil: number; time: number }

export const createMeter = (): LevelMeter => ({ place: 0, mark: 0, keptUntil: 0, overUntil: 0, time: 0 });

export const meterPlace = (level: number) =>
  level > 0 ? Math.min(1, Math.max(0, 1 + 20 * Math.log10(level) / FLOOR)) : 0;

// `level` is the highest sample since the last look, `now` is in seconds. True while the picture still moves.
export function moveMeter(meter: LevelMeter, level: number, now: number) {
  const target = meterPlace(level), fall = FALL * Math.max(0, now - meter.time);
  meter.place = Math.max(target, meter.place - fall);
  if (target >= meter.mark) {
    meter.mark = target;
    meter.keptUntil = now + KEPT;
  } else if (now > meter.keptUntil) meter.mark = Math.max(meter.place, meter.mark - Math.min(fall, FALL * (now - meter.keptUntil)));
  if (level > .999) meter.overUntil = now + KEPT;
  meter.time = now;
  return meter.place > 0 || meter.mark > 0 || now < meter.overUntil;
}
