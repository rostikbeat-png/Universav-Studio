// Shared server-only structured action protocol. No notes, samples, titles, or raw audio
// are included in model context. The browser remains the final transaction validator.
import type { Project, Section, Track } from '../src/core/project.d.ts';

type ActionTrack = Readonly<Pick<Track, 'kind' | 'inst' | 'vol' | 'pan' | 'lock' | 'mute' | 'solo'>> & {
  readonly notes: Readonly<Pick<Track['notes'], 'length'>>;
};

type ActionProject = Readonly<Pick<Project, 'bpm' | 'key' | 'mode'>> & {
  sections: readonly Pick<Section, 'bars' | 'id' | 'plain'>[];
  tracks: readonly ActionTrack[];
};

type Schema =
  | { anyOf: readonly Schema[] }
  | { type: "string" | "number"; enum: readonly unknown[] }
  | { type: "integer" | "number"; minimum: number; maximum: number }
  | { type: "boolean" }
  | { type: "array"; minItems: number; maxItems: number; items: Schema }
  | { type: "object"; additionalProperties: false; required: string[]; properties: Record<string, Schema> };

// Keep the TypeScript action union in sync with the schema sent to providers.
type SchemaValue<S> =
  S extends { anyOf: readonly (infer Choice)[] } ? SchemaValue<Choice> :
  S extends { enum: readonly (infer Value)[] } ? Value :
  S extends { minimum: number } ? number :
  S extends { type: "boolean" } ? boolean :
  S extends { items: infer Item } ? SchemaValue<Item>[] :
  S extends { properties: infer Fields } ? { [K in keyof Fields]: SchemaValue<Fields[K]> } :
  never;

const obj = <const P extends Record<string, Schema>>(properties: P) =>
  ({type:"object",additionalProperties:false,required:Object.keys(properties),properties} satisfies Schema);
