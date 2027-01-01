// In-memory integration only. No persistent path, production listener, external
// provider, Codex child process or fixture under the owner's Life data roots.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { request } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { startServer } from '../server.mjs';

const prefix='/life/v1/';
const demo={dataset:'demo'};
function boundary() {
  const entered=Promise.withResolvers(),resume=Promise.withResolvers();
  return {entered:entered.promise,resume:resume.resolve,hold:()=>{
    entered.resolve();
    return resume.promise;
  }};
}
const absent=(object,markers)=>{
  const serialized=JSON.stringify(object);
  assert.ok(markers.every(value=>value && !serialized.includes(value)), 'Private Life or Nexus field crossed a boundary');
};

async function temporary(consoleMode='ready') {
  const codes=[],trace=[];
  let outbound=0;
  const server=await startServer({fake:true,stateFile:null,port:0,trace,env:{},
    lifeCode:consoleMode==='absent'?undefined:({dataset,code})=>{
      codes.push({dataset,code});
      if(consoleMode==='failed') throw Error('Failed to display '+code);
      if(typeof consoleMode==='function') return consoleMode(codes.length);
    },
    fetchImpl:async()=>{outbound++;throw Error('External request not allowed in this test');}});
  const url=new URL(server.url);
  assert.ok(url.hostname==='127.0.0.1' && url.protocol==='http:' && url.port && url.port!=='4317');
  // Use a raw loopback request for Host, missing Origin and unnormalized paths.
  function http(path,{body,auth,origin=server.url,headers={},raw,barrier,method=body===undefined?'GET':'POST'}={}) {
    const data=raw??JSON.stringify(body);
    return new Promise((resolve,reject)=>{
      const req=request({hostname:url.hostname,port:url.port,path,agent:false,method,
        headers:{
          ...(origin===false?{}:{origin}),
          ...(barrier?{expect:'100-continue'}:{}),
          ...(data===undefined?{}:{'content-type':'application/json','content-length':Buffer.byteLength(data)}),
          ...(auth?{authorization:'Bearer '+auth.session,'x-life-csrf':auth.csrf}:{}),...headers,
        }},res=>{
        let text='';
        res.setEncoding('utf8');
        res.on('error',reject);
        res.on('data',chunk=>{text+=chunk;});
        res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,text}));
      });
      req.on('error',reject);
      req.setTimeout(4000,()=>req.destroy(Error('Life integration request timed out')));
      if(barrier) {
        // A real HTTP handshake holds the body until the page has left.
        req.once('continue',()=>barrier.hold().then(()=>req.end(data)));
        req.flushHeaders();
      } else req.end(data);
    });
  }
  async function json(path,options={},expected=200) {
    const response=await http(path,options);
    assert.equal(response.status,expected,path);
    assert.match(response.headers['content-type'],/^application\/json/i);
    assert.match(response.headers['cache-control'],/no-store/);
    assert.equal(response.headers['access-control-allow-origin'],undefined);
    assert.equal(response.headers['set-cookie'],undefined);
    absent(response,codes.map(entry=>entry.code));
    if (options.auth) absent(response,[options.auth.session,options.auth.csrf]);
    let result;
    try {result=JSON.parse(response.text);} catch {throw Error('Expected a JSON response');}
    if(expected>=400) assert.ok(result.error);
    return result;
  }
  const life=(route,auth,body,expected,extra)=>json(prefix+route,{auth,body,...extra},expected);
  const nexus=(route,body)=>json('/api/'+route,{body});
  async function issue() {
    const count=codes.length;
    const answer=await life('request-code',null,demo);
    assert.ok(Object.keys(answer).length===1 && answer.ok===true);
    assert.equal(codes.length,count+1);
    const {dataset,code}=codes.at(-1);
    assert.ok(dataset==='demo' && /^[a-f0-9]{32}$/.test(code));
    return code;
  }
  async function pair(code) {
    const result=await life('pair',null,{code});
    assert.ok(result.session && result.csrf && result.session!==result.csrf);
    return result;
  }
  async function eventSnapshot() {
    const res=await fetch(server.url+'/api/events',{redirect:'error',signal:AbortSignal.timeout(4000)});
    assert.ok(res.ok && res.headers.get('content-type')?.includes('text/event-stream'));
    let frame='';
    for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
      frame+=chunk;
      if(frame.includes('\n\n')) break;
    }
    assert.ok(frame.startsWith('data:'));
    try { return JSON.parse(frame.split('\n\n',1)[0].slice(5)); }
    catch { throw Error('Expected a complete Nexus event frame'); }
  }
  async function close() {
    await server.close();
    assert.equal(trace.length,0,'A workspace child was started');
    assert.equal(outbound,0,'Provider attempted external I/O');
  }
  return {http,json,nexus,life,issue,pair,codes,url:server.url,eventSnapshot,close};
}

