// Shared by the server and the standalone build. No project data in errors.
export const mixModels = Object.freeze([
  "opencode/deepseek-v4.1-flash-free",
  "opencode/mimo-v2.6-flash-free",
  "opencode/nemotron-3.5-lightning-free",
]);
export const qwenModels = Object.freeze(["qwen3:1.7b","qwen3:4b-instruct"]);
export const gptModels = Object.freeze(["gpt-6.3-astra","gpt-6.2-astra","gpt-6.2-sol","gpt-6-luna"]);
export const paidConsent = "openai-paid-v1";
export const externalFreeConsent = "external-free-v1";
// Notes of the project go to the provider only with a consent of their own.
export const externalNotesConsent = "external-free-notes-v1";
export const paidNotesConsent = paidConsent + "-notes";
// A whole beat is several requests after one agreement, and a request can be repeated.
export const externalBeatConsent = "external-free-beat-v2";
// The chat with the producer sends more numbers of the song than a single edit, see server/assistant-protocol.ts.
export const externalChatConsent = "external-free-chat-v1";
export const paidChatConsent = paidConsent + "-chat";
// So do the last requests and the chosen place, see src/core/producer-talk.ts. `true` is the consent for a local model.
/** @param {string|true} consent */
export const talkConsent = consent => (consent === true ? "local-talk-v1" : consent + "-talk");

// Everything that differs between AI tasks. maxTokens is for services on the internet,
// localTokens for Ollama. A task that sends more of the project needs its own consent values.
const planConsent = Object.freeze({local:true,external:externalFreeConsent,paid:paidConsent});
const planLimits = Object.freeze({maxTokens:1536,localTokens:900,maxBytes:4096,inputBytes:8192,temperature:0.15,consent:planConsent});
export const aiTasks = Object.freeze({
  mix:planLimits, blueprint:planLimits, actions:planLimits, mastering:planLimits,
  // One answer of the chat: a text, edits and a list of steps. Cyrillic letters take two bytes.
  assistant:Object.freeze({maxTokens:2048,localTokens:1400,localContext:8192,maxBytes:12288,inputBytes:8192,temperature:0.3,
    consent:Object.freeze({local:true,external:externalChatConsent,paid:paidChatConsent})}),
  // Three options do not fit in the answer of the other tasks. The free Groq plan has 8000 tokens a minute for the
  // context and the answer together. The context of Ollama must hold both, or it drops the beginning.
  parts:Object.freeze({maxTokens:4096,localTokens:4096,localContext:8192,maxBytes:16384,inputBytes:8192,temperature:0.7,
    consent:Object.freeze({local:true,external:externalNotesConsent,paid:paidNotesConsent})}),
  // Two parts of a beat with two phrases each. Only free models on the internet have this task, see freeEngines.
  beat:Object.freeze({maxTokens:4096,localTokens:4096,localContext:8192,maxBytes:16384,inputBytes:8192,temperature:0.7,
    consent:Object.freeze({local:true,external:externalBeatConsent,paid:paidConsent+"-beat"})}),
});

