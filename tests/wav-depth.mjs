import assert from 'node:assert/strict';
import * as x from '../src/core/audio-buffer.ts';
const samples=[Float32Array.from([0,.5,-.5,1.3]),Float32Array.from([-.25,0,.25,-1.3])];
const buf={length:4,sampleRate:48000,numberOfChannels:2,getChannelData:i=>samples[i]};
for(const bits of [16,24,32]){
 const bytes=Buffer.from(x.audioWav(buf,bits)),head=bits===32?58:44,width=bits/8;
 assert.equal(bytes.toString('ascii',0,4),'RIFF');
 assert.equal(bytes.readUInt32LE(4),bytes.length-8);
 assert.equal(bytes.readUInt16LE(20),bits===32?3:1);
 assert.equal(bytes.readUInt16LE(34),bits);
 assert.equal(bytes.toString('ascii',head-8,head-4),'data');
 assert.equal(bytes.readUInt32LE(head-4),4*2*width);
 assert.equal(bytes.length,head+4*width*2);
 if(bits===32){assert.equal(bytes.toString('ascii',38,42),'fact');assert.equal(bytes.readUInt32LE(46),4);assert.ok(Math.abs(bytes.readFloatLE(head+6*4)-1.3)<1e-6);}
 if(bits===24){assert.equal(bytes.readIntLE(head+6*3,3),8388607);assert.equal(bytes.readIntLE(head+7*3,3),-8388607);}
 if(bits===16){assert.equal(bytes.readInt16LE(head+6*2),32767);}
}
assert.throws(()=>x.audioWav(buf,8));
const silent=new Float32Array(48000);
assert.equal(x.analyzeMix({length:silent.length,getChannelData:()=>silent}).lufs,-Infinity);
console.log('PASS WAV 16/24-bit PCM / 32-bit float headers, sample values, clipping semantics, silent QC');

const mono = Float32Array.of(.25,NaN,Infinity,-Infinity);
const wav = Buffer.from(x.audioWav({...buf,sampleRate:44100,numberOfChannels:1,getChannelData:i=>{
  assert.equal(i,0);
  return mono;
}},32));
assert.equal(wav.readUInt32LE(24),44100);
assert.equal(wav.readUInt32LE(28),44100*8);
assert.deepEqual(Array.from({length:8},(_,i)=>wav.readFloatLE(58+4*i)),[.25,.25,0,0,0,0,0,0]);
assert.throws(()=>x.audioWav({...buf,length:2**30},32),/WAV length limit/);
const tone = Float32Array.from(silent,(_,i)=>.5*Math.sin(2*Math.PI*1000*i/48000));
const mix = {length:tone.length,getChannelData:()=>tone};
const report = x.analyzeMix(mix);
assert.ok(Math.abs(report.peak+6.0206)<.001);
assert.equal(report.clip,0);
assert.ok(Math.abs(report.lufs+6.02)<.1);
tone[0]=1;
assert.equal(x.analyzeMix(mix).clip,2);
console.log('PASS mono conversion, non-finite samples, WAV size limit and stereo mix measurements');
const masterBuffer = {...mix, sampleRate:48000, numberOfChannels:2};
const noSignal = () => Error('Silent mix');
assert.throws(()=>x.masteringMetrics({...masterBuffer,getChannelData:()=>silent},noSignal),/Silent mix/);
tone[0]=0;
const metrics = x.masteringMetrics(masterBuffer,noSignal);
assert.equal(metrics.peak,-6.02);
assert.equal(metrics.crest,3.01);
assert.ok(Math.abs(metrics.low+metrics.mid+metrics.high-100)<.02);
assert.equal(x.masteringRule({...metrics,crest:17},'dynamic').ratio,1);
assert.equal(x.masteringRule({...metrics,crest:17},'stream').ratio,1.5);
tone[100]=NaN;
assert.throws(()=>x.masteringMetrics(masterBuffer,noSignal),/Non-finite signal/);
console.log('PASS mastering levels, spectrum, compressor targets and invalid signal handling');
