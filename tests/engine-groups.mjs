// The model menu of the producer chat comes from the catalogue in mix-plan.mjs.
import ts from 'typescript';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import * as shared from '../src/mix-plan.mjs';

const about={uk:'Опис моделі.',en:'Model description.'},tasks=['mix','blueprint','assistant'];
const added={id:'demo',label:'Demo',adapter:'openai-compatible',pricing:'conditional-free',limit:3,maxLimit:20,
  url:'https://api.demo.invalid/v1/chat/completions',models:[
    {id:'demo/plain-1',label:'Demo plain',level:'free',tasks,name:'Plain',about},
    {id:'demo/strong-1',label:'Demo strong',level:'pro',tasks,name:'Strong',about}]};
// Compile each real ES module against the isolated providers and UI doubles below.
const modules=['coproducer','producer-beat','producer-parts'].map(name=>{
  const js=readFileSync(new URL('../src/'+name+'.js',import.meta.url),'utf8');
  return new vm.Script('(function(exports,require){'+ts.transpileModule(js,{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2023},
  }).outputText+'})');
});
function panel({catalogue=shared.freeEngines,ai,owner=false,hosted=true,language='en',saved=null}) {
  const page={innerHTML:''},storage={'us.model':saved};
  const context=vm.createContext({...shared,freeEngines:catalogue,hosted,language,tr:x=>x,stop(){},drawProducer(){},sessionState:{},
    localStorage:{getItem:k=>storage[k]??null,setItem:(k,v)=>{storage[k]=v;}},
    localDesk:{profile:()=>({ai,owner,quota:{remaining:8,daily:8}})},$:id=>id==='aside'?page:null});
  for(const module of modules) module.runInContext(context)(context,()=>context);
  return {ui:context.coProducer,storage};
}
const info=(engine,m,allowed)=>({id:m.id,label:m.label,provider:engine.id,external:true,free:true,pricing:engine.pricing,
  level:m.level,consent:shared.externalFreeConsent,tasks:m.tasks,allowed,notice:'Operator-confirmed free tier; billing status is not independently verified. Keep billing disabled.'});
function state(owner,catalogue=[...shared.freeEngines,added]) {
  const modelInfo=[...shared.freeEngines[2].models.map(m=>info(shared.freeEngines[2],m,true)),...added.models.map(m=>info(added,m,m.level==='free'))];
  return {provider:'free',models:modelInfo.filter(m=>m.allowed).map(m=>m.id),modelInfo,reason:'',
    engines:catalogue.map(e=>{
      const models=modelInfo.filter(m=>m.provider===e.id);
      return {id:e.id,label:e.label,available:!!models.length,models,limit:e.limit,remaining:e.limit,
        reason:models.length?'':owner?'Free '+e.label+' account confirmation required.':'This engine is not available now.'};
    })};
}
const catalogue=[...shared.freeEngines,added];

const shipped=panel({ai:state(true)}).ui.engineView();
assert.deepEqual(Array.from(shipped.groups,g=>g.label.split(' · ')[0]),['Ollama / Qwen','OpenRouter','Groq','Gemini','OpenCode']);
assert.deepEqual(shipped.groups.slice(0,4).flatMap(g=>Array.from(g.items,i=>i.id)),shared.freeEngines.flatMap(e=>e.models.map(m=>m.id)));
for(const m of shared.freeEngines.flatMap(e=>e.models))assert.ok(m.name&&/[а-яіїєґ]/i.test(m.about.uk)&&!/[а-яіїєґ]/i.test(m.about.en),m.id);

for(const language of ['uk','en']) {
  const view=panel({catalogue,ai:state(true),language}).ui.engineView();
  const group=view.groups.find(g=>g.label.startsWith('Demo · '));
  assert.match(group.label,language==='uk'?/умовно безкоштовний API/:/conditional free-tier API/);
  const [plain,strong]=group.items;
  assert.equal(plain.label,'Plain');assert.ok(plain.enabled&&!plain.locked);
  assert.ok(!strong.enabled&&strong.locked);assert.match(strong.label,/^🔒 Strong · /);
  const card=panel({catalogue,ai:state(true),language}).ui.engineSummary().entries.find(e=>e.id==='demo');
  assert.ok(card.available);assert.match(card.description,/3 \/ 3/);
}

// Setup advice is only for the owner.
const words=/Configure-Free-Engines|keys?\b|(?<![а-яіїє])ключ|білінг|billing|STUDIO_|confirmation|підтвердження|OpenCode/i;
for(const language of ['uk','en']) {
  const text=owner=>JSON.stringify(panel({catalogue,ai:state(owner),owner,language}).ui.engineSummary());
  assert.match(text(true),/Configure-Free-Engines\.cmd/);assert.match(text(true),/Groq, Gemini (та|and) Demo/);
  assert.match(text(true),language==='uk'?/Потрібне підтвердження безкоштовного облікового запису OpenRouter\./:/Free OpenRouter account confirmation required\./);
  assert.doesNotMatch(text(false),words);
  assert.match(text(false),language==='uk'?/Цей рушій зараз недоступний/:/This engine is not available now/);
}
assert.match(JSON.stringify(panel({hosted:false}).ui.engineSummary()),/Configure-Free-Engines\.cmd/);

// The last choice comes back only when it can be used, and nothing replaces it.
const picked=panel({catalogue,ai:state(false)});
picked.ui.selectModel('demo/strong-1');
assert.equal(picked.ui.engineView().current,'');assert.equal(picked.storage['us.model'],null);
picked.ui.selectModel('demo/plain-1');
assert.equal(picked.storage['us.model'],'demo/plain-1');
const again=panel({catalogue,ai:state(false),saved:'demo/plain-1'});
again.ui.prepare();
assert.equal(again.ui.engineView().current,'demo/plain-1');assert.equal(again.ui.engineView().about,about.en);
for(const saved of ['demo/strong-1','gemini/gemini-3.5-flash-lite']) {
  const gone=panel({catalogue,ai:state(false),saved});
  gone.ui.prepare();
  assert.equal(gone.ui.engineView().current,'');assert.match(gone.ui.engineView().notice,/not available now/);
  assert.equal(gone.storage['us.model'],saved);
}
const unknown=panel({catalogue,ai:state(false),saved:'<b>x</b>'});
unknown.ui.prepare();
assert.equal(unknown.ui.engineView().current,'');assert.equal(unknown.ui.engineView().notice,'');
// Nothing was chosen yet: the first free model that can talk. The rules stay when the user chose them.
const fresh=panel({catalogue,ai:state(false)});
fresh.ui.prepare();
assert.equal(fresh.ui.engineView().current,shared.freeEngines[2].models.find(m=>m.tasks.includes('assistant')).id);
assert.equal(fresh.storage['us.model'],null,'the choice of the studio is not saved as a choice of the user');
const rules=panel({catalogue,ai:state(false),saved:'rules'});
rules.ui.prepare();
assert.equal(rules.ui.engineView().current,'');
const none=panel({catalogue,ai:{provider:'free',models:[],modelInfo:[],engines:[],reason:''}});
none.ui.prepare();
assert.equal(none.ui.engineView().current,'');
console.log('PASS model list: groups, names, descriptions and locks come from the catalogue, setup advice only for the owner, remembered choice never replaced');
