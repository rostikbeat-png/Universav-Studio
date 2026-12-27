// View preferences never enter the project or its undo history.
let browserVisible = pref("browser8", true), drawer = false,
  browserWidth = pref("browserWidth8", 218), producerWidth = pref("producerWidth8", 336),
  soundFilter = "", soundGroup = "", soundPage = 0, previewTicket = 0;

function toggleBrowser() {
  mobileOpen = false;
  if (compact()) drawer = !drawer;
  else remember("browser8", browserVisible = !browserVisible);
  stopSound();
  render();
}
function resizeSide(e, left) {
  const handle = e.currentTarget;
  e.preventDefault();
  handle.setPointerCapture(e.pointerId);
  handle.onpointermove = a => {
    const px=leftProducer&&!compact()?innerWidth-a.clientX:a.clientX;
    if (left) browserWidth = clamp(px,208,Math.min(390,innerWidth*.22));
    else producerWidth = clamp(innerWidth-px,288,Math.min(480,innerWidth*.29));
    layoutPanels();
    transportUI();
  };
  handle.onlostpointercapture = () => {
    handle.onpointermove = null;
    remember(left?"browserWidth8":"producerWidth8",left?browserWidth:producerWidth);
  };
}
function stopSound() {
  if(typeof mastering!=="undefined")mastering.stop();
  previewTicket++;
  silencePreview();
  cancelOnlinePreview();
}
async function hearSound(id) {
  stopSound();
  const ticket = previewTicket, b = await decode(id);
  if (ticket === previewTicket) preview(b);
}
function paintBrowser() {
  $("browser").innerHTML = '<studio-browser-head style="display:contents"></studio-browser-head>' +
    '<studio-sound-tabs style="display:contents"></studio-sound-tabs>' +
    '<small class="destination">' + (sel + 1) + ' · ' + esc(current().name) + ' · ' + tr("Такт ") + (bar + 1) + '</small>' +
    (soundMode === "online" ? onlinePanel(true) : '<studio-browser-sounds style="display:contents"></studio-browser-sounds>');
}
function browserSounds() {
  const matches = text => text.toLowerCase().includes(soundFilter.trim().toLowerCase());
  const items = Object.values(bank).filter(e=>(!soundGroup || soundGroup===e.cat) &&
    matches([soundName(e),e.name,e.cat,english[e.cat],e.tags,e.path,e.bpm,e.n!=null?pitch(e.n):""].join(" ")));
  const pages = Math.max(1,Math.ceil(items.length/32));
  soundPage = clamp(soundPage,0,pages-1);
  const synths = ["synth","fm","drum"].filter(k=>matches(instruments[k]));
  return {
    soundFilter, soundGroup, page: soundPage, pages, total: items.length,
    synths: soundGroup || soundPage ? [] : synths.map(key => ({ key, name: instruments[key] })),
    items: items.slice(soundPage * 32, soundPage * 32 + 32).map(e => ({
      id: e.id, name: soundName(e),
      meta: [tr(e.cat), e.n != null ? pitch(e.n) : "", e.bpm ? e.bpm + " BPM" : ""].filter(Boolean).join(" · "),
    })),
  };
}
function useInstrument(k) {
  if (!guard()) return;
  drawer = false;
  if (current().inst==="audio" || (current().inst==="drum")!==(k==="drum"))
    return newTrack(k);
  commit(tr("Інструмент"),()=>{
    current().inst=k;
    if(k==="drum") {current().map=kit(p.kit);current().mix=.6;}
    pane="notes";
  });
}
function insertSound(id, keys) {
  if (!guard()) return;
  drawer = false;
  stopSound();
  if (keys) assign(id);
  else place(id).catch(fail);
}

