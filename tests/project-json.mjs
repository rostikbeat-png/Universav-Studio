import assert from 'node:assert/strict';
import { projectWithAssets, readProjectSections, isNote } from '../src/core/project-json.ts';

const bank = { u1: { id: 'u1' }, u2: { id: 'u2' }, u3: { id: 'u3' }, u4: { id: 'u4' } };
const project = { tracks: [{ takes: [{src:'u2'}], map: {60:'u3'}, sample:'u4' }] };
const file = projectWithAssets(project, bank, () => ['v284','u1','u1','u2']);
assert.deepEqual(file.assets, Object.values(bank));
assert.ok(!('assets' in project));

const read = (input, old = false) => readProjectSections(input, old, {i:1,v:1}, s => 'translated ' + s);
const legacy = read([{name:'intro', bars:4}, {name:'verse', bars:8}], true);
assert.deepEqual(legacy, {sections:[{id:'i',start:0,bars:4},{id:'v',start:4,bars:8}],bars:12});
assert.deepEqual(read(legacy.sections), legacy);
assert.deepEqual(read([{id:'i',bars:512,plain:true,title:'я'.repeat(60)}]).sections[0],
  {id:'i',start:0,bars:512,plain:true,title:'я'.repeat(50)});
for (const input of [[], [{id:'i',bars:513}], [{id:'v',bars:0}], [{id:'constructor',bars:1}]])
  assert.throws(() => read(input), /translated/);
const note = { n:127, s:8191, d:8192, v:1 };
assert.ok(isNote(note));
for (const patch of [{n:128},{n:1.5},{s:8192},{d:0},{v:0},{v:Infinity},{v:'1'}])
  assert.ok(!isNote({...note,...patch}));
console.log('PASS JSON assets, legacy sections, v2 sections and note limits');