export async function verifyLife(pass) {
  const first=await temporary();
  const {http,life,nexus,issue,pair,codes}=first;
  const privateText='LifeNote-'+randomUUID(),chatText='ChatNote-'+randomUUID(),workText='WorkNote-'+randomUUID();
  const privateFields=[privateText];
  try {
    for (const file of ['index.html','styles.css','mark.svg','app.js','features.js']) {
      const response=await http('/life/'+file,{origin:false});
      assert.equal(response.status,200,file);
      assert.ok(response.text.trim().length>0);
      const csp=response.headers['content-security-policy'];
      for (const policy of ["frame-ancestors 'none'","connect-src 'self'","base-uri 'none'","object-src 'none'"])
        assert.ok(csp.includes(policy));
      assert.equal(response.headers['x-content-type-options'],'nosniff');
      assert.equal(response.headers['referrer-policy'],'no-referrer');
      assert.equal(response.headers['access-control-allow-origin'],undefined);
      assert.equal(response.headers['set-cookie'],undefined);
    }
    for (const path of ['/life/var/demo/state.json','/life/src/server.mjs','/life/../api/state',
      '/life/%2e%2e/api/state','/life/app.js?debug=1','/life/api/state','/life/v1/events']) {
      const denied=await http(path);
      assert.ok(denied.status>=400 && denied.status<500,path);
    }
    assert.equal(codes.length,0);
    await life('status',null,undefined,401);
    for (const origin of [false,'null','https://example.invalid','http://127.0.0.1:4317'])
      await life('request-code',null,demo,403,{origin});
    await life('request-code',null,demo,403,{headers:{host:'localhost:4317'}});
    await life('request-code',null,demo,403,{headers:{'sec-fetch-site':'same-site'}});
    await life('request-code',null,demo,415,{headers:{'content-type':'text/plain'}});
    await life('request-code',null,{dataset:'personal'},403);
    await life('request-code',null,{dataset:'demo',path:'test'},400);
    await life('request-code',null,demo,400,{raw:'{"dataset":"demo","dataset":"demo"}'});
    assert.equal(codes.length,0);
    pass('Life mounts only local assets and rejects unauthenticated reads, foreign requests and personal mode in a demo');

    const oldCode=await issue(),code=await issue();
    assert.ok(oldCode!==code);
    await life('pair',null,{code:oldCode},401);
    await life('pair',null,{code},403,{origin:false});
    const auth=await pair(code);
    privateFields.push(oldCode,code,auth.session,auth.csrf);
    await life('pair',null,{code},401);
    const initial=await life('status',auth,undefined,200,{origin:false});
    assert.equal(initial.dataset,'demo');
    assert.equal(initial.temporary,true);
    assert.equal(initial.autonomy,'off');
    assert.equal(initial.provider,'offline');
    assert.equal(initial.platform,'disabled');
    const change={action:'add',claim:privateText,kind:'semantic',revision:initial.revision};
    await life('memory',auth,change,403,{headers:{'x-life-csrf':'stale'}});
    await life('memory',auth,change,403,{origin:false});
    assert.equal((await life('status',auth)).revision,initial.revision);
    const saved=await life('memory',auth,change);
    assert.ok(saved.memories.some(m=>m.claim===privateText));
    pass('Life pairing uses only a fresh console code, binds mutations to Origin and CSRF, and rejects replay');

    const baseline=await nexus('state');
    assert.ok(baseline.simulated && !baseline.persistent && !baseline.chats.length);
    absent(baseline,privateFields);
    const chat=await nexus('chat',{space:'chat'});
    await nexus('discuss',{id:chat.id,text:chatText,mode:'parallel'});
    const work=await nexus('chat',{space:'workspace',agent:'gemini'});
    await nexus('handoff',{id:work.id,text:workText});
    let state;
    for(let n=0;n<100;n++) {
      state=await nexus('state');
      absent(state,privateFields);
      if(state.chats.find(c=>c.id===chat.id)?.status==='Completed')break;
      await delay(20);
    }
    const group=state.chats.find(c=>c.id===chat.id),workspace=state.chats.find(c=>c.id===work.id);
    assert.ok(group.task===chatText && group.status==='Completed' && group.replies.length===2);
    assert.ok(workspace.status==='Manual handoff' && JSON.stringify(workspace).includes(workText));
    const frame=await first.eventSnapshot();
    assert.ok(frame.chats.length===2 && JSON.stringify(frame).includes(chatText));
    absent(frame,privateFields);
    const separate=await life('status',auth);
    assert.equal(separate.revision,saved.revision);
    absent(separate,[chatText,workText,chat.id,work.id,state.connectionId]);
    await life('status',{session:state.connectionId,csrf:'not-authorized'},undefined,401);
    pass('Simulated Chat, manual Workspace and Life coexist without exposing Life data to state or event subscribers');

    let s=await life('session',auth,{action:'step',revision:separate.revision});
    const sourceId=s.experiences[0].sourceId;
    s=await life('review',auth,{action:'idea',sourceId,revision:s.revision});
    const id=s.reviews[0].id;
    const shown=await life('review',auth,{action:'preview',id,revision:s.revision});
    const {snapshot,digest,challenge}=shown.preview;
    privateFields.push(challenge,id);
    absent(await nexus('state'),privateFields);
    await life('leave',null,{},401);
    await life('leave',auth,{},403,{headers:{'x-life-csrf':'stale'}});
    assert.equal((await life('leave',auth,{})).ok,true);
    const returned=await life('status',auth);
    assert.ok(returned.stopEpoch>s.stopEpoch && returned.autonomy==='off');
    await life('review',auth,{action:'approve',id,snapshot,digest,challenge,revision:returned.revision},409);
    assert.equal((await life('status',auth)).reviewUsage.drafts,0);
    const started=await life('session',auth,{action:'start',revision:returned.revision});
    assert.ok(['paused','waiting','running'].includes(started.autonomy));
    await life('leave',auth,{});
    s=await life('status',auth);
    assert.equal(s.autonomy,'off');
    assert.ok(!s.inFlight && s.stopEpoch>started.stopEpoch);
    assert.ok(s.memories.some(m=>m.claim===privateText));
    const resumed=await life('session',auth,{action:'start',revision:s.revision});
    const stopped=await life('session',auth,{action:'stop',revision:initial.revision});
    assert.ok(stopped.stopEpoch>resumed.stopEpoch && stopped.autonomy==='off' && !stopped.inFlight);
    assert.equal((await nexus('state')).chats.length,2);
    pass('Leaving Life stops a timed session, withdraws a pending approval and preserves pairing for return');

    const barrier=boundary();
    const late=http(prefix+'session',{auth,body:{action:'start',revision:stopped.revision},barrier});
    try {
      assert.ok(await Promise.race([barrier.entered,late])===undefined);
      await life('leave',auth,{});
    } finally {barrier.resume();}
    const declined=await late;
    assert.equal(declined.status,409);
    assert.ok(declined.text.includes('STALE_REVISION'));
    const idle=await life('status',auth);
    assert.ok(idle.autonomy==='off' && idle.dailyUsed===stopped.dailyUsed);
    pass('A command received before Life was hidden cannot start a scheduler after leaving');

    const second=await temporary();
    try {
      assert.ok(first.url!==second.url);
      const codeB=await second.issue();
      await life('request-code',null,demo,403,{origin:second.url});
      await life('pair',null,{code:codeB},401);
      const authB=await second.pair(codeB);
      await life('status',authB,undefined,401);
      await second.life('status',auth,undefined,401);
      absent(await second.life('status',authB),privateFields);
      const next=await issue();
      await life('status',auth);
      const replacement=await pair(next);
      await life('status',auth,undefined,401);
      assert.ok((await life('status',replacement)).memories.some(m=>m.claim===privateText));
      await life('logout',replacement,{});
      await life('status',replacement,undefined,401);
      const unlocked=await pair(await issue());
      const reopened=await life('status',unlocked);
      assert.ok(reopened.autonomy==='off' && reopened.memories.some(m=>m.claim===privateText));
      await issue();
      await life('request-code',null,demo,429);
      assert.equal(codes.length,5);
      await life('status',unlocked);
      await second.life('status',authB);
      absent(await nexus('state'),[...privateFields,...codes.map(entry=>entry.code),unlocked.session,unlocked.csrf]);
      pass('Independent Nexus ports reject crossed credentials and stale tabs, throttle code requests and retain a locked demo');
    } finally { await second.close(); }
  } finally { await first.close(); }

  for (const mode of ['absent','failed']) {
    const unavailable=await temporary(mode);
    try {
      await unavailable.life('request-code',null,demo,503);
      if(mode==='failed') {
        const [{code}]=unavailable.codes;
        await unavailable.life('pair',null,{code},401);
        absent(await unavailable.nexus('state'),[code]);
      }
      assert.equal((await unavailable.nexus('state')).simulated,true);
    } finally { await unavailable.close(); }
  }
  pass('Missing or failed console output leaves no redeemable code and keeps Nexus available');

  const gate=boundary();
  const lock=await temporary(count=>count===4?gate.hold():undefined);
  try {
    const firstAuth=await lock.pair(await lock.issue());
    const unused=await lock.issue();
    await lock.life('logout',firstAuth,{});
    await lock.life('pair',null,{code:unused},401);
    const nextAuth=await lock.pair(await lock.issue());
    const inProgress=lock.http(prefix+'request-code',{body:demo});
    try {
      assert.ok(await Promise.race([gate.entered,inProgress])===undefined);
      await lock.life('logout',nextAuth,{});
    } finally {gate.resume();}
    const late=await inProgress;
    assert.equal(late.status,409);
    assert.ok(late.text.includes('PAIR_CANCELLED'));
    absent(late,lock.codes.map(entry=>entry.code));
    await lock.life('pair',null,{code:lock.codes.at(-1).code},401);
    const freshAuth=await lock.pair(await lock.issue());
    assert.equal((await lock.life('status',freshAuth)).autonomy,'off');
    pass('Locking Life withdraws unused and in-progress console codes, then allows a deliberate fresh pairing');
  } finally {gate.resume();await lock.close();}

  const fresh=await temporary();
  try {
    const auth=await fresh.pair(await fresh.issue());
    const state=await fresh.life('status',auth);
    assert.ok(state.autonomy==='off' && !state.experiences.length && !state.reviews.length);
    absent(state,privateFields);
    assert.equal((await fresh.nexus('state')).chats.length,0);
    pass('A fresh temporary Nexus server starts with a clean Life demo and no reused chat history or provider I/O');
  } finally { await fresh.close(); }
}