// The only list of free engines. The server, its limits and the interface are built from it.
// A new service with an OpenAI-compatible API needs one entry here: adapter "openai-compatible",
// pricing "conditional-free", a fixed https url, model ids that start with "<id>/". For id "abc" the server
// then reads STUDIO_ABC_API_KEY, STUDIO_ABC_FREE_PLAN_CONFIRMED and STUDIO_FREE_ABC_DAILY_LIMIT.
// Optional: body (extra request fields), tokenField (when the service wants "max_tokens"),
// pause (seconds between two long requests, when the limit of a minute does not hold both).
// Every model has a level, see levelOf() in server/ai.ts, and a name and a description for the user.
const planTasks = Object.freeze(["mix","blueprint","actions","assistant","parts","beat"]);
export const modelLevels = Object.freeze(["free","pro"]);
export const freeEngines = Object.freeze([
  {id:"ollama",label:"Ollama",group:"Ollama / Qwen",adapter:"ollama",pricing:"local",limit:80,maxLimit:1000,models:[
    {id:qwenModels[0],label:"Qwen3 1.7B · Ollama (track planning)",level:"free",tasks:["blueprint"],name:"Qwen3 1.7B",about:{
      uk:"Невелика модель на комп’ютері студії. Лише план нового треку.",
      en:"A small model on the studio computer. Plans new tracks only."}},
    {id:qwenModels[1],label:"Qwen3 4B Instruct · Ollama (planning + mix)",level:"free",tasks:["blueprint","mix","mastering","parts","assistant"],name:"Qwen3 4B",about:{
      uk:"Модель на комп’ютері студії. План нового треку, партії, мікс і мастеринг.",
      en:"A model on the studio computer. New track plans, parts, mixing and mastering."}},
  ]},
  {id:"openrouter",label:"OpenRouter",adapter:"openrouter",pricing:"zero-price",limit:30,maxLimit:50,models:[
    {id:"openrouter/free",label:"OpenRouter Free Models Router",level:"free",tasks:planTasks,name:"OpenRouter Free",about:{
      uk:"Сервіс сам обирає одну зі своїх безкоштовних моделей, тому відповіді можуть бути різними.",
      en:"The service picks one of its free models, so the answers can differ."}},
    {id:"openrouter/z-ai/glm-5.3:free",label:"GLM 5.3 Free · OpenRouter",level:"free",tasks:planTasks,name:"GLM 5.3",about:{
      uk:"Загальна текстова модель. План треку, цілий біт, партії, мікс і команди.",
      en:"A general text model. Track plans, whole beats, parts, mixing and commands."}},
    {id:"openrouter/nvidia/nemotron-3.5-super-vl:free",label:"Nemotron 3.5 Super VL Free · OpenRouter",level:"free",tasks:planTasks,name:"Nemotron 3.5 Super",about:{
      uk:"Загальна модель NVIDIA. План треку, цілий біт, партії, мікс і команди.",
      en:"A general NVIDIA model. Track plans, whole beats, parts, mixing and commands."}},
  ]},
  {id:"groq",label:"Groq",adapter:"openai-compatible",pricing:"conditional-free",limit:30,maxLimit:100,
    url:"https://api.groq.com/openai/v1/chat/completions",body:{reasoning_effort:"low"},pause:61,models:[
    {id:"groq/openai/gpt-oss-20b",label:"Groq GPT-OSS 20B (conditional free tier)",level:"free",tasks:planTasks,name:"GPT-OSS 20B",about:{
      uk:"Менша з двох моделей GPT-OSS. План треку, цілий біт, партії, мікс і команди.",
      en:"The smaller of the two GPT-OSS models. Track plans, whole beats, parts, mixing and commands."}},
    {id:"groq/openai/gpt-oss-120b",label:"Groq GPT-OSS 120B (conditional free tier)",level:"free",tasks:planTasks,name:"GPT-OSS 120B",about:{
      uk:"Більша з двох моделей GPT-OSS. План треку, цілий біт, партії, мікс і команди.",
      en:"The larger of the two GPT-OSS models. Track plans, whole beats, parts, mixing and commands."}},
  ]},
  {id:"gemini",label:"Gemini",adapter:"gemini",pricing:"conditional-free",limit:10,maxLimit:100,models:[
    {id:"gemini/gemini-3.5-flash-lite",label:"Gemini 3.5 Flash-Lite (unbilled project)",level:"free",tasks:planTasks,name:"Gemini 3.5 Flash-Lite",about:{
      uk:"Полегшена модель Google. План треку, цілий біт, партії, мікс і команди.",
      en:"A lighter Google model. Track plans, whole beats, parts, mixing and commands."}},
  ]},
]);

// Same order as styleNames and the six instrumental producer tracks.
export const originalGenres = ["dark trap","drill","phonk","rage","boom bap","lo-fi",
  "pop","cinematic strings","house","dnb","hard techno","rock","r&b","afro dancehall","ambient"];
export const originalParts = ["intro","main","outro"];
export const originalFocus = ["drums","bass","chords","lead","atmosphere","percussion"];
const blueprintObject = properties => ({type:"object",additionalProperties:false,
  required:Object.keys(properties),properties});
const blueprintPart = blueprintObject({
  energy:{type:"string",enum:["low","medium","high"]},
  focus:{type:"string",enum:originalFocus},
});
export const blueprintSchema = blueprintObject({
  genre:{type:"string",enum:originalGenres},
  tempo:{type:"integer",minimum:60,maximum:180},
  key:{type:"string",enum:"C C# D D# E F F# G G# A A# B".split(" ")},
  mode:{type:"string",enum:["minor","major"]},
  bars:{type:"integer",enum:[16,24,32,48,64]},
  intro:blueprintPart,main:blueprintPart,outro:blueprintPart,
});
// What a model returns: the plan and the name to look up in Wikipedia before a whole beat, see server/reference.ts.
export const blueprintAnswerSchema = blueprintObject({...blueprintSchema.properties,article:{type:"string"}});
export function validateBlueprint(plan) {
  function valid(v,s) {
    if (s.enum) return s.enum.includes(v);
    if (s.type==="integer") return Number.isInteger(v) && v>=s.minimum && v<=s.maximum;
    return v && typeof v==="object" && !Array.isArray(v) &&
      Object.keys(v).length===s.required.length &&
      s.required.every(k=>Object.hasOwn(v,k) && valid(v[k],s.properties[k]));
  }
  if (!valid(plan,blueprintSchema)) throw Error("Некоректний план аранжування");
  return plan;
}

