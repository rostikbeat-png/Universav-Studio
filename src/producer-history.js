import { localDesk } from './account.js';
import { tr } from './i18n.js';
import { documentStore, hosted } from './state.js';

// The messages of the chat, for one user and one project. With a server they are saved with the project there, see
// server/chat.ts. The offline page keeps them in the storage of the browser. Only what the user saw is saved.
const producerHistory = (() => {
  // The limits of the server, see chatLimits there.
  const limits={text:1500,lines:16,line:240,next:4,label:100,place:160,offline:60};
  const chats=new Map();
  let changed=()=>{};
  const user=()=>hosted?localDesk.profile()?.id??"":"";
  const rowOf=chat=>chat.key===keyNow()?localDesk.active()?.id??chat.row:chat.row;
  const keyNow=()=>JSON.stringify([user(),documentStore.project?.id]);
  const place=id=>"us2.chat."+id;

  function open() {
    const key=keyNow();
    let chat=chats.get(key);
    if(!chat)chats.set(key,chat={key,project:documentStore.project?.id,messages:[],loaded:false,loading:false,trouble:"",draft:"",scroll:null,saving:Promise.resolve()});
    if(hosted)chat.row=rowOf(chat);
    if(!chat.loaded&&!chat.loading&&!chat.trouble)load(chat);
    return chat;
  }
  function load(chat) {
    chat.trouble="";
    if(!hosted) {
      chat.loaded=true;
      try {
        const saved=JSON.parse(localStorage.getItem(place(chat.project))||"[]");
        if(Array.isArray(saved))chat.messages.unshift(...saved.filter(m=>m&&typeof m.text==="string"&&["user","producer"].includes(m.role)).map(restored));
      } catch {}
      return;
    }
    // A new project has no history before it is saved.
    if(!chat.row)return;
    chat.loading=true;
    localDesk.api("projects/"+chat.row+"/chat").then(({messages})=>{
      const known=new Set(chat.messages.map(m=>m.id));
      chat.messages.unshift(...messages.filter(m=>!known.has(m.id)).map(restored));
      chat.loaded=true;
    }).catch(e=>{chat.trouble=tr(e.message);}).finally(()=>{chat.loading=false;changed();});
  }
  const restored=m=>({...m,state:"done",old:true,cards:[],lines:m.lines??[],next:(m.next??[]).map(label=>({label}))});
  const line=(text,max)=>{const clean=String(text).replace(/[\x00-\x1f\x7f]+/g," ").trim();return clean.length>max?clean.slice(0,max-1)+"…":clean;};
  function compact(m) {
    const text=[m.text,m.error,m.question?.text].filter(Boolean).join("\n").replace(/[\x00-\x09\x0b-\x1f\x7f]/g," ").slice(0,limits.text);
    const lines=(m.lines??[]).map(l=>({state:l.state,text:line(l.text,limits.line)})).filter(l=>l.text).slice(0,limits.lines);
    const next=(m.question?.choices??(m.next??[]).map(n=>n.label)).map(s=>line(s,limits.label)).filter(Boolean).slice(0,limits.next);
    return {id:m.id,role:m.role,text,...(m.place?{place:line(m.place,limits.place)}:{}),...(m.model?{model:line(m.model,120)}:{}),
      ...(m.seconds>0?{seconds:Math.round(m.seconds)}:{}),...(lines.length?{lines}:{}),...(next.length?{next}:{})};
  }
  // The same message again is the message with a later state. A failure is told once and never stops the work.
  function save(chat,m) {
    if(m.mine===false||chat.gone)return;
    const message=compact(m);
    if(!message.text.trim()&&!message.lines)return;
    if(!hosted) {
      try {localStorage.setItem(place(chat.project),JSON.stringify(chat.messages.slice(-limits.offline).map(m=>({...compact(m),at:m.at})).filter(m=>m.text.trim()||m.lines)));}
      catch {chat.trouble=tr("Історію чату не вдалося зберегти.");}
      return;
    }
    const owner=user();
    chat.saving=chat.saving.then(async()=>{
      if(!rowOf(chat))await localDesk.flush();
      const row=rowOf(chat);
      if(!row||user()!==owner)return;
      chat.row=row;
      await localDesk.api("projects/"+row+"/chat","POST",{message});
      if(chat.trouble){chat.trouble="";changed();}
    }).catch(()=>{chat.trouble=tr("Історію чату не вдалося зберегти.");changed();});
  }
  async function clear(chat) {
    await chat.saving;
    if(!hosted)try{localStorage.removeItem(place(chat.project));}catch{}
    else if(rowOf(chat))await localDesk.api("projects/"+rowOf(chat)+"/chat","DELETE",{});
    chat.messages=[];chat.trouble="";chat.loaded=true;
  }
  // The project was deleted for good. An answer that is still on its way must not write the chat again.
  function forget(project) {
    for(const [key,chat] of chats)if(chat.project===project){chat.gone=true;chats.delete(key);}
    if(!hosted)try{localStorage.removeItem(place(project));}catch{}
  }
  return {open,load,save,clear,forget,onChange(fn) {changed=fn;}};
})();

export { producerHistory };
