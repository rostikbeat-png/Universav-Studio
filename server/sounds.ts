// Public, pinned CC0 sample catalogs; only the selected isolated sample is fetched.
// https://github.com/sgossner/VCSL (LICENSE + README)
// https://github.com/stargatedaw/stargate-sample-pack (LICENSE + contributor READMEs)
// https://api.openverse.org/v1/ (anonymous search metadata, not media hosting)
import { createHash, randomBytes } from 'node:crypto';
import { check } from './projects.ts';

type Fields = Record<string,unknown>;
type Source = keyof typeof catalogs;
type PinnedEntry = NonNullable<ReturnType<typeof githubEntry>>;
type LinkEntry = NonNullable<ReturnType<typeof openverseEntry>>;
type Entry = PinnedEntry | LinkEntry;
type CatalogState = {items?: PinnedEntry[]; promise?: Promise<PinnedEntry[]>; retryAfter?: number};
type Results = {items: LinkEntry[]; page:number; pages:number; total:number; notice:string};
type Token = {owner:number; entry:Entry; expires:number};
const record = (value: unknown): value is Fields => !!value && typeof value==='object' && !Array.isArray(value);
const CC0 = 'https://creativecommons.org/publicdomain/zero/1.0/';
const PAGE = 24, OV_PAGE = 20, MAX_AUDIO = 12 * 1024 * 1024, MAX_SECONDS = 30;
const MINUTE = 60000, DAY = 1440*MINUTE, TTL = 15*MINUTE;
const catalogs = Object.freeze({
  vcsl: {repo:'sgossner/VCSL', commit:'c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e'},
  stargate: {repo:'stargatedaw/stargate-sample-pack', commit:'dbfd6ec52d4ed53b60bdbea5fc6adf295127c027'}
});
const treeUrl = (c: typeof catalogs[Source]) => 'https://api.github.com/repos/'+c.repo+'/git/trees/'+c.commit+'?recursive=1';
const encPath = (p: string) => p.split('/').map(encodeURIComponent).join('/');
const clean = (s: unknown): s is string => typeof s === 'string' && s.length > 0 && s.length <= 240 &&
  !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069<>]/u.test(s);
