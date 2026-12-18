import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { studentRouter as router } from '../routes/student.js';
import { pool } from '../services/db.js';

test('project API validates input and scopes reads and writes to the authenticated student', async () => {
 const calls = [];
 const original = pool.query;
 pool.query = async (sql, params) => { calls.push({sql,params}); return {rows:sql.includes("role='college'") ? [{id:"11111111-1111-4111-8111-111111111111"}] : []}; };
 const app = express();
 app.use(express.json());
 app.use((req,res,next) => { req.user = {userId:'authenticated-student'}; next(); });
 app.use(router);
 const server = app.listen(0,'127.0.0.1');
 await new Promise(resolve => server.on('listening',resolve));
 const base = 'http://127.0.0.1:' + server.address().port;
 const put = body => fetch(base+'/me/projects/capstone',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 try {
  for (const repositoryUrl of ['javascript:alert(1)','http://github.com/a/b','https://github.com.evil.test/a/b','https://github.com/a','https://user:password@github.com/a/b']) {
   assert.equal((await put({repositoryUrl})).status,400);
  }
  for (const body of [{taskIndex:-1,completed:true},{taskIndex:0,completed:'yes'},{taskIndex:101,completed:true},{}]) assert.equal((await put(body)).status,400);
  assert.equal(calls.length,0,'invalid requests must not write');
  assert.equal((await put({taskIndex:0,completed:true,studentId:'another-student'})).status,200);
  assert.equal(calls.at(-1).params[0],'authenticated-student');
  assert.deepEqual(JSON.parse(calls.at(-1).params[2]),{'0':true});
  assert.equal((await put({repositoryUrl:'https://github.com/student/project',status:'verified',reviewerId:'11111111-1111-4111-8111-111111111111'})).status,200);
  assert.equal(calls.at(-1).params[3],'https://github.com/student/project');
  assert.equal(calls.at(-1).params.length,6,'client verification status is never stored');
  assert.equal((await fetch(base+'/me/projects')).status,200);
  assert.deepEqual(calls.at(-2).params,['authenticated-student']);
 } finally { pool.query=original; await new Promise(resolve=>server.close(resolve)); }
});
