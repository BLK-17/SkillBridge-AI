import test from 'node:test';
import assert from 'node:assert/strict';
import {rotateQuestions} from '../components/student/assessmentRotation.js';
test('each new attempt includes a different opening question and a fresh member',()=>{
 const pool=Array.from({length:8},(_,i)=>({id:String(i)}));
 const first=rotateQuestions(pool,[],()=>0.5);
 const next=rotateQuestions(pool,first.map(q=>q.id),()=>0.5);
 assert.equal(next.length,5);assert.equal(new Set(next.map(q=>q.id)).size,5);
 assert.ok(!first.some(q=>q.id===next[0].id));assert.equal(pool[0].id,'0');
});
