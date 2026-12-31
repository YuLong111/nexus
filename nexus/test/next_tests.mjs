import assert from 'node:assert/strict';
import {mkdtempDisposableSync,readFileSync,writeFileSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {createGroup} from '../group.mjs';
import {createMonitor} from '../monitor.mjs';
import {requirePlan} from '../protocol.mjs';
import {createProviders} from '../providers.mjs';
import {studio,groupSettings,updateStudio} from '../studio.mjs';
import {startServer} from '../server.mjs';
import '../public/documents.js';

async function finished(chat) {
  for (let n=0;n<300 && chat.current.active;n++) await delay(5);
  assert.equal(chat.current.active,false);
  return chat.snapshot();
}
export async function verifyNext(pass) {
  const env={OPENAI_API_KEY:'injected',GOOGLE_API_KEY:'injected',GEMINI_API_KEY:'injected'};
  const provider=createProviders({env});
  assert.equal(provider.status().gemini.source,'simulated');
  assert.equal(provider.status().gpt.configured,false);
  assert.throws(()=>provider.configure({gptSource:'api'}));
  assert.throws(()=>provider.session(['gpt']));
  await assert.rejects(requirePlan({call:async()=>({account:{type:'apiKey'}})}),/ChatGPT/);
  await requirePlan({call:async()=>({account:{type:'chatgpt'}})});
  pass('Ambient provider keys ignored and non-ChatGPT Workspace sessions rejected');

  const lease={index:0,model:'test',signal:new AbortController().signal,token:async()=>'mock'};
  const plan={lease:()=>lease,status:()=>({model:'test'})};
  let hang=false;
  const streamed=createGroup({publish(){},providers:createProviders({plan,idleMs:100,fetchImpl:async(url,{signal})=>
    new Response(new ReadableStream({
      async start(c) {
        signal.addEventListener('abort',()=>c.error(signal.reason),{once:true});
        for(let i=0;i<5;i++){
          c.enqueue(new TextEncoder().encode('data: {"type":"response.output_text.delta","delta":"ok"}\n\n'));
          if (hang) return;
          await delay(35);
        }
        c.enqueue(new TextEncoder().encode('data: {"type":"response.completed"}'));
        c.close();
      },
    }))})});
  streamed.send({text:'Steady progress',mode:'gpt'});
  const complete=await finished(streamed);
  assert.equal(complete.status,'Completed');
  assert.equal(complete.replies[0].text,'ok'.repeat(5));
  hang=true;
  streamed.send({text:'Never finished',mode:'gpt'});
  const partial=await finished(streamed);
  assert.equal(partial.status,'Failed');
  assert.equal(partial.replies[0].text,'ok');
  assert.match(partial.error,/Incomplete/);
  pass('Streams may outlast the idle deadline, including a final event without a blank line. Stalls retain partial text as failed');

  let library=studio();
  function add(kind,item) {
    library=updateStudio(library,{kind,op:'save',item},new Map(),[]);
    return library[kind].at(-1);
  }
  const extra=add('agents',{name:'Critic',handle:'critic',provider:'gpt',role:'Reviewer',persona:library.styles[1].id,observer:true});
  assert.throws(()=>add('agents',{name:'Duplicate',handle:'Critic',provider:'gemini'}));
  assert.throws(()=>add('agents',{name:'Agent',handle:'bot',provider:'gpt',tools:true}));
  assert.throws(()=>add('memories',{name:'Too many readers',scope:'private',access:['gpt','gemini']}));
  const secret=add('memories',{name:'Example',notes:'PRIVATE_NOTE',scope:'private',access:['gpt']});
  add('memories',{name:'Shared',notes:'ONLY_TWO',scope:'shared',access:['gemini',extra.id]});
  add('memories',{name:'Old',notes:'EXPIRED',expires:'2021-01-01',access:['gpt']});
  const seen=[];
  let n=0,max=0;
  const chat=createGroup({publish(){},providers:{session:()=>({source:()=> 'simulated',clean:s=>s,
    async run(name,call) {
      seen.push({name,system:call.system,input:call.input,cue:call.cue});
      max=Math.max(max,++n);
      await delay(5);
      call.onText(call.system.includes('PRIVATE_NOTE')?'PRIVATE_ECHO':'ordinary answer');
      n--;
    }})}});
  const room=groupSettings({members:['gpt','gemini',extra.id],concurrent:1});
  chat.configure(room,library);
  const send=async(text,mode='parallel')=>{seen.length=0;chat.send({text,mode,studio:library});return finished(chat);};
  await send('Solo question','gpt');
  assert.equal(seen.length,1);
  assert.match(seen[0].system,/PRIVATE_NOTE/);
  assert.doesNotMatch(seen[0].system,/ONLY_TWO|EXPIRED/);
  await send('Question','sequential');
  assert.equal(seen.length,2);
  assert.doesNotMatch(JSON.stringify(seen),/PRIVATE|Solo question/);
  assert.doesNotMatch(seen[0].system,/ONLY_TWO|EXPIRED/);
  assert.match(seen[1].system,/ONLY_TWO/);
  assert.doesNotMatch(JSON.stringify(seen[1]),/PRIVATE/);
  add('memories',{...secret,enabled:false});
  await send('@critic, @gpt Continue','manual');
  assert.equal(seen.length,2);
  assert.equal(max,1);
  assert.match(seen[0].system,/friendly explanations/);
  assert.doesNotMatch(JSON.stringify(seen),/PRIVATE/);
  assert.throws(()=>chat.send({text:'@unknown hello',studio:library}));
  assert.throws(()=>chat.send({text:'missing mention',mode:'manual',studio:library}));
  chat.configure({...room,pause:true,muted:['gpt']},library);
  assert.throws(()=>chat.send({text:'@GPT muted',studio:library}));
  await send('@all group');
  assert.equal(seen.length,1);
  assert.doesNotMatch(seen[0].system,/ONLY_TWO/);
  pass('Per-agent private and shared profiles, disabled and expired notes, muted members, silent observers and explicit multi-mentions');

  chat.configure({...room,pause:true},library);
  await send('Analyze','supervisor');
  assert.deepEqual(seen.map(s=>s.cue),['supervisor','build','synthesis']);
  await send('Assess','review');
  assert.deepEqual(seen.map(s=>s.cue),['answer','review']);
  chat.configure({...room,followups:1},library);
  await send('Assess','debate');
  assert.equal(seen.length,3);
  chat.configure({...room,responses:1},library);
  assert.throws(()=>chat.send({text:'too many',studio:library}));
  assert.throws(()=>chat.configure({...room,concurrent:0},library));
  pass('Supervisor and review routing, bounded follow-ups, total reply limit and concurrency');

  const calls=[],external='12345678-1234-1234-1234-123456789012';
  const monitor=createMonitor({available:id=>id===external,connect:async()=>({async call(method,params){
    calls.push(method);
    if (method==='thread/list') return {data:[{id:external,name:'Demo',source:'cli',status:{type:'notLoaded'}},{id:'another'}]};
    assert.equal(params.threadId,external);
    return {data:[{status:'completed',durationMs:800,items:[{type:'commandExecution',command:'sensitive',status:'completed'},
      {type:'fileChange',changes:[{path:'report.md',diff:'sensitive'}]},
      {type:'agentMessage',text:'token=canary'}]}]};
  }})});
  await assert.rejects(monitor({detail:external}));
  await assert.rejects(monitor({command:'resume'}));
  const tasks=(await monitor({})).tasks;
  assert.equal(tasks.length,1);
  assert.match(tasks[0].state,/unknown/);
  const detail=await monitor({detail:external});
  assert.match(JSON.stringify(detail),/report.md/);
  assert.doesNotMatch(JSON.stringify(detail),/sensitive|canary/);
  assert.deepEqual(calls,['thread/list','thread/turns/list']);
  pass('Read-only task discovery, unknown live state, scoped lookup and filtered activity');

  const docs=globalThis.NexusDocuments;
  for (const name of ['../secret','con.txt','a:b','x\\y','demo.']) assert.throws(()=>docs.filename(name));
  const file=docs.encode('Example ✓\nSecond',true,true);
  const decoded=await docs.decode(file);
  assert.deepEqual(decoded,{content:'Example ✓\r\nSecond',bom:true,crlf:true});
  assert.equal(await docs.decode(new Blob([new Uint8Array([0,255])])),null);
  let saved='',fail=false,aborted=false,created=false;
  const original={size:0,lastModified:1};
  const handle={name:'test.md',getFile:async()=>original,isSameEntry:async x=>x===handle,
    createWritable:async()=>({async write(b){if(fail) throw Error('Save failed');saved=await b.text();},
      async close(){},async abort(){aborted=true;}})};
  const directory={name:'demo',async getFileHandle(name,opts){
    if (!opts && !created) throw new DOMException('Missing','NotFoundError');
    created=true;return handle;
  }};
  const opts={name:'test.md',directory,blob:file,confirm:()=>false};
  await docs.write(opts);
  assert.equal(created,false);
  await docs.write({...opts,confirm:()=>true});
  assert.match(saved,/Example ✓/);
  saved='';
  await docs.write(opts);
  assert.equal(saved,'');
  await assert.rejects(docs.write({...opts,handle,target:handle,original:{size:8},confirm:()=>true}),/outside/);
  fail=true;
  await assert.rejects(docs.write({...opts,target:handle,confirm:()=>true}),/Save failed/);
  assert.ok(aborted);
  pass('Local document handles, UTF-8 BOM and CRLF, binary detection, path rejection, overwrite consent, conflicts and aborted writes');

  const temp=mkdtempDisposableSync(join(tmpdir(),'nexus-next-'));
  const stateFile=join(temp.path,'state.json');
  const start=()=>startServer({fake:true,stateFile});
  // Exercise the editor write transaction with a real temporary file behind
  // a handle adapter. This requires no access to user-selected folders.
  const path=join(temp.path,'round-trip.md');
  writeFileSync(path,'');
  const disk={
    name:'round-trip.md',
    async getFile(){const stat=statSync(path);return {size:stat.size,lastModified:stat.mtimeMs};},
    async createWritable(){
      let bytes;
      return {async write(blob){bytes=new Uint8Array(await blob.arrayBuffer());},
        async close(){writeFileSync(path,bytes);},async abort(){}};
    },
  };
  await docs.write({target:disk,picker:true,blob:file});
  assert.deepEqual(readFileSync(path),Buffer.from(await file.arrayBuffer()));
  pass('Temporary Markdown export writes the expected UTF-8 bytes to disk');
  writeFileSync(stateFile,JSON.stringify({version:2,simulated:true,chats:[],projects:[]}));

  let server=await start();
  const api=async(route,data,status=200)=>{
    const res=await fetch(server.url+'/api/'+route,{method:data?'POST':'GET',headers:{origin:server.url,'content-type':'application/json'},body:JSON.stringify(data)});
    assert.equal(res.status,status,route);
    return res.json();
  };
  try {
    const {id}=await api('chat',{space:'chat'});
    await api('studio',{kind:'memories',op:'save',item:{name:'Temp',notes:'EPHEMERAL',scope:'temporary',access:['gpt']}});
    await api('studio',{kind:'memories',op:'save',item:{name:'Saved',notes:'KEPT',scope:'chat',owner:id,access:['gemini']}});
    await api('room',{id,room:{instructions:'Think clearly',members:['gemini','gpt']}});
    await api('room',{id,room:{members:['missing']}},409);
    await api('tasks',{command:'anything'},409);
    await api('discuss',{id,mode:'parallel',text:'Sample'});
    await api('message',{id,op:'delete',items:[]},409);
    await api('stop-groups',{});
    const t=(await api('state')).chats[0];
    assert.equal(t.status,'Cancelled');
    assert.deepEqual(t.replies.map(r=>r.provider),['Gemini','GPT']);
    assert.ok(t.replies.every(r=>r.restricted));
    const item={turnId:t.turnId,index:1,replyCount:2};
    await api('message',{id,op:'mark',items:[{...item,pinned:true,bookmark:true,reaction:'👍'}]});
    await api('message',{id,op:'delete',items:[{...item,index:0}]});
    await server.close();
    const raw=readFileSync(stateFile,'utf8');
    assert.equal(JSON.parse(raw).version,3);
    assert.doesNotMatch(raw,/EPHEMERAL/);
    assert.match(raw,/KEPT/);
    server=await start();
    const restored=await api('state');
    const c=restored.chats[0];
    assert.equal(restored.studio.memories.length,1);
    assert.equal(c.room.instructions,'Think clearly');
    assert.equal(c.replies.length,1);
    assert.equal(c.marks[0].index,0);
    assert.ok(c.marks[0].pinned && c.marks[0].bookmark && c.marks[0].reaction==='👍');
    await api('message',{id,op:'delete',items:[{...item,index:0}]},409);
    await api('message',{id,op:'delete',items:[{turnId:t.turnId,index:-1,replyCount:1}]});
    assert.equal((await api('state')).chats[0].status,'Idle');
    pass('Stop all, reversible preferences, persistent group and markers, temporary note exclusion and explicit message deletion');
  } finally {await server.close();temp.remove();}
}