// Explicit MIDI boundaries live beside the v2 notes. Unmarked material,
// including legacy projects, groups adjacent occupied bars per section.
function midiRegions(t) {
  const list = [], occupied = new Set(t.notes.map(n=>Math.floor(n.s/16)));
  const saved = new Map((Array.isArray(t.regions)?t.regions:[])
    .filter(r=>Number.isInteger(r?.start)&&Number.isInteger(r.bars)&&r.bars>0)
    .map(r=>[r.start,r.bars]));
  for (const z of p.sections) {
    const end = z.start+z.bars;
    for (let start=z.start;start<end;) {
      let next=start+1;
      if (saved.has(start)) next=Math.min(end,start+saved.get(start));
      else if (occupied.has(start)) {
        while(next<end && occupied.has(next) && !saved.has(next)) next++;
      } else {start++;continue;}
      list.push({start,bars:next-start});
      start=next;
    }
  }
  return list;
}
const containsBar = (r,b)=>b>=r.start && b<r.start+r.bars;
function emptyRegion() {
  if (!guard()) return;
  const t=current(), list=midiRegions(t), z=secAt(p,bar);
  if (t.inst==="audio" || list.some(r=>containsBar(r,bar))) return;
  const end=Math.min(bar+4,z.start+z.bars,list.find(r=>r.start>bar)?.start??Infinity);
  commit(tr("Новий MIDI-кліп"),()=>{
    t.regions=[...list,{start:bar,bars:end-bar}];
    resetPick();
    pane="notes";
    panelState="both";
  });
}
function clipControls() {
  const t=current(), audio=t.inst==="audio", n=t.notes[clipIndex];
  const r=audio ? n && bar>=Math.floor(n.s/16) && bar<(n.s+n.d)/16 :
    midiRegions(t).find(r=>containsBar(r,bar));
  if (!r) return audio ? ib("upload",tr("Імпорт аудіо"),"$('files').click()") :
    tool("plus","emptyRegion()","MIDI","on",`id="emptyMidi" title="${tr("Новий MIDI-кліп")}"`);
  const split=audio ? n.s<bar*16 : bar>r.start;
  return ib("copy",tr("Зробити копію"),"editRegion('copy')","ghost",'id="copyRegion"')+
    ib("scissors",tr("Розрізати")+" · "+(bar+1),"editRegion('split')","ghost",'id="splitRegion"'+(split?"":" disabled"))+
    ib("trash",tr("Прибрати кліп"),"editRegion('delete')","ghost",'id="deleteRegion"');
}
function editRegion(action) {
  if (!guard()) return;
  const t=current(), audio=t.inst==="audio", list=audio?[]:midiRegions(t);
  const r=audio?t.notes[clipIndex]:list.find(z=>containsBar(z,bar));
  if (!r) return;
  const a=audio?r.s:r.start*16, b=audio?a+r.d:a+16*r.bars;
  const inside=n=>audio?n===r:n.s>=a&&n.s<b;
  const other=list.filter(z=>z!==r);
  if(action==="copy" && (2*b-a>bars(p)*16 || (audio ?
    t.notes.some(n=>n.s<2*b-a && n.s+n.d>b) :
    other.some(z=>z.start*16<2*b-a && (z.start+z.bars)*16>b) ||
    secAt(p,b/16)!==secAt(p,(2*b-a)/16-1))))
    return notify(tr("Потрібні вільні такти в межах секції"));
  const cut=bar*16;
  if(action==="split" && (cut<=a || cut>=b)) return;
  commit(tr("Кліп"),()=>{
    resetPick();
    if(action==="delete") {
      t.notes=t.notes.filter(n=>!inside(n));
      if (!audio) t.regions=other;
      clipIndex=0;
    } else if(action==="copy") {
      t.notes.push(...t.notes.filter(inside).map(n=>({...n,s:n.s+b-a})));
      if(audio) clipIndex=t.notes.length-1;
      else t.regions=[...list,{start:b/16,bars:r.bars}];
      bar=Math.floor(b/16);
      cursor=b;
      scrollToBar=true;
    } else if(audio) {
      const from=r.from||0, to=r.to??(from+r.d*unit(p));
      const point=from+(to-from)*(r.rev?b-cut:cut-a)/(b-a);
      const right={...r,s:cut,d:b-cut,fadeIn:.003};r.fadeOut=.006;
      r.d=cut-a;
      if(r.rev) {r.from=point;right.to=point;}
      else {r.to=point;right.from=point;}
      clipIndex=t.notes.push(right)-1;
    } else {
      t.regions=[...other,{start:r.start,bars:bar-r.start},{start:bar,bars:b/16-bar}];
    }
  });
}
