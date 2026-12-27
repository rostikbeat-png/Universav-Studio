import {DatabaseSync} from 'node:sqlite';
import {randomBytes,createHash} from 'node:crypto';

export const owner = 'owner@studio.invalid';
export const blueprint = {genre:'ambient',tempo:80,key:'D',mode:'minor',bars:24,
  intro:{energy:'low',focus:'atmosphere'},main:{energy:'high',focus:'bass'},
  outro:{energy:'medium',focus:'chords'}};
export const model = 'opencode/mimo-v2.6-flash-free';
export const plan = {edits:[{index:1,action:'gain',value:37},{index:2,action:'pan',value:-21},
  {index:3,action:'mute',value:true}]};

// Only called with the disposable test DB. OAuth itself is exercised by oauth.mjs.
export function fixture(file,email=owner) {
  const db = new DatabaseSync(file);
  const token = randomBytes(32).toString('hex');
  const hash = createHash('sha256').update(token).digest('hex');
  try {
    const id = db.prepare('INSERT INTO users(email,name) VALUES(?,?)').run(email,'Fixture').lastInsertRowid;
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash,id,Date.now()+86400000);
    db.prepare('INSERT INTO google_sessions VALUES(?,?)').run(hash,email);
    return 'us05='+token;
  } finally { db.close(); }
}
