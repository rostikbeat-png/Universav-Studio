import { localDesk } from './account.js';
import { coProducer } from './coproducer.js';
import { documentStore, hosted } from './state.js';

// What the user has allowed to send: to which service, from which project and what kind of data. The words are shown
// before the first request and accepted by a button. The server still checks the consent of every single request.
// Kinds: "chat", "parts" (notes), "beat", "history:<service>" (requests that another service answered).
const producerConsent = (() => {
  const KEY="us2.producer.consent";
  // Another number asks everybody again. Change it together with the meaning of the texts in coProducer.consentText().
  const WORDS=1;
  const scope=()=>(hosted?localDesk.profile()?.id??"":"")+"|"+documentStore.project.id+"|";
  function read() {
    try {const saved=JSON.parse(localStorage.getItem(KEY)||"{}");return saved&&typeof saved==="object"&&!Array.isArray(saved)?saved:{};}
    catch {return {};}
  }
  let memory={};
  const all=()=>({...read(),...memory});
  const name=(id,kind)=>scope()+coProducer.serviceOf(id)+"|"+kind;
  const value=(id,kind)=>(kind==="parts"||kind==="beat"?[kind]:["assistant","blueprint","mix"]).map(task=>coProducer.consentFor(id,task)).join()+"#"+WORDS;
  const has=(id,kind)=>all()[name(id,kind)]===value(id,kind);
  function write(next) {
    try {localStorage.setItem(KEY,JSON.stringify(Object.fromEntries(Object.entries(next).slice(-200))));memory={};}
    // Without storage the answer is good for this page only.
    catch {memory=next;}
  }
  function give(id,kind) {const next=all();delete next[name(id,kind)];next[name(id,kind)]=value(id,kind);write(next);}
  const mine=()=>Object.keys(all()).filter(k=>k.startsWith(scope()));
  function revoke() {const next=all();for(const k of mine())delete next[k];memory={};write(next);}
  return {has,give,revoke,get count() {return mine().length;}};
})();

export { producerConsent };
