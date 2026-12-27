import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const content=readFileSync(new URL('../src/audio.js',import.meta.url),'utf8');
const x=vm.runInNewContext(content.slice(content.indexOf('function audioWav('),content.indexOf('async function bounce('))+';({audioWav,analyzeMix})',{clamp:(s,a,b)=>Math.max(a,Math.min(b,s)),avg:a=>a.reduce((s,n)=>s+n,0)/a.length});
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
