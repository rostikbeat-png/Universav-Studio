export type PcmBuffer = Pick<AudioBuffer, 'length' | 'sampleRate' | 'numberOfChannels' | 'getChannelData'>;

// Stereo WAV output. Duplicate mono input and retain float headroom.
export function audioWav(buf: PcmBuffer, bits = 16) {
  if (![16,24,32].includes(bits)) throw Error("Unsupported WAV bit depth");
  const width=bits/8, n=buf.length, format=bits===32?3:1;
  if(n*width*2>0x7ffffff0)throw Error("WAV length limit");
  const head=format===3?58:44, b=new ArrayBuffer(head+n*width*2),v=new DataView(b);
  const put=(offset: number,s: string)=>[...s].forEach((a,i)=>v.setUint8(offset+i,a.charCodeAt(0)));
  put(0,"RIFF");put(8,"WAVEfmt ");put(head-8,"data");
  if(format===3){v.setUint16(36,0,true);put(38,"fact");v.setUint32(42,4,true);v.setUint32(46,n,true);}
  for(const [k,d] of [[4,b.byteLength-8],[16,format===3?18:16],[24,buf.sampleRate],[28,width*2*buf.sampleRate],[head-4,n*width*2]]) v.setUint32(k,d,true);
  for(const [k,d] of [[20,format],[22,2],[32,width*2],[34,bits]]) v.setUint16(k,d,true);
  for(let j=0;j<2;j++){
    const a=buf.getChannelData(buf.numberOfChannels===1?0:j);
    for(let i=0;i<n;i++){
      const offset=head+(i*2+j)*width, sample=Number.isFinite(a[i])?a[i]:0;
      if(bits===32)v.setFloat32(offset,sample,true);
      else if(bits===16)v.setInt16(offset,Math.round(Math.max(-1,Math.min(1,sample))*32767),true);
      else{
        const s=Math.round(Math.max(-1,Math.min(1,sample))*8388607);
        v.setUint8(offset,s&255);v.setUint8(offset+1,(s>>8)&255);v.setUint8(offset+2,(s>>16)&255);
      }
    }
  }
  return b;
}
// K weighting for 48 kHz, stereo block energies, absolute and relative gates
export function analyzeMix(buf: Pick<PcmBuffer, "length" | "getChannelData">) {
  const avg = (values: number[]) => values.reduce((x, y) => x + y, 0) / Math.max(1, values.length);
  let peak = 0,
    clip = 0,
    h = 4800,
    E = new Float64Array(Math.ceil(buf.length / h));
  for (let j = 0; j < 2; j++) {
    let a = buf.getChannelData(j),
      v = 0,
      w = 0,
      u = 0,
      z = 0;
    for (let i = 0; i < a.length; i++) {
      let n = a[i];
      peak = Math.max(peak, Math.abs(n));
      if (Math.abs(n) >= 1) clip++;
      let y = 1.53512485958697 * n + v;
      v = -2.69169618940638 * n + 1.69065929318241 * y + w;
      w = 1.19839281085285 * n - 0.73248077421585 * y;
      let t = y + u;
      u = -2 * y + 1.99004745483398 * t + z;
      z = y - 0.99007225036621 * t;
      E[Math.floor(i / h)] += t * t;
    }
  }
  let blocks: number[] = [];
  for (let i = 3; i < Math.floor(buf.length / h); i++)
    blocks.push((E[i] + E[i - 1] + E[i - 2] + E[i - 3]) / (4 * h));
  let db = (n: number) => -0.691 + 10 * Math.log10(n);
  blocks = blocks.filter((a) => db(a) > -70);
  let gate = avg(blocks) / 10;
  return {
    peak: 20 * Math.log10(peak),
    clip,
    lufs: blocks.length ? db(avg(blocks.filter((a) => a >= gate))) : -Infinity,
  };
}

export const roundMasterValue = (x: number) => Math.round(x * 100) / 100;

export function masteringMetrics(b: PcmBuffer, noSignal: () => Error) {
  const db = (v: number) => 20 * Math.log10(Math.max(v, 1e-12));
  const round = roundMasterValue;
  const basic=analyzeMix(b), sr=b.sampleRate, n=b.length;
  let powers=[0,0,0],sum=0,blocks: number[]=[],block=Math.round(sr*.4);
  const a=1-Math.exp(-2*Math.PI*180/sr),z=1-Math.exp(-2*Math.PI*3500/sr);
  for(let c=0;c<b.numberOfChannels;c++){
    let lo=0,hi=0,energy=0;const data=b.getChannelData(c);
    for(let i=0;i<n;i++){
      let v=data[i];if(!Number.isFinite(v))throw Error('Non-finite signal');
      lo+=a*(v-lo);hi+=z*(v-hi);
      powers[0]+=lo*lo;powers[1]+=(hi-lo)**2;powers[2]+=(v-hi)**2;sum+=v*v;energy+=v*v;
      if((i+1)%block===0){if(c===0)blocks.push(energy/block);else blocks[(i+1)/block-1]+=energy/block;energy=0;}
    }
  }
  const total=powers.reduce((x,y)=>x+y,0),levels=blocks.map(x=>db(Math.sqrt(x/2))).filter(x=>x>-65).sort((a,b)=>a-b);
  if(!Number.isFinite(basic.lufs)||basic.lufs< -65||!total)throw noSignal();
  return {lufs:round(basic.lufs),peak:round(basic.peak),crest:round(Math.max(0,basic.peak-db(Math.sqrt(sum/(n*b.numberOfChannels))))),
   low:round(powers[0]/total*100),mid:round(powers[1]/total*100),high:round(powers[2]/total*100),
   dynamic:round(levels.length?Math.max(0,levels[Math.floor((levels.length-1)*.9)]-levels[Math.floor((levels.length-1)*.1)]):0)};
}
export function masteringRule(
  m: ReturnType<typeof masteringMetrics>, target: 'stream' | 'dynamic' | 'punch',
) {
  // Broad conservative correction only for pronounced imbalance; preserve intentional style.
  return {low:m.low>78?-1:m.low<5?.5:0,mid:m.mid>85?-.6:0,high:m.high>60?-1:m.high<4?.5:0,
   ratio:m.crest>16&&target!=='dynamic'?1.5:1,threshold:-18};
}
