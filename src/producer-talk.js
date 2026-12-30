import { localDesk } from './account.js';
import { coProducer } from './coproducer.js';
import { midiRegions } from './desk.js';
import { cycleRange } from './desktop.js';
import { current } from './editor.js';
import { language, tr } from './i18n.js';
import { clamp, sectionLabel } from './music.js';
import { bars, containsBar, secAt, talkContext, talkLimits, talkMoved } from './offline-core.ts';
import { customCycle } from './session.js';
import { documentStore, editHistory, editorNavigation, editorSelection, hosted, layoutState,
  playbackState, sessionState } from './state.js';

// The conversation with a model about the open project: the last requests, what became of them and the chosen place.
// It lives in the memory of the page, for one user and one project. It is never saved, and nothing is sent from here.
// The words, the size and the numbers of what goes along are in core/producer-talk.ts.
const producerTalk = (() => {
  const t=(uk,en)=>language==="en"?en:uk;
  let memos=[], aim="all", owner="";

  function forget() {memos=[];aim="all";}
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
  // The places follow the selection in the editor. Faders move whole tracks, and the form of a part has its own bars.
  function places(task) {
    if(task==="parts")return [];
    const track=editorSelection.track+1, lane=current(), locked=!!lane.lock, number=t("доріжка ","track ")+track;
    const span=({from,to})=>from===to?t("такт ","bar ")+from:t("такти ","bars ")+from+"–"+to;
    const list=[{id:"all",label:t("Уся пісня","The whole song")},
      {id:"track",label:tr("Доріжка")+" "+track+" · "+lane.name,locked,place:number,target:{track}}];
    if(task==="mix")return list;
    const z=secAt(documentStore.project,editorNavigation.bar), section={from:z.start+1,to:z.start+z.bars}, here={from:editorNavigation.bar+1,to:editorNavigation.bar+1}, clip=selectedClip(lane);
    list.push({id:"section",label:(z.title||sectionLabel(z))+" · "+span(section),place:span(section),target:section},
      {id:"bar",label:tr("Такт ")+(editorNavigation.bar+1),place:span(here),target:here});
    if(clip)list.push({id:"clip",label:t("Вибраний кліп · ","Selected clip · ")+number+", "+span(clip),locked,place:number+", "+span(clip),target:{track,...clip}});
    if(playbackState.loop&&layoutState.loopMode==="range"&&customCycle) {
      const [a,b]=cycleRange(), range={from:a/16+1,to:b/16};
      list.push({id:"loop",label:t("Цикл · ","Loop · ")+span(range),place:span(range),target:range});
    }
    return list;
  }
  // Everything the form shows and the request sends. Null in `context`: the request goes without a conversation.
  function view(task,model,data) {
    sync();
    const list=places(task), chosen=list.find(x=>x.id===aim&&!x.locked)??list[0];
    const offer=talkContext(documentStore.project,memos,chosen?.target??null,task), sent=offer?.previous??[], known=memos.slice(memos.length-sent.length);
    // Keep the source in memory only. A different service gets no history by default,
    // including on later requests while the proposed history still mixes services.
    const service=coProducer.talkService(model), separate=known.some(m=>m.service!==service);
    const withoutHistory=offer?.target?{target:offer.target}:null;
    const context=separate&&!data?.has("shareHistory")?withoutHistory:offer;
    const outcomes={open:t("не застосовано","not applied"),applied:t("застосовано","applied"),undone:t("скасовано","undone"),
      rejected:t("відхилено","rejected"),impossible:t("не вдалося виконати","could not be done")};
    return {
      model,service,context,sent:offer?JSON.stringify(offer):"",text:context?JSON.stringify(context,null,2):"",
      share:separate?{
        label:t("Дозволяю цього разу передати в "+coProducer.providerName(model)+" попередні запити та результати ("+sent.length+"), зокрема з іншого сервісу або локальної моделі.",
          "For this request, send the previous requests and results ("+sent.length+") to "+coProducer.providerName(model)+", including those from another service or a local model."),
        preview:JSON.stringify(offer,null,2),empty:t("Історія не надсилається.","No history will be sent."),
      }:null,
      places:list.map(({id,label,locked})=>({id,label:label+(locked?" · "+t("замкнено","locked"):""),locked:!!locked})), place:chosen?.id??"",
      turns:sent.map(({asked},i)=>({asked,outcome:outcomes[known[i].state]})),
      note:memos.length&&!sent.length?t("Попередні запити не вміщаються разом із цією піснею, тому модель їх не побачить.","The earlier requests do not fit together with this song, so the model will not see them."):"",
      consent:(sent.length&&!separate?t(" Також надсилаються ваші попередні запити в цій розмові ("+sent.length+") і що після них змінилося."," Your earlier requests in this conversation ("+sent.length+") and what changed after them are sent too."):"")+
        (chosen?.target?t(" Також надсилається вибране місце ("+chosen.place+")."," The chosen place ("+chosen.place+") is sent too."):""),
    };
  }
  // The form had another conversation in it when the user agreed.
  const shown=(data,talk)=>(data.get("talk")??"")===talk.sent&&
    (!talk.sent||data.get("talkModel")===talk.model)&&!!talk.share===data.has("talkSeparate");

  // A model answered. Until the user decides, its plan counts as not applied.
  function remember(talk,asked,changes,state="open") {
    sync();
    const memo={asked,state,changes,service:talk.service};
    memos=[...memos,memo].slice(-talkLimits.turns);
    return memo;
  }
  function settle(memo,state,changes=memo?.changes) {
    if(memo)Object.assign(memo,{state,changes,edit:state==="applied"?editHistory.past.at(-1):undefined});
  }
  sessionState.recalled=(steps,redo)=>talkMoved(memos,steps,(redo?editHistory.past:editHistory.future).at(-1),redo);

  return {view,shown,remember,settle,forget,aimAt:id=>{sync();aim=id;}};
})();

export { producerTalk };
