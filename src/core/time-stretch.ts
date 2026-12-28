type ClipSource = Pick<AudioBuffer, 'length' | 'sampleRate' | 'numberOfChannels' | 'getChannelData'>;
type ClipOutput = Pick<AudioBuffer, 'numberOfChannels' | 'getChannelData' | 'copyToChannel'>;
type ClipFormat = { length: number; sampleRate: number; numberOfChannels: number };

// Windowed overlap-add: independent grain read speed and hop ratio.
// `start`, `end` and `duration` are seconds, `semi` is the pitch change in semitones.
export function stretch<Output extends ClipOutput>(
  buf: ClipSource,
  start: number,
  end: number,
  duration: number,
  semi: number,
  reverse: boolean | undefined,
  createBuffer: (options: ClipFormat) => Output,
  badLength: () => Error,
): Output {
  let sr = buf.sampleRate,
    from = Math.floor(start * sr),
    len = Math.min(buf.length - from, Math.round((end - start) * sr)),
    L = Math.max(1, Math.round(duration * sr)),
    speed = 2 ** (semi / 12);
  // A plain trim needs no grains: the result is the same samples, without the length limit.
  if (len >= 2 && L === len && !semi && !reverse) {
    const part = createBuffer({ length: L, sampleRate: sr, numberOfChannels: buf.numberOfChannels });
    for (let ch = 0; ch < part.numberOfChannels; ch++)
      part.copyToChannel(buf.getChannelData(ch).subarray(from, from + L), ch);
    return part;
  }
  if (len < 2 || L > sr * 600) throw badLength();
  let shifts: number[] = [];
  let out = createBuffer({
    length: L,
    sampleRate: sr,
    numberOfChannels: buf.numberOfChannels,
  });
  for (let ch = 0; ch < out.numberOfChannels; ch++) {
    let a = buf.getChannelData(ch),
      b = out.getChannelData(ch),
      size = Math.min(
        4096,
        2 ** Math.max(5, Math.round(Math.log2(Math.max(32, len / 5)))),
      ),
      hop = size / 4;
    const win = Float32Array.from(
      { length: size },
      (_, i) => (1 - Math.cos((2 * Math.PI * i) / size)) * 0.25,
    );
    let prev: number | undefined;
    for (let m = -size / 2, gi = 0; m < L + size / 2; m += hop, gi++) {
      let aim = (m * len) / L,
        center = aim;
      if (ch) center = shifts[gi];
      else if (
        prev !== undefined &&
        Math.abs(speed - len / L) > 0.0001 &&
        aim > size * speed &&
        aim < len - size * speed
      ) {
        let top = -Infinity,
          radius = Math.min(380, hop / 2),
          step = Math.max(2, Math.floor(hop / 36));
        let ref = prev + hop * speed;
        function match(off: number) {
          let cross = 0,
            power = 0.0000001;
          for (let j = -hop; j < hop; j += step) {
            let ia = Math.round(ref + j * speed),
              ib = Math.round(aim + off + j * speed);
            let v = a[from + (reverse ? len - 1 - ia : ia)] || 0,
              w = a[from + (reverse ? len - 1 - ib : ib)] || 0;
            cross += v * w;
            power += w * w;
          }
          let score = cross / Math.sqrt(power) - 0.000002 * Math.abs(off);
          if (score > top) {
            top = score;
            center = aim + off;
          }
        }
        for (let off = -radius; off <= radius; off += 4) match(off);
        let near = center - aim;
        for (let off = near - 4; off < near + 4; off += 0.5) match(off);
      }
      shifts[gi] = prev = center;
      for (let j = 0; j < size; j++) {
        let t = m + j - size / 2;
        if (t < 0 || t >= L) continue;
        let pos = (center + (j - size / 2) * speed) % len;
        if (pos < 0) pos += len;
        if (reverse) pos = len - 1 - pos;
        let k = Math.floor(pos),
          f = pos - k;
        b[t] +=
          win[j] *
          ((a[from + k] || 0) * (1 - f) + (a[from + ((k + 1) % len)] || 0) * f);
      }
    }
  }
  return out;
}
