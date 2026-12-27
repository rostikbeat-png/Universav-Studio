type MidiNote = Pick<import('./project.d.ts').Note, 's' | 'n' | 'd' | 'v' | 'muted'>;
type MidiTrack = Pick<import('./project.d.ts').Track, 'name' | 'inst'> & { notes: readonly MidiNote[] };
type MidiProject = { bpm: number; tracks: readonly MidiTrack[] };

export function midi(x: MidiProject, stem = -1) {
  let be = (n: number, k: number) => Array.from({ length: k }, (_, i) => (n >>> ((k - i - 1) * 8)) & 255),
    vl = (n: number) => {
      let a = [n & 127];
      while ((n >>= 7)) a.unshift((n & 127) | 128);
      return a;
    },
    chunk = (a: number[]) => [77, 84, 114, 107, ...be(a.length, 4), ...a],
    tempo = Math.round(60000000 / x.bpm),
    ts = [
      chunk([
        0,
        255,
        81,
        3,
        ...be(tempo, 3),
        0,
        255,
        88,
        4,
        4,
        2,
        24,
        8,
        0,
        255,
        47,
        0,
      ]),
    ];
  x.tracks.forEach((t, i) => {
    if ((stem >= 0 && stem !== i) || t.inst === "audio") return;
    let ch = t.inst === "drum" ? 9 : i % 9,
      ev: number[][] = [];
    t.notes.forEach((n) => {
      if(n.muted)return;
      let s = Math.round(n.s * 120);
      ev.push(
        [s, 144 | ch, n.n, Math.max(1, Math.min(Math.round(n.v * 127), 127))],
        [s + Math.max(1, Math.round(n.d * 120)), 128 | ch, n.n, 0],
      );
    });
    ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    let last = 0,
      title = [...new TextEncoder().encode(t.name)],
      a = [0, 255, 3, ...vl(title.length), ...title];
    ev.forEach((e) => {
      a.push(...vl(e[0] - last), ...e.slice(1));
      last = e[0];
    });
    ts.push(chunk([...a, 0, 255, 47, 0]));
  });
  return new Uint8Array([
    77,
    84,
    104,
    100,
    0,
    0,
    0,
    6,
    0,
    1,
    ...be(ts.length, 2),
    1,
    224,
    ...ts.flat(),
  ]);
}
export function parseMidi(bytes: Uint8Array, tr: (message: string) => string) {
  let v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    i = 0,
    U = () => v.getUint8(i++),
    D = () => {
      let n = v.getUint32(i);
      i += 4;
      return n;
    },
    W = () => {
      let n = v.getUint16(i);
      i += 2;
      return n;
    },
    vl = () => {
      let n = 0,
        c;
      do {
        c = U();
        n = n * 128 + (c & 127);
        if (n > 268435455) throw Error("MIDI VLQ");
      } while (c >= 128);
      return n;
    };
  if (D() !== 0x4d546864 || D() !== 6 || W() > 1)
    throw Error(tr("Потрібен MIDI формату 0 або 1"));
  let count = W(),
    ppq = W(),
    bpm = 0,
    out: { dr: boolean; name: string; notes: MidiNote[] }[] = [],
    length = 0;
  if (ppq > 32767 || !ppq) throw Error(tr("Час SMPTE не підтримується"));
  while (count--) {
    if (D() !== 0x4d54726b) throw Error(tr("Пошкоджено MIDI"));
    let size = D(),
      end = i + size,
      time = 0,
      running: number | undefined,
      title = "",
      on: Record<number, [number, number][]> = {},
      groups: Record<number, MidiNote[]> = {};
    while (i < end) {
      time += vl();
      let op = U();
      if (op < 128) {
        i--;
        op = running ?? 0;
        if (!op) throw Error(tr("Статус MIDI"));
      } else if (op < 240) running = op;
      if (op === 255) {
        let type = U(),
          len = vl();
        if (type === 81 && !bpm && len === 3)
          bpm = 60000000 / (v.getUint16(i) * 256 + v.getUint8(i + 2));
        if (type === 3)
          title = new TextDecoder().decode(bytes.slice(i, i + len));
        i += len;
        continue;
      }
      if (op === 240 || op === 247) {
        let len = vl();
        i += len;
        continue;
      }
      let ch = op & 15,
        cmd = op >> 4,
        n = U(),
        vel = cmd === 12 || cmd === 13 ? 0 : U(),
        key = ch * 128 + n;
      if (cmd === 9 && vel)
        (on[key] ??= []).push([(time * 4) / ppq, vel / 127]);
      else if ((cmd === 8 || cmd === 9) && on[key]?.length) {
        let [s, v] = on[key].shift()!,
          d = Math.max(0.025, (time * 4) / ppq - s);
        (groups[ch] ??= []).push({ s, n, d, v });
        length = Math.max(length, s + d);
      }
    }
    for (let [ch, notes] of Object.entries(groups))
      out.push({
        dr: +ch === 9,
        name: title || "MIDI " + (out.length + 1),
        notes,
      });
  }
  if (!out.length || length > 16 * 512)
    throw Error(tr("MIDI порожній або довший за 512 тактів"));
  return { bpm: bpm || 120, out, length };
}
