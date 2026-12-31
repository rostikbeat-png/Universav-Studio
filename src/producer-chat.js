import { localDesk } from './account.js';
import { stop as stopSound } from './audio.js';
import { coProducer } from './coproducer.js';
import { language, tr } from './i18n.js';
import { recall } from './io.js';
import { openProject } from './panels.js';
import { assistantSnapshot, mixSnapshot, nextSteps, readWish, talkChanges, talkMoved, validateMix } from './offline-core.ts';
import { producerActions } from './producer-actions.js';
import { producerBeat } from './producer-beat.js';
import { producerConsent } from './producer-consent.js';
import { producerHistory } from './producer-history.js';
import { producerJobs } from './producer-jobs.js';
import { producerParts } from './producer-parts.js';
import { producerSounds } from './producer-sounds.js';
import { producerTalk } from './producer-talk.js';
import { documentStore, editHistory, hosted, sessionState } from './state.js';
import { fail } from './ui.js';

// The chat with the producer: one prompt, one turn at a time and a queue. A turn finds out what the user wants, by the
// rules of the studio or by a model through the server, and gives the work to producer-jobs.js. Nothing is sent without
// the consent of the user and nothing changes the project before a decision on a card.
const producerChat = (() => {
  const t=(uk,en)=>language==="en"?en:uk;
  const LONGEST=400, SHOWN=30;
  let turn=null, queue=[], shown=SHOWN, frame=0;
  // Not an error: another message took the place of this turn.
  const LEFT=Symbol("left");
  const chat=()=>producerHistory.open();
  const refresh=()=>{for(const el of document.querySelectorAll("studio-producer,studio-producer-prompt"))el.refresh();};
  // Several changes in a row are one drawing.
  const later=()=>{frame||=requestAnimationFrame(()=>{frame=0;refresh();});};
  producerHistory.onChange(later);
  const waiting=()=>!!turn?.card;
  const working=()=>!!turn&&!turn.card;
  // While something here waits for the user or works, another version of the project must not be loaded quietly.
  const occupied=()=>!!turn||producerBeat.open;

  sessionState.recalled=(steps,redo)=>{
    const edit=(redo?editHistory.past:editHistory.future).at(-1);
    talkMoved(producerTalk.memos,steps,edit,redo);
    const here=chat();
    for(const m of here.messages) {
      if(!m.changes?.some(c=>c.edit&&steps.includes(c.edit)))continue;
      talkMoved(m.changes,steps,edit,redo);
      m.lines=m.lines.map(line=>line.change?{...line,state:line.change.state==="undone"?"undone":"done"}:line);
      producerHistory.save(here,m);
    }
  };

  function newTurn(item) {
    const here=chat(), at=Date.now();
    if(!item.again) {
      const user={id:crypto.randomUUID(),role:"user",text:item.text,at,mine:true,...(item.place&&item.place.id!=="all"?{place:item.place.label}:{})};
      here.messages.push(user);producerHistory.save(here,user);
    }
    const msg={id:crypto.randomUUID(),role:"producer",state:"work",at,mine:true,since:at,worked:0,phase:"",text:"",steps:[],cards:[],lines:[],changes:[],next:[],sent:[],item};
    here.messages.push(msg);
    if(here.scroll)here.scroll.end=true;
    const abort=new AbortController();
    const y={
      msg,home:here,item,text:item.text,target:item.place?.target??null,signal:abort.signal,abort,card:null,memo:null,
      say(text) {msg.text=text;later();},
      phase(text) {msg.phase=text;later();},
      note(state,text,change) {msg.lines.push({state,text,...(change?{change}:{})});},
      next(list) {msg.next=list;},
      show(card) {msg.cards.push({id:crypto.randomUUID(),state:"shown",...card});later();},
      guide() {here.song??={skipped:new Set()};y.show({kind:"guide"});},
      sent(model,data,more="") {
        msg.model=coProducer.modelName(model);
        msg.sent.push({service:coProducer.providerName(model),model:msg.model,data:JSON.stringify(data,null,1),more});
      },
      // The card stays on the screen, the turn goes on with the answer.
      decide(card) {
        let live=msg.cards.find(c=>c.source===card);
        if(!live)msg.cards.push(live={id:crypto.randomUUID(),...card,source:card});
        live.state="open";
        msg.worked+=Date.now()-msg.since;msg.since=0;msg.state="wait";msg.phase="";
        y.card=live;
        here.focus=live.id;refresh();
        return new Promise((resolve,reject)=>{y.answer=resolve;y.reject=reject;}).finally(()=>{
          y.card=null;live.state="closed";msg.since=Date.now();msg.state="work";
        });
      },
      // Asks once for a service, a project and a kind of data. The words are on the card.
      async permit(id,kind,{rules=false,text,from}={}) {
        if(producerConsent.has(id,kind))return "yes";
        const plain=kind.startsWith("history:")?"history":kind;
        const answer=await y.decide({kind:"consent",service:coProducer.providerName(id),about:plain,rules,
          text:text??(()=>coProducer.consentText(id,plain,t("у тактах, для яких пишеться партія","in the bars of the new part"),from&&coProducer.serviceName(from)))});
        if(answer==="yes")producerConsent.give(id,kind);
        return answer==="no"?null:answer;
      },
      // A free service has a limit of a minute. It refuses a request that is over it, for no credit, and says when to come
      // again. Stop ends the waiting too.
      async patient(request) {
        for(let tries=1;;tries++) {
          try {return await request();}
          catch(e) {
            if(!e?.retry||tries>3||y.signal.aborted)throw e;
            const {phase}=msg, until=Date.now()+(e.retry+1)*1000;
            y.phase(t("Безкоштовний ліміт сервісу на цю хвилину вичерпано. Повторю сам о ","The free limit of the service for this minute is used up. I try again at ")+new Date(until).toLocaleTimeString(language));
            await new Promise((resolve,reject)=>{
              const timer=setTimeout(resolve,until-Date.now());
              y.signal.addEventListener("abort",()=>{clearTimeout(timer);reject(y.signal.reason);},{once:true});
            });
            y.phase(phase);
          }
        }
      },
      async quota() {await localDesk.refresh().catch(()=>y.note("info",t("Баланс кредитів не оновлено.","The credit balance was not updated.")));},
      applied(before,title,change,model="") {
        const mark={state:"applied",edit:editHistory.past.at(-1),title};
        msg.changes.push(mark);
        for(const c of producerActions.changesSince(before))y.note("done",c.title+": "+c.before+" → "+c.after+(c.detail?" · "+c.detail:""),mark);
        if(change&&!y.memo&&model)y.memo=producerTalk.remember(coProducer.serviceOf(model),y.text,[]);
        if(y.memo)producerTalk.settle(y.memo,"applied",change?[...(y.memo.state==="applied"?y.memo.changes:[]),change]:y.memo.changes);
      },
      // The new project gets another chat, so this turn ends here.
      moves() {y.moving=true;},
      created(result) {
        const opened=result.opened;
        y.note("done",t("Створено «","Created “")+result.name+(opened?t("». Попередній проєкт збережено.","”. The previous project is saved."):t("». Відкрийте його, коли будете готові.","”. Open it when you are ready.")));
        if(!opened)msg.cards.push({id:crypto.randomUUID(),kind:"created",state:"shown",project:result.id,name:result.name});
        else {
          const there=chat(), hello={id:crypto.randomUUID(),role:"producer",state:"done",at:Date.now(),mine:true,cards:[],lines:[],changes:[],sent:[],steps:[],
            text:t("Створено «","Created “")+result.name+t("» за запитом: ","” for the request: ")+y.text,next:usual()};
          if(there!==here){there.messages.push(hello);producerHistory.save(there,hello);}
        }
        producerHistory.save(here,msg);later();
      },
    };
    return y;
  }

  function start(item) {
    // An answer to an open card is not needed any more.
    if(turn){const old=turn;turn=null;close(old,LEFT);}
    const y=turn=newTurn(item);
    refresh();
    run(y);
  }
  function close(y,reason) {
    stopSound();
    y.closed=reason;
    y.abort.abort();
    y.reject?.(reason);
  }
  async function run(y) {
    const {msg}=y;
    let failed=false;
    try {
      if(y.item.plan)await perform(y,y.item.plan);
      else await understand(y);
      y.signal.throwIfAborted();
      msg.state="done";
      if(!msg.text&&!msg.lines.length&&!msg.cards.length)msg.text=t("Готово.","Done.");
      if(!msg.next.length&&!msg.question&&msg.lines.some(l=>l.state==="done")&&!y.moving)msg.next=usual();
    } catch(e) {
      if(y.closed===LEFT){msg.state="done";y.note("skipped",t("Без відповіді: ви перейшли до іншого побажання.","Left without an answer: you went on with another wish."));}
      else if(y.closed) {
        msg.state="stopped";
        if(y.sending)y.note("info",t("Зупинено. Запит уже надіслано, тому кредит міг бути витрачений.","Stopped. The request was already sent, so the credit may be spent."));
      }
      else {msg.state="failed";msg.error=tr(e?.message??String(e));failed=true;if(!e?.message)console.error(e);}
      for(const s of msg.steps)if(s.state!=="done"&&s.state!=="skipped")s.state="left";
    } finally {
      if(y.memo?.state==="open")producerTalk.settle(y.memo,y.memo.changes.length||msg.lines.some(l=>l.state==="skipped")?"rejected":"answered");
      if(msg.since)msg.worked+=Date.now()-msg.since;
      msg.since=0;msg.phase="";msg.seconds=Math.round(msg.worked/1000);
      producerHistory.save(y.home,msg);
      if(turn===y) {
        turn=null;
        // After a failure the queue waits for the user: the next request would often fail too.
        if(queue.length&&!failed) {
          const next=queue.shift();
          // In a new project the old track and bars mean nothing.
          start(y.moving&&chat()!==y.home?{...next,place:null}:next);
        }
        else refresh();
      } else refresh();
    }
  }

  // What usually comes next for this song, as buttons.
  function usual() {
    const names={drums:t("Додай барабани","Add drums"),bass:t("Додай бас","Add bass"),chords:t("Додай акорди","Add chords"),lead:t("Додай мелодію","Add a melody"),
      mix:t("Збалансуй доріжки","Balance the tracks"),measure:t("Виміряй гучність","Measure the loudness")};
    const mixed=chat().messages.some(m=>m.changes?.some(c=>c.state==="applied"&&c.title===producerJobs.label({op:"balance"})));
    return nextSteps(documentStore.project,{mixed,canMix:true}).map(s=>s.id==="part"?{label:names[s.role],plan:[{op:"part",role:s.role,wish:names[s.role]}]}:
      {label:names[s.id],plan:[{op:s.id==="mix"?"balance":"measure"}]});
  }

  async function perform(y,jobs) {
    const {msg}=y;
    msg.steps=jobs.map(job=>({label:producerJobs.label(job),state:"todo"}));
    for(const [i,job] of jobs.entries()) {
      y.signal.throwIfAborted();
      msg.steps[i].state="now";
      y.item.rest=jobs.slice(i);
      const lines=msg.lines.length, moved=await producerJobs.run(y,job)==="moved";
      msg.steps[i].state=msg.lines.slice(lines).some(l=>l.state==="skipped")&&!msg.lines.slice(lines).some(l=>l.state==="done")?"skipped":"done";
      later();
      if(moved&&i+1<jobs.length) {
        for(const s of msg.steps.slice(i+1))s.state="left";
        y.note("skipped",t("Решту кроків попросіть у новому проєкті: ","Ask for the other steps in the new project: ")+jobs.slice(i+1).map(producerJobs.label).join(", "));
        return;
      }
    }
    y.item.rest=null;
    // Song step by step: the next step comes right after this one.
    if(y.home.song&&jobs.length===1&&jobs[0].op==="part"&&jobs[0].guided)y.show({kind:"guide"});
  }

  const wishes=text=>readWish(text,documentStore.project.sections);
  // Jobs that need no question to a model: most of them only open or measure something here, and a clear wish for a new
  // part, beat, effect or level goes straight to the work and saves a credit. A long or a double wish is not one of them,
  // but a description of a new beat may be long: "a beat like Drake, slow, with a piano and a soft bass".
  const plain=["song","clip","midside","export","master","measure","analyse","open","stems","notes"];
  function direct(text) {
    const jobs=wishes(text), op=jobs.length===1?jobs[0].op:"";
    if(op==="beat")return /(?<!\p{L})(?:then|потім|після цього)(?!\p{L})/iu.test(text)?null:jobs;
    if(text.length>60||/(?<![\p{L}])(?:і|й|та|and|then|потім)(?![\p{L}])/iu.test(text)||/[,;]/.test(text))return null;
    if(op==="effect"||op==="level")return (jobs[0].roles.length||jobs[0].track)&&!/(?<!\p{L})(?:біт|beat)(?!\p{L})/iu.test(text)?jobs:null;
    const made=op==="part"&&/^\s*(?:додай|допиши|напиши|склади|придумай|згенеруй|перепиши|add|write|compose|generate|rewrite)(?!\p{L})/iu.test(text);
    return made||plain.includes(op)?jobs:null;
  }
  async function understand(y) {
    const {text}=y, id=coProducer.model;
    if(/^\s*(?:undo|скасуй|відміни)\s*[.!]?\s*$/iu.test(text)) {
      if(!editHistory.past.length)return y.say(t("Скасовувати нічого.","There is nothing to undo."));
      const {label}=editHistory.past.at(-1);
      recall();
      return y.say(t("Скасовано: ","Undone: ")+label);
    }
    // An exact command is not a question for a model.
    let command=null;
    try {producerActions.parse(text);command=true;} catch {}
    if(command)return producerJobs.commands(y,producerActions.preview(text),t("Правки в пісні","Edits of the song"));
    const jobs=direct(text);
    if(jobs)return perform(y,jobs);
    if(!id)return byRules(y);
    if(!coProducer.modelAvailable(id,"any"))throw Error(t("Рушій недоступний. Оберіть інший у списку під полем.","The engine is not available. Choose another one in the list below the prompt."));
    if(coProducer.modelAvailable(id,"assistant"))return byModel(y,id);
    const known=wishes(text);
    if(coProducer.modelAvailable(id,"mix")&&(!known.length||known[0].op==="balance"))return byMixer(y,id);
    return byRules(y,known);
  }
  async function byRules(y,jobs=wishes(y.text)) {
    if(jobs.length)return perform(y,jobs);
    let plan;
    try {plan=producerJobs.localPlan(y.text,y.target);}
    catch(e) {
      const helper=freeModel();
      y.say(e.message+"\n"+(helper?t("Правила студії знають лише прості слова. Модель ШІ зрозуміє вільне побажання або запитання, це коштує 1 кредит.","The studio rules know simple words only. An AI model understands a free wish or a question, it costs 1 credit."):
        hosted?t("Для вільних побажань і запитань потрібна модель ШІ, а зараз жодна не доступна.","Free wishes and questions need an AI model, and none is available now."):
          t("Для вільних побажань і запитань потрібна модель ШІ: вона працює лише в серверній студії після входу.","Free wishes and questions need an AI model: it works only in the server studio after signing in.")));
      y.next([...(helper?[{label:t("Запитати модель ","Ask the model ")+coProducer.modelName(helper),model:helper,text:y.text}]:[]),{label:t("Що вміють правила?","What can the rules do?"),plan:[{op:"rules"}]}]);
      return;
    }
    return producerJobs.replacement(y,plan,t("Правки за правилами студії","Edits by the studio rules"));
  }
  const freeModel=()=>coProducer.engineView().groups.flatMap(g=>g.items).find(m=>m.enabled&&coProducer.modelAvailable(m.id,"assistant")&&!coProducer.paid(m.id))?.id;

  // One request to the server. The project must stay the same until the answer comes.
  async function ask(y,route,id,body,task,context) {
    y.phase(t("Читаю проєкт","Reading the project"));
    await localDesk.flush();
    y.signal.throwIfAborted();
    const row=localDesk.active(), stamp=coProducer.stamp();
    if(!row)throw Error(tr("Спочатку збережіть проєкт"));
    if(!coProducer.modelAvailable(id,task))throw Error(t("Рушій недоступний. Оберіть інший у списку під полем.","The engine is not available. Choose another one in the list below the prompt."));
    const {id:project,version}=row;
    y.phase(t("Модель думає","The model is thinking"));
    let result;
    y.sending=true;
    try {result=await localDesk.api(route,"POST",{id:project,version,model:id,...body,...coProducer.talkFields(id,task,context),request:crypto.randomUUID()},y.signal);}
    finally {if(!y.closed)y.sending=false;await y.quota();}
    y.signal.throwIfAborted();
    const current=()=>{const now=localDesk.active();return coProducer.sameProject(stamp)&&now?.id===project&&now.version===version;};
    if(!current())throw Error(t("Поки модель відповідала, проєкт змінився. Надішліть побажання ще раз.","The project changed while the model was answering. Send the wish again."));
    if(result.model!==id||typeof result.token!=="string"||!result.plan)throw Error(t("Неприпустимий план моделі.","Invalid model plan."));
    return {...result,current,async approve() {
      if(!current())throw Error(producerParts.stale());
      const agreed=await localDesk.api(route+"/approve","POST",{id:project,version,token:result.token,plan:result.plan,...coProducer.talkField(context)});
      if(!current()||JSON.stringify(agreed.plan)!==JSON.stringify(result.plan))throw Error(producerParts.stale());
    }};
  }
  // The earlier wishes go along. Those that another service answered go only with a permission of their own.
  async function talk(y,id,task) {
    const service=coProducer.serviceOf(id), kind=from=>"history:"+from;
    const along=()=>producerTalk.along(service,y.target,task,from=>producerConsent.has(id,kind(from)));
    const {others}=along(), refused=y.home.refused??=new Set();
    for(const from of others) {
      if(refused.has(service+from))continue;
      if(!await y.permit(id,kind(from),{from}))refused.add(service+from);
    }
    return along().context;
  }
  async function byModel(y,id) {
    const {msg}=y, {prompt,name}=coProducer.withoutName(y.text.trim().replace(/\s+/g," "));
    if(!await y.permit(id,"chat"))return declined(y);
    const context=await talk(y,id,"assistant");
    y.sent(id,{prompt,...(context?{context}:{}),metadata:assistantSnapshot(documentStore.project)});
    const answer=await y.patient(()=>ask(y,"assistant",id,{prompt},"assistant",context)), {plan}=answer, service=coProducer.serviceOf(id);
    if(!["actions","skipped","steps","next"].every(k=>Array.isArray(plan[k]))||typeof plan.reply!=="string")throw Error(t("Неприпустимий план моделі.","Invalid model plan."));
    y.say(plan.reply);
    y.next(plan.next.map(label=>({label})));
    for(const text of coProducer.skipTexts(plan.skipped))y.note("skipped",text);
    y.memo=producerTalk.remember(service,prompt,talkChanges(documentStore.project,plan.actions),plan.actions.length||plan.steps.length?"open":"answered");
    if(plan.question){msg.question=plan.question;return;}
    const jobs=plan.steps.filter(step=>producerJobs.has(step.op));
    if(plan.actions.length) {
      msg.steps=[{label:producerJobs.label({op:"edit"}),state:"now"},...jobs.map(job=>({label:producerJobs.label(job),state:"todo"}))];
      let commands=null;
      try {commands=producerActions.preview(coProducer.modelActions(plan,name));}
      catch(e) {y.note("skipped",tr(e.message));}
      if(commands)await producerJobs.commands(y,commands,producerJobs.label({op:"edit"}),answer.approve);
    }
    if(jobs.length)await perform(y,jobs);
    else msg.steps=[];
  }
  // A model that knows only levels and panning.
  async function byMixer(y,id) {
    const prompt=y.text.trim().replace(/\s+/g," ");
    if(!await y.permit(id,"chat"))return declined(y);
    const context=await talk(y,id,"mix");
    y.sent(id,{prompt,...(context?{context}:{}),metadata:mixSnapshot(documentStore.project)});
    const answer=await y.patient(()=>ask(y,"mix",id,{prompt},"mix",context)), plan=validateMix(answer.plan,documentStore.project);
    const mix=producerJobs.mix(y,plan,answer.approve);
    y.memo=producerTalk.remember(coProducer.serviceOf(id),prompt,mix.memo);
    y.say(t("Ця модель уміє лише гучність, панораму й вимкнення доріжок. Ось її план.","This model can only change levels, panning and mute. Here is its plan."));
    await mix.run();
  }
  function declined(y) {
    y.say(t("Без дозволу нічого не надіслано. Правила студії працюють без мережі: виберіть їх у списку під полем.","Nothing was sent without your permission. The studio rules work without the network: choose them in the list below the prompt."));
    y.next([{label:t("Спробувати за правилами","Try it with the rules"),model:"rules",text:y.text}]);
  }

  // ---- what the panel calls ----
  function send(text,{plan=null}={}) {
    const wish=String(text??"").trim().slice(0,LONGEST);
    if(!wish)return false;
    const {id,label,target}=producerTalk.chosen(), item={key:crypto.randomUUID(),text:wish,plan,place:{id,label,target}};
    if(working())queue.push(item);
    else return start(item),true;
    refresh();
    return true;
  }
  function submit() {
    const here=chat(), text=here.draft;
    if(!text.trim())return;
    here.draft="";here.typed=(here.typed??0)+1;
    send(text);
  }
  function take(list,index) {
    const item=list?.[index];
    if(!item)return;
    if(item.model&&!coProducer.selectModel(item.model))return fail(Error(tr("Рушій недоступний")));
    send(item.text??item.label,{plan:item.plan??null});
  }
  const find=id=>chat().messages.find(m=>m.id===id);
  function answer(card,value) {
    if(turn?.card?.id!==card)return;
    stopSound();
    turn.answer(value);
    later();
  }
  function stop() {
    stopSound();
    const here=chat(), [first]=queue;
    if(first&&!here.draft){here.draft=first.text;here.typed=(here.typed??0)+1;}
    queue=[];
    if(turn)close(turn,"stopped");
    refresh();
  }
  function undo(id,index) {
    const change=find(id)?.changes?.[index];
    if(change?.state==="applied"&&change.edit===editHistory.past.at(-1))recall();
  }
  function retry(id) {
    const m=find(id);
    if(!m?.item||turn)return;
    const {rest,plan,...item}=m.item;
    m.retried=true;
    start({...item,again:true,key:crypto.randomUUID(),plan:rest??plan??null});
  }
  async function clear() {
    if(turn)stop();
    queue=[];
    const here=chat();
    producerTalk.forget();
    try {await producerHistory.clear(here);} catch(e){here.trouble=tr(e.message);}
    here.song=null;here.scroll=null;here.refused=null;shown=SHOWN;
    refresh();
  }
  // The project on the screen is another one now: a request about the old one has no use any more.
  function sync() {
    const here=chat();
    if(turn&&turn.home!==here&&!turn.moving){queue=[];const old=turn;turn=null;close(old,"stopped");}
    coProducer.prepare();
    return here;
  }

  // Every redraw asks, so it compares only the revision. After a refused Listen the card gets the full comparison.
  const stale=card=>card.state==="open"&&!card.current(!card.doubt);
  function cardView(card,m,live) {
    const base={id:card.id,kind:card.kind,open:card.state==="open",live};
    if(card.kind==="consent")return {...base,service:card.service,about:card.about,text:card.text(),rules:card.rules};
    if(card.kind==="edit")return {...base,title:card.title,changes:card.changes,notDone:card.notDone,items:card.items,warnings:card.warnings,canListen:card.canListen,stale:stale(card)};
    if(card.kind==="parts")return {...base,...producerParts.view(card.data),cost:card.cost,stale:stale(card)};
    if(card.kind==="plan")return {...base,arrangement:card.arrangement(),model:card.model,notes:card.state==="open"?card.offer():null,stale:stale(card)};
    if(card.kind==="created")return {...base,name:card.name};
    if(card.kind==="report")return {...base,report:card.report};
    if(card.kind==="guide")return {...base,song:live&&chat().song?producerParts.songView(chat().song.skipped):null};
    return base;
  }
  function messageView(m,last,newestMessage) {
    const {id,role,text,place,at,mine,state}=m;
    if(role==="user")return {id,role,text,place:place??"",at,mine:mine!==false};
    const newest=editHistory.past.at(-1);
    return {
      id,role,text,at,mine:mine!==false,state,phase:m.phase??"",since:m.since??0,worked:m.worked??(m.seconds??0)*1000,
      model:m.model??"",sent:m.sent??[],error:m.error??"",steps:(m.steps??[]).length>1?m.steps:[],
      lines:m.lines.map(({state,text})=>({state,text})),
      changes:(m.changes??[]).map(c=>({title:c.title,state:c.state,newest:c.state==="applied"&&c.edit===newest})),
      // Only the last tool of a kind is alive, the older ones are a record.
      cards:m.cards.map(card=>cardView(card,m,last[card.kind]===card.id)),
      question:m.question&&{...m.question,choices:newestMessage?m.question.choices:[]},
      // Old suggestions are about a song that has changed since.
      next:newestMessage?m.next.map(n=>n.label):[],
      retry:!!m.item&&!m.retried&&!turn&&(state==="failed"||state==="stopped"),
    };
  }
  function examples() {
    const {project}=documentStore, filled=project.tracks.some(lane=>lane.notes.length);
    return filled?[t("Збалансуй доріжки","Balance the tracks"),t("Додай бас","Add bass"),t("Додай мелодію","Add a melody"),t("Зроби барабани живішими","Make the drums livelier"),t("Виміряй гучність","Measure the loudness"),t("Що є в цій пісні?","What is in this song?")]:
      [t("Створи темний трап, 140 BPM, ля мінор","Create dark trap, 140 BPM, A minor"),t("Зроби спокійний lo-fi біт","Make a calm lo-fi beat"),t("Побудуймо пісню крок за кроком","Build the song step by step"),
        t("Напиши барабани","Write drums"),t("Знайди звук: теплий бас","Find a sound: warm bass"),t("Імпортуй аудіо","Import audio")];
  }
  const tips=()=>[
    t("Виберіть доріжку або кліп: чат працюватиме саме з ним.","Select a track or a clip: the chat works with it."),
    t("Перетягніть кліп з таймлайна сюди, щоб говорити про нього.","Drag a clip from the timeline here to talk about it."),
    t("Кожну зміну можна послухати до і після та скасувати одним кроком.","You can hear every change before and after, and undo it in one step."),
    t("Наспівайте мелодію, імпортуйте запис і попросіть перетворити його на ноти.","Hum a melody, import the recording and ask to turn it into notes."),
    t("Точні команди безкоштовні: «темп 124», «2 гучність 80».","Exact commands are free: “tempo 124”, “2 volume 80”."),
    t("Пишіть далі, поки продюсер працює: побажання стане в чергу.","Go on writing while the producer works: the wish waits in the queue."),
  ];
  function view() {
    const here=sync(), engine=coProducer.engineView(), last={};
    for(const m of here.messages)for(const c of m.cards??[])last[c.kind]=c.id;
    const list=here.messages.slice(-shown);
    return {
      key:here.key,draft:here.draft,typed:here.typed??0,loading:here.loading,trouble:here.trouble,
      messages:list.map((m,i)=>messageView(m,last,i===list.length-1)),earlier:here.messages.length-list.length,
      queue:queue.map(({key,text})=>({key,text})),state:working()?"work":waiting()?"wait":"idle",focus:here.focus??"",
      talk:producerTalk.view(),engine,cost:engine.current?1:0,permissions:producerConsent.count,
      examples:here.messages.length||!here.loaded&&here.loading?[]:examples(),tips:tips(),longest:LONGEST,beat:producerBeat.view(),
    };
  }
  producerSounds.onChange(before=>{
    // An edit made on a card of a tool belongs to the last message with that card.
    const here=chat(), m=here.messages.findLast(m=>m.cards?.some(c=>["sounds","clip"].includes(c.kind)));
    if(!m)return;
    const mark={state:"applied",edit:editHistory.past.at(-1),title:producerJobs.label({op:m.cards.some(c=>c.kind==="clip")?"notes":"sound"})};
    (m.changes??=[]).push(mark);
    for(const c of producerActions.changesSince(before))m.lines.push({state:"done",text:c.title+": "+c.before+" → "+c.after,change:mark});
    producerHistory.save(here,m);later();
  });

  return {
    occupied,view,submit,stop,undo,retry,clear,refresh,
    draft(text) {chat().draft=text;},
    prompt(text) {const here=chat();here.draft=text;here.typed=(here.typed??0)+1;refresh();},
    send:text=>send(text),
    next:(id,index)=>take(find(id)?.next,index),
    choose(id,index) {const m=find(id), wish=m?.question?.choices[index];if(wish)send(wish);},
    example:text=>send(text),
    dequeue(key) {queue=queue.filter(q=>q.key!==key);refresh();},
    runQueued(key) {const item=queue.find(q=>q.key===key);if(!item||working())return;queue=queue.filter(q=>q!==item);start(item);},
    answer,
    listen(id,what) {const card=turn?.card?.id===id?turn.card:null;if(!card)return;card.listen(what);if(!card.current()){card.doubt=true;refresh();}},
    guide(action) {
      const here=chat(), {song}=here;
      if(!song)return;
      const at=producerParts.songSteps(song.skipped).find(s=>s.state==="todo");
      if(action==="stop"){here.song=null;return refresh();}
      if(!at)return refresh();
      if(action==="skip"){song.skipped.add(at.key);return refresh();}
      const job={op:"part",role:at.role,from:at.from,to:at.to,wish:"",guided:true};
      send(producerJobs.label(job),{plan:[job]});
    },
    tool(op) {send(producerJobs.label({op}),{plan:[{op}]});},
    openCreated(id) {
      const card=find(id)?.cards.find(c=>c.kind==="created");
      if(!card)return;
      if(hosted)localDesk.open(card.project).catch(fail);
      else openProject(sessionState.projects.findIndex(o=>o.id===card.project));
    },
    place(id) {producerTalk.aimAt(id);refresh();},
    drop(place) {const ok=producerTalk.drop(place);refresh();return ok;},
    model(id) {coProducer.selectModel(id);refresh();},
    revoke() {producerConsent.revoke();refresh();},
    earlier() {shown+=SHOWN;refresh();},
    reload() {producerHistory.load(chat());refresh();},
    scroll(value) {chat().scroll=value;},
    scrolled:()=>chat().scroll,
    focused() {chat().focus="";},
  };
})();

export { producerChat };
