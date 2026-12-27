// Shared by the server and the standalone build. No project data in errors.
export const mixModels = Object.freeze([
  "opencode/deepseek-v4.1-flash-free",
  "opencode/mimo-v2.6-flash-free",
  "opencode/nemotron-3.5-lightning-free",
]);
export const qwenModels = Object.freeze(["qwen3:1.7b","qwen3:4b-instruct"]);
export const gptModels = Object.freeze(["gpt-6.3-astra","gpt-6.2-astra","gpt-6.2-sol","gpt-6-luna"]);
export const paidConsent = "openai-paid-v1";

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

export function mixSnapshot(x) {
  const tracks = [];
  x.tracks.forEach((t, i) => {
    if (!t.lock) tracks.push({
      index: i + 1, kind: t.kind, gain: Math.round(t.vol * 100),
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
