import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import dotenv from 'dotenv';
import pg from 'pg';
dotenv.config({quiet:true});
const root=path.resolve('.local-runtime');
const bin=path.join(root,'node_modules/@embedded-postgres/windows-x64/native/bin');
const data=path.join(root,'postgres-data');
const action=process.argv[2] || 'start';
if(process.platform!=='win32') throw new Error('Use Docker Compose on non-Windows hosts.');
if(process.env.DATABASE_URL || !['localhost','127.0.0.1'].includes(process.env.DB_HOST || 'localhost')) throw new Error('This helper is only for local DB_HOST configuration.');
const port=Number(process.env.DB_PORT || 5432), user=process.env.DB_USER || 'skillbridge', password=process.env.DB_PASSWORD || 'skillbridge', database=process.env.DB_NAME || 'skillbridge';
const run=(name,args)=>{const result=spawnSync(path.join(bin,name+'.exe'),args,{encoding:'utf8',windowsHide:true,stdio:name==='pg_ctl'?'ignore':'pipe'});if(result.status!==0) {const log=path.join(root,'postgres.log');throw new Error(result.stderr || result.stdout || (fs.existsSync(log)?fs.readFileSync(log,'utf8').split('\n').slice(-12).join('\n'):'PostgreSQL command failed'));}if(result.stdout) console.log(result.stdout.trim());};
if(action==='stop') {run('pg_ctl',['-D',data,'-m','fast','stop']);process.exit(0);}
if(!fs.existsSync(path.join(bin,'initdb.exe'))) throw new Error('Install runtime first: npm install --prefix .local-runtime @embedded-postgres/windows-x64@18.4.0-beta.17');
if(!fs.existsSync(path.join(data,'PG_VERSION'))) {
 fs.mkdirSync(root,{recursive:true});const passwordFile=path.join(root,'init-password');fs.writeFileSync(passwordFile,password);
 try {run('initdb',['-D',data,'-U',user,'--pwfile='+passwordFile,'--auth=scram-sha-256','--encoding=UTF8','--locale=C']);}finally{fs.unlinkSync(passwordFile);}
}
const status=spawnSync(path.join(bin,'pg_ctl.exe'),['-D',data,'status'],{windowsHide:true});
if(status.status!==0) {
 // A dedicated hidden Windows console prevents the launching terminal's close
 // events from interrupting PostgreSQL workers. PostgreSQL owns its log files.
 const quote=value=>"'"+String(value).replaceAll("'","''")+"'";
 const args=['-D',`"${data}"`,'-p',String(port),'-h','127.0.0.1','-c','shared_buffers=16MB','-c','max_connections=20',
  '-c','logging_collector=on','-c','log_directory=logs','-c','log_filename=postgresql.log'];
 const command=`Start-Process -FilePath ${quote(path.join(bin,'postgres.exe'))} -ArgumentList @(${args.map(quote).join(',')}) -WorkingDirectory ${quote(process.cwd())} -WindowStyle Hidden`;
 const launched=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{encoding:'utf8',windowsHide:true,timeout:10000});
 if(launched.status!==0) throw new Error('Local PostgreSQL launch failed. Inspect its logs; no firewall settings were changed.');
}
let ready=false;
for(let attempt=0;attempt<30;attempt++) {
 const probe=new pg.Client({host:'127.0.0.1',port,user,password,database:'postgres',connectionTimeoutMillis:1000,query_timeout:1000});
 try {await probe.connect();await probe.query('SELECT 1');ready=true;}
 catch { /* A Windows Security Alert can delay startup; never dismiss it in code. */ }
 finally {await probe.end().catch(()=>{});}
 if(ready) break;
 await new Promise(resolve=>setTimeout(resolve,500));
}
if(!ready) throw new Error('Local PostgreSQL is not ready. Check its logs and any Windows Security Alert. Firewall settings were not changed.');
const client=new pg.Client({host:'127.0.0.1',port,user,password,database:'postgres',connectionTimeoutMillis:2000,query_timeout:2000});
try {await client.connect();const result=await client.query('SELECT 1 FROM pg_database WHERE datname=$1',[database]);if(!result.rows.length) await client.query('CREATE DATABASE "'+database.replaceAll('"','""')+'"');console.log('Local PostgreSQL ready on port '+port);}finally{await client.end();}
