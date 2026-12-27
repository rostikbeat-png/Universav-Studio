import {execFile} from 'node:child_process';
import {existsSync,readdirSync,realpathSync} from 'node:fs';
import {join,relative,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {check} from './projects.ts';
import {dataRoot} from './data-root.mjs';

type VstNote = [pitch: number, start: number, end: number, velocity: number];
type VstJob =
  | {kind: 'instrument'; duration: number; notes: VstNote[]}
  | {kind: 'effect'; duration: number; audio: string};

export function listPlugins(root: string): string[]{
  const paths: string[]=[];
  if(!existsSync(root))return paths;
  const base=realpathSync(root);
  function visit(path: string,depth: number){
    if(depth>4||paths.length>=256)return;
    for(const entry of readdirSync(path,{withFileTypes:true})){
      if(entry.isSymbolicLink())continue;
      const full=join(path,entry.name);
      if(/\.vst3$/i.test(entry.name)){
        const rel=relative(base,realpathSync(full));
        if(!isAbsolute(rel)&&!rel.startsWith('..'))paths.push(full);
      }else if(entry.isDirectory())visit(full,depth+1);
    }
  }
  visit(base,0);
  return paths.sort();
}
export function normalizeJob(body: unknown): VstJob {
  check(body!==null && typeof body==='object');
  const {kind,duration,notes,audio}=body as Record<string, unknown>;
  check(typeof duration==='number'&&Number.isFinite(duration)&&duration>0&&duration<=110,400,'VST3 · 110 s max');
  if(kind==='instrument'){
    check(Array.isArray(notes)&&notes.length>0&&notes.length<=20000&&notes.every((n: unknown): n is VstNote =>
      Array.isArray(n)&&n.length===4&&n.every(Number.isFinite)&&Number.isInteger(n[0])&&n[0]>=0&&n[0]<=127&&
      n[1]>=0&&n[2]>n[1]&&n[2]<=duration&&n[3]>=0&&n[3]<=1));
    return {kind,duration,notes};
  }
  check(kind==='effect'&&typeof audio==='string'&&audio.length<=28500000&&/^[a-zA-Z0-9+/]+=*$/.test(audio));
  return {kind,duration,audio};
}
export function vstBridge(env: NodeJS.ProcessEnv,external: boolean){
  const python=fileURLToPath(new URL('.vst-env/Scripts/python.exe',dataRoot));
  const root='C:\\Program Files\\Common Files\\VST3';
  const enabled=process.platform==='win32'&&!external&&env.STUDIO_VST==='1'&&existsSync(python);
  const plugins=enabled?listPlugins(root):[];
  let processing=false;
  return {
    list:()=>plugins.map(p=>relative(root,p)),
    render:async (body: unknown)=>{
      check(enabled,403);
      check(!processing,429,'VST3 busy');
      check(body!==null && typeof body==='object' && 'plugin' in body);
      const {plugin}=body;
      check(typeof plugin==='number'&&Number.isInteger(plugin)&&!!plugins[plugin]);
      const input=normalizeJob(body);
      processing=true;
      try{
        return await new Promise<{audio: string}>((ok,no)=>{
          const child=execFile(python,['-I',fileURLToPath(new URL('./render_vst.py',import.meta.url)),plugins[plugin]],
            {timeout:90000,maxBuffer:24*1024*1024,encoding:'buffer',windowsHide:true},(error,wav)=>{
              if(error||wav.subarray(0,4).toString()!=='RIFF')return no(Object.assign(Error('VST3 · check plugin type, activation and audio output'),{status:422}));
              ok({audio:wav.toString('base64')});
            });
          child.stdin!.on('error',()=>{});child.stdin!.end(JSON.stringify(input));
        });
      }finally{processing=false;}
    }
  };
}