// What a track plays, in a word. Without it a model takes "the bass" for any track.
/** @param {{inst:string,kind:number,notes:readonly {s:number,n:number}[]}} t */
export function trackRole(t) {
  if (t.inst === "audio") return "recording";
  if (t.inst === "drum") return t.kind === 5 ? "percussion" : "drums";
  const named = {1:"bass",2:"chords",4:"atmosphere"}[t.kind];
  if (named || !t.notes.length) return named || "lead";
  // New tracks of every instrument have the kind of a melody.
  const pitches = t.notes.map(n => n.n).sort((a,b) => a - b);
  if (pitches[pitches.length >> 1] < 48) return "bass";
  return t.notes.length >= 2 * new Set(t.notes.map(n => Math.round(n.s))).size ? "chords" : "lead";
}

export function mixSnapshot(x) {
  const tracks = [];
  x.tracks.forEach((t, i) => {
    if (!t.lock) tracks.push({
      index: i + 1, role: trackRole(t), kind: t.kind, gain: Math.round(t.vol * 100),
      pan: Math.round(t.pan * 100), count: t.notes.length,
    });
  });
  return { tempo: x.bpm, sections: x.sections.length, tracks };
}

export function validateMix(plan, x) {
  function requireValid(ok) {
    if (!ok) throw Error("Некоректний план або захищена доріжка");
  }
  function exact(obj, keys) {
    requireValid(obj && typeof obj === "object" && !Array.isArray(obj) &&
      Object.keys(obj).sort().join("|") === keys &&
      keys.split("|").every(k => Object.hasOwn(obj,k)));
  }
  exact(plan,"edits");
  requireValid(Array.isArray(plan.edits) && plan.edits.length >= 1 && plan.edits.length <= 16);
  const seen = new Set();
  for (const edit of plan.edits) {
    exact(edit,"action|index|value");
    const {index,action,value} = edit;
    requireValid(Number.isInteger(index) && index >= 1 && index <= x.tracks.length &&
      !x.tracks[index-1].lock && ["gain","pan","mute"].includes(action));
    requireValid(action === "mute" ? typeof value === "boolean" :
      Number.isInteger(value) && value <= 100 && value >= (action === "gain" ? 0 : -100));
    const key = index + ":" + action;
    requireValid(!seen.has(key));
    seen.add(key);
  }
  return plan;
}

export function applyMix(plan, x) {
  validateMix(plan,x);
  for (const {index,action,value} of plan.edits) {
    const track = x.tracks[index-1];
    if (action === "mute") track.mute = value;
    else if (action === "gain") track.vol = value / 100;
    else track.pan = value / 100;
  }
}


export const masterTargets=Object.freeze({stream:-14,dynamic:-18,punch:-11});
export const masterModelSchema={type:'object',additionalProperties:false,required:['low','mid','high','ratio','threshold'],properties:{
 low:{type:'number',minimum:-3,maximum:3,description:'Low EQ gain in dB, not frequency'},mid:{type:'number',minimum:-3,maximum:3,description:'Mid EQ gain in dB, not frequency'},
 high:{type:'number',minimum:-3,maximum:3,description:'High EQ gain in dB, not frequency'},ratio:{type:'number',minimum:1,maximum:3},threshold:{type:'number',minimum:-24,maximum:0}
}};
export const masterModelInstruction='Choose conservative mastering gain corrections, NOT frequencies. low, mid and high are gain in DECIBELS, each a number from -3 to +3, where zero is no change; use the spectral percentages only to decide if correction is needed. ratio is compression ratio 1 to 3; threshold is dB from -24 to 0. Preserve dynamics. Example valid JSON: {"low":0,"mid":-0.5,"high":0.5,"ratio":1.2,"threshold":-18}. Output ONLY these five numbers in JSON.';
export function validMasterTone(v){
 return !!v && typeof v==='object' && !Array.isArray(v) && Object.keys(v).length===5 &&
 Object.entries(masterModelSchema.properties).every(([k,r])=>Number.isFinite(v[k])&&v[k]>=r.minimum&&v[k]<=r.maximum);
}
export function validMasterProcessing(v){
 if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).length!==8)return false;
 const {low,mid,high,ratio,threshold,gain,enabled,target}=v;
 return validMasterTone({low,mid,high,ratio,threshold})&&Number.isFinite(gain)&&gain>=-36&&gain<=8&&typeof enabled==='boolean'&&Object.hasOwn(masterTargets,target);
}
export function validMasterMetrics(v){
 const bounds={lufs:[-70,12],peak:[-90,35],crest:[0,80],low:[0,100],mid:[0,100],high:[0,100],dynamic:[0,80]};
 return !!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===7&&Object.entries(bounds).every(([k,[a,b]])=>Number.isFinite(v[k])&&v[k]>=a&&v[k]<=b)&&Math.abs(v.low+v.mid+v.high-100)<1;
}
