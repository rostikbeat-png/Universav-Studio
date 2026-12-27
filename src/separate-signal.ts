// Four complementary masks. Percussive transients are estimated by spectral
// flux and local flatness. A centre mask uses stereo coherence, not voice ID.
export async function separateSignal(
  left: Float32Array,
  right: Float32Array,
  sr: number,
  progress: (fraction: number) => void | Promise<void> = () => {},
): Promise<[Float32Array, Float32Array][]> {
  if(left.length!==right.length||!left.length||!Number.isFinite(sr)||sr<=0)throw Error('Invalid PCM');
  const N=2048,H=N/4,F=N/2,sz=left.length;
  const slice=()=>new Float64Array(N);
  const win=slice(),cos=slice(),sin=slice(),swap=new Uint16Array(N);
  for(let i=0;i<N;i++){
    win[i]=.5-.5*Math.cos(i*2*Math.PI/N);
    cos[i]=Math.cos(i*2*Math.PI/N);sin[i]=Math.sin(i*2*Math.PI/N);
    swap[i]=(swap[i>>1]>>1)|((i&1)<<10);
  }
  function fft(re: Float64Array,im: Float64Array,dir: -1 | 1){
    for(let i=0;i<N;i++){
      const j=swap[i];
      if(i<j){
        const a=re[i],b=im[i];re[i]=re[j];im[i]=im[j];re[j]=a;im[j]=b;
      }
    }
    for(let step=2;step<=N;step*=2){
      const half=step/2;
      for(let i=0;i<N;i+=step)for(let k=0;k<half;k++){
        const j=i+k,h=j+half,w=k*N/step;
        const a=re[h]*cos[w]-im[h]*dir*sin[w],b=im[h]*cos[w]+re[h]*dir*sin[w];
        re[h]=re[j]-a;re[j]+=a;im[h]=im[j]-b;im[j]+=b;
      }
    }
  }
  const out=Array.from({length:4},(): [Float32Array, Float32Array] => [new Float32Array(sz),new Float32Array(sz)]);
  const re=[slice(),slice()],im=[slice(),slice()],ar=slice(),ai=slice();
  const mag=slice(),avg=slice(),masks=[slice(),slice(),slice()];
  const clamp01=(x: number)=>Math.max(0,Math.min(1,x));
  for(let start=H-N,frame=0;start<sz;start+=H,frame++){
    if(frame%48===0)await progress(clamp01(start/sz));
    for(let c=0;c<2;c++){
      const source=c?right:left;
      im[c].fill(0);
      for(let i=0;i<N;i++)re[c][i]=(source[start+i]||0)*win[i];
      fft(re[c],im[c],-1);
    }
    for(let k=0;k<=F;k++)mag[k]=Math.hypot(re[0][k],re[1][k],im[0][k],im[1][k]);
    for(let k=0;k<=F;k++){
      const hz=k*sr/N,m=mag[k]+1e-10;
      let floor=0;
      for(let j=-4;j<=4;j++)floor+=mag[Math.max(0,Math.min(F,k+j))];
      const flat=clamp01(floor/(9*m));
      const onset=clamp01((m-1.6*avg[k])/m);
      avg[k]=.8*avg[k]+.2*m;
      const side=Math.hypot(re[0][k]-re[1][k],im[0][k]-im[1][k])/(Math.SQRT2*m);
      const drum=clamp01(onset*.83+flat**3*.25)*(hz<135?.38:1);
      const low=clamp01((235-hz)/115)*(1-drum);
      const centre=(1-drum-low)*clamp01(1-2.2*side)*clamp01((7600-hz)/2800)*clamp01((hz-110)/160);
      masks[0][k]=drum;masks[1][k]=low;masks[2][k]=centre;
    }
    for(let part=0;part<3;part++)for(let c=0;c<2;c++){
      for(let i=0;i<N;i++){
        const weight=masks[part][i<=F?i:N-i];
        ar[i]=re[c][i]*weight;ai[i]=im[c][i]*weight;
      }
      fft(ar,ai,1);
      const lane=out[part][c];
      for(let i=Math.max(0,-start);i<Math.min(N,sz-start);i++)lane[start+i]+=ar[i]*win[i]/(1.5*N);
    }
  }
  for(let c=0;c<2;c++)for(let i=0;i<sz;i++)
    out[3][c][i]=(c?right:left)[i]-out[0][c][i]-out[1][c][i]-out[2][c][i];
  await progress(1);
  return out;
}
