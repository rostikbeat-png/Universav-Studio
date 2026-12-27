// Shared server-only structured action protocol. No notes, samples, titles, or raw audio
// are included in model context. The browser remains the final transaction validator.
const obj = properties => ({type:"object",additionalProperties:false,required:Object.keys(properties),properties});
const en = (...values)=>({type:"string",enum:values});
const int=(minimum,maximum)=>({type:"integer",minimum,maximum});
const track=int(1,80), bar=int(1,512), percent=int(0,100), bool={type:"boolean"};
const target={anyOf:[track,en("master")]};
const operation=(op,fields)=>obj({op:en(op),...fields});
const scope={track,from:bar,to:bar};
const choices=[
  operation("tempo",{value:int(40,240)}),
  operation("swing",{value:int(0,48)}),
  operation("key",{key:en(...'C C# D D# E F F# G G# A A# B'.split(' ')),mode:en("major","minor")}),
  operation("track",{inst:en("synth","fm","sample","drum","audio"),name:en("Synth","FM","Sampler","Drums","Audio","Bass","Keys","Lead","Strings","Percussion","FX","Vocal")}),
  operation("clip",{action:en("move","copy"),track,bar,to:bar}),
  operation("clip",{action:en("split"),track,bar,to:bar}),
  operation("quantize",{...scope,grid:{type:"number",enum:[0.5,1,2,4]}}),
  operation("transpose",{...scope,semitones:int(-24,24)}),
  operation("velocity",{...scope,value:int(1,100)}),
  operation("variation",{...scope,kind:en("humanize","octave")}),
  operation("mix",{track:target,field:en("gain"),value:int(0,135)}),
  operation("mix",{track,field:en("pan"),value:int(-100,100)}),
  operation("mix",{track,field:en("mute","solo"),value:bool}),
  operation("fx",{track:target,effect:en("eq"),value:int(-12,12),on:bool}),
  operation("fx",{track:target,effect:en("comp","drive","crush","chorus","flanger","phaser","delay","verb"),value:percent,on:bool}),
  operation("fx",{track:target,effect:en("limit"),value:int(50,100),on:bool}),
  operation("automation",{track,bar,value:int(0,150)})
];
export const actionSchema=obj({actions:{type:"array",minItems:1,maxItems:12,items:{anyOf:choices}}});
function matches(v,s) {
  if(s.anyOf)return s.anyOf.some(x=>matches(v,x));
  if(s.enum)return s.enum.includes(v);
  if(s.type==="integer")return Number.isInteger(v)&&v>=s.minimum&&v<=s.maximum;
  if(s.type==="boolean")return typeof v==="boolean";
  if(s.type==="array")return Array.isArray(v)&&v.length>=s.minItems&&v.length<=s.maxItems&&v.every(x=>matches(x,s.items));
  if(s.type==="object")return !!v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===s.required.length&&s.required.every(k=>Object.hasOwn(v,k)&&matches(v[k],s.properties[k]));
  return false;
}
export function actionSnapshot(x) {
  let at=1;
  return {tempo:x.bpm,key:x.key,mode:x.mode,bars:x.sections.reduce((sum,s)=>sum+s.bars,0),
    sections:x.sections.map(s=>{const out={from:at,to:at+s.bars-1};at+=s.bars;return out;}),
    tracks:x.tracks.flatMap((t,i)=>t.lock?[]:[{index:i+1,kind:t.kind,instrument:t.inst,events:t.notes.length,
      gain:Math.round(t.vol*100),pan:Math.round(t.pan*100),mute:!!t.mute,solo:!!t.solo}]),
    lockedCount:x.tracks.filter(t=>t.lock).length};
}
export function validateActions(plan,x) {
  if(!matches(plan,actionSchema))throw Error("Invalid action structure");
  const count=x.sections.reduce((sum,s)=>sum+s.bars,0);
  let additions=0;
  for(const a of plan.actions){
    const t=typeof a.track==="number"?x.tracks[a.track-1]:null;
    if(typeof a.track==="number"&&(!t||t.lock))throw Error("Track unavailable");
    if(["tempo","key","swing"].includes(a.op)&&x.tracks.some(t=>t.lock))throw Error("Project contains locked tracks");
    if(a.op==="track"&&x.tracks.length+(++additions)>80)throw Error("Track limit");
    if(a.from!==undefined&&(a.from>a.to||a.to>count))throw Error("Invalid bar range");
    if(a.bar!==undefined&&(a.bar>count||(a.to!==undefined&&a.to>count)))throw Error("Invalid bar");
    if(["transpose","quantize","velocity","variation"].includes(a.op)&&(!t||t.inst==="audio"))throw Error("Not a MIDI track");
  }
  return plan;
}
