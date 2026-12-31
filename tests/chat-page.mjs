// The chat with the producer in a real page: short helpers and a fake server. Used by the browser tests.
export const uuid = '00000000-0000-4000-8000-000000000001';

// Works in every page with the studio, also with a real test server.
export const chatHelpers = `
  window.problems=[];
  addEventListener('error',e=>problems.push((e.error?.stack??e.message).split('\\n').slice(0,5).join(' ')));addEventListener('unhandledrejection',e=>problems.push(String(e.reason)));
  window.set=(id,value)=>{const e=$(id),type=e instanceof HTMLSelectElement?HTMLSelectElement:e instanceof HTMLTextAreaElement?HTMLTextAreaElement:HTMLInputElement;
    Object.getOwnPropertyDescriptor(type.prototype,'value').set.call(e,String(value));
    if(!(e instanceof HTMLSelectElement))e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))};
  window.say=text=>{set('chatInput',text);$('chatSend').click()};
  window.turns=()=>[...$('chatLog').querySelectorAll('.pc-producer')];
  window.wishes=()=>[...$('chatLog').querySelectorAll('.pc-user .pc-text')].map(e=>e.textContent);
  window.last=()=>turns().at(-1);
  window.told=()=>last()?.textContent??'';
  window.reply=()=>last()?.querySelector(':scope>.pc-text')?.textContent??'';
  window.turn=()=>last()?.dataset.state;
  window.card=kind=>[...$('chatLog').querySelectorAll('[data-kind="'+kind+'"]')].at(-1);
  // The turn is over or waits for a decision.
  window.calm=()=>!!last()&&turn()!=='work';
  window.done=()=>calm()&&turn()!=='wait';
  window.failed=()=>last()?.querySelector('.pc-error')?.textContent??'';
  window.lines=state=>[...last().querySelectorAll('.pc-report li')].filter(e=>e.className===state).map(e=>e.textContent);
  window.chips=()=>[...last().querySelectorAll('.pc-chips button')].map(e=>e.textContent);
  window.press=text=>{const b=[...$('aside').querySelectorAll('button')].filter(b=>[b.textContent.trim(),b.title].includes(text)).at(-1);if(!b)throw Error('no button '+text);b.click()};
  window.options=()=>[...(card('parts')?.querySelectorAll('.pc-option')??[])];
  window.now=()=>JSON.stringify(p);
  window.steps=()=>editHistory.past.length;0`;

const groq = 'groq/openai/gpt-oss-20b', plain = 'groq/openai/gpt-oss-120b', qwen = 'qwen3:4b-instruct';
export const models = { groq, plain, qwen };

// The page of a signed-in user. Every answer of the server comes from here, there is no network.
// An approval must name exactly the conversation that was sent.
export const fakeServer = `
  window.calls=[];window.saved=[];window.answers={};window.version=1;window.kept={};window.history_=[];window.slow={};
  window.quota={daily:8,remaining:8,reset:Date.now()+36e5,cost:1};
  window.gain=(track,value)=>({op:'mix',track,field:'gain',value});
  window.plan=(more={})=>({reply:'Ось моя думка.',actions:[],skipped:[],steps:[],question:null,next:[],...more});
  window.next={assistant:plan({actions:[gain(2,65)]}),mix:{edits:[{index:2,action:'gain',value:50}]},
    parts:{options:['simple','tense','tense'].map((feel,i)=>({feel,notes:[[0,[36,38,42][i],4,90],[8,[42,46,36][i],4,80]]}))}};
  window.engine=(id,provider,tasks)=>({id,provider,label:id,tasks,free:true,external:provider!=='ollama',consent:provider==='ollama'?true:'external-free-v1'});
  window.ai={provider:'free',reason:'',engines:[],models:['${groq}','${plain}','${qwen}'],
    modelInfo:[engine('${groq}','groq',['mix','blueprint','actions','parts','assistant']),engine('${plain}','groq',['mix']),engine('${qwen}','ollama',['mix','parts','assistant'])]};
  window.fetch=async(url,options={})=>{
    const path=String(url).replace(/^.*\\/api\\//,''),body=options.body?JSON.parse(options.body):null;
    const json=(value,status=200)=>new Response(JSON.stringify(value),{status});
    if(path==='me')return json({id:7,name:'Tester',email:'t@studio.invalid',capacity:1e8,quota,ai});
    if(path==='projects'&&!body)return json([]);
    if(path.endsWith('/chat')) {
      if(answers.chat)return answers.chat(body,json,options);
      if(options.method==='DELETE'){history_=[];return json({});}
      if(!body)return json({messages:history_});
      const old=history_.findIndex(m=>m.id===body.message.id),row={...body.message,at:Date.now(),mine:true};
      if(old<0)history_.push(row);else history_[old]=row;
      return json({id:row.id});
    }
    if(path.startsWith('projects')){
      const {project}=body;saved.push(options.body);
      return json({id:'${uuid}',name:project.name,bpm:project.bpm,bars:bars(project),tracks:project.tracks.length,version:path==='projects'?version:++version,bytes:10,updated:Date.now()});
    }
    if(path==='library/revision')return json({version});
    if(path==='auth/providers')return json({});
    calls.push([path,body,JSON.parse(JSON.stringify({tracks:p.tracks.map(t=>({lock:!!t.lock})),sections:p.sections}))]);
    if(slow[path])await new Promise((ok,no)=>{slow[path]=ok;options.signal?.addEventListener('abort',()=>no(options.signal.reason))});
    if(answers[path])return answers[path](body,json);
    if(['assistant','mix','parts'].includes(path)){
      const token='t'+calls.length;quota.remaining--;kept[token]=JSON.stringify(body.context);
      // The options are for drums, another part gets them two octaves higher.
      const up=path==='parts'&&!['drums','percussion'].includes(body.part.role)?24:0;
      return json({token,plan:up?{options:next.parts.options.map(o=>({...o,notes:o.notes.map(([s,n,...more])=>[s,n+up,...more])}))}:next[path],model:body.model});
    }
    if(path.endsWith('/approve'))return kept[body.token]===JSON.stringify(body.context)?json({plan:body.plan}):json({error:'another conversation'},409);
    return json({error:'unexpected '+path},404);
  };`;

// Bars 1–4 intro, 5–12 verse, 13–32 chorus. Drums and bass play from bar 5, track 5 is locked.
export const chatSong = `
  window.fixture=()=>{const x=blankProject(32);
    x.sections=[{id:'i',start:0,bars:4,title:'<b>Intro'},{id:'v',start:4,bars:8},{id:'h',start:12,bars:20}];
    x.tracks[1].name='<i>Bass "1"';x.tracks[1].vol=.8;x.tracks[4].lock=true;
    x.tracks[0].notes=[{n:36,s:64,d:1,v:.8}];
    x.tracks[1].notes=[{n:36,s:64,d:4,v:.8},{n:38,s:80,d:4,v:.8}];return x};
  window.listenFake=()=>{window.heard=[];window.realListen??=previewPart;previewPart=(x,a,b)=>heard.push([JSON.stringify(x),a,b])};
  window.listenReal=()=>{previewPart=realListen;0};0`;
