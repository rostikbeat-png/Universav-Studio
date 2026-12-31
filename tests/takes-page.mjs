import { E, near } from './sound-page.mjs';

// Records test pulses with a microphone made by the test. Used by the timing and the playing tests.
const LIMIT_MS = 5;
export async function addTakes() {
  await E(`(()=>{
    window.fakeMic=async(input,phase)=>{
      const track=new MediaStreamTrackGenerator({kind:'audio'}),origin=performance.timeOrigin;
      const worker=new Worker(URL.createObjectURL(new Blob([\`
        const turn=new MessageChannel();turn.port1.onmessage=()=>tick();
        let pulses=[],late=[],writer,next,input,origin,stopped=false,seed=1;const N=480,R=48000;
        const now=()=>(performance.timeOrigin+performance.now()-origin)/1000;
        onmessage=e=>{const d=e.data;if(d.stop){stopped=true;postMessage(late);return}if(d.pulses){pulses=d.pulses;return}
          input=d.input;origin=d.origin;writer=d.writable.getWriter();next=now()+d.phase;tick()};
        function tick(){if(stopped)return;
          while(now()>=next){const a=new Float32Array(N),begin=next-N/R-input;
            for(let i=0;i<N;i++){seed=(seed*16807)%2147483647;let v=(seed/2147483647-.5)*.002;const t=begin+i/R;
              for(const at of pulses){const x=t-at;if(x>=0&&x<.03)v+=.5*Math.cos(2*Math.PI*1000*x)}a[i]=v}
            if(now()-next>.0015)late.push(next);
            writer.write(new AudioData({format:'f32',sampleRate:R,numberOfFrames:N,numberOfChannels:1,timestamp:Math.round(begin*1e6),data:a})).catch(()=>{});
            next+=N/R}
          // Timers in a worker are up to 5 ms late, messages are not: wait with them just before a block.
          next-now()>.007?setTimeout(tick,1):turn.port2.postMessage(0)}\`],{type:'text/javascript'})));
      worker.postMessage({writable:track.writable,input,origin,phase},[track.writable]);
      track.getSettings=()=>({latency:input});
      return {stream:new MediaStream([track]),worker};
    };
    window.takes=async(rack,starts,input)=>{
      const c=context();await c.resume();
      switchTo(song([audio('Source',[4,8,12,20,24,28].map(s=>clip(pulse,s)),rack)]),[],false);tab='studio';refreshProject();
      const devices=navigator.mediaDevices.getUserMedia,begin=MediaRecorder.prototype.start,out=[],queue=[...starts];let repeats=0;
      try{
        while(queue.length){
          const start=queue[0],began=[],clock=[];
          MediaRecorder.prototype.start=function(){began.push(performance.now()/1000);return begin.call(this)};
          c.getOutputTimestamp=()=>{const o=AudioContext.prototype.getOutputTimestamp.call(c);clock.push(o.performanceTime/1000-o.contextTime);return o};
          const mic=await fakeMic(input,Math.random()*.01),u=unit(p),before=p.tracks.flatMap(t=>t.notes).length;
          navigator.mediaDevices.getUserMedia=async()=>mic.stream;
          bar=start;armedTrack=null;editorSelection.track=0;await record();await until(()=>playing);
          const stamp=c.getOutputTimestamp(),first=stamp.performanceTime/1000+live.when+live.bus.delay-stamp.contextTime;
          delete c.getOutputTimestamp;
          mic.worker.postMessage({pulses:[4,8,12].map(s=>first+s*u)});
          await until(()=>cursor>start*16+14.5);await record();
          await until(()=>rec.state==='inactive'&&p.tracks.flatMap(t=>t.notes).length>before);
          const late=await new Promise(ok=>{mic.worker.onmessage=e=>ok(e.data);mic.worker.postMessage({stop:true})});mic.worker.terminate();
          const steady=!late.some(t=>t>began[0]-.02&&t<began.at(-1)+.02)&&Math.max(...clock)-Math.min(...clock)<.0015;
          const i=p.tracks.findIndex(t=>t.takes.length),n=p.tracks[i].notes.at(-1);
          if(n.s!==start*16)throw Error('The take must stay on the bar line');
          // The trimmed start must survive saving and opening.
          const again=(await fromJSON(JSON.parse(JSON.stringify(projectData(p))))).tracks[i].notes.at(-1);
          if(!(n.from>0)||Math.abs(again.from-n.from)>1e-6||Math.abs(again.d-n.d)>1e-6)throw Error('The start of the take is lost: '+JSON.stringify([n,again]));
          // Render only the take: the source stays silent.
          if(!steady){if(++repeats>12)throw Error('The computer is too busy: the test microphone is late in every take');
            commit('Clear take',()=>{p.tracks[i].notes=[];p.tracks[i].takes=[]});continue}
          queue.shift();
          const y=copy(p);y.tracks.forEach((t,k)=>{t.mute=k!==i;t.rack=[]});y.master.rack=[];
          const b=await bounce(y);
          out.push([4,8,12].map(s=>onset(b,(start*16+s)*u,.24)).reduce((a,v)=>Math.abs(v)>Math.abs(a)?v:a,0));
          commit('Clear take',()=>{p.tracks[i].notes=[];p.tracks[i].takes=[]});
        }
      }finally{navigator.mediaDevices.getUserMedia=devices;MediaRecorder.prototype.start=begin;delete c.getOutputTimestamp;stop()}
      return {out,repeats}};
  })()`);
}
export const onGrid = ({ out, repeats }, what) => near(out, LIMIT_MS, what) + (repeats ? `, ${repeats} repeated because the test microphone was late` : '');
