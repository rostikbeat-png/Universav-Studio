let ac,
  live,
  previewNode,
  playing = false,
  loop = false,
  metro = false,
  cursor = 0,
  previewCursor = null,
  clock,
  token = 0,
  decoded = new Map(),
  processed = new Map();
const hz = (n) => 440 * 2 ** ((n - 69) / 12);
function context() {
  if (!ac) ac = new AudioContext();
  if (ac.state === "suspended") ac.resume();
  return ac;
}
function bytes(s) {
  return Uint8Array.from(atob(s), (x) => x.charCodeAt(0));
}
function b64(u) {
  let s = "";
  for (let i = 0; i < u.length; i += 16000)
    s += String.fromCharCode(...u.subarray(i, i + 16000));
  return btoa(s);
}
async function decode(id) {
  if (!bank[id]) throw Error(tr("Немає запису ") + id);
  if (!decoded.has(id))
    decoded.set(
      id,
      context()
        .decodeAudioData(bytes(bank[id].audio).buffer)
        .catch((e) => {
          decoded.delete(id);
          throw Error(tr("Помилка декодування ") + bank[id].name);
        }),
    );
  return decoded.get(id);
}
// Windowed overlap-add: independent grain read speed and hop ratio
function stretch(buf, start, end, duration, semi, reverse) {
  let sr = buf.sampleRate,
    from = Math.floor(start * sr),
    len = Math.min(buf.length - from, Math.round((end - start) * sr)),
    L = Math.max(1, Math.round(duration * sr)),
    speed = 2 ** (semi / 12);
  if (len < 2 || L > sr * 600) throw Error(tr("Некоректна тривалість кліпу"));
  let shifts = [];
  let out = new AudioBuffer({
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
    let prev;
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
        function match(off) {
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
async function clipBuf(n, x) {
  let b = await decode(n.src),
    start = n.from || 0,
    end = n.to || b.duration,
    d = n.sync ? n.d * unit(x) : end - start,
    semi = n.shift || 0;
  if (!n.sync && !n.rev && !semi && !start && !n.to) return b;
  let k = [n.src, start, end, d, semi, n.rev].join(":");
  if (!processed.has(k)) {
    if (processed.size > 256) processed.delete(processed.keys().next().value);
    processed.set(k, stretch(b, start, end, d, semi, n.rev));
  }
  return processed.get(k);
}
async function prepare(x) {
  await Promise.all(uniq(x.tracks.flatMap(idsOf)).map(decode));
  for (let t of x.tracks) for (let n of t.notes) if (n.src) await clipBuf(n, x);
}
function clipKey(n, x) {
  let b = cache[n.src];
  return (
    processed.get(
      [
        n.src,
        n.from || 0,
        n.to || b.duration,
        n.sync ? n.d * unit(x) : (n.to || b.duration) - (n.from || 0),
        n.shift || 0,
        n.rev,
      ].join(":"),
    ) || b
  );
}
let cache = {};
async function warm(x) {
  await prepare(x);
  for (let id of uniq(x.tracks.flatMap(idsOf))) cache[id] = await decode(id);
}
function preview(b) {
  let c = context();
  silencePreview();
  let s = c.createBufferSource(),
    g = c.createGain();
  s.buffer = b;
  g.gain.value = 0.64;
  s.connect(g).connect(c.destination);
  s.start();
  previewNode = s;
}
function silencePreview() {
  if (previewNode) {
    try {
      previewNode.stop();
    } catch {}
    previewNode = null;
  }
}
function impulse(c) {
  let b = c.createBuffer(2, Math.round(c.sampleRate * 0.88), c.sampleRate),
    r = rand(920);
  for (let j = 0; j < 2; j++) {
    let a = b.getChannelData(j);
    for (let i = 0; i < a.length; i++)
      a[i] = (2 * r() - 1) * (1 - i / a.length) ** 3;
  }
  return b;
}
function graph(c, x, dest, stem = -1, raw = false) {
  let nodes = [],
    ir,
    limiter = false,
    insert = (src, f) => {
      let v = f.v;
      if (!f.on || (!v && !['limit','eq8','highpass','lowpass'].includes(f.id))) return src;
      if(f.id==='eq8'){
        let prev=src;
        [60,120,250,500,1000,2000,4000,8000].forEach((freq,i)=>{
          const gain=f.gains?.[i]||0;
          if(!gain)return;
          const eq=c.createBiquadFilter();eq.type=i===0?'lowshelf':i===7?'highshelf':'peaking';
          eq.frequency.value=freq;eq.gain.value=clamp(gain,-12,12);eq.Q.value=1.35;
          prev.connect(eq);prev=eq;
        });
        return prev;
      }
      if(['lowpass','highpass'].includes(f.id)){
        const filter=c.createBiquadFilter();filter.type=f.id;
        filter.frequency.value=20*1000**clamp(v,0,1);filter.Q.value=.707;
        src.connect(filter);return filter;
      }
      let n;
      switch (f.id) {
        case "eq":
          n = c.createBiquadFilter();
          n.type = "highshelf";
          n.frequency.value = 1700;
          n.gain.value = v;
          break;
        case "comp":
          n = c.createDynamicsCompressor();
          n.threshold.value = -10 - 24 * v;
          n.ratio.value = 1 + 9 * v;
          n.attack.value = 0.008;
          n.release.value = 0.14;
          break;
        case "drive":
        case "crush":
        case "limit":
          n = c.createWaveShaper();
          let steps = 2 ** Math.round(13 - v * 11),
            gain = 1 + v * 6;
          n.curve = Float32Array.from({ length: 4097 }, (_, i) => {
            let a = i / 2048 - 1;
            return f.id === "limit"
              ? clamp(a, -v, v)
              : f.id === "crush"
                ? Math.round(a * steps) / steps
                : Math.tanh(a * gain) / Math.sqrt(gain);
          });
          break;
        default: {
          let back = c.createGain(),
            wet = c.createGain();
          wet.gain.value = v * 0.7;
          src.connect(back);
          if (f.id === "verb") {
            // Four staggered echo paths through damped feedback networks
            let split = c.createGain();
            let sum = c.createGain();
            for (let ms of [37, 59, 83, 111]) {
              let d = c.createDelay(0.25),
                filt = c.createBiquadFilter(),
                fb = c.createGain(),
                tap = c.createGain();
              d.delayTime.value = ms / 1000;
              filt.frequency.value = 4000;
              fb.gain.value = 0.52;
              tap.gain.value = 0.32;
              split.connect(d).connect(filt);
              filt.connect(fb).connect(d);
              filt.connect(tap).connect(sum);
            }
            src.connect(split);
            sum.connect(wet).connect(back);
            return back;
          } else if (f.id === "delay") {
            n = c.createDelay(2);
            n.delayTime.value = unit(x) * 3;
            let fb = c.createGain();
            fb.gain.value = 0.32;
            n.connect(fb).connect(n);
          } else {
            let lfo = c.createOscillator(),
              amount = c.createGain();
            lfo.frequency.value = f.id === "chorus" ? 0.83 : 0.29;
            if (f.id === "phaser") {
              n = c.createBiquadFilter();
              n.type = "allpass";
              n.frequency.value = 1000;
              amount.gain.value = 800;
              amount.connect(n.frequency);
            } else {
              n = c.createDelay();
              n.delayTime.value = f.id === "chorus" ? 0.019 : 0.004;
              amount.gain.value = 0.003;
              amount.connect(n.delayTime);
            }
            lfo.connect(amount);
            lfo.start();
            nodes.push(lfo);
          }
          src.connect(n).connect(wet).connect(back);
          return back;
        }
      }
      src.connect(n);
      return n;
    };
  function strip(t, d) {
    let input = c.createGain(),
      auto = c.createGain(),
      duck = c.createGain(),
      vol = c.createGain(),
      pan = c.createStereoPanner(),
      cut = c.createBiquadFilter();
    cut.frequency.value = t.cut;
    cut.Q.value = 0.15;
    vol.gain.value = t.vol;
    pan.pan.value = t.pan;
    input.connect(cut);
    t.rack
      .reduce(insert, cut)
      .connect(auto)
      .connect(duck)
      .connect(vol)
      .connect(pan)
      .connect(d);
    let meter;
    if (c === ac) {
      meter = c.createAnalyser();
      meter.fftSize = 2048;
      pan.connect(meter);
    }
    return { input, auto, duck, vol, pan, meter };
  }
  let output = c.createWaveShaper();
  output.curve = Float32Array.from({ length: 4097 }, (_, i) => {
    let a = i / 2048 - 1;
    return Math.abs(a) < 0.8
      ? a
      : Math.sign(a) * (0.8 + 0.15 * Math.tanh((Math.abs(a) - 0.8) / 0.15));
  });
  output.connect(dest);
  // Dedicated mastering stage, post existing master rack/fader. Never stack.
  let target=raw?dest:output, proc=x.master.processing;
  if(stem===-1 && validMasterProcessing(proc) && proc.enabled){
    const chain=c.createGain();let last=chain;
    for(const [type,frequency,gain] of [["lowshelf",120,proc.low],["peaking",850,proc.mid],["highshelf",4500,proc.high]]){
      const eq=c.createBiquadFilter();eq.type=type;eq.frequency.value=frequency;eq.gain.value=gain;
      if(type==="peaking")eq.Q.value=.7;
      last.connect(eq);last=eq;
    }
    if(proc.ratio>1.01){
      const comp=c.createDynamicsCompressor();comp.threshold.value=proc.threshold;comp.ratio.value=proc.ratio;
      comp.knee.value=12;comp.attack.value=.018;comp.release.value=.18;last.connect(comp);last=comp;
    }
    const gain=c.createGain();gain.gain.value=10**(proc.gain/20);last.connect(gain);gain.connect(target);target=chain;
  }
  let master = strip(x.master, target),
    strips = x.tracks.map((t, i) => {
      if (stem >= 0 && i !== stem) return null;
      let b = strip(t, master.input);
      if (stem < 0 && !audible(x, t)) b.vol.gain.value = 0;
      return b;
    });
  return {
    stem,
    strips,
    master,
    nodes,
    dispose() {
      nodes.forEach((n) => {
        try {
          n.stop();
        } catch {}
      });
      master.pan.disconnect();
      output.disconnect();
    },
  };
}
function audible(x, t) {
  return !t.mute && (!x.tracks.some((y) => y.solo) || t.solo);
}
function voice(c, t, n, time, bus, u, x, nodes, offset = 0) {
  let d = Math.max(0.012, n.d * u - offset),
    at = time,
    rel = t.release,
    dr = t.inst === "drum",
    vel = n.v;
  function sourceNode(o, g, end) {
    o.connect(g);
    nodes.push(o);
    if (c === ac) o.onended = () => (o.done = true);
    o.start(at);
    o.stop(at + end + 0.015);
  }
  function env(v, dur, attack = 0.003, tail = 0.04, pluck = false) {
    let g = c.createGain(),
      a = g.gain;
    a.setValueAtTime(0.00001, at);
    a.linearRampToValueAtTime(
      Math.max(0.00005, v * vel),
      at + Math.min(dur * 0.65, attack),
    );
    if (pluck && !dr)
      a.exponentialRampToValueAtTime(
        Math.max(0.00005, v * vel * 0.19),
        at + dur,
      );
    if (!pluck)
      a.linearRampToValueAtTime(Math.max(0.00005, v * vel * 0.76), at + dur);
    a.exponentialRampToValueAtTime(0.00001, at + dur + tail);
    g.connect(bus);
    return g;
  }
  const profile=t.soundProfile,modern=profile&&soundProfiles.includes(profile),zone=trapZone(t,n);
  // Dedicated short electronic kick and pitched sub, with separate envelopes and no hard clipping.
  // Keep the legacy voice path intact for every non-profile project and imported audio clip.
  if(!n.src&&profile==='trap-drums'&&t.inst==='drum'&&n.n===36&&!t.map[n.n]){
    const o=c.createOscillator(),g=c.createGain();
    o.frequency.setValueAtTime(142,at);o.frequency.exponentialRampToValueAtTime(53,at+.035);o.frequency.exponentialRampToValueAtTime(47,at+.10);
    g.gain.setValueAtTime(.00001,at);g.gain.linearRampToValueAtTime(vel*.83,at+.003);
    g.gain.exponentialRampToValueAtTime(Math.max(.00005,vel*.12),at+.085);g.gain.exponentialRampToValueAtTime(.00001,at+.17);g.connect(bus);
    sourceNode(o,g,.18);return;
  }
  if(!n.src&&profile==='trap-808'&&t.inst==='synth'){
    const o=c.createOscillator(),g=c.createGain(),f=hz(n.n);
    o.frequency.setValueAtTime(n.glide?f*2**(n.glide/12):f,at);
    if(n.glide)o.frequency.exponentialRampToValueAtTime(f,at+Math.min(.11,d*.5));
    const a=clamp(t.attack,.002,.025),r=clamp(t.release,.01,.3),amp=vel*.76;
    g.gain.setValueAtTime(.00001,at);g.gain.linearRampToValueAtTime(amp,at+Math.min(a,d*.5));
    g.gain.exponentialRampToValueAtTime(Math.max(.00005,amp*.72),at+d);g.gain.exponentialRampToValueAtTime(.00001,at+d+r);
    const sat=c.createWaveShaper();sat.curve=Float32Array.from({length:1025},(_,i)=>Math.tanh((i/512-1)*1.6)/Math.tanh(1.6));sat.oversample='2x';
    o.connect(sat);sat.connect(g).connect(bus);nodes.push(o);if(c===ac)o.onended=()=>o.done=true;o.start(at);o.stop(at+d+r+.01);return;
  }
  let id = noteSample(t,n);
  if (id && cache[id]) {
    let o = c.createBufferSource(),
      b = n.src ? clipKey(n, x) : cache[id];
    o.buffer = b;
    let rate = n.src || t.map[n.n] ? 1 : 2 ** ((n.n - (zone?.root ?? bank[id].n ?? 60)) / 12);
    o.playbackRate.value = rate;
    let dur = n.src
      ? Math.min(d, b.duration - offset)
      : dr
        ? Math.min(t.kind === 0 && n.n === 42 ? 0.085 : 2, b.duration)
        : d;
    if(modern&&!n.src&&dur>.001&&offset*rate<b.duration){
      // Natural decay and velocity layers; no artificial looping of one-shot piano.
      // Percussion gets bounded tails and a gentle highpass, preserving the recorded transient.
      const g=c.createGain(),a=g.gain,percussion=dr;
      const nominal=percussion?({38:.22,39:.13,42:.075,46:.30,49:1.55}[n.n]||.18):d;
      const held=Math.min(nominal,b.duration/rate-offset),tail=Math.min(percussion?.035:clamp(t.release,.01,2),Math.max(.002,b.duration/rate-offset-held));
      const attack=Math.min(held*.5,clamp(t.attack,.001,.12));
      const amount=(percussion?({38:.72,39:.58,42:.40,46:.31,49:.36}[n.n]||.4):.70)*vel;
      a.setValueAtTime(.00001,at);a.linearRampToValueAtTime(amount,at+attack);
      if(held>attack)a.linearRampToValueAtTime(amount*.85,at+held);
      a.exponentialRampToValueAtTime(.00001,at+held+tail);
      if(percussion){const filt=c.createBiquadFilter();filt.type='highpass';filt.frequency.value=n.n===38||n.n===39?160:4500;o.connect(filt).connect(g);}else o.connect(g);
      g.connect(bus);nodes.push(o);if(c===ac)o.onended=()=>o.done=true;o.start(at,offset*rate);o.stop(at+held+tail+.001);return;
    }
    if (dur > 0.001 && offset * rate < b.duration) {
      let g;
      if(n.src){
        // Keep a constant level across long recordings, including the final bars.
        g=c.createGain();g.connect(bus);
        const gain=g.gain, fi=clamp(num(n.fadeIn,0,30,.003)-offset,.001,dur*.5),
          fo=clamp(num(n.fadeOut,0,30,.006),.001,dur*.5);
        gain.setValueAtTime(0,at);
        gain.linearRampToValueAtTime(vel,at+fi);
        gain.setValueAtTime(vel,at+dur-fo);
        gain.linearRampToValueAtTime(0,at+dur);
      }else g=env(dr?t.mix*.98:.87,dur*.975,.002,dr?.02:rel);
      o.connect(g);
      nodes.push(o);
      if (c === ac) o.onended = () => (o.done = true);
      o.start(at, offset * rate);
      o.stop(at + dur + (n.src ? 0.01 : rel) + 0.02);
    }
    if (!dr || t.mix >= 1) return;
  }
  if (t.inst === "audio") return;
  if (dr) {
    let gain = 1 - (t.mix || 0) * 0.67;
    if (n.n === 36) {
      let o = c.createOscillator();
      o.frequency.setValueAtTime(175, at);
      o.frequency.exponentialRampToValueAtTime(49, at + 0.054);
      o.frequency.exponentialRampToValueAtTime(40, at + 0.28);
      sourceNode(o, env(gain * 1.1, 0.31, 0.001, 0.02, true), 0.34);
    } else {
      let sn = n.n === 38 || n.n === 39,
        len = sn ? 0.22 : n.n === 46 ? 0.18 : 0.073,
        buf = c.createBuffer(1, Math.ceil(c.sampleRate * len), c.sampleRate),
        a = buf.getChannelData(0),
        r = rand(31 + Math.floor(n.s * 10));
      for (let i = 0; i < a.length; i++) a[i] = 2 * r() - 1;
      let hp = c.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = sn ? 1100 : 5850;
      hp.connect(env(gain * (sn ? 0.8 : 0.51), len, 0.001, 0.02, true));
      let o = c.createBufferSource();
      o.buffer = buf;
      sourceNode(o, hp, len);
      if (sn) {
        let osc = c.createOscillator();
        osc.frequency.value = 188;
        sourceNode(osc, env(0.39 * gain, 0.135, 0.001, 0.05, true), 0.19);
      }
    }
    return;
  }
  let bass = t.kind === 1,
    f = hz(n.n),
    g = env(
      bass ? 0.67 : t.kind === 4 ? 0.27 : 0.47,
      d,
      t.attack,
      rel,
      !bass && t.kind !== 4,
    );
  for (let i = 0; i < 2; i++) {
    let o = c.createOscillator();
    o.type = i ? t.second : t.wave;
    o.frequency.value = f;
    o.detune.value = i ? t.detune : 0;
    if (n.glide) {
      o.frequency.setValueAtTime(f * 2 ** (n.glide / 12), at);
      o.frequency.exponentialRampToValueAtTime(f, at + Math.min(0.11, d * 0.5));
    }
    let amp = c.createGain();
    amp.gain.value = i ? (bass ? 0.14 : 0.29) : 0.77;
    if (i && t.inst === "fm") {
      o.frequency.value = f * 2.01;
      amp.gain.setValueAtTime(f * 1.4, at);
      amp.gain.exponentialRampToValueAtTime(0.05, at + d);
      amp.connect(g.carrier.frequency);
    } else {
      amp.connect(g);
      if (!i) g.carrier = o;
    }
    sourceNode(o, amp, d + rel);
  }
}
function schedule(
  c,
  x,
  b,
  start,
  end,
  when,
  first = false,
  click = false,
  boundary = Infinity,
) {
  const u = unit(x);
  x.tracks.forEach((t, i) => {
    let strip = b.strips[i];
    if (!strip) return;
    for (let z of x.sections) {
      let s = z.start * 16;
      if ((s >= start && s < end) || (first && z === secAt(x, start / 16)))
        strip.auto.gain.setValueAtTime(
          t.auto[z.start] ?? 1,
          when + Math.max(0, s - start) * u,
        );
    }
    if (t.duck)
      for (let kick of x.tracks[0].notes)
        if (!kick.muted && kick.n === 36 && kick.s >= start && kick.s < end) {
          let at = when + (kick.s - start) * u;
          strip.duck.gain.setValueAtTime(1 - t.duck * 0.82, at);
          strip.duck.gain.setTargetAtTime(1, at + 0.018, 0.062);
        }
    for (let n of t.notes) {
      if(n.muted)continue;
      let s = n.s + (Number.isInteger(n.s) && n.s % 2 ? x.swing : 0);
      if (
        s >= end ||
        (s < start && !(first && s + n.d > start && t.inst !== "drum"))
      )
        continue;
      voice(
        c,
        t,
        n.d + s > boundary ? { ...n, d: boundary - s } : n,
        when + Math.max(0, s - start) * u,
        strip.input,
        u,
        x,
        b.nodes,
        Math.max(0, start - s) * u,
      );
    }
  });
  if (click)
    for (let s = Math.ceil(start / 4) * 4; s < end; s += 4)
      voice(
        c,
        {
          inst: "synth",
          kind: 3,
          wave: "sine",
          second: "sine",
          detune: 0,
          attack: 0.001,
          release: 0.01,
          map: {},
        },
        { n: s % 16 ? 86 : 93, v: 0.69, d: 0.33 },
        when + (s - start) * u,
        b.master.input,
        u,
        x,
        b.nodes,
      );
}
function stop(reset = true) {
  token++;
  clearInterval(clock);
  live?.bus.dispose();
  live?.meter.disconnect();
  live = null;
  playing = false;
  stopSound();
  if (previewCursor !== null) {
    cursor = previewCursor;
    previewCursor = null;
  } else if (reset) cursor = bar * 16;
  transportUI();
}
async function play(x = p, from = cursor, to = bars(x) * 16, cycle = null, audition = false) {
  stop(false);
  // Capture before sample loading so cancellation also restores a paused position.
  if (audition) previewCursor = cursor;
  let ticket = token,
    c = context();
  await warm(x);
  if (token !== ticket) return;
  const meter = c.createGain(),
    lr = c.createChannelSplitter(2),
    left = c.createAnalyser(),
    right = c.createAnalyser();
  meter.connect(c.destination);
  meter.connect(lr);
  lr.connect(left, 0);
  lr.connect(right, 1);
  let bus = graph(c, x, meter),
    when = c.currentTime + 0.05,
    scheduled = from,
    first = true,
    U = unit(x),
    wrap = cycle !== null && loop,
    origin = from;
  playing = true;
  live = { bus, meter, x, cycle };
  let lap = 0;
  function tick() {
    if (ticket !== token) return;
    let raw = origin + (c.currentTime - when) / U;
    if (!wrap && raw >= to) {
      stop();
      return;
    }
    cursor = Math.max(origin, raw);
    if (wrap && cursor >= to) cursor = cycle + ((cursor - to) % (to - cycle));
    let until = raw + 0.23 / U;
    while (scheduled < until && (wrap || scheduled < to)) {
      let offset = wrap ? lap * (to - cycle) : 0,
        edge = to + offset,
        end = Math.min(edge, until);
      schedule(
        c,
        x,
        bus,
        scheduled - offset,
        end - offset,
        when + (scheduled - origin) * U,
        first,
        metro,
        to,
      );
      scheduled = end;
      first = false;
      if (end === edge) {
        if (!wrap) break;
        lap++;
        first = true;
      }
    }
    if (bus.nodes.length > 1500)
      for (let k = bus.nodes.length - 1; k >= 0; k--)
        if (bus.nodes[k].done) bus.nodes.splice(k, 1);
    transportUI(measure(left), measure(right));
  }
  tick();
  clock = setInterval(tick, 28);
}
function togglePlay() {
  if (playing) stop(false);
  else resumeRange();
}
function previewPart(x, start, end) {
  const pending = play(x, start, end, null, true), ticket = token;
  pending.catch(e => {
    if (ticket === token) stop();
    fail(e);
  });
}
function audioWav(buf, bits = 16) {
  if (![16,24,32].includes(bits)) throw Error("Unsupported WAV bit depth");
  const width=bits/8, n=buf.length, format=bits===32?3:1;
  if(n*width*2>0x7ffffff0)throw Error("WAV length limit");
  const head=format===3?58:44, b=new ArrayBuffer(head+n*width*2),v=new DataView(b);
  const put=(offset,s)=>[...s].forEach((a,i)=>v.setUint8(offset+i,a.charCodeAt(0)));
  put(0,"RIFF");put(8,"WAVEfmt ");put(head-8,"data");
  if(format===3){v.setUint16(36,0,true);put(38,"fact");v.setUint32(42,4,true);v.setUint32(46,n,true);}
  for(const [k,d] of [[4,b.byteLength-8],[16,format===3?18:16],[24,buf.sampleRate],[28,width*2*buf.sampleRate],[head-4,n*width*2]]) v.setUint32(k,d,true);
  for(const [k,d] of [[20,format],[22,2],[32,width*2],[34,bits]]) v.setUint16(k,d,true);
  for(let j=0;j<2;j++){
    const a=buf.getChannelData(buf.numberOfChannels===1?0:j);
    for(let i=0;i<n;i++){
      const offset=head+(i*2+j)*width, sample=Number.isFinite(a[i])?a[i]:0;
      if(bits===32)v.setFloat32(offset,sample,true);
      else if(bits===16)v.setInt16(offset,Math.round(clamp(sample,-1,1)*32767),true);
      else{
        const s=Math.round(clamp(sample,-1,1)*8388607);
        v.setUint8(offset,s&255);v.setUint8(offset+1,(s>>8)&255);v.setUint8(offset+2,(s>>16)&255);
      }
    }
  }
  return b;
}
// K weighting for 48 kHz, stereo block energies, absolute and relative gates
function analyzeMix(buf) {
  let peak = 0,
    clip = 0,
    h = 4800,
    E = new Float64Array(Math.ceil(buf.length / h));
  for (let j = 0; j < 2; j++) {
    let a = buf.getChannelData(j),
      v = 0,
      w = 0,
      u = 0,
      z = 0;
    for (let i = 0; i < a.length; i++) {
      let n = a[i];
      peak = Math.max(peak, Math.abs(n));
      if (Math.abs(n) >= 1) clip++;
      let y = 1.53512485958697 * n + v;
      v = -2.69169618940638 * n + 1.69065929318241 * y + w;
      w = 1.19839281085285 * n - 0.73248077421585 * y;
      let t = y + u;
      u = -2 * y + 1.99004745483398 * t + z;
      z = y - 0.99007225036621 * t;
      E[Math.floor(i / h)] += t * t;
    }
  }
  let blocks = [];
  for (let i = 3; i < Math.floor(buf.length / h); i++)
    blocks.push((E[i] + E[i - 1] + E[i - 2] + E[i - 3]) / (4 * h));
  let db = (n) => -0.691 + 10 * Math.log10(n);
  blocks = blocks.filter((a) => db(a) > -70);
  let gate = avg(blocks) / 10;
  return {
    peak: 20 * Math.log10(peak),
    clip,
    lufs: blocks.length ? db(avg(blocks.filter((a) => a >= gate))) : -Infinity,
  };
}
async function bounce(x, stem = -1, raw = false) {
  await warm(x);
  let c = new OfflineAudioContext(
      2,
      Math.ceil((bars(x) * 16 * unit(x) + 2) * 48000),
      48000,
    ),
    g = graph(c, x, c.destination, stem, raw);
  schedule(c, x, g, 0, bars(x) * 16, 0, true);
  return await c.startRendering();
}