const safePath = (p: unknown): p is string => typeof p === 'string' && p.length <= 400 && p.split('/').every(
  s=>s.length>0 && s!=='.' && s!=='..' && /^[A-Za-z0-9 #(),.'!_+-]+$/.test(s));
const isPassage = /(?:^|[\s_./-])(?:loops?|demo[s]?|songs?|music|rhythms?|beats?|riffs?|vocals?|voices?|speeches|speech|melod(?:y|ies)|chords?|phrases?|scales?|arpeggios?|licks?|themes?|sequences?|glissandos?|gliss|bpm)(?=$|[\s_./-]|\d)/i;
// VCSL folder families reviewed at the fixed upstream commit. Only individual notes
// (or standalone unpitched instrument hits) enter the playable catalog.
const pitched = new Set([
  'Baroque Alto Recorder','Baroque Bass Recorder','Baroque Soprano Recorder','Baroque Tenor Recorder',
  'Ocarina, Small','Ocarina, Typical','Pipe Organ','Renaissance Organ','Harmonica-Hohner-Special20-C',
  'Harmonica-Hohner-Special20-F','Harmonica-Hohner-Super64','Saxello','Tenor Saxophone',
  'Concert Harp','Folk Harp','Strumstick','Dan Tranh','Grand Piano, Kawai','Grand Piano, Kawai - Legacy',
  'Grand Piano, Steinway B','Harpsichord, English','Harpsichord, Flemish','Harpsichord, French',
  'Harpsichord, Italian','Harpsichord, Unk','Psaltery, Bowed and Plucked','Upright Piano, Knight',
  'Upright Piano, Yamaha','Clavisynth','FM Piano','Piano 1','Wine Glasses','Kalimba, Kenya',
  'Kalimba, Tanzania','Mbira dzaVadzimu Nyamaropa, Zimbabwe, Low B','Mbira Mavembe (Gandanga), Zimbabwe, Low G',
  'Nyunga Nyunga, Mozambique, Low F','Balafon','Glockenspiel','Hand Chimes','Marimba',
  'Tubular Bells 1','Tubular Bells 2','Tubular Glockenspiel','Vibraphone','Xylophone'
]);
const percussion = new Set([
  'Ball Whistle','Train Whistle, Toy','Siren','Didgeridoo','Agogo Bells','Anvil','Bell Tree','Bell Tree - Legacy',
  'Brake Drum','Cabasa','Cajon','Claps','Clash Cymbals 1','Clash Cymbals 2','Claves','Cowbells','Finger Cymbals',
  'Flexatone','Gong 1','Guiro','Hand Bells, Nepalese','Hi-Hat Cymbal','Mark Trees','Ratchet','Shaker - Legacy',
  'Shaker, Large','Shaker, Small','Slapstick','Sleigh Bells','Slit Drum','Suspended Cymbal 1','Suspended Cymbal 2',
  'Tambourine 1','Tambourine 2','Tambourine 3 - Legacy','Tambourine 4 - Legacy','Tambourine 5 - Legacy',
  'Triangles','Vibraslap','Woodblock','Ocean Drum','Bass Drum 1','Bass Drum 2','Bass Drum 3 - Legacy','Bongos',
  'Conga','Darbuka','Frame Drum','Legacy Snares','Legacy Toms','Snare Drum, Modern 1','Snare Drum, Modern 2',
  'Snare Drum, Modern 3','Snare Drum, Rope Tension','Timpani 1','Timpani 2','Tom 1','Tom 2'
]);
const families = new Set(['Aerophones','Chordophones','Electrophones','Idiophones','Membranophones']);
const rootNote = (s: string) => {
  const matches = [...s.matchAll(/(?:^|[-_ ()])([A-G])([#b]?)(-?[0-8])(?=$|[-_ .()])/g)];
  if (matches.length!==1) return null;
  const [,letter,acc,oct] = matches[0], note = (Number(oct)+1)*12+
    ({C:0,D:2,E:4,F:5,G:7,A:9,B:11}[letter]!)+(acc==='#'?1:acc==='b'?-1:0);
  return note>=0 && note<=127 ? note : null;
};
const aliases: [RegExp,string][] = [
  [/piano|harpsichord|clavisynth/i,'keys piano клавіші піаніно фортепіано'],
  [/recorder|ocarina|saxophone|saxello|harmonica|organ|didgeridoo|whistle/i,'wind woodwind духові флейта'],
  [/sax/i,'saxophone саксофон'], [/harp|psaltery|strumstick|dan tranh/i,'strings plucked струни арфа'],
  [/cymbal|hihat|hi-hat|hatclsd|hatopen|\/hats?\//i,'hihat hi hat cymbal тарілка хайхет'],
  [/bass drum|kick/i,'kick bass drum бочка кік'], [/snare/i,'snare малий барабан снейр'],
  [/clap/i,'clap хлопок плеск'], [/tom/i,'tom том'], [/cowbell/i,'cowbell bell ковбел'],
  [/woodblock|claves|shaker|bongo|conga|tambourine|drums|percussion|cymbal|clap|kick|snare/i,'drum percussion ударні барабани перкусія'],
  [/thunder/i,'thunder грім weather nature fx'], [/noise|white|pink/i,'noise шум fx'],
  [/found-sounds|snippet/i,'foley fx sound effect ефект'],
  [/electrophones|fugue-state-audio|stargate\/(?:hats|kicks)/i,'electronic synth електронні']
];
const displayName = (p: string) => p.split('/').at(-1)!.replace(/\.wav$/i,'');
const normalize = (s: string) => s.toLowerCase().normalize('NFKC').replace(/[-_.,()]+/g,' ').replace(/\s+/g,' ').trim();
const searchTerms = (s: string) => normalize(s).split(' ').filter(Boolean);
function githubEntry(source: Source, entry: unknown) {
  if(!record(entry))return null;
  const {path,size,sha} = entry;
  if (entry.type!=='blob' || entry.mode!=='100644' || !safePath(path) || !/\.wav$/i.test(path) ||
      typeof size!=='number' || typeof sha!=='string' || !Number.isSafeInteger(size) || size<44 || size>MAX_AUDIO || !/^[0-9a-f]{40}$/.test(sha) || isPassage.test(path)) return null;
  const parts=path.split('/'), leaf=displayName(path), c=catalogs[source];
  let label, category, creator, n=null;
  if (source==='vcsl') {
    if (parts.length<4 || !families.has(parts[0])) return null;
    const instrument=parts[2];
    if (pitched.has(instrument)) {
      n=rootNote(leaf);
      if (n===null || /(?:^|[ _/-])(?:fx|slides?|strums?)(?:$|[ _/-])/i.test(parts.slice(3).join('/'))) return null;
      category=instrument;
    } else if (percussion.has(instrument)) category=instrument;
    else return null;
    label=instrument+' · '+leaf;
    creator='Versilian Studios';
  } else {
    if (parts[0]!=='stargate-sample-pack') return null;
    const pack=parts[1], folder=parts[2];
    // The pinned Fugue State README explicitly documents original synthesized drums,
    // individually recorded household/nature FX. The Stargate team README confirms
    // its own synthesized sounds. Exclude all repackaged sounds, loops, vocals,
    // guitar/synth passages and multi-note material, even if the repo calls it CC0.
    if (pack==='fugue-state-audio' && folder==='drums' && parts.length===5 &&
        /^(claps|cymbals|hihats|kicks|percussion|snares|toms)$/.test(parts[3])) {
      creator='Fugue State Audio'; category=parts[3];
    } else if (pack==='fugue-state-audio' && folder==='found-sounds' && parts.length===4 &&
        /^(?:bowlhit|coinshake[12]|glass-hit|lid-swirl|thunder)$/.test(leaf)) {
      creator='Fugue State Audio'; category='Sound effects';
    } else if (pack==='stargate' && parts.length===4 && /^(hats|kicks|noise)$/.test(folder)) {
      creator='Stargate DAW'; category=folder==='noise'?'Noise effects':folder;
    } else return null;
    label=leaf;
  }
  const keywords=normalize(path+' '+category+' '+label+' '+aliases.filter(([re])=>re.test(path)).map(([,s])=>s).join(' '));
  return {key:path, sha, url:'https://raw.githubusercontent.com/'+c.repo+'/'+c.commit+'/'+encPath(path),
    keywords, data:{name:label,source,creator,license:'CC0',licenseUrl:'https://github.com/'+c.repo+'/blob/'+c.commit+'/LICENSE',
      sourceUrl:'https://github.com/'+c.repo+'/blob/'+c.commit+'/'+encPath(path),
      category,duration:null,n,format:'wav',size,available:true}};
}
const musicMeta = /(?:^|[\s_./-])(?:music(?:al)?|songs?|loops?|beats?|riffs?|melod(?:y|ies)|chords?|soundtracks?|tracks?|radio|concerts?|artists?|albums?|vocals?|voices?|speech|podcasts?|audiobooks?|remix(?:es)?|samples?[- ]pack)(?:$|[\s_./-]|\d)/i;
const soundMeta = /(?:^|[\s_./-])(?:foley|sfx|sound[- ]effect|door|creak|click|clap|footsteps?|rain|thunder|wind|water|waves?|ocean|bird|birds|animal|dog|cat|nature|ambience|ambient|field[- ]recording|noise|impact|slam|crack|pop|beep|bell|whistle|whoosh|swoosh|bump|drip|rustle|swish|scrape|clink|glass|tap|knock|rattle|thud)(?:$|[\s_./-]|\d)/i;
function openverseEntry(r: unknown) {
  if (!record(r) || typeof r.id!=='string' || typeof r.foreign_landing_url!=='string' || r.source!=='freesound' || r.provider!=='freesound' || r.category!=='sound_effect' ||
      r.license!=='cc0' || r.license_version!=='1.0' || r.license_url!==CC0 || r.mature!==false ||
      !clean(r.title) || !clean(r.creator) || /^(unknown|anonymous)$/i.test(r.creator) ||
      typeof r.duration!=='number' || !Number.isInteger(r.duration) || r.duration<1 || r.duration>MAX_SECONDS*1000 ||
      !Array.isArray(r.tags) || r.tags.length>100 || !r.tags.every((t: unknown): t is {name:string}=>record(t)&&clean(t.name)) ||
      (r.genres!=null && (!Array.isArray(r.genres)||r.genres.length)) ||
      r.audio_set!=null || (r.unstable__sensitivity!=null && r.unstable__sensitivity!==false) ||
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(r.id||'')) return null;
  // Source URL only. Freesound's own API is not free for commercial use and
  // Openverse doesn't verify the license; never retrieve its previews/downloads.
  if (!/^https:\/\/freesound\.org\/people\/[A-Za-z0-9_.-]+\/sounds\/[1-9]\d{0,10}\/?$/.test(r.foreign_landing_url||'')) return null;
  if (!/^https:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\/$/.test(r.license_url)) return null;
  const words=[r.title,...r.tags.map(t=>t.name)].join(' ');
  if (!soundMeta.test(words) || musicMeta.test(words) || isPassage.test(words)) return null;
  return {key:r.id,data:{name:r.title,source:'openverse',creator:r.creator,license:'CC0',licenseUrl:CC0,
    sourceUrl:r.foreign_landing_url,category:'Sound effect',duration:r.duration/1000,n:null,
    format:typeof r.filetype==='string' && /^(wav|mp3|ogg|flac)$/.test(r.filetype||'')?r.filetype:null,
    size:typeof r.filesize==='number' && Number.isSafeInteger(r.filesize)&&r.filesize>0?r.filesize:null,available:false}};
}

// Bounded response bodies. Redirects, mismatched response URLs, HTML, and
// credential-bearing requests are rejected; only callers below construct URLs.
async function retrieve(fetcher: typeof fetch,url: string,{cap,accept,types,timeout=15000}: {cap:number;accept:string;types:string[];timeout?:number}) {
  const signal=AbortSignal.timeout(timeout);
  try {
    const response=await fetcher(url,{redirect:'error',credentials:'omit',cache:'no-store',
      headers:{Accept:accept,'User-Agent':'Universal-Studio/0.9 (interactive sample catalog)'},signal});
    check(!response.redirected && (!response.url || response.url===url),502,'Unexpected provider redirect');
    check(response.status!==429,503,'Provider rate limit reached. Try later.');
    check(response.ok && response.status===200,502,'Sample provider unavailable');
    const mime=(response.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
    check(types.includes(mime),502,'Unexpected provider content type');
    const length=response.headers.get('content-length');
    check(length===null || (/^\d+$/.test(length)&&Number(length)<=cap),413,'Remote file too large');
    check(response.body,502,'Empty provider response');
    const reader=response.body.getReader(), chunks=[];
    let size=0;
    try {
      while (true) {
        const {done,value}=await reader.read();
        if (done) break;
        size+=value.byteLength;
        check(size<=cap,413,'Remote file too large');
        chunks.push(Buffer.from(value));
      }
    } finally { reader.cancel().catch(()=>{}); reader.releaseLock(); }
    return Buffer.concat(chunks,size);
  } catch (e) {
    if (record(e) && Number.isInteger(e.status)) throw e;
    check(false,502,'Network sample provider unavailable');
  }
}
async function fetchJSON(fetcher: typeof fetch,url: string,cap: number) {
  const bytes=await retrieve(fetcher,url,{cap,accept:'application/json',types:['application/json','application/vnd.github+json']});
  let x: unknown;
  try { x=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)); }
  catch { check(false,502,'Invalid sample provider metadata'); }
  check(record(x),502,'Invalid sample provider metadata');
  return x;
}
// Verify RIFF/WAVE structure and duration, not merely file extension or MIME.
// Supports normal PCM, float PCM and WAVE_FORMAT_EXTENSIBLE.
function validWav(b: Buffer) {
  if (b.length<44 || b.toString('ascii',0,4)!=='RIFF' || b.toString('ascii',8,12)!=='WAVE' ||
      b.readUInt32LE(4)+8!==b.length) return false;
  let fmt, data, p=12, chunks=0;
  while (p+8<=b.length && ++chunks<=256) {
    const name=b.toString('ascii',p,p+4), size=b.readUInt32LE(p+4), o=p+8, end=o+size;
    if (end>b.length || end+(size%2)>b.length) return false;
    if (name==='fmt ') {
      if (fmt || size<16) return false;
      let code=b.readUInt16LE(o);
      const channels=b.readUInt16LE(o+2), rate=b.readUInt32LE(o+4), byteRate=b.readUInt32LE(o+8),
        align=b.readUInt16LE(o+12), bits=b.readUInt16LE(o+14);
      if (code===65534) {
        if (size<40 || b.readUInt16LE(o+16)<22 || b.subarray(o+26,o+40).toString('hex')!=='000000001000800000aa00389b71') return false;
        code=b.readUInt16LE(o+24);
      }
      if (![1,3].includes(code) || channels<1 || channels>2 || rate<8000 || rate>192000 ||
          ![8,16,24,32].includes(bits) || (code===3&&bits!==32) || align!==channels*bits/8 || byteRate!==rate*align) return false;
      fmt={align,byteRate};
    } else if (name==='data') {
      if (data!==undefined || !size) return false;
      data=size;
    }
    p=end+size%2;
  }
  return p===b.length && !!fmt && !!data && data%fmt.align===0 && data/fmt.byteRate<=MAX_SECONDS;
}
export function soundLibrary({fetcher=globalThis.fetch,clock=Date.now}={}) {
  const pinned=new Map<Source,CatalogState>(), queries=new Map<string,{result:Results;expires:number}>(),
    tokens=new Map<string,Token>(), userLimits=new Map<string,number[]>();
  let active=0, globalCalls: number[]=[], openverseCalls: number[]=[], openversePause=0;
  async function remote<T>(fn: () => Promise<T>) {
    check(active<4,429,'Too many concurrent sample requests');
    active++;
    try { return await fn(); } finally { active--; }
  }
  function limit(owner: number, kind: 'search' | 'audio') {
    const now=clock(), key=String(owner)+':'+kind;
    for (const [k,v] of userLimits) if (v.at(-1)!<=now-MINUTE) userLimits.delete(k);
    let list=(userLimits.get(key)||[]).filter(t=>t>now-MINUTE);
    globalCalls=globalCalls.filter(t=>t>now-MINUTE);
    check(list.length<(kind==='audio'?16:24) && globalCalls.length<80 && (userLimits.has(key)||userLimits.size<2000),429,'Too many sample requests');
    list.push(now); globalCalls.push(now); userLimits.set(key,list);
  }
  function publicItem(owner: number, entry: Entry) {
    const now=clock();
    for (const [id,t] of tokens) if (t.expires<=now) tokens.delete(id);
    while(tokens.size>=3000) tokens.delete(tokens.keys().next().value!);
    const id=randomBytes(24).toString('base64url');
    tokens.set(id,{owner,entry,expires:now+TTL});
    return {id,...entry.data};
  }
  async function loadPinned(source: Source) {
    let state=pinned.get(source);
    if (state?.items) return state.items;
    if (state?.promise) return state.promise;
    check(!state?.retryAfter || state.retryAfter<=clock(),503,'Catalog temporarily unavailable. Try later.');
    const c=catalogs[source];
    const promise=remote(async ()=>{
      const tree=await fetchJSON(fetcher,treeUrl(c),4*1024*1024);
      check(tree.sha===c.commit && tree.truncated===false && Array.isArray(tree.tree) && tree.tree.length<=25000,502,'Unexpected pinned sample catalog');
      const items=tree.tree.map(x=>githubEntry(source,x)).filter(x=>x!==null);
      check(items.length>0,502,'Empty verified sample catalog');
      items.sort((a,b)=>a.key.localeCompare(b.key,'en'));
      pinned.set(source,{items});
      return items;
    });
    pinned.set(source,{promise});
    try { return await promise; }
    catch (e) { pinned.set(source,{retryAfter:clock()+MINUTE}); throw e; }
  }
  async function findOpenverse(q: string,page: number) {
    let now=clock(), key=q+'\0'+page;
    for (const [k,v] of queries) if(v.expires<=now) queries.delete(k);
    const cached=queries.get(key);
    if(cached) return cached.result;
    check(now>=openversePause,503,'Openverse temporarily rate limited');
    openverseCalls=openverseCalls.filter(t=>t>now-DAY);
    check(openverseCalls.length<50 && openverseCalls.filter(t=>t>now-MINUTE).length<5,429,'Openverse search limit reached. Try later.');
    openverseCalls.push(now);
    const url=new URL('https://api.openverse.org/v1/audio/');
    url.search=new URLSearchParams({q,category:'sound_effect',license:'cc0',source:'freesound',page:String(page),
      page_size:String(OV_PAGE),mature:'false',length:'shortest,short'}).toString();
    let result;
    try {
      const data=await remote(()=>fetchJSON(fetcher,url.href,512*1024));
      check(Array.isArray(data.results)&&data.results.length<=OV_PAGE && typeof data.page_count==='number' && typeof data.result_count==='number' && Number.isSafeInteger(data.page_count)&&
        data.page_count>=0 && Number.isSafeInteger(data.result_count)&&data.result_count>=0 &&
        data.page===page,502,'Invalid Openverse results');
      const items=data.results.map(openverseEntry).filter(x=>x!==null);
      result={items,page,pages:Math.min(data.page_count,5),total:data.result_count,
        notice:'Uses Openverse; not endorsed or certified by Openverse. Only short CC0 sound-effect results with verified metadata are shown. The provider count is before extra safety filtering. Verify license on the source; preview/import is unavailable for Openverse.'};
    } catch (e) {
      if(record(e) && e.status===503) openversePause=clock()+15*MINUTE;
      throw e;
    }
    if(queries.size>=100) queries.delete(queries.keys().next().value!);
    queries.set(key,{result,expires:clock()+3*MINUTE});
    return result;
  }
  return {
    async search(owner: number, body: unknown) {
      check(record(body),400,'Invalid online sound search');
      const {q,source,page}=body;
      check(Object.keys(body).length===3 && typeof q==='string' && q.length<=80 &&
        /^[\p{L}\p{N}\p{Zs}#.,_()'-]*$/u.test(q) && (source==='vcsl'||source==='stargate'||source==='openverse') &&
        typeof page==='number' && Number.isSafeInteger(page) && page>=1 && page<=(source==='openverse'?5:200),400,'Invalid online sound search');
      const query=q.trim();
      check(source!=='openverse'||query.length>0,400,'Enter a sound-effect search term');
      limit(owner,'search');
      if (source==='openverse') {
        const result=await findOpenverse(query,page);
        return {...result,items:result.items.map(x=>publicItem(owner,x))};
      }
      const catalog=await loadPinned(source), words=searchTerms(query);
      const pitch=rootNote(query.toUpperCase());
      const matches=catalog.filter(x=>(pitch===null || x.data.n===pitch) && words.every(w=>x.keywords.includes(w)));
      return {items:matches.slice((page-1)*PAGE,page*PAGE).map(x=>publicItem(owner,x)),
        page,pages:Math.ceil(matches.length/PAGE),total:matches.length};
    },
    async audio(owner: number,body: unknown) {
      check(record(body),400,'Invalid sample ID');
      const {id}=body;
      check(Object.keys(body).length===1 && typeof id==='string' && /^[A-Za-z0-9_-]{32}$/.test(id),400,'Invalid sample ID');
      limit(owner,'audio');
      const token=tokens.get(id);
      check(token && token.owner===owner && token.expires>clock(),404,'Sample ID expired or unavailable. Search again.');
      const entry=token.entry;
      check('url' in entry && entry.data.available && entry.url,409,'Source-link only; preview or import unavailable');
      const bytes=await remote(()=>retrieve(fetcher,entry.url,{cap:Math.min(entry.data.size,MAX_AUDIO),accept:'audio/wav,application/octet-stream',
        types:['audio/wav','audio/x-wav','audio/wave','audio/vnd.wave','application/octet-stream']}));
      check(bytes.length===entry.data.size && validWav(bytes),502,'Unsafe or unsupported WAV sample');
      const hash=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
      check(hash===entry.sha,502,'Sample integrity check failed');
      return bytes;
    }
  };
}

