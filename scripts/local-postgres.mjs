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
const run=(name,args)=>{const result=spawnSync(path.join(bin,name+'.exe'),args,{encoding:'utf8',windowsHide:true,stdio:name==='pg_ctl'?'ignore':'pipe'});if(result.status!==0) throw new Error(result.stderr || result.stdout || 'PostgreSQL command failed');if(result.stdout) console.log(result.stdout.trim());};
if(action==='stop') {run('pg_ctl',['-D',data,'-m','fast','stop']);process.exit(0);}
if(!fs.existsSync(path.join(bin,'initdb.exe'))) throw new Error('Install runtime first: npm install --prefix .local-runtime @embedded-postgres/windows-x64@18.4.0-beta.17');
if(!fs.existsSync(path.join(data,'PG_VERSION'))) {
 fs.mkdirSync(root,{recursive:true});const passwordFile=path.join(root,'init-password');fs.writeFileSync(passwordFile,password);
 try {run('initdb',['-D',data,'-U',user,'--pwfile='+passwordFile,'--auth=scram-sha-256','--encoding=UTF8','--locale=C']);}finally{fs.unlinkSync(passwordFile);}
}
const status=spawnSync(path.join(bin,'pg_ctl.exe'),['-D',data,'status'],{windowsHide:true});
if(status.status!==0) run('pg_ctl',['-D',data,'-l',path.join(root,'postgres.log'),'-o',`-p ${port} -h 127.0.0.1`,'-w','start']);
const client=new pg.Client({host:'127.0.0.1',port,user,password,database:'postgres'});
try {await client.connect();const result=await client.query('SELECT 1 FROM pg_database WHERE datname=$1',[database]);if(!result.rows.length) await client.query('CREATE DATABASE "'+database.replaceAll('"','""')+'"');console.log('Local PostgreSQL ready on port '+port);}finally{await client.end();}
