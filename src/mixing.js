import { refreshProject } from './workspace.js';
import { live } from './audio.js';
import { dbText } from './desktop.js';
import { tr } from './i18n.js';
import { $, clamp } from './music.js';
import { showPane } from './roll.js';
import { documentStore, editorNavigation, layoutState } from './state.js';
import { notifyViews } from './view-store.js';

function showMixer() {
  editorNavigation.tab = "studio";
  editorNavigation.pane = "mix";
  if (editorNavigation.panelState === "top") editorNavigation.panelState = "both";
  refreshProject();
}
function levelWidth(v) {
  return (
    (clamp((20 * Math.log10(v || 1e-6) + 54) / 54, 0, 1) * 100).toFixed(2) + "%"
  );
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
  $("level").style.width = levelWidth(l);
  $("levelR").style.width = levelWidth(r);
  for (let i = -1; i < documentStore.project.tracks.length; i++) {
    const shown = [$("meter" + i), $("mixLevel" + i)].filter(Boolean);
    if (!shown.length) continue; // Nobody sees this level, so do not measure it.
    const level = i < 0 ? v : measure(live?.bus.strips[i]?.meter);
    for (const el of shown) {
      el.style.height = levelWidth(level);
      el.classList.toggle("over", level > 0.999);
    }
  }
}
function mixPanel() {
  notifyViews();
  showPane('<studio-mixer style="display:contents"></studio-mixer>');
}

export { measure, mixPanel, showMaster, showMixer };
