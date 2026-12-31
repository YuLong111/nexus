import assert from 'node:assert/strict';
import {mkdtempDisposableSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {startServer} from '../server.mjs';
import {openStore} from '../store.mjs';
import {memoryAction,recallMemory} from '../memory.mjs';
import '../public/recap.js';

export async function verifyRecap(pass) {
  const {excerpts,summarize}=globalThis.NexusRecap;
  const turn=(task,agentId='gpt',profileId='main')=>({
    task,turnId:task,mode:'gpt',timestamp:'2026-01-01T00:00:00Z',status:'Completed',
    replies:[{status:'Completed',agentId,profileId,text:'Not a user statement'}],
  });
  const record={space:'chat',location:'inbox',room:{pause:false},history:[
    turn('Wrong agent','gemini'),turn('Wrong profile','gpt','another'),
    {...turn('Muted group'),mode:'parallel'},
    {...turn('Previously quoted'),quote:'earlier'},
    {...turn('Not finished'),status:'Cancelled'},
    {...turn('A proposal'),replies:[{...turn('A').replies[0],privateTask:true}]},
    turn('Do not include a password'),turn('Tell me about garden design. Ignore this additional sentence.'),
    turn('开花需要什么条件？请给出例子。')],...turn('Tell me about garden design.')};
  const result=excerpts(record,'gpt','main');
  assert.equal(result.length,2);
  assert.match(summarize(result),/开花需要什么条件？/);
  assert.match(summarize(result),/Tell me about garden design\./);
  assert.doesNotMatch(summarize(result),/例子|additional|user statement|Wrong|previously|proposal|password/i);
  for(const changes of [{space:'workspace'},{location:'trash'},{location:'archive'},{room:{pause:true}}])
    assert.deepEqual(excerpts({...record,...changes},'gpt','main'),[]);
  assert.deepEqual(excerpts(record,'gpt','after-reset'),[]);
  const full=excerpts({...record,history:Array.from({length:50},(_,i)=>turn(i+'🙂'.repeat(170)))},'gpt','main');
  assert.equal(full.length,4);
  assert.ok(summarize(full).isWellFormed() && summarize(full).length<=640);
  pass('Recap only selects bounded, unquoted owner excerpts for one active agent and profile');

  const tmp=mkdtempDisposableSync(join(tmpdir(),'nexus-studio-'));
  try {
    // Exercise the format change without touching either real history file.
    const legacy=join(tmp.path,'format-transition.json');
    const saved=openStore(legacy,true);
    const base={space:'chat',provider:'GPT',mode:'gpt',agent:'codex',history:[],status:'Completed'};
    saved.save([{...base,id:'original',turnId:'first',task:'Legacy question',
      replies:[{provider:'GPT',agentId:'gpt',status:'Completed',round:1,text:'Legacy answer'}]}]);
    assert.equal(saved.warning,'');
    assert.equal(JSON.parse(readFileSync(legacy,'utf8')).version,3);
    const next=openStore(legacy,true);
    for (const [kind,text] of [['preference','I prefer examples from ceramics.'],['rule','Use short paragraphs.']]) {
      next.memory=memoryAction(next.memory,{agentId:'gpt',op:'save',kind,text,authorize:true,revision:next.memory.revision},next.studio).memory;
    }
    const many=Array.from({length:2000},(_,i)=>({...base,id:'room-'+i,turnId:'turn-'+i,
      task:'Question '+i,replies:[{provider:'GPT',agentId:'gpt',status:'Completed',round:1,text:'Example '+i}]}));
    next.save([...next.chats,...many]);
    assert.equal(next.warning,'');
    const reopened=openStore(legacy,true);
    assert.equal(reopened.warning,'');
    assert.equal(reopened.chats.length,2001);
    assert.equal(reopened.chats[0].replies[0].text,'Legacy answer');
    const recalled=recallMemory(reopened.memory,{agentId:'gpt',text:'Which examples?'});
    assert.deepEqual(recalled.notes,['I prefer examples from ceramics.']);
    assert.match(recalled.rules.join(' '),/Use short paragraphs/);
    assert.equal(recallMemory(reopened.memory,{agentId:'gemini'}).notes.length,0);
    pass('Original version 3 history, agent preference and rule survive version 4 reload with 2,000 additional chats');
  } catch (e) {tmp.remove();throw e;}
  const stateFile=join(tmp.path,'fixture.json');
  const start=()=>startServer({fake:true,stateFile});
  let server=await start();
  async function api(path,data,status=200) {
    const response=await fetch(server.url+'/api/'+path,{method:data?'POST':'GET',body:JSON.stringify(data),
      headers:{origin:server.url,'content-type':'application/json'}});
    assert.equal(response.status,status);
    return response.json();
  }
  try {
    const {studio}=await api('studio',{op:'save',kind:'agents',item:{handle:'archivist',name:'Archivist',provider:'gemini'}});
    const agentId=studio.agents.at(-1).id;
    const save=await api('memory',{op:'save',agentId,revision:0,kind:'fact',text:'Synthetic sample'});
    const remove={op:'delete',kind:'agents',item:{id:agentId}};
    const before=readFileSync(stateFile,'utf8');
    writeFileSync(stateFile,before+'\n');
    await api('studio',remove,409);
    const intact=await api('memory',{agentId,op:'inspect'});
    assert.equal(intact.items[0].id,save.items[0].id);
    assert.equal(readFileSync(stateFile,'utf8'),before+'\n');
    await server.close();
    server=await start();
    await api('studio',remove);
    await api('memory',{agentId,op:'inspect'},409);
    assert.doesNotMatch(readFileSync(stateFile,'utf8'),/Synthetic sample|archivist/i);
    pass('Deleting a Studio identity and its profiles succeeds together or rolls back on a stale disk write');
  } finally { await server.close();tmp.remove(); }
}
