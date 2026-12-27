import assert from 'node:assert/strict';
import {projectFingerprint, similarity} from '../src/core/project-similarity.ts';
import {keys} from '../src/core/music-theory.ts';

const project = {
  bpm:120, key:0, mode:'minor', sections:[{id:'v',bars:8}],
  tracks:Array.from({length:7}, () => ({
    inst:'synth', wave:'sine', second:'square', cut:1800, detune:2,
    sample:null, map:{}, rack:[], notes:[],
  })),
};
project.tracks[0].notes = [{s:17,n:36}];
project.tracks[2].notes = [{s:0,n:64},{s:0,n:60}];
project.tracks[3].notes = [{s:2,n:65},{s:0,n:60}];
const before = structuredClone(project);
const a = projectFingerprint(project, keys);
assert.deepEqual(project, before);
assert.deepEqual(a, [120,'C мінор','v8',[0,4],[0,5],['1-36'],
  Array(6).fill('synth/sine/square/10/2/'),Array(6).fill('[]')]);
const b = JSON.parse(JSON.stringify(a));
assert.equal(similarity(a,b),100);
b[0] = 90;
b[2] = 'h8';
assert.equal(similarity(a,b),77);
b[4].pop();
assert.equal(similarity(a,b),69);
assert.equal(similarity(b,a),69);
b[4] = [];
assert.equal(similarity(b,b),100);
console.log('PASS saved fingerprint format, note ordering and weighted comparison');
