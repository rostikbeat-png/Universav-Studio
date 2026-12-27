// Full-mix local mastering. No audio or names are sent to any model.
const mastering=(()=>{
 const T=(uk,en)=>language==='en'?en:uk, cap=(n,a,b)=>Math.max(a,Math.min(b,n)),
   db=v=>20*Math.log10(Math.max(v,1e-12)), round=x=>Math.round(x*100)/100;
 let pending=null,busy=false,ticket=0,source=null,chosen='stream',engine='rules';
 const noSignal=()=>Error(T('Немає чутного сигналу для мастерингу.','No audible signal to master.'));
 function metrics(b){
   const basic=analyzeMix(b), sr=b.sampleRate, n=b.length;
   let powers=[0,0,0],sum=0,period=0,blocks=[],block=Math.round(sr*.4);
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
 function rule(m,target){
   // Broad conservative correction only for pronounced imbalance; preserve intentional style.
   return {low:m.low>78?-1:m.low<5?.5:0,mid:m.mid>85?-.6:0,high:m.high>60?-1:m.high<4?.5:0,
    ratio:m.crest>16&&target!=='dynamic'?1.5:1,threshold:-18};
 }
 function valid(s){return s&&p.id===s.id&&rev===s.rev&&JSON.stringify(p)===s.signature&&rec?.state!=='recording'&&editorSession&&tab==='studio';}
 function guard(s,i){if(i!==ticket||!valid(s))throw Error(T('Проєкт змінився. Повтори аналіз.','Project changed. Run analysis again.'));}
 function stopAudition(){if(source){try{source.stop();}catch{}source=null;}}
 function cancel(){ticket++;pending=null;busy=false;stopAudition();}
 function comparison(m){
   return ['lufs','peak','crest','dynamic','low','mid','high'].map((k,i)=>'<tr><th>'+[
    'LUFS-I',T('Пік, dBFS','Sample peak, dBFS'),T('Крест, dB','Crest, dB'),T('Розкид RMS, dB','RMS spread, dB'),'Low %','Mid %','High %'][i]+'</th><td>'+m.before[k]+'</td><td>'+m.after[k]+'</td></tr>').join('');
 }
 function profileReady(){const ai=hosted&&localDesk?.profile()?.ai;return ai&&['free','ollama'].includes(ai.provider)&&ai.models.includes(qwenModels[1]);}
 function paint(){
   const el=$('masteringContent');if(!el)return;
   let html='<div class="masteringControls"><label>'+T('Ціль','Target')+' <select id="masterTarget" onchange="mastering.setTarget(this.value)">'+
   Object.entries({stream:T('Стримінг','Streaming'),dynamic:T('Динамічний','Dynamic'),punch:T('Потужний','Punchy')}).map(([k,v])=>'<option value="'+k+'" '+(chosen===k?'selected':'')+'>'+v+' · '+masterTargets[k]+' LUFS</option>').join('')+
   '</select></label><label>'+T('Режим','Mode')+' <select id="masterEngine" onchange="mastering.setEngine(this.value)"><option value="rules" '+(engine==='rules'?'selected':'')+'>'+T('Локальний автоматичний','Local automatic')+' · 0 '+T('кр.','cr.')+'</option>'+
   '<option value="qwen" '+(engine==='qwen'?'selected':'')+' '+(profileReady()?'':'disabled')+'>Qwen3 4B · 1 '+T('кр.','cr.')+(profileReady()?'':' · '+T('недоступно','unavailable'))+'</option></select></label></div>'+
   '<p class="mutedText">'+T('Весь мікс вимірюється локально. Qwen за вибором отримує лише 7 числових показників, не звук, ноти чи назву.','The full mix is measured locally. Optional Qwen receives only 7 numeric metrics, no audio, notes or name.')+'</p>'+
   '<div class="flex">'+btn(busy?T('Аналіз…','Analyzing…'):T('Розрахувати мастер','Master project'),'mastering.run().catch(fail)','primary',busy?'disabled':'id="masterRun"')+
   (busy?btn(T('Скасувати','Cancel'),'mastering.cancel();mastering.paint()'):'')+
   (p.master.processing?btn(p.master.processing.enabled?T('Вимкнути мастер','Bypass master'):T('Увімкнути мастер','Enable master'),'mastering.toggle()'):'')+'</div>';
   if(pending&&valid(pending.s)){
     const m=pending;
     html+='<div class="card v"><b>'+T('Виміряно · ','Measured · ')+m.model+'</b><table class="masterMetrics"><thead><tr><th></th><th>'+T('До','Before')+'</th><th>'+T('Після','After')+'</th></tr></thead><tbody>'+comparison(m)+'</tbody></table>'+
     '<p class="mutedText">'+T('Ціль: ','Target: ')+masterTargets[m.plan.target]+' LUFS · '+T('безпечний пік ≤ −2.5 dBFS; ціль гучності може не досягатися без втрати динаміки.','safe sample peak ≤ −2.5 dBFS; loudness target may be unreachable without sacrificing dynamics.')+'</p>'+
     (m.basePeak>-.1?'<p class="warn">'+T('Сигнал до вихідного захисту перевантажений. Мастер не відновлює вже спотворений звук; перевір фейдери.','Signal before output protection is overloaded. Mastering cannot restore distorted audio; check faders.')+'</p>':'')+
     '<div class="masterEq">'+Object.entries({low:'120 Hz',mid:'850 Hz',high:'4.5 kHz',ratio:T('Компресія','Ratio'),threshold:T('Поріг','Threshold'),gain:T('Підсилення','Gain')}).map(([k,label])=>'<div><small>'+label+'</small><b>'+(k==='gain'?m.plan[k]+' dB':'<input class="masterParam" data-master-param="'+k+'" type="number" step="0.1" min="'+masterModelSchema.properties[k].minimum+'" max="'+masterModelSchema.properties[k].maximum+'" value="'+m.plan[k]+'" aria-label="'+label+'">')+'</b></div>').join('')+'</div>'+
     btn(T('Перерахувати параметри','Re-render edited parameters'),'mastering.refine().catch(fail)')+
     '<div class="flex">'+btn('A · '+T('До','Before'),'mastering.audition(false)')+btn('B · '+T('Після','After'),'mastering.audition(true)')+btn(T('Стоп','Stop'),'mastering.stop()')+'</div>'+
     '<small>'+T('A/B вирівняно за виміряною гучністю; обидва варіанти починаються спочатку.','A/B level-matched to the quieter render; both play from the beginning.')+'</small>'+
     '<div class="flex">'+btn(T('Застосувати','Apply'),'mastering.apply()','primary','id="masterApply"')+btn(T('Відхилити','Reject'),'mastering.cancel();mastering.paint()','','id="masterReject"')+'</div></div>';
   }
   html+='<small class="mutedText">'+T('LUFS-I: локальна оцінка K-weighted; пік семплів, не true peak. Наявні FX збережені. Обмеження піку перевіряється повним рендером, а не brickwall-лімітером. Після змін міксу повтори мастеринг.','LUFS-I: local K-weighted estimate; sample peak, not true peak. Existing FX remain. Peak ceiling is verified by full render, not a brickwall limiter. Re-master after editing the mix.')+'</small>';
   el.innerHTML=html;
 }
 function open(){if(!editorSession||tab!=='studio')return;cancel();if(p.master.processing)chosen=p.master.processing.target;engine='rules';stop(false);modal(T('ШІ мастеринг','AI Mastering'),'<div id="masteringContent" class="v"></div>');$('modal').addEventListener('close',cancel,{once:true});paint();}
 async function run(manual=null){
   if(busy||!editorSession||tab!=='studio'||rec?.state==='recording')return;
   cancel();const i=++ticket,s={id:p.id,rev,signature:JSON.stringify(p)},x=copy(p),target=chosen,mode=manual?'manual':engine;busy=true;paint();
   try{
     if(projectSecs(x)>600||x.tracks.reduce((n,t)=>n+t.notes.length,0)>50000)throw Error(T('Для локального мастерингу максимум 10 хвилин і 50 000 подій.','Local mastering supports up to 10 minutes and 50,000 events.'));
     if(!x.tracks.some(t=>audible(x,t)&&t.vol>0&&t.notes.length))throw noSignal();
     stop(false);const beforeBuffer=await bounce(x);guard(s,i);const before=metrics(beforeBuffer);
     delete x.master.processing;let raw=await bounce(x,-1,true);guard(s,i);const base=metrics(raw);raw=null;
     let tone=rule(base,target),model=T('Локальний автоматичний','Local automatic');
     if(manual){if(!validMasterTone(manual))throw Error(T('Некоректні параметри','Invalid settings'));tone=manual;model=T('Ручне коригування','Manual refinement');}
     if(mode==='qwen'){
       if(!profileReady()||!validMasterMetrics(base))throw Error(T('Модель або показники недоступні; обери локальний режим.','Model or metrics unavailable; choose local mode.'));
       const res=await localDesk.api('mastering','POST',{model:qwenModels[1],request:crypto.randomUUID(),consent:true,target,metrics:base});
       guard(s,i);if(!validMasterTone(res.plan)||res.model!==qwenModels[1])throw Error('Invalid local model result');
       tone=res.plan;model=res.model;localDesk.refresh().catch(()=>{});
     }
     if(base.peak>-.1||base.crest<7){tone={...tone,ratio:1};}
     const plan={...tone,gain:0,enabled:true,target};x.master.processing=plan;
     let probe=await bounce(x,-1,true);guard(s,i);const measured=metrics(probe);probe=null;
     plan.gain=round(cap(Math.min(masterTargets[target]-measured.lufs,-2.65-measured.peak,base.peak>-.1?0:8),-36,8));
     let afterBuffer=await bounce(x);guard(s,i);let after=metrics(afterBuffer);
     if(after.peak>-2.5){plan.gain=round(cap(plan.gain-0.2- (after.peak+2.5),-36,8));afterBuffer=await bounce(x);guard(s,i);after=metrics(afterBuffer);}
     if(after.peak>-2.5||!validMasterProcessing(plan))throw Error(T('Безпечний рівень не досягнуто; зменш фейдери міксу.','Safe level not reached; lower mix faders.'));
     pending={s,plan:copy(plan),model,before,after,beforeBuffer,afterBuffer,basePeak:base.peak};
   }finally{if(i===ticket){busy=false;paint();}}
 }
 async function refine(){
   if(!pending||!valid(pending.s))return;
   const tone=Object.fromEntries([...document.querySelectorAll('[data-master-param]')].map(el=>[el.dataset.masterParam,Number(el.value)]));
   if(!validMasterTone(tone))throw Error(T('Перевір межі параметрів.','Check parameter bounds.'));
   return run(tone);
 }
 function audition(after){
   if(!pending||!valid(pending.s))return;stop(false);stopAudition();silencePreview();
   const c=context(),s=c.createBufferSource(),g=c.createGain(),m=pending;
   s.buffer=after?m.afterBuffer:m.beforeBuffer;
   const target=Math.min(m.before.lufs,m.after.lufs),level=after?m.after.lufs:m.before.lufs;
   g.gain.value=.65*Math.min(1,10**((target-level)/20));s.connect(g).connect(c.destination);s.start();source=s;
 }
 function apply(){const m=pending;if(m&&[...document.querySelectorAll('[data-master-param]')].some(el=>Number(el.value)!==m.plan[el.dataset.masterParam]))return notify(T('Спочатку перерахуй параметри.','Re-render edited parameters first.'));if(!m||!valid(m.s))return notify(T('Проєкт змінився.','Project changed.'));cancel();commit(T('ШІ мастеринг','AI Mastering'),()=>p.master.processing=copy(m.plan));$('modal').close();}
 function toggle(){if(!p.master.processing)return;cancel();commit(T('Обхід мастерингу','Mastering bypass'),()=>p.master.processing.enabled=!p.master.processing.enabled);paint();}
 return {open,paint,run,refine,apply,cancel,audition,stop:stopAudition,toggle,metrics,rule,setTarget:v=>{cancel();chosen=v;paint();},setEngine:v=>{cancel();engine=v;paint();}};
})();

