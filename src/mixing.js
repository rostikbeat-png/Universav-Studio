import { refreshProject } from './workspace.js';
import { live } from './audio.js';
import { dbText } from './desktop.js';
import { tr } from './i18n.js';
import { $ } from './music.js';
import { createMeter, moveMeter } from './offline-core.ts';
import { showPane } from './roll.js';
import { documentStore, editorNavigation, layoutState } from './state.js';
import { notifyViews } from './view-store.js';

function showMixer() {
  editorNavigation.tab = "studio";
  editorNavigation.pane = "mix";
  if (editorNavigation.panelState === "top") editorNavigation.panelState = "both";
  refreshProject();
}
function measure(a) {
  if (!a) return 0;
  let d = (a.samples ??= new Float32Array(a.fftSize));
  a.getFloatTimeDomainData(d);
  let pk = 0;
  for (let i = 0; i < d.length; i++) pk = Math.max(pk, Math.abs(d[i]));
  return pk;
}
function showMaster(l, r) {
  let v = Math.max(l, r);
  if (v >= 0.999 || measure(live?.bus.master.meter) >= 0.999)
    layoutState.peakHold = performance.now() + 1200;
  $("peak").textContent =
    layoutState.peakHold > performance.now() ? tr("Пік до захисту!") : dbText(v);
  $("peak").classList.toggle("over", layoutState.peakHold > performance.now());
  const now = performance.now() / 1000;
  if (!live && calm()) meters.clear();
  let moving = showLevel("left", l, now, [$("level")], true);
  moving = showLevel("right", r, now, [$("levelR")], true) || moving;
  for (let i = -1; i < documentStore.project.tracks.length; i++) {
    // After a stop all of them go down, also those that are scrolled away.
    const bars = [$("meter" + i), $("mixLevel" + i)].filter((bar) => bar && !(live && away.has(bar)));
    if (!bars.length) continue; // Nobody sees this level, so do not measure it.
    moving = showLevel(i, i < 0 ? v : measure(live?.bus.strips[i]?.meter), now, bars) || moving;
  }
  // After a stop nobody brings new levels, so the meters come down on their own.
  if (moving && !live) falling ??= requestAnimationFrame(() => {
    falling = null;
    // The studio can be left for the home page in the meantime.
    if ($("play")) showMaster(0, 0);
  });
}
const meters = new Map(), drawn = new WeakMap(), calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
let falling = null, sight = null;
// Meters that are scrolled out of sight.
const away = new WeakSet();
function watch(bar) {
  sight ??= new IntersectionObserver((list) => {
    for (const { target, isIntersecting } of list) isIntersecting ? away.delete(target) : away.add(target);
  });
  sight.observe(bar);
}
const inSight = (bar) => !away.has(bar);
// One level in one or two places. The bar is always full size and only a part of it is seen: the page is not laid out again.
function showLevel(key, level, now, bars, across) {
  let meter = meters.get(key);
  if (!meter) meters.set(key, meter = createMeter());
  // Half a percent is less than a pixel of the longest meter.
  const moving = moveMeter(meter, level, now), part = (place) => Math.round(200 - 200 * place) / 2,
    empty = part(meter.place), mark = part(meter.mark), over = now < meter.overUntil;
  for (const el of bars) {
    let old = drawn.get(el);
    if (!old) {
      drawn.set(el, old = {});
      watch(el);
    }
    if (old.empty !== empty) el.style.clipPath = across ? "inset(0 " + empty + "% 0 0)" : "inset(" + empty + "% 0 0)";
    if (old.mark !== mark) el.nextElementSibling.style.transform = across ? "translateX(-" + mark + "%)" : "translateY(" + mark + "%)";
    if (old.over !== over) el.nextElementSibling.classList.toggle("over", over);
    Object.assign(old, { empty, mark, over });
  }
  return moving;
}
function mixPanel() {
  notifyViews();
  showPane('<studio-mixer style="display:contents"></studio-mixer>');
}

export { inSight, measure, mixPanel, showMaster, showMixer };
