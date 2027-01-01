// A real on-disk handover, confined to the Life harness's private UUID fixture.
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {fixture,connected,call} from '../life/test/harness.mjs';
import {startServer} from '../server.mjs';

export async function verifyLifeDisk(pass) {
  await fixture(async f=>{
    const lock = dataset => existsSync(join(f.dir,'var',dataset,'writer.lock'));
    const original = await connected(f);
    const before = await original.status();
    const saved = await original.note(before,'A standalone demo record');
    await original.close();
    assert.ok(!lock('demo'));

    async function mounted() {
      let code;
      const host = await startServer({
        port:0, lifeScratchId:f.scratchId, stateFile:join(f.dir,'host.json'),
        providers:{status:()=>({})}, env:{},
        fetchImpl:()=>{throw Error('Unexpected provider call');},
        lifeCode:request=>{code=request.code;},
      });
      const app={origin:host.url};
      const api=(...args)=>call(app,...args);
      async function pair(dataset,expected=200,selection=dataset) {
        code=null;
        await api('request-code',null,{dataset});
        assert.ok(code);
        return api('pair',null,{code,dataset:selection},expected);
      }
      return {api,pair,close:host.close};
    }

    const first=await mounted();
    try {
      assert.ok(!lock('demo') && !lock('personal'));
      const auth=await first.pair('demo');
      const read=await first.api('status',auth);
      assert.equal(read.temporary,false);
      assert.equal(read.profile.personaId,saved.profile.personaId);
      assert.ok(read.memories.some(m=>m.claim==='A standalone demo record'));
      assert.ok(lock('demo') && !lock('personal'));
      const other=await connected(f,'personal');
      assert.equal((await first.pair('personal',409)).error,'WRITER_BUSY');
      assert.equal((await first.api('status',auth)).dataset,'demo');
      await other.close();
      assert.equal((await first.pair('personal',409,'demo')).error,'DATASET_MISMATCH');
      assert.ok(lock('demo') && !lock('personal'));
      const personal=await first.pair('personal');
      await first.api('status',auth,undefined,401);
      const clean=await first.api('status',personal);
      assert.equal(clean.dataset,'personal');
      assert.equal(clean.memories.length,0);
      assert.ok(!lock('demo') && lock('personal'));
      await first.api('memory',personal,{action:'add',revision:clean.revision,kind:'semantic',claim:'Private test record'});
      pass('Life reads a standalone data set, preserves it on writer conflict and switches only to the selected data set');
    } finally { await first.close(); }

    assert.ok(!lock('personal'));
    const second=await mounted();
    try {
      const auth=await second.pair('personal');
      const state=await second.api('status',auth);
      assert.equal(state.autonomy,'off');
      assert.ok(state.memories.some(m=>m.claim==='Private test record'));
      await second.api('logout',auth,{});
      assert.ok(!lock('personal'));
      const legacy=await connected(f);
      const unchanged=await legacy.status();
      assert.ok(!unchanged.memories.some(m=>m.claim==='Private test record'));
      assert.equal(unchanged.profile.personaId,before.profile.personaId);
      pass('Nexus restart preserves private Life records and releases its writer on shutdown and lock');
    } finally { await second.close(); }
  });
}
