import { createScheduleIndex } from './core/schedule-index.ts';
import { amountRange, bars, ceilingOf, clipFades, createDeEsser, createDoubler, createDuck, createExpander,
  createFilter, createLimiter, createMovingClip, createMovingCrush, createMovingDrive, createUtility,
  crossEnvelope, curveLine, effectFrames, finalLimit, heardAt, inPath, isMoving, isSmoothLimit, keyFrames,
  lineAt, lineWindow, mixDelays, rackFrames, rand, removeDelay, secAt, songTail, sourceTrack, steadyMoment, stretch, unit,
  validMasterProcessing } from './offline-core.ts';

// The application wires the sample library and transport once, before the first session.
// The engine can also be loaded without a document, React or a running AudioContext.
let host;
export function connectAudio(inputs) {
  if (host) throw new Error('Audio already connected');
  host = inputs;
}

let ac,
  live,
  previewNode,
  playing = false,
  previewCursor = null,
  clock,
  token = 0,
  decoded = new Map(),
  processed = new Map();
const hz = (n) => 440 * 2 ** ((n - 69) / 12);
// The studio always works at the rate of its exports. At the rate of the device a 44.1 kHz output would have every file
// converted twice, the second time roughly: high notes became dirty. The browser converts the output for the device.
const RATE = 48000;
function context() {
  if (!ac) ac = new AudioContext({ sampleRate: RATE });
  if (ac.state === "suspended") ac.resume();
  return ac;
}
function bytes(s) {
  const text = atob(s), out = new Uint8Array(text.length);
  for (let i = 0; i < out.length; i++) out[i] = text.charCodeAt(i);
  return out;
}
function b64(u) {
  let s = "";
  for (let i = 0; i < u.length; i += 16000)
    s += String.fromCharCode(...u.subarray(i, i + 16000));
  return btoa(s);
}
async function decode(id) {
  if (!host.samples.bank[id]) throw Error(host.utils.tr("Немає запису ") + id);
  if (!decoded.has(id))
    decoded.set(
      id,
      context()
        .decodeAudioData(bytes(host.samples.bank[id].audio).buffer)
        .catch((e) => {
          decoded.delete(id);
          throw Error(host.utils.tr("Помилка декодування ") + host.samples.bank[id].name);
        }),
    );
  return decoded.get(id);
}
// A trimmed, stretched or tuned clip has a buffer of its own. The name of that buffer, null when the file plays as it is.
function clipId(n, x, b) {
  const start = n.from || 0, semi = n.shift || 0;
  if (!n.sync && !n.rev && !semi && !start && !n.to) return null;
  const end = n.to || b.duration;
  return [n.src, start, end, n.sync ? n.d * unit(x) : end - start, semi, n.rev].join(":");
}
// The sounds a prepared project needs: `files` as decoded and `clips` made from them, for as long as the project itself
// is in use. `cache`, `decoded` and `processed` are shared by all projects and lose what is not needed now, see
// releaseSounds(), so playback and a render that takes a while cannot rely on them.
const sounds = new WeakMap();
const madeClip = (id, x) => sounds.get(x)?.clips.get(id) ?? processed.get(id);
const fileOf = (id, x) => sounds.get(x)?.files.get(id) ?? cache[id];
// A minute of stereo is 23 MB. So much may stay that the open project does not need, and so much of made clips.
const SPARE = 256 * 2 ** 20;
const sizeOf = (buffers) => buffers.reduce((sum, b) => sum + b.length * b.numberOfChannels * 4, 0);
// Frees the sounds that neither the open project nor `x` needs, when they take more than `spare` bytes.
// A sound that is needed again is decoded again.
function releaseSounds(spare = 0, x) {
  if (spare && sizeOf(Object.values(cache)) <= spare) return;
  const keep = new Set([host.project(), x].flatMap((y) => y ? y.tracks.flatMap(host.samples.idsOf) : []));
  const extra = Object.keys(cache).filter((id) => !keep.has(id));
  if (spare && sizeOf(extra.map((id) => cache[id])) <= spare) return;
  for (const id of extra) delete cache[id];
  for (const id of [...decoded.keys()]) if (!keep.has(id)) decoded.delete(id);
  for (const id of [...processed.keys()]) if (!keep.has(id.split(":")[0])) processed.delete(id);
}
async function clipBuf(n, x) {
  const b = await decode(n.src), id = clipId(n, x, b);
  if (!id) return b;
  let made = madeClip(id, x);
  if (!made) {
    const start = n.from || 0, end = n.to || b.duration;
    made = stretch(b, start, end, n.sync ? n.d * unit(x) : end - start, n.shift || 0, n.rev,
      (options) => new AudioBuffer(options),
      () => Error(host.utils.tr("Некоректна тривалість кліпу")));
    processed.set(id, made);
    while (processed.size > 1 && (processed.size > 257 || sizeOf([...processed.values()]) > SPARE))
      processed.delete(processed.keys().next().value);
  }
  return made;
}
async function prepare(x) {
  const ids = host.utils.uniq(x.tracks.flatMap(host.samples.idsOf)), clips = new Map();
  const buffers = await Promise.all(ids.map(decode)), files = new Map(ids.map((id, i) => [id, buffers[i]]));
  for (let t of x.tracks) for (let n of t.notes) if (n.src) {
    const made = await clipBuf(n, x), id = clipId(n, x, files.get(n.src) ?? await decode(n.src));
    if (id) clips.set(id, made);
  }
  sounds.set(x, { files, clips });
  return files;
}
function clipKey(n, x) {
  const b = fileOf(n.src, x), id = clipId(n, x, b);
  return id && madeClip(id, x) || b;
}
let cache = {};
async function warm(x) {
  for (const [id, b] of await prepare(x)) cache[id] = b;
  releaseSounds(SPARE, x);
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
// The mastering stage works on the full mix only, never on a stem.
const masteringOn = (x, stem) => stem === -1 && validMasterProcessing(x.master.processing) && x.master.processing.enabled;
const delaysOf = (x, stem, rate, raw = false) =>
  mixDelays(x, stem, rate, masteringOn(x, stem) && x.master.processing.ratio > 1.01, raw);
function graph(c, x, dest, stem = -1, raw = false) {
  const delays = delaysOf(x, stem, c.sampleRate, raw), final = finalLimit(x.master.rack), limiters = [];
  // Parameters that follow an automation curve, see schedule(). Empty in a project without curves.
  const moves = [], keys = [], rate = c.sampleRate;
  // While a rack is built: its owner, frames from the scheduled time to the next effect, and what the amount drives.
  let owner, at = 0, amount = [];
  const follow = (points, params, range, late) => {
    for (const { param, map, bend, later = 0 } of params)
      moves.push({ points, param, map, range: bend ? range : 0, late: (late + later) / rate });
  };
  const newNodes = (src, fx) => {
    src.connect(fx.input);
    amount = fx.amount;
    if (fx.dispose) limiters.push(fx);
    return fx.output;
  };
  // With a curve the limiter works at full scale between two gains that move the ceiling.
  const movingLimit = (node, v) => {
    const before = c.createGain(), after = c.createGain();
    before.gain.value = 1 / ceilingOf(v);
    after.gain.value = ceilingOf(v);
    before.connect(node.input);
    node.output.connect(after);
    return { input: before, output: after, amount: [{ param: before.gain, map: v => 1 / ceilingOf(v), bend: true },
      { param: after.gain, map: ceilingOf, later: node.frames }] };
  };
  const smoothLimit = (v, channels = 2) => {
    const node = createLimiter(c, v, channels);
    limiters.push(node);
    return node;
  };
  // The panner plays a mono track 3 dB lower than a stereo one, so a limiter must keep a mono track mono.
  const monoBefore = (f) => {
    const t = x.tracks.find((t) => t.rack.includes(f));
    if (!t || t.rack.slice(0, t.rack.indexOf(f)).some((e) => (e.id === 'comp' || e.id === 'double') && inPath(e))) return false;
    return t.notes.every((n) => {
      const id = host.samples.noteSample(t, n), b = id && fileOf(id, x) && (n.src ? clipKey(n, x) : fileOf(id, x));
      return n.muted || !b || b.numberOfChannels === 1;
    });
  };
  let nodes = [],
    ir,
    limiter = false,
    insert = (src, f) => {
      let v = f.v;
      if (!inPath(f)) return src;
      if (f === final) return src;
      if (isSmoothLimit(f)) {
        const node = smoothLimit(isMoving(f) ? 1 : v, monoBefore(f) ? 1 : 2);
        if (isMoving(f)) return newNodes(src, movingLimit(node, v));
        src.connect(node.input);
        return node.output;
      }
      switch (f.id) {
        case 'duck': {
          const source = sourceTrack(x, f);
          if (source < 0) return src;
          const rest = owner === x.master ? [] : owner.rack.slice(owner.rack.indexOf(f) + 1);
          const duck = createDuck(c, f, keyFrames(at, rackFrames(rest, rate), stem < 0 ? delays.tracks[source] : 0,
            rackFrames(x.tracks[source].rack, rate)));
          keys.push({ source, node: duck.key });
          return newNodes(src, duck);
        }
        case 'deess': return newNodes(src, createDeEsser(c, f));
        case 'denoise': return newNodes(src, createExpander(c, f));
        case 'filter': return newNodes(src, createFilter(c, f));
        case 'util': return newNodes(src, createUtility(c, f, monoBefore(f)));
        case 'double': return newNodes(src, createDoubler(c, f, monoBefore(f)));
      }
      if (isMoving(f)) switch (f.id) {
        case 'drive': return newNodes(src, createMovingDrive(c));
        case 'crush': return newNodes(src, createMovingCrush(c));
        case 'limit': return newNodes(src, createMovingClip(c));
      }
      if(f.id==='eq8'){
        let prev=src;
        [60,120,250,500,1000,2000,4000,8000].forEach((freq,i)=>{
          const gain=f.gains?.[i]||0;
          if(!gain)return;
          const eq=c.createBiquadFilter();eq.type=i===0?'lowshelf':i===7?'highshelf':'peaking';
          eq.frequency.value=freq;eq.gain.value=host.utils.clamp(gain,-12,12);eq.Q.value=1.35;
          amount.push({param:eq.gain,map:v=>host.utils.clamp(gain,-12,12)*v});
          prev.connect(eq);prev=eq;
        });
        return prev;
      }
      if(['lowpass','highpass'].includes(f.id)){
        const filter=c.createBiquadFilter();filter.type=f.id;
        filter.frequency.value=20*1000**host.utils.clamp(v,0,1);filter.Q.value=.707;
        if(isMoving(f)){
          filter.frequency.value=20;
          amount=[{param:filter.detune,map:v=>1200*Math.log2(1000)*v}];
        }
        src.connect(filter);return filter;
      }
      let n;
      switch (f.id) {
        case "eq":
          n = c.createBiquadFilter();
          n.type = "highshelf";
          n.frequency.value = 1700;
          n.gain.value = v;
          amount = [{ param: n.gain, map: (v) => v }];
          break;
        case "comp":
          n = c.createDynamicsCompressor();
          n.threshold.value = -10 - 24 * v;
          n.ratio.value = 1 + 9 * v;
          n.attack.value = 0.008;
          n.release.value = 0.14;
          amount = [{ param: n.threshold, map: (v) => -10 - 24 * v }, { param: n.ratio, map: (v) => 1 + 9 * v }];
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
              ? host.utils.clamp(a, -v, v)
              : f.id === "crush"
                ? Math.round(a * steps) / steps
                : Math.tanh(a * gain) / Math.sqrt(gain);
          });
          break;
        default: {
          let back = c.createGain(),
            wet = c.createGain();
          wet.gain.value = v * 0.7;
          amount = [{ param: wet.gain, map: (v) => v * 0.7 }];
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
  const place = (src, f) => {
    if (f === final) return src;
    amount = [];
    const out = insert(src, f), [min, max] = amountRange(f.id);
    if (isMoving(f)) follow(() => f.curve, amount, max - min, at);
    at += effectFrames(f, rate);
    return out;
  };
  function strip(t, d, wait = 0, start = wait) {
    let input = c.createGain(),
      synth = input,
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
    // Keep this track level with tracks that have a compressor or a smooth limiter: samples and clips start
    // later by `wait`, synthesized sound goes through a delay line. A clip cannot use the line: Chrome drops
    // what is inside a DelayNode when a stereo clip ends. A synthesized kick cannot start later: in Chrome
    // its phase depends on the place inside a block of 128 frames, so it would sound different.
    if (wait) {
      synth = c.createDelay(1);
      synth.channelCount = 1;
      synth.channelCountMode = 'explicit';
      synth.delayTime.value = wait / c.sampleRate;
      synth.connect(input);
    }
    owner = t;
    at = start;
    let body = t.rack.reduce(place, cut).connect(auto).connect(duck);
    if (t.curves?.vol) {
      const curve = c.createGain();
      body = body.connect(curve);
      follow(() => t.curves?.vol, [{ param: curve.gain, map: (v) => v }], 0, at);
    }
    if (t.curves?.pan) follow(() => t.curves?.pan, [{ param: pan.pan, map: (v) => v }], 0, at);
    body
      .connect(vol)
      .connect(pan)
      .connect(d);
    let meter;
    if (c === ac) {
      meter = c.createAnalyser();
      meter.fftSize = 2048;
      pan.connect(meter);
    }
    return { input, synth, wait: wait / c.sampleRate, auto, duck, vol, pan, meter, cut };
  }
  // The source of a sidechain that is not part of a stem: only its raw sound is needed.
  function keyStrip(t) {
    const input = c.createGain(), cut = c.createBiquadFilter();
    cut.frequency.value = t.cut;
    cut.Q.value = 0.15;
    input.connect(cut);
    return { input, synth: input, wait: 0, auto: c.createGain(), duck: c.createGain(), cut };
  }
  // The smooth limiter of the master is the output stage. Other projects keep the soft saturation.
  let last = final && !raw && smoothLimit(isMoving(final) ? 1 : final.v);
  if (last && isMoving(final)) {
    const [min, max] = amountRange('limit'), frames = last.frames;
    last = movingLimit(last, final.v);
    follow(() => final.curve, last.amount, max - min, delays.total - frames);
  }
  let output = last ? last.input : c.createWaveShaper();
  if (last) last.output.connect(dest);
  else {
    output.curve = Float32Array.from({ length: 4097 }, (_, i) => {
      let a = i / 2048 - 1;
      return Math.abs(a) < 0.8
        ? a
        : Math.sign(a) * (0.8 + 0.15 * Math.tanh((Math.abs(a) - 0.8) / 0.15));
    });
    output.connect(dest);
  }
  // Dedicated mastering stage, post existing master rack/fader. Never stack.
  let target=raw?dest:output, proc=x.master.processing;
  if(masteringOn(x,stem)){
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
  let master = strip(x.master, target, 0, delays.aligned),
    strips = x.tracks.map((t, i) => {
      if (stem >= 0 && i !== stem) return null;
      let b = strip(t, master.input, delays.tracks[i]);
      if (stem < 0 && !audible(x, t)) b.vol.gain.value = 0;
      return b;
    });
  for (const { source, node } of keys) (strips[source] ??= keyStrip(x.tracks[source])).cut.connect(node);
  return {
    stem,
    moves,
    strips,
    master,
    nodes,
    // Seconds from the scheduled time to the track faders and to the output.
    aligned: delays.aligned / c.sampleRate,
    delay: delays.total / c.sampleRate,
    dispose() {
      nodes.forEach((n) => {
        try {
          n.stop();
        } catch {}
      });
      // A meter that stays connected keeps its whole track working after stop. A graph of one track has no other strips.
      strips.forEach((strip) => strip?.meter && strip.pan.disconnect());
      master.pan.disconnect();
      output.disconnect();
      limiters.forEach((n) => n.dispose());
    },
  };
}
function audible(x, t) {
  return !t.mute && (!x.tracks.some((y) => y.solo) || t.solo);
}
// The level a sound starts from. A gain is 1 until its first event, and an event can fall a rounding error
// after the first frame of the source: then that frame plays at full level, a click when a clip does not
// begin with silence. So the level is also set a moment earlier, when nothing plays yet.
function startLevel(gain, value, at) {
  gain.setValueAtTime(value, Math.max(0, at - 0.0005));
  gain.setValueAtTime(value, at);
}
// `samples` is another start and input for sample files and clips, see strip().
// `cross` holds the crossfades of a clip in steps and its full length, see core/crossfade.ts.
function voice(c, t, n, time, bus, u, x, nodes, offset = 0, samples = null, cross = null) {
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
    startLevel(a, 0.00001, at);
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
  const profile=t.soundProfile,modern=profile&&host.samples.soundProfiles.includes(profile),zone=host.samples.trapZone(t,n);
  // Dedicated short electronic kick and pitched sub, with separate envelopes and no hard clipping.
  // Keep the legacy voice path intact for every non-profile project and imported audio clip.
  if(!n.src&&profile==='trap-drums'&&t.inst==='drum'&&n.n===36&&!t.map[n.n]){
    const o=c.createOscillator(),g=c.createGain();
    o.frequency.setValueAtTime(142,at);o.frequency.exponentialRampToValueAtTime(53,at+.035);o.frequency.exponentialRampToValueAtTime(47,at+.10);
    startLevel(g.gain,.00001,at);g.gain.linearRampToValueAtTime(vel*.83,at+.003);
    g.gain.exponentialRampToValueAtTime(Math.max(.00005,vel*.12),at+.085);g.gain.exponentialRampToValueAtTime(.00001,at+.17);g.connect(bus);
    sourceNode(o,g,.18);return;
  }
  if(!n.src&&profile==='trap-808'&&t.inst==='synth'){
    const o=c.createOscillator(),g=c.createGain(),f=hz(n.n);
    o.frequency.setValueAtTime(n.glide?f*2**(n.glide/12):f,at);
    if(n.glide)o.frequency.exponentialRampToValueAtTime(f,at+Math.min(.11,d*.5));
    const a=host.utils.clamp(t.attack,.002,.025),r=host.utils.clamp(t.release,.01,.3),amp=vel*.76;
    startLevel(g.gain,.00001,at);g.gain.linearRampToValueAtTime(amp,at+Math.min(a,d*.5));
    g.gain.exponentialRampToValueAtTime(Math.max(.00005,amp*.72),at+d);g.gain.exponentialRampToValueAtTime(.00001,at+d+r);
    const sat=c.createWaveShaper();sat.curve=Float32Array.from({length:1025},(_,i)=>Math.tanh((i/512-1)*1.6)/Math.tanh(1.6));sat.oversample='2x';
    o.connect(sat);sat.connect(g).connect(bus);nodes.push(o);if(c===ac)o.onended=()=>o.done=true;o.start(at);o.stop(at+d+r+.01);return;
  }
  let id = host.samples.noteSample(t,n);
  const file = id && fileOf(id, x);
  if (file) {
    const synth = [at, bus];
    if (samples) [at, bus] = samples;
    let o = c.createBufferSource(),
      b = n.src ? clipKey(n, x) : file;
    o.buffer = b;
    let rate = n.src || t.map[n.n] ? 1 : 2 ** ((n.n - (zone?.root ?? host.samples.bank[id].n ?? 60)) / 12);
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
      const held=Math.min(nominal,b.duration/rate-offset),tail=Math.min(percussion?.035:host.utils.clamp(t.release,.01,2),Math.max(.002,b.duration/rate-offset-held));
      const attack=Math.min(held*.5,host.utils.clamp(t.attack,.001,.12));
      const amount=(percussion?({38:.72,39:.58,42:.40,46:.31,49:.36}[n.n]||.4):.70)*vel;
      startLevel(a,.00001,at);a.linearRampToValueAtTime(amount,at+attack);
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
        if (cross) {
          const seconds = (steps) => steps === undefined ? undefined : steps * u;
          const [head, ...rest] = crossEnvelope({ length: Math.min(cross.d * u, b.duration),
            fadeIn: host.utils.num(n.fadeIn, .001, 30, .003), fadeOut: host.utils.num(n.fadeOut, .001, 30, .006),
            crossIn: seconds(cross.crossIn), crossOut: seconds(cross.crossOut) }, offset, dur);
          startLevel(g.gain, head.g * vel, at);
          for (const p of rest) g.gain.linearRampToValueAtTime(p.g * vel, at + p.t);
        } else {
        const gain=g.gain, fi=host.utils.clamp(host.utils.num(n.fadeIn,0,30,.003)-offset,.001,dur*.5),
          fo=host.utils.clamp(host.utils.num(n.fadeOut,0,30,.006),.001,dur*.5);
        startLevel(gain,0,at);
        gain.linearRampToValueAtTime(vel,at+fi);
        gain.setValueAtTime(vel,at+dur-fo);
        gain.linearRampToValueAtTime(0,at+dur);
        }
      }else g=env(dr?t.mix*.98:.87,dur*.975,.002,dr?.02:rel);
      o.connect(g);
      nodes.push(o);
      if (c === ac) o.onended = () => (o.done = true);
      o.start(at, offset * rate);
      o.stop(at + dur + (n.src ? 0.01 : rel) + 0.02);
    }
    if (!dr || t.mix >= 1) return;
    [at, bus] = synth;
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
// One automated parameter between two positions. The curve is read again after every edit.
function movePart(m, start, end, time, u, first) {
  const points = m.points();
  if (!points?.length) return;
  if (m.from !== points || m.u !== u) {
    m.from = points;
    m.u = u;
    m.line = curveLine(points, u, m.map, m.range);
  }
  if (first) {
    const value = lineAt(m.line, start);
    // Before the first event a parameter has its own value, also for a frame when the time is rounded.
    if (!m.started) m.param.value = value;
    m.started = true;
    m.param.setValueAtTime(value, time);
  }
  for (const p of lineWindow(m.line, start, end)) m.param.linearRampToValueAtTime(p.y, time + (p.s - start) * u);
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
  index = null,
  // The position that sounds at `when`. A render counts from its first note, not from the window: a sum of two
  // rounded times can land one frame away.
  origin = start,
) {
  const u = unit(x), late = when + b.aligned;
  const section = first ? secAt(x, start / 16) : null;
  // Section boundaries are common to all strips. Only the gain is track-specific.
  const automation = [];
  for (const z of x.sections) {
    const s = z.start * 16;
    if ((s >= start && s < end) || z === section)
      automation.push({ bar: z.start, at: late + (Math.max(start, s) - origin) * u });
  }
  for (const m of b.moves ?? []) movePart(m, start, end, when + m.late + (start - origin) * u, u, first);
  let kicks;
  x.tracks.forEach((t, i) => {
    const strip = b.strips[i];
    if (!strip) return;
    for (const change of automation)
      strip.auto.gain.setValueAtTime(t.auto[change.bar] ?? 1, change.at);
    if (t.duck) {
      // The sidechain follows the original kick positions, before swing.
      if (!kicks) {
        kicks = [];
        const drums = x.tracks[0].notes;
        for (const k of index ? index.candidates(drums, start, end) : drums.keys()) {
          const kick = drums[k];
          if (!kick.muted && kick.n === 36 && kick.s >= start && kick.s < end)
            kicks.push(late + (kick.s - origin) * u);
        }
      }
      for (const at of kicks) {
        strip.duck.gain.setValueAtTime(1 - t.duck * 0.82, at);
        strip.duck.gain.setTargetAtTime(1, at + 0.018, 0.062);
      }
    }
    const fades = t.inst === "audio" ? clipFades(t.notes) : undefined;
    // A seek or loop restart can resume a long note from any earlier bar.
    const positions = index && !first ? index.candidates(t.notes, start, end, x.swing) : t.notes.keys();
    for (const k of positions) {
      const n = t.notes[k];
      if(n.muted)continue;
      let s = n.s + (Number.isInteger(n.s) && n.s % 2 ? x.swing : 0);
      if (
        s >= end ||
        (s < start && !(first && s + n.d > start && t.inst !== "drum"))
      )
        continue;
      const at = when + (Math.max(start, s) - origin) * u;
      voice(
        c,
        t,
        n.d + s > boundary ? { ...n, d: boundary - s } : n,
        at,
        strip.synth,
        u,
        x,
        b.nodes,
        Math.max(0, start - s) * u,
        [at + strip.wait, strip.input],
        fades?.has(n) ? { ...fades.get(n), d: n.d } : null,
      );
    }
  });
  if (click)
    for (let s = Math.ceil(start / 4) * 4; s < end; s += 4)
      clickAt(c, x, b, s, late + (s - origin) * u, click);
}
const clickTrack = { inst: "synth", kind: 3, wave: "sine", second: "sine", detune: 0, attack: 0.001, release: 0.01, map: {} };
// One beat of the metronome. `true` instead of settings gives the defaults.
function clickAt(c, x, b, s, at, { volume = 0.69, accent = true }) {
  voice(c, clickTrack, { n: accent && s % 16 === 0 ? 93 : 86, v: volume, d: 0.33 }, at, b.master.input, unit(x), x, b.nodes);
}
// Notes recorded in earlier laps of a loop sound in the next ones before they are saved.
function scheduleTake(c, x, b, take, start, end, when, lap) {
  const u = unit(x), strip = b.strips[take.track];
  for (const n of take.notes) {
    const s = n.s + (Number.isInteger(n.s) && n.s % 2 ? x.swing : 0);
    if (n.lap >= lap || s < start || s >= end) continue;
    const at = when + (s - start) * u;
    voice(c, x.tracks[take.track], n, at, strip.synth, u, x, b.nodes, 0, [at + strip.wait, strip.input]);
  }
}
// The graph of a song that has ended while its echo still sounds.
let ringing = null;
function silenceRing() {
  if (!ringing) return;
  clearTimeout(ringing.timer);
  ringing.close();
  ringing = null;
}
// `ring`: seconds that the last sounds and the effects may go on. Whatever starts or stops playback ends them.
function stop(reset = true, ring = 0) {
  token++;
  clearInterval(clock);
  silenceRing();
  if (live) {
    const { bus, meter, split } = live, close = () => { bus.dispose(); meter.disconnect(); split.disconnect(); };
    if (ring) ringing = { close, timer: setTimeout(silenceRing, ring * 1000) };
    else close();
  }
  live = null;
  playing = false;
  host.stopPreview();
  if (previewCursor !== null) {
    host.playback.cursor = previewCursor;
    previewCursor = null;
  } else if (reset) host.playback.cursor = host.resetPosition();
  host.onStop();
}
// `round`: the part goes round also when the loop of the transport is off, and its first pass has a click.
async function play(x = host.project(), from = host.playback.cursor, to = bars(x) * 16, cycle = null, audition = false, countIn = 0, round = false) {
  stop(false);
  // Capture before sample loading so cancellation also restores a paused position.
  if (audition) previewCursor = host.playback.cursor;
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
  const index = createScheduleIndex(x.tracks);
  let bus = graph(c, x, meter),
    // The count-in lies before the first beat, so the position and a take do not move.
    when = c.currentTime + 0.05 + countIn * unit(x),
    scheduled = from,
    first = true,
    U = unit(x),
    wrap = cycle !== null && (round || host.playback.loop),
    origin = from;
  // The position after `raw` steps: it waits for the first sound, and a loop goes back to its start.
  const place = (raw) => {
    const at = Math.max(origin, raw);
    return wrap && at >= to ? cycle + ((at - to) % (to - cycle)) : at;
  };
  // The position is the place that is heard. A sound leaves the speakers later than the audio clock says: after the
  // effects that look ahead and the way through the device.
  const heard = () => heardAt(c, when + bus.delay), passed = () => performance.now() / 1000 - heard(), begin = steadyMoment();
  playing = true;
  live = { bus, meter, split: lr, x, cycle, when, invalidateNotes: index.invalidate, near: index.candidates,
    position: () => Math.min(to, place(origin + passed() / U)),
    // For a display that moves on its own: the way in steps, the milliseconds of a step and the moment when the first
    // sound is heard, on the clock of the page.
    path: { from: origin, first: wrap ? cycle : origin, end: to, loops: wrap, step: U * 1000 },
    began: () => begin(heard() * 1000) };
  for (let s = 0; s < countIn; s += 4)
    clickAt(c, x, bus, s, when + bus.aligned - (countIn - s) * U, host.playback.click ?? true);
  let lap = 0;
  function tick() {
    if (ticket !== token) return;
    let raw = origin + (c.currentTime - when) / U;
    if (!wrap && origin + passed() / U >= to) {
      // A part of the song ends at its border, the song itself fades out as in the exported file.
      stop(true, to >= bars(x) * 16 ? songTail(x) + bus.delay : 0);
      return;
    }
    host.playback.cursor = live.position();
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
        (host.playback.metro || round && !lap) && (host.playback.click ?? true),
        to,
        index,
      );
      for (const take of live.takes ?? []) scheduleTake(c, x, bus, take, scheduled - offset, end - offset, when + (scheduled - origin) * U, lap);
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
    host.onLevels(left, right);
  }
  tick();
  clock = setInterval(tick, 28);
}
function togglePlay() {
  if (playing) {
    // The timer has seen the position up to 28 ms ago, and the line has moved on since.
    if (live) host.playback.cursor = live.position();
    stop(false);
  } else host.resume();
}
function previewPart(x, start, end) {
  const pending = play(x, start, end, null, true), ticket = token;
  pending.catch(e => {
    if (ticket === token) stop();
    host.onError(e);
  });
}
// Renders the notes between two positions into a graph of an OfflineAudioContext. The browser looks at every scheduled
// sound in every block of 128 frames, also long before it begins. So the notes come two bars at a time, a moment before
// they are needed. A browser that cannot pause a render gets all of them at once: slower, the same sound.
const RENDER_STEP = 32, RENDER_AHEAD = 0.1;
async function renderNotes(c, x, g, from, to, boundary = Infinity) {
  const u = unit(x), step = typeof c.suspend === "function" ? RENDER_STEP : to - from;
  const part = (start) =>
    schedule(c, x, g, start, Math.min(to, start + step), 0, start === from, false, boundary, null, from);
  let failure;
  part(from);
  for (let start = from + step; start < to; start += step) {
    const block = Math.floor((((start - from) * u - RENDER_AHEAD) * c.sampleRate) / 128);
    c.suspend((block * 128) / c.sampleRate).then(() => {
      try { if (!failure) part(start); }
      catch (error) { failure = error; }
      // Always goes on, a render that stays paused would never end.
      return c.resume();
    }).catch((error) => { failure ??= error; });
  }
  const buffer = await c.startRendering();
  if (failure) throw failure;
  return buffer;
}
// The full mix between two positions, from silence at the first one.
async function bounceRange(x, from, to) {
  await warm(x);
  const rate = RATE, delay = delaysOf(x, -1, rate).total;
  const c = new OfflineAudioContext(2, Math.ceil((to - from) * unit(x) * rate) + delay, rate), g = graph(c, x, c.destination);
  const buffer = await renderNotes(c, x, g, from, to, to);
  removeDelay(buffer, delay);
  return buffer;
}
// `tail`: seconds after the last bar.
async function bounce(x, stem = -1, raw = false, tail = songTail(x)) {
  await warm(x);
  let c = new OfflineAudioContext(
      2,
      Math.ceil((bars(x) * 16 * unit(x) + tail) * RATE),
      RATE,
    ),
    g = graph(c, x, c.destination, stem, raw);
  const buffer = await renderNotes(c, x, g, 0, bars(x) * 16);
  removeDelay(buffer, delaysOf(x, stem, c.sampleRate, raw).total);
  return buffer;
}

// ---- Notes played by hand
// While the transport stands still a played track has a graph of its own: its effects, its fader and the master.
let monitor = null;
const MONITOR_IDLE = 8000;
function handStrip(c, x, index, key) {
  if (playing && live?.x === x) return [live.bus.strips[index], null];
  if (monitor?.key !== key) {
    // The tail of the previous sound may finish.
    if (monitor) { clearTimeout(monitor.timer); setTimeout(monitor.bus.dispose, MONITOR_IDLE / 2); }
    monitor = { key, held: 0, timer: 0, bus: graph(c, x, c.destination, index) };
  }
  clearTimeout(monitor.timer);
  monitor.held++;
  return [monitor.bus.strips[index], monitor];
}
// Starts a note that sounds until endNote(). `key` changes when the track has to be built again.
// Drums are single hits and end by themselves. Other notes end after a while too, so nothing can hang.
function beginNote(x, index, n, v, key) {
  const c = context(), t = x.tracks[index], note = { n, v, s: 0, d: 1 }, id = host.samples.noteSample(t, note);
  const held = { drum: t.inst === "drum", tail: host.utils.clamp(t.release, 0.02, 2), nodes: [], gate: null, over: false };
  const start = () => {
    if (held.over && !held.drum) return;
    const [strip, own] = handStrip(c, x, index, key);
    held.monitor = own;
    held.gate = c.createGain();
    held.gate.connect(strip.input);
    if (!held.drum) note.d = (t.kind === 1 || t.kind === 4 ? 30 : 8) / unit(x);
    voice(c, t, note, c.currentTime, held.gate, unit(x), x, held.nodes);
    if (held.over) leaveMonitor(held);
  };
  if (!id || cache[id]) start();
  else decode(id).then((b) => { cache[id] = b; start(); }).catch(host.onError);
  return held;
}
function leaveMonitor(held) {
  const own = held.monitor;
  held.monitor = null;
  if (!own || --own.held) return;
  own.timer = setTimeout(() => {
    own.bus.dispose();
    if (monitor === own) monitor = null;
  }, MONITOR_IDLE);
}
function endNote(held) {
  if (held.over) return;
  held.over = true;
  if (!held.gate) return;
  leaveMonitor(held);
  if (held.drum) return;
  const now = ac.currentTime, gain = held.gate.gain;
  gain.setValueAtTime(1, now);
  gain.exponentialRampToValueAtTime(0.00001, now + held.tail);
  for (const node of held.nodes) node.stop(now + held.tail + 0.01);
}

export { ac, audible, b64, beginNote, bounce, bounceRange, bytes, cache, clipBuf, context, decode, decoded,
  delaysOf, endNote, graph, live, play, playing, preview, previewNode, previewPart, releaseSounds, renderNotes, schedule, silencePreview,
  stop, togglePlay, voice, warm };
