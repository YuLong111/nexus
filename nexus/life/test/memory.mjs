import assert from 'node:assert/strict';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {acquireInstance} from '../src/storage/instance.mjs';
import {fixture,connected} from './harness.mjs';

const file=f=>join(f.dir,'var','demo','state.json');
const contains=(items,claim)=>items.some(m=>m.claim===claim);

export async function run(test) {
  await test('MEM-01 · Stable owner identity, local editing, optimistic concurrency and separate data sets',()=>fixture(async f=>{
    const demo=await connected(f);
    const initial=await demo.status();
    assert.ok(initial.profile.personaId && initial.memories.length>=3);
    const edited=await demo.act('profile',initial,{displayName:'Rain bell',languages:'English, 中文',voice:'Even tone',publicBio:'An offline observer.'});
    assert.equal(edited.profile.personaId,initial.profile.personaId);
    assert.ok(edited.profile.revision>initial.profile.revision && edited.revision>initial.revision);
    await demo.act('profile',initial,{displayName:'Obsolete'},409);
    await demo.act('profile',edited,{personaId:'another'},400);
    assert.equal((await demo.status()).profile.displayName,'Rain bell');
    const personal=await connected(f,'personal');
    const separate=await personal.status();
    assert.notEqual(separate.profile.personaId,edited.profile.personaId);
    assert.equal(separate.memories.length,0);
    await personal.note(separate,'Personal sample only.');
    await demo.close();
    const again=await connected(f);
    const restored=await again.status();
    assert.deepEqual(restored.profile,edited.profile);
    assert.ok(!JSON.stringify(restored).includes('Personal sample only.'));
    assert.ok(!(await personal.status()).memories.some(row=>restored.memories.some(other=>row.id===other.id)));
  }));
  await test('MEM-01 · Source lineage, explicit correction, audience filtering and expiry',()=>fixture(async f=>{
    const c=await connected(f,'personal');
    const before='Morning walks',after='Evening walks';
    let state=await c.note(await c.status(),before);
    const original=state.memories.find(m=>m.claim===before);
    assert.equal(original.audience,'private_local');
    assert.ok(original.evidenceIds.length && original.origin);
    assert.ok(contains(state.recall,before) && !contains(state.modelPreview,before));
    state=await c.act('memory',state,{action:'correct',id:original.id,claim:after});
    assert.ok(!contains(state.recall,before) && contains(state.recall,after));
    assert.ok(!contains(state.modelPreview,after));
    const corrected=state.memories.find(m=>m.claim===after);
    assert.equal(corrected.supersedes,original.id);
    assert.ok(!corrected.evidenceIds.some(id=>original.evidenceIds.includes(id)));
    assert.ok(!state.memories.some(m=>m.id===original.id));
    assert.ok(!JSON.stringify(state.profile).includes(after));
    const open='Basalt beaches';
    state=await c.note(state,open,{kind:'semantic',audience:'model_allowed',expiresAt:new Date(f.wallNow()+60_000).toISOString()});
    assert.ok(contains(state.modelPreview,open) && !contains(state.modelPreview,after));
    f.advance(61_000);
    state=await c.status();
    assert.ok(!contains(state.modelPreview,open) && !contains(state.recall,open));
    await c.close();
    const restarted=await connected(f,'personal');
    const check=await restarted.status();
    assert.ok(!contains(check.modelPreview,open) && !contains(check.recall,open));
    assert.ok(contains(check.recall,after) && !contains(check.recall,before));
  }));
  await test('MEM-01 · Bounded local retrieval and visibility with many notes',()=>fixture(async f=>{
    const c=await connected(f,'personal');
    let state=await c.status();
    for(let i=0;i<8;i++) state=await c.note(state,'Example '+i+' '+String(i).repeat(630),{kind:'semantic',audience:'model_allowed'});
    for(const collection of [state.recall,state.modelPreview]){
      assert.ok(collection.length>0 && collection.length<=5);
      assert.ok(collection.reduce((n,r)=>n+r.claim.length,0)<=3000);
    }
    await c.act('memory',state,{action:'add',kind:'semantic',claim:'X'.repeat(8001)},400);
    await c.act('memory',state,{action:'add',kind:'semantic',claim:'Unapproved',audience:'public_approved'},400);
    assert.equal((await c.status()).revision,state.revision);
  }));
  await test('MEM-01 · Forget suppresses private data and its evidence after restart and restore',()=>fixture(async f=>{
    const c=await connected(f,'personal');
    const forgotten='Synthetic forgotten phrase',retained='Synthetic retained phrase';
    let state=await c.note(await c.status(),retained);
    state=await c.note(state,forgotten,{audience:'model_allowed'});
    const victim=state.memories.find(m=>m.claim===forgotten);
    state=await c.act('backup',state,{action:'create'});
    state=await c.act('memory',state,{action:'forget',id:victim.id});
    assert.ok(!JSON.stringify(state).includes(forgotten));
    assert.ok(!readFileSync(join(f.dir,'var','personal','forgotten.json'),'utf8').includes(forgotten));
    await c.close();
    const restarted=await connected(f,'personal');
    const check=await restarted.status();
    assert.ok(!JSON.stringify(check).includes(forgotten));
    const restored=await restarted.act('backup',check,{action:'restore'});
    assert.ok(contains(restored.recall,retained));
    assert.ok(!JSON.stringify(restored).includes(forgotten));
    assert.ok(!restored.memories.some(m=>m.evidenceIds.some(id=>victim.evidenceIds.includes(id))));
    assert.equal(restored.autonomy,'off');
  }));
  await test('MEM-01 · Review tentative claims, pin explicitly, reject credentials and duplicate claims',()=>fixture(async f=>{
    const c=await connected(f);
    let state=await c.status();
    const uncertain=state.memories.find(m=>m.status==='tentative');
    assert.ok(uncertain && uncertain.simulated && !contains(state.recall,uncertain.claim));
    state=await c.act('memory',state,{action:'confirm',id:uncertain.id});
    assert.ok(contains(state.recall,uncertain.claim));
    state=await c.act('memory',state,{action:'pin',id:uncertain.id});
    const pinned=state.memories.find(m=>m.id===uncertain.id);
    assert.ok(pinned.pinned && pinned.simulated && !pinned.expiresAt);
    await c.act('memory',state,{action:'add',kind:'semantic',claim:' '+uncertain.claim.toUpperCase()+'  '},409);
    const sensitive='token=synthetic-secret-fixture';
    await c.act('memory',state,{action:'add',kind:'semantic',claim:sensitive},400);
    assert.ok(!readFileSync(file(f),'utf8').includes(sensitive));
  }));
  await test('STORE · Damaged forgetting ledger suppresses even a validated older backup',()=>fixture(async f=>{
    const c=await connected(f);
    const sample='No false recovery';
    let s=await c.note(await c.status(),sample);
    s=await c.act('backup',s,{action:'create'});
    await c.act('memory',s,{action:'forget',id:s.memories.find(m=>m.claim===sample).id});
    await c.close();
    const ledger=join(f.dir,'var','demo','forgotten.json');
    writeFileSync(ledger,'not valid');
    const restored=await connected(f);
    const safe=await restored.status();
    assert.ok(safe.recovery && !JSON.stringify(safe).includes(sample));
    assert.equal(readFileSync(ledger,'utf8'),'not valid');
  }));
  await test('STORE · Injected failure between temporary write and replacement preserves original bytes',()=>fixture(async f=>{
    const seed=await connected(f);
    await seed.status();
    await seed.close();
    const snapshot=readFileSync(file(f));
    const store=acquireInstance({scratchId:f.scratchId,beforeReplace(){throw Error('INTERRUPTED_TEST');}});
    try {
      const current=store.load();
      assert.throws(()=>store.save({...current,revision:current.revision+1}),/INTERRUPTED_TEST/);
      assert.ok(snapshot.equals(readFileSync(file(f))));
      assert.ok(readdirSync(join(f.dir,'var','demo')).every(name=>!name.endsWith('.tmp')));
    } finally {store.release();}
  }));
  await test('STORE · An unexpected disk change cannot be silently overwritten',()=>fixture(async f=>{
    const store=acquireInstance({scratchId:f.scratchId});
    try {
      store.load();
      store.save({version:1,value:'test'});
      const raw=readFileSync(file(f),'utf8')+' ';
      writeFileSync(file(f),raw);
      assert.throws(()=>store.save({version:1,value:'another'}));
      assert.ok(readFileSync(file(f),'utf8')===raw);
    } finally {store.release();}
  }));
  await test('STORE · Swapped valid data envelopes from another instance are rejected',()=>fixture(async f=>{
    const personal=await connected(f,'personal');
    await personal.close();
    const demo=await connected(f,'demo');
    await demo.close();
    const foreign=readFileSync(file(f));
    const target=join(f.dir,'var','personal','state.json');
    writeFileSync(target,foreign);
    const c=await connected(f,'personal');
    const state=await c.status();
    assert.ok(state.recovery && !state.profile && state.memories.length===0);
    assert.ok(foreign.equals(readFileSync(target)));
  }));
  for (const damaged of [true,false]) {
    const name=damaged?'Damaged store':'Unsupported schema';
    await test('STORE · '+name+' preserves original and rejects edits in recovery',()=>fixture(async f=>{
      const c=await connected(f);
      const state=await c.status();
      await c.act('backup',state,{action:'create'});
      await c.close();
      if (damaged) writeFileSync(file(f),'{damaged state');
      else {
        const store=acquireInstance({scratchId:f.scratchId});
        try {store.save({...store.load(),version:999});} finally {store.release();}
      }
      const before=readFileSync(file(f));
      const recovery=await connected(f);
      const next=await recovery.status();
      assert.ok(next.recovery);
      assert.equal(next.profile?.personaId,state.profile.personaId);
      await recovery.act('profile',next,{displayName:'Overwrite refused'},503);
      await recovery.close();
      assert.ok(before.equals(readFileSync(file(f))));
    }));
  }
}
