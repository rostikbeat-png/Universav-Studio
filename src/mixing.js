function showMixer() {
  tab = "studio";
  pane = "mix";
  if (panelState === "top") panelState = "both";
  render();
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
    peakHold = performance.now() + 1200;
  $("peak").textContent =
    peakHold > performance.now() ? tr("Пік до захисту!") : dbText(v);
  $("peak").classList.toggle("over", peakHold > performance.now());
  $("level").style.width = levelWidth(l);
  $("levelR").style.width = levelWidth(r);
  for (let i = -1; i < p.tracks.length; i++) {
    let level = i < 0 ? v : measure(live?.bus.strips[i]?.meter);
    for (let id of ["meter", "mixLevel"]) {
      let el = $(id + i);
      if (el) {
        el.style.height = levelWidth(level);
        el.classList.toggle("over", level > 0.999);
      }
    }
  }
}
function mixPanel() {
  $("body").innerHTML = `<div class="masteringEntry">${btn(language==="en"?"AI Mastering":"ШІ мастеринг","mastering.open()","primary",'id="masteringBtn"')}${p.master.processing?.enabled?'<small>'+ (language==='en'?'Mastering · ON':'Мастеринг · УВІМК.') +'</small>':''}</div><div id="mix">${[...p.tracks, p.master]
    .map((t, j) => {
      const master = t === p.master,
        i = master ? -1 : j,
        name = esc(t.name || tr("Майстер"));
      return `<div class="channel ${master ? "master" : ""}" style="--c:${colors[t.kind] || "#b9a1ff"}"><b>${name}</b>
 ${master ? `<small>${tr("Вихід · L / R")}</small>` : `<input type="range" min="-1" max="1" step=".01" value="${t.pan}" title="${tr("Панорама")}" aria-label="${tr("Панорама ·")} ${name}" ondblclick="adjust(${i},'pan',0);this.value=0" onchange="adjust(${i},'pan',+this.value)">`}
 <div class="fader"><input type="range" min="0" max="1.35" step=".01" value="${t.vol}" oninput="this.parentNode.nextElementSibling.textContent=dbText(+this.value)" onchange="adjust(${i},'vol',+this.value)" aria-label="${tr("Гучність ·")} ${name}"><div class="tinyLevel"><i id="mixLevel${i}"></i></div></div>
 <output class="mono">${dbText(t.vol)}</output><div class="flex laneActions">${master ? tr("Стерео") : controls(t, i)}</div>
 ${tool("mix", "masterEdit=" + master + ";" + (!master ? "sel=" + i + ";resetPick();" : "") + "pane='fx';render()", tr("Ефекти"), "fxBtn")}</div>`;
    })
    .join("")}</div>`;
}