const en = <T extends string>(...values: T[])=>({type:"string",enum:values} satisfies Schema);
const int=(minimum: number,maximum: number)=>({type:"integer",minimum,maximum} satisfies Schema);
const track=int(1,80), bar=int(1,512), percent=int(0,100), bool={type:"boolean"} satisfies Schema;
const kinds=en("intro","verse","chorus","drop","bridge","outro");
const names=["Synth","FM","Sampler","Drums","Audio","Bass","Keys","Lead","Strings","Percussion","FX","Vocal"] as const;
const target={anyOf:[track,en("master")]};
const operation=<Op extends string, const F extends Record<string, Schema>>(op: Op,fields: F)=>obj({op:en(op),...fields});
const scope={track,from:bar,to:bar};
const choices=[
  operation("tempo",{value:int(40,240)}),
  operation("swing",{value:int(0,48)}),
  operation("key",{key:en(...'C C# D D# E F F# G G# A A# B'.split(' ')),mode:en("major","minor")}),
  operation("track",{inst:en("synth","fm","sample","drum","audio"),name:en(...names)}),
  operation("clip",{action:en("move","copy","split"),track,bar,to:bar}),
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
  operation("automation",{track,bar,value:int(0,150)}),
  operation("section",{action:en("move"),section:bar,to:bar}),
  operation("section",{action:en("copy"),section:bar,to:bar,variation:en("none","humanize","octave")}),
  operation("section",{action:en("remove"),section:bar}),
  operation("section",{action:en("resize"),section:bar,bars:bar}),
  operation("section",{action:en("insert"),to:bar,bars:bar,kind:kinds}),
  operation("section",{action:en("kind"),section:bar,kind:kinds}),
  operation("dropout",{...scope,action:en("drop","restore")}),
  operation("sound",{track,sound:en("synth","fm","piano","organ","bells","harp","flute","trumpet","strings","violin","cello","contrabass")}),
  operation("kit",{track,kit:int(0,5)}),
  operation("fade",{track,bar,side:en("in","out"),seconds:{type:"number",minimum:0,maximum:30}}),
  // "quoted" is the name in quotes from the request. It stays in the browser, the model never sees it.
  operation("rename",{track:{anyOf:[track,en("project")]},name:en(...names,"quoted")})
];
// The part of a wish that has no action. The browser has a text for every reason.
export const skipReasons=["new_notes","audio_edit","sound_search","lyrics","time_signature","locked","too_many","unclear","unsupported"] as const;
export const actionSchema=obj({
  actions:{type:"array",minItems:0,maxItems:12,items:{anyOf:choices}},
  skipped:{type:"array",minItems:0,maxItems:6,items:en(...skipReasons)}
});
export type ActionPlan = SchemaValue<typeof actionSchema>;

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}
function matches(v: unknown,s: Schema): boolean {
  if("anyOf" in s)return s.anyOf.some(x=>matches(v,x));
  if("enum" in s)return s.enum.includes(v);
  if("minimum" in s)return typeof v==="number"&&(s.type==="integer"?Number.isInteger(v):Number.isFinite(v))&&v>=s.minimum&&v<=s.maximum;
  if(s.type==="boolean")return typeof v==="boolean";
  if(s.type==="array")return Array.isArray(v)&&v.length>=s.minItems&&v.length<=s.maxItems&&v.every(x=>matches(x,s.items));
  if(s.type==="object")return isRecord(v)&&Object.keys(v).length===s.required.length&&s.required.every(k=>Object.hasOwn(v,k)&&matches(v[k],s.properties[k]));
  return false;
}
function isActionPlan(plan: unknown): plan is ActionPlan {
  // A plan does something or says why it cannot.
  return matches(plan,actionSchema)&&(plan as ActionPlan).actions.length+(plan as ActionPlan).skipped.length>0;
}
const kindOf=(s: ActionProject["sections"][number])=>s.plain?"plain":{i:"intro",v:"verse",h:"chorus",d:"drop",b:"bridge",f:"outro"}[s.id];
export function actionSnapshot(x: ActionProject) {
  let at=1;
  return {tempo:x.bpm,key:x.key,mode:x.mode,bars:x.sections.reduce((sum,s)=>sum+s.bars,0),
    sections:x.sections.map(s=>{const out={kind:kindOf(s),from:at,to:at+s.bars-1};at+=s.bars;return out;}),
    tracks:x.tracks.flatMap((t,i)=>t.lock?[]:[{index:i+1,kind:t.kind,instrument:t.inst,events:t.notes.length,
      gain:Math.round(t.vol*100),pan:Math.round(t.pan*100),mute:!!t.mute,solo:!!t.solo}]),
    lockedCount:x.tracks.filter(t=>t.lock).length};
}
function editParts(parts: number[],a: Extract<ActionPlan["actions"][number],{op: "section"}>,locked: boolean) {
  const at="section" in a ? a.section-1 : 0;
  if(at>=parts.length)throw Error("Invalid section");
  if(a.action==="kind")return;
  if(locked)throw Error("Project contains locked tracks");
  if("to" in a&&a.to>parts.length+(a.action==="move"?0:1))throw Error("Invalid section position");
  if(a.action==="move")parts.splice(a.to-1,0,...parts.splice(at,1));
  else if(a.action==="copy")parts.splice(a.to-1,0,parts[at]);
  else if(a.action==="insert")parts.splice(a.to-1,0,a.bars);
  else if(a.action==="resize")parts[at]=a.bars;
  else if(parts.length<2)throw Error("Last section");
  else parts.splice(at,1);
  if(parts.length>512||parts.reduce((sum,n)=>sum+n,0)>512)throw Error("Too many bars");
}
export function validateActions(plan: unknown,x: ActionProject): ActionPlan {
  if(!isActionPlan(plan))throw Error("Invalid action structure");
  // Numbers of an action mean the song after the actions before it.
  const parts=x.sections.map(s=>s.bars),locked=x.tracks.some(t=>t.lock);
  let additions=0;
  for(const a of plan.actions){
    const count=parts.reduce((sum,n)=>sum+n,0);
    const index="track" in a ? a.track : undefined;
    const t=typeof index==="number"?x.tracks[index-1]:null;
    if(typeof index==="number"&&(!t||t.lock))throw Error("Track unavailable");
    if(["tempo","key","swing"].includes(a.op)&&locked)throw Error("Project contains locked tracks");
    if(a.op==="track"&&x.tracks.length+(++additions)>80)throw Error("Track limit");
    if("from" in a&&(a.from>a.to||a.to>count))throw Error("Invalid bar range");
    if("bar" in a&&(a.bar>count||("to" in a&&a.to>count)))throw Error("Invalid bar");
    if(["transpose","quantize","velocity","variation"].includes(a.op)&&(!t||t.inst==="audio"))throw Error("Not a MIDI track");
    if(a.op==="sound"&&(t?.inst==="audio"||t?.inst==="drum")||a.op==="kit"&&t?.inst!=="drum"||a.op==="fade"&&t?.inst!=="audio")throw Error("Wrong track type");
    if(a.op==="rename"&&a.track==="project"&&a.name!=="quoted")throw Error("Project name must be quoted");
    if(a.op==="section")editParts(parts,a,locked);
  }
  return plan;
}
