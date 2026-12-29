import {librarySchema} from '../server/library.ts';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {projectRoute} from '../server/projects.ts';
import {audioSchema} from '../server/audio.ts';
import {project} from './project.mjs';
const db=new DatabaseSync(':memory:');
db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY);CREATE TABLE projects(id TEXT PRIMARY KEY,owner TEXT,name TEXT,bpm REAL,bars INTEGER,tracks INTEGER,updated INTEGER,version INTEGER DEFAULT 1,bytes INTEGER,data TEXT)`);
librarySchema(db);
audioSchema(db,1);
const x=structuredClone(project);x.tracks[0].soundProfile='trap-drums';x.tracks[1].soundProfile='trap-808';x.tracks[2].soundProfile='upright-multisample';
let row=projectRoute(db,'fixture',null,'POST',{project:x},1);
const saved=projectRoute(db,'fixture',row.id,'GET',{},1);
assert.equal(saved.project.tracks[2].soundProfile,'upright-multisample');assert.equal(saved.project.tracks[4].soundProfile,undefined);
for(const bad of [{a:true},'unknown',false,2]){x.tracks[1].soundProfile=bad;assert.throws(()=>projectRoute(db,'fixture',null,'POST',{project:x},1),{status:400});}
const old=projectRoute(db,'fixture',null,'POST',{project},2);assert.equal(projectRoute(db,'fixture',old.id,'GET',{},2).project.tracks[0].soundProfile,undefined);db.close();
console.log('PASS profile schema persistence, invalid values rejected, legacy project unchanged');
