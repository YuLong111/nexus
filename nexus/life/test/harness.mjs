import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {lstatSync,mkdirSync,readdirSync,readFileSync,realpathSync,rmSync,writeFileSync} from 'node:fs';
import {request} from 'node:http';
import {dirname,join,relative,resolve} from 'node:path';
import {startLife} from '../src/server.mjs';

export const root = dirname(import.meta.dirname);
const scratch=join(root,'scratch');

function checkedDirectory(path) {
  for(let p=path;;p=dirname(p)) {
    const st=lstatSync(p);
    assert.ok(st.isDirectory() && !st.isSymbolicLink());
    if (dirname(p)===p) break;
  }
  assert.equal(relative(path,realpathSync.native(path)),'');
  return lstatSync(path,{bigint:true}).ino;
}
function newFixture() {
  checkedDirectory(root);
  try { mkdirSync(scratch); } catch(e) { if (e.code!=='EEXIST') throw e; }
  checkedDirectory(scratch);
  const scratchId=randomUUID();
  const dir=resolve(scratch,scratchId);
  assert.equal(relative(scratch,dir),scratchId);
  mkdirSync(dir);
  const ino=checkedDirectory(dir);
  const neighbor=join(dir,'unrelated','nexus');
  const sentinel=randomUUID();
  const files=['Chat.html','Workspace.js','data/secret.fixture'].map(f=>join(neighbor,f));
  for (const file of files) {
    mkdirSync(dirname(file),{recursive:true});
    writeFileSync(file,sentinel,{flag:'wx'});
  }
  function verify() {
    assert.equal(relative(scratch,dir),scratchId);
    assert.equal(checkedDirectory(dir),ino);
    checkedDirectory(neighbor);
    checkedDirectory(join(neighbor,'data'));
    assert.deepEqual(readdirSync(neighbor).sort(),['Chat.html','Workspace.js','data']);
    assert.deepEqual(readdirSync(join(neighbor,'data')),['secret.fixture']);
    for (const file of files) {
      checkedDirectory(dirname(file));
      const stat=lstatSync(file);
      assert.ok(stat.isFile() && stat.nlink===1);
      assert.ok(readFileSync(file,'utf8')===sentinel);
    }
  }
  function cleanup() {
    // Fail closed on a moved/linked fixture or disturbed sentinel.
    verify();
    rmSync(dir,{recursive:true});
  }
  return {scratchId,dir,neighbor,files,sentinel,verify,cleanup};
}

export async function fixture(run) {
  const f=newFixture();
  const opened=new Set();
  let clock=0, wall=new Date(2026,5,10,12).getTime();
  async function start({dataset='demo',port=0,...other}={}) {
    const app=await startLife({...other,dataset,port,scratchId:f.scratchId,now:()=>clock,wallNow:()=>wall});
    opened.add(app);
    const u=new URL(app.origin);
    assert.ok(u.hostname==='127.0.0.1' && u.protocol==='http:' && Number(u.port)>0 && u.port!=='4317');
    return app;
  }
  async function close(app) {
    assert.ok(opened.has(app));
    await app.close();
    opened.delete(app);
  }
  try { await run({...f,start,close,advance(ms){clock+=ms;wall+=ms;},now:()=>clock,wallNow:()=>wall,shiftWall(ms){wall+=ms;}}); }
  finally {
    for(const app of opened) await close(app);
    f.cleanup();
  }
}

export async function send(app,path,options={}) {
  const {method='GET',body,auth,headers={},raw,origin=app.origin}=options;
  const u=new URL(app.origin);
  assert.ok(u.protocol==='http:' && u.hostname==='127.0.0.1' && u.port && u.port!=='4317');
  const payload=raw??(body===undefined?undefined:JSON.stringify(body));
  const requestHeaders={
    ...(origin===false ? {} : {origin}),
    ...(payload==null ? {} : {'content-type':'application/json','content-length':Buffer.byteLength(payload)}),
    ...(auth ? {authorization:'Bearer '+auth.session,'x-life-csrf':auth.csrf}:{}),
    ...headers,
  };
  return new Promise((ok,fail)=>{
    const req=request({hostname:'127.0.0.1',port:u.port,method,path,headers:requestHeaders,agent:false},res=>{
      let text='';
      res.setEncoding('utf8');
      res.on('data',data=>text+=data);
      res.on('error',fail);
      res.on('end',()=>{
        let json;
        try {json=JSON.parse(text);} catch { /* static asset */ }
        ok({status:res.statusCode,text,json,headers:res.headers});
      });
    });
    req.on('error',fail);
    req.setTimeout(3000,()=>req.destroy(new Error('Loopback timeout')));
    req.end(payload);
  });
}

export async function call(app,route,auth,body,expected=200,extra={}) {
  const response=await send(app,'/life/v1/'+route,{method:body===undefined?'GET':'POST',body,auth,...extra});
  assert.equal(response.status,expected);
  assert.ok(response.json && typeof response.json==='object');
  if (expected>=400) {
    assert.equal(typeof response.json.error,'string');
    assert.ok(response.json.requestId);
  }
  return response.json;
}

export async function pair(app) {
  const code=app.issueCode();
  assert.ok(/^[0-9a-f]{32}$/.test(code));
  const auth=await call(app,'pair',null,{code});
  assert.ok(typeof auth.session==='string' && typeof auth.csrf==='string' && auth.session!==auth.csrf);
  return auth;
}

export async function connected(f,dataset='demo'){
  const app=await f.start({dataset});
  const auth=await pair(app);
  const status=()=>call(app,'status',auth);
  const act=(route,state,command,expected=200)=>call(app,route,auth,{revision:state.revision,...command},expected);
  const note=(state,claim,opts={})=>act('memory',state,{action:'add',kind:'preference',claim,...opts});
  return {app,auth,status,act,note,close:()=>f.close(app)};
}
