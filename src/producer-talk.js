import { localDesk } from './account.js';
import { midiRegions } from './desk.js';
import { cycleRange } from './desktop.js';
import { current } from './editor.js';
import { language, tr } from './i18n.js';
import { clamp, sectionLabel } from './music.js';
import { bars, containsBar, secAt, talkContext, talkLimits } from './offline-core.ts';
import { customCycle } from './session.js';
import { documentStore, editHistory, editorNavigation, editorSelection, hosted, layoutState,
  playbackState } from './state.js';

// What a model may know about the chat: the last requests, what became of them and the chosen place.
// It lives in the memory of the page, for one user and one project. The saved history of the chat is another thing and
// is never sent. The words, the size and the numbers of what goes along are in core/producer-talk.ts.
const producerTalk = (() => {
  const t=(uk,en)=>language==="en"?en:uk;
  let memos=[], aim="all", dropped=null, owner="";

  function forget() {memos=[];aim="all";dropped=null;}
  function sync() {
    const now=JSON.stringify([hosted?localDesk.profile()?.id:null,documentStore.project?.id]);
    if(now!==owner){owner=now;forget();}
  }
  // The bars of the clip under the position in the editor.
  function selectedClip(lane) {
    if(lane.inst!=="audio") {
      const r=midiRegions(lane).find(r=>containsBar(r,editorNavigation.bar));
      return r&&{from:r.start+1,to:r.start+r.bars};
    }
    const n=lane.notes[editorSelection.clip], from=n&&Math.floor(n.s/16)+1;
    return n&&from<=bars(documentStore.project)?{from,to:clamp(Math.ceil((n.s+n.d)/16),from,bars(documentStore.project))}:null;
  }
  const span=({from,to})=>from===to?t("такт ","bar ")+from:t("такти ","bars ")+from+"–"+to;
  // The places follow the selection in the editor. A clip dropped on the chat stays until another place is chosen.
  function places() {
    const track=editorSelection.track+1, lane=current(), locked=!!lane.lock;
    const z=secAt(documentStore.project,editorNavigation.bar), section={from:z.start+1,to:z.start+z.bars}, here={from:editorNavigation.bar+1,to:editorNavigation.bar+1}, clip=selectedClip(lane);
    const list=[{id:"all",label:t("Уся пісня","The whole song"),target:null},
      {id:"track",label:track+" · "+lane.name,locked,target:{track}}];
    if(clip)list.push({id:"clip",label:t("Кліп · ","Clip · ")+track+" · "+lane.name+", "+span(clip),locked,target:{track,...clip}});
    list.push({id:"section",label:(z.title||sectionLabel(z))+" · "+span(section),target:section},
      {id:"bar",label:tr("Такт ")+(editorNavigation.bar+1),target:here});
    if(playbackState.loop&&layoutState.loopMode==="range"&&customCycle) {
      const [a,b]=cycleRange(), range={from:a/16+1,to:b/16};
      list.push({id:"loop",label:t("Цикл · ","Loop · ")+span(range),target:range});
    }
    if(dropped) {
      const lane=documentStore.project.tracks[dropped.track-1];
      if(lane&&dropped.to<=bars(documentStore.project))list.push({id:"drop",label:t("Кліп · ","Clip · ")+dropped.track+" · "+lane.name+", "+span(dropped),locked:!!lane.lock,target:dropped});
      else dropped=null;
    }
    return list;
  }
  const chosen=()=>{sync();const list=places();return list.find(x=>x.id===aim&&!x.locked)??list[0];};
  function view() {
    sync();
    const {id}=chosen();
    return {place:id,places:places().map(({id,label,locked})=>({id,label:label+(locked?" · "+t("замкнено","locked"):""),locked:!!locked}))};
  }
  function aimAt(id) {sync();aim=id;if(id!=="drop")dropped=null;}
  // From the timeline: a track and its bars, one-based, the last bar included.
  function drop(place) {
    sync();
    const {track,from,to}=place??{}, lane=Number.isInteger(track)?documentStore.project.tracks[track-1]:null;
    if(!lane||lane.lock||!Number.isInteger(from)||!Number.isInteger(to)||from<1||to<from||to>bars(documentStore.project))return false;
    dropped={track,from,to};aim="drop";
    return true;
  }
  // What goes along with a request to this service. Requests that another service answered are named in `others`,
  // and without a permission of their own only the newer ones go.
  function along(service,target,task,permitted=()=>false) {
    sync();
    const offer=(list)=>talkContext(documentStore.project,list,target,task);
    const all=offer(memos), known=memos.slice(memos.length-(all?.previous?.length??0));
    const others=[...new Set(known.filter(m=>m.service!==service&&!permitted(m.service)).map(m=>m.service))];
    const last=memos.findLastIndex(m=>others.includes(m.service));
    return {others,context:others.length?offer(memos.slice(last+1)):all};
  }

  // A model answered. Until the user decides, its plan counts as not applied.
  function remember(service,asked,changes,state="open") {
    sync();
    const memo={asked,state,changes,service};
    memos=[...memos,memo].slice(-talkLimits.turns);
    return memo;
  }
  function settle(memo,state,changes=memo?.changes) {
    if(memo)Object.assign(memo,{state,changes,edit:state==="applied"?editHistory.past.at(-1):undefined});
  }

  return {places,chosen,view,along,remember,settle,forget,aimAt,drop,get memos() {return memos;}};
})();

export { producerTalk };
