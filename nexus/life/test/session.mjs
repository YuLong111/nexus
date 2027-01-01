import assert from 'node:assert/strict';
import {createSession} from '../src/session.mjs';
import {connected,fixture,send,call,pair} from './harness.mjs';

const minute=60000,hour=60*minute;
const noon=Date.UTC(2026,5,10,12);
function rig({start=noon,zone=0,ledger=null,provider,save,apply,timers=false}={}) {
  const log={calls:[],effects:[],reservations:[]};
  const time={wall:start,mono:0,zone,present:true};
  const run=createSession({
    now:()=>time.mono,wallNow:()=>time.wall,authorized:()=>time.present,
    offset:()=>time.zone,timers,ledger,
    save(meter){
      log.reservations.push(structuredClone(meter));
      save?.(meter,run);
    },
    provider(job) {
      log.calls.push({...job,wall:time.wall});
      return provider?.(job);
    },
    apply(job) {
      log.effects.push(job);
      return apply?.(job);
    },
  });
  const advance=(ms,wall=ms)=>{time.mono+=ms;time.wall+=wall;};
  const tick=ms=>{advance(ms);run.tick();};
  function visible(ms) {
    while(ms>0) {
      const n=Math.min(30000,ms);
      tick(n);
      ms-=n;
      run.heartbeat();
    }
  }
  return {...log,run,time,advance,tick,visible,latest:()=>log.reservations.at(-1)};
}

function paused(r,reason) {
  const s=r.run.status();
  assert.equal(s.pauseReason,reason);
  assert.ok(['off','paused'].includes(s.autonomy));
}
function deferred() {
  let accept,reject;
  const promise=new Promise((yes,no)=>{accept=yes;reject=no;});
  return {promise,accept,reject};
}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
const watch=c=>call(c.app,'status',c.auth,undefined,200,{headers:{'X-Life-Visible':'1'}});

export async function run(test) {
  await test('RUN-01 · Manual work has no timer or follow-up and preserves autonomous allowance',async()=>{
    const count=()=>process.getActiveResourcesInfo().filter(type=>type==='Timeout').length;
    const before=count();
    const r=rig({timers:true});
    try {
      assert.equal(r.run.status().autonomy,'off');
      r.run.command('step');
      assert.equal(r.calls.length,1);
      assert.equal(r.effects.length,1);
      assert.equal(r.run.status().dailyUsed,0);
      assert.equal(r.run.status().autonomy,'off');
      assert.equal(count(),before);
      r.tick(hour);
      assert.equal(r.calls.length,1);
    } finally {r.run.close();}
  });

  await test('RUN-01 · Serialized steps wait 60 seconds and obey the five-step cap',async()=>{
    const r=rig();
    r.run.command('start');
    assert.equal(r.calls.length,1);
    assert.equal(r.run.status().remaining,4);
    assert.equal(r.run.status().dailyUsed,1);
    assert.ok(r.run.status().nextInMs>0);
    assert.throws(()=>r.run.command('start'));
    assert.throws(()=>r.run.command('step'));
    r.visible(minute-1);
    assert.equal(r.calls.length,1);
    r.visible(1);
    assert.equal(r.calls.length,2);
    r.visible(5*minute);
    assert.equal(r.calls.length,5);
    paused(r,'STEP_LIMIT');
    assert.equal(r.run.status().remaining,0);
    assert.equal(r.run.status().dailyUsed,5);
    assert.ok(r.calls.every((call,i)=>!i || call.wall-r.calls[i-1].wall>=minute));
    assert.equal(r.effects.length,5);
    r.run.close();
  });

  await test('RUN-02 · A deliberate pause needs explicit resume and cannot extend the 15-minute deadline',async()=>{
    const r=rig();
    r.run.command('start');
    r.run.command('pause');
    paused(r,'OWNER_PAUSED');
    r.visible(14*minute);
    assert.equal(r.calls.length,1);
    r.run.command('resume');
    r.visible(minute-1);
    assert.ok(r.run.status().expiresInMs>0 && r.run.status().expiresInMs<=1);
    const count=r.calls.length;
    r.visible(1);
    paused(r,'DEADLINE');
    r.visible(2*minute);
    assert.equal(r.calls.length,count);
    r.run.close();
  });

  await test('RUN-02 · Lost heartbeat, owner absence, sleep and clock anomalies never schedule catch-up',async()=>{
    for(const reason of ['HEARTBEAT_LOST','OWNER_UNAVAILABLE','TIMEZONE_CHANGED','CLOCK_CHANGED','WAKE']) {
      const r=rig();
      r.run.command('start');
      if(reason==='OWNER_UNAVAILABLE')r.time.present=false;
      if(reason==='TIMEZONE_CHANGED')r.time.zone=-60;
      if(reason==='CLOCK_CHANGED')r.time.wall-=hour;
      r.tick(reason==='WAKE'?5*minute:reason==='HEARTBEAT_LOST'?minute:1000);
      if(reason==='WAKE') {
        assert.ok(r.run.status().pauseReason);
        assert.equal(r.run.status().autonomy,'paused');
      } else paused(r,reason);
      r.time.present=true;
      r.run.heartbeat();
      r.tick(minute);
      assert.equal(r.calls.length,1);
      assert.equal(r.run.status().dailyUsed,1);
      r.run.close();
    }
  });

  await test('RUN-02 · Local quiet hours start at 22:00 and end at 08:00 even outside UTC',async()=>{
    const zone=-8*60;
    for (const start of [noon+2*hour,noon+12*hour-1]) {
      const r=rig({start,zone});
      r.run.command('start');
      paused(r,'QUIET_HOURS');
      assert.equal(r.calls.length,0);
      r.run.close();
    }
    const morning=rig({start:noon+12*hour,zone});
    morning.run.command('start');
    assert.equal(morning.calls.length,1);
    morning.run.close();
    const evening=rig({start:noon+2*hour-minute,zone});
    evening.run.command('start');
    evening.visible(minute);
    paused(evening,'QUIET_HOURS');
    assert.equal(evening.calls.length,1);
    evening.run.close();
  });

  await test('RUN-02 · Day budget survives restart and rejects an extra allowance from timezone or wall-clock rollback',async()=>{
    const r=rig();
    for (let i=0;i<2;i++) {
      r.run.command('start');
      r.visible(5*minute);
      r.run.stop();
    }
    assert.equal(r.calls.length,10);
    assert.equal(r.run.status().dailyUsed,10);
    const ledger=r.latest();
    r.run.close();
    for(const [start,zone] of [[noon+hour,0],[noon-24*hour,0],[noon+hour,-12*60]]) {
      const restart=rig({start,zone,ledger:structuredClone(ledger)});
      assert.equal(restart.run.status().autonomy,'off');
      restart.run.command('start');
      assert.equal(restart.calls.length,0);
      if (start===noon+hour && !zone) paused(restart,'DAILY_LIMIT');
      assert.ok(restart.run.status().pauseReason);
      restart.run.close();
    }
    const tomorrow=rig({start:noon+24*hour,ledger});
    tomorrow.run.command('start');
    assert.equal(tomorrow.calls.length,1);
    assert.equal(tomorrow.run.status().dailyUsed,1);
    tomorrow.run.close();
  });

  await test('RUN-01 · Reserve before dispatch, stop during reservation and reject writes that fail',async()=>{
    const stopped=rig({save(meter,run){if(meter.reserved)run.stop();}});
    stopped.run.command('start');
    stopped.visible(2*minute);
    assert.equal(stopped.calls.length,0);
    assert.equal(stopped.effects.length,0);
    stopped.run.close();
    const broken=rig({save(){throw Error('FIXTURE_FAILURE');}});
    try {broken.run.command('start');} catch(e) {assert.equal(e.status,503);}
    assert.equal(broken.calls.length,0);
    paused(broken,'STORAGE_ERROR');
    broken.run.close();
  });

  await test('RUN-01 · Hanging provider, reentrant stop and late completion never create a new effect',async()=>{
    const pending=deferred();
    const r=rig({provider:()=>pending.promise});
    r.run.command('start');
    assert.equal(r.run.status().inFlight,true);
    const signal=r.calls[0].signal;
    assert.equal(signal.aborted,false);
    r.visible(minute);
    assert.equal(r.calls.length,1);
    const epoch=r.run.status().stopEpoch;
    r.run.stop();
    assert.ok(signal.aborted);
    assert.ok(r.run.status().stopEpoch>epoch);
    assert.equal(r.run.status().autonomy,'off');
    assert.equal(r.run.status().inFlight,false);
    pending.accept({reply:'A late response'});
    await flush();
    r.visible(5*minute);
    assert.equal(r.calls.length,1);
    assert.equal(r.effects.length,0);
    r.run.close();
  });

  await test('RUN-01 · A fast restart cannot skip cooldown or accept an effect from its predecessor',async()=>{
    const first=deferred(),second=deferred();
    let n=0;
    const r=rig({provider:()=>n++===0?first.promise:second.promise});
    r.run.command('start');
    r.advance(1);
    r.run.stop();
    const ledger=r.latest();
    r.run.command('start');
    r.visible(minute-2);
    assert.equal(r.calls.length,1);
    r.visible(1);
    assert.equal(r.calls.length,2);
    first.accept('discard');
    await flush();
    assert.equal(r.effects.length,0);
    assert.ok(r.run.status().inFlight);
    second.accept('keep');
    await flush();
    assert.deepEqual(r.effects.map(e=>e.value),['keep']);
    r.run.close();

    const fresh=rig({start:noon+1000,ledger});
    fresh.run.command('start');
    fresh.visible(minute-1001);
    assert.equal(fresh.calls.length,0);
    fresh.visible(1);
    assert.equal(fresh.calls.length,1);
    fresh.run.close();
  });

  await test('RUN-01 · An abort listener cannot start a replacement scheduler while Stop is revoking its job',async()=>{
    const pending=deferred();
    let observed=false;
    const r=rig({provider:({signal})=>{
      signal.addEventListener('abort',()=>{
        observed=true;
        try {r.run.command('start');} catch {}
      });
      return pending.promise;
    }});
    r.run.command('start');
    r.run.stop();
    assert.ok(observed);
    assert.equal(r.run.status().autonomy,'off');
    r.visible(2*minute);
    assert.equal(r.calls.length,1);
    pending.accept({});
    await flush();
    assert.equal(r.effects.length,0);
    r.run.close();
  });

  await test('RUN-02 · Interrupted run restarts off with the reserved slot counted and no pending permission',async()=>{
    const pending=deferred();
    const r=rig({provider:()=>pending.promise});
    r.run.command('start');
    const snapshot=structuredClone(r.latest());
    assert.equal(snapshot.reserved,true);
    const reboot=rig({start:r.time.wall,ledger:snapshot});
    assert.equal(reboot.run.status().dailyUsed,1);
    assert.equal(reboot.run.status().autonomy,'off');
    assert.equal(reboot.run.status().pauseReason,'INTERRUPTED');
    reboot.visible(5*minute);
    assert.equal(reboot.calls.length,0);
    r.run.close();
    pending.accept({});
    await flush();
    assert.equal(r.effects.length,0);
    reboot.run.close();
  });

  await test('RUN-02 · Failed provider attempts count and do not retry, with no accepted partial result',async()=>{
    const r=rig({provider:()=>Promise.reject(Error('FAKE_PROVIDER_FAILURE'))});
    r.run.command('start');
    await flush();
    paused(r,'PROVIDER_ERROR');
    assert.equal(r.run.status().dailyUsed,1);
    r.visible(2*minute);
    assert.equal(r.calls.length,1);
    assert.equal(r.effects.length,0);
    r.run.close();
  });

  await test('RUN-01 · Two simultaneous starts produce one scheduler, old Stop works and backup cannot replenish budget',()=>fixture(async f=>{
    const c=await connected(f);
    const initial=await c.act('backup',await c.status(),{action:'create'});
    const start=()=>send(c.app,'/life/v1/session',{method:'POST',auth:c.auth,body:{action:'start',revision:initial.revision}});
    const results=await Promise.all([start(),start()]);
    assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
    const running=results.find(r=>r.status===200).json;
    assert.equal(running.experiences.length,1);
    assert.equal(running.dailyUsed,1);
    f.advance(minute/2);
    assert.equal((await watch(c)).experiences.length,1);
    f.advance(minute/2);
    const later=await watch(c);
    assert.equal(later.experiences.length,2);
    const stopped=await c.act('session',initial,{action:'stop'});
    assert.ok(stopped.stopEpoch>running.stopEpoch);
    assert.equal(stopped.autonomy,'off');
    const restored=await c.act('backup',stopped,{action:'restore'});
    assert.equal(restored.experiences.length,0);
    assert.equal(restored.dailyUsed,2);
    await c.close();
    const reopened=await connected(f);
    const s=await reopened.status();
    assert.equal(s.autonomy,'off');
    assert.equal(s.dailyUsed,2);
    f.advance(5*minute);
    assert.equal((await watch(reopened)).experiences.length,0);
  }));

  await test('RUN-02 · A hidden tab never extends presence and a late poll cannot resume automatically',()=>fixture(async f=>{
    const c=await connected(f);
    const started=await c.act('session',await c.status(),{action:'start'});
    assert.equal(started.experiences.length,1);
    f.advance(minute/2);
    await c.status();
    f.advance(minute/2);
    const dropped=await watch(c);
    assert.equal(dropped.autonomy,'paused');
    assert.equal(dropped.pauseReason,'HEARTBEAT_LOST');
    assert.equal(dropped.experiences.length,1);
    f.advance(minute);
    const still=await watch(c);
    assert.equal(still.autonomy,'paused');
    assert.equal(still.experiences.length,1);
    const active=await c.act('session',still,{action:'resume'});
    assert.ok(['waiting','running'].includes(active.autonomy));
    const paused=await c.act('session',active,{action:'pause'});
    assert.equal(paused.pauseReason,'OWNER_PAUSED');
    await c.act('session',active,{action:'resume'},409);
  }));

  await test('RUN-02 · Closing, re-pairing, logout and expiry revoke control before another scheduled step',async()=>{
    for (const reason of ['close','re-pair','logout','expiry']) await fixture(async f=>{
      const c=await connected(f);
      await c.act('session',await c.status(),{action:'start'});
      if (reason==='logout') await call(c.app,'logout',c.auth,{});
      if (reason==='expiry') {
        f.advance(30*minute+1);
        await call(c.app,'status',c.auth,undefined,401);
      }
      let app=c.app;
      if (reason==='close') {
        await c.close();
        app=await f.start();
      }
      const auth=await pair(app);
      if (reason!=='close') await call(app,'status',c.auth,undefined,401);
      f.advance(2*minute);
      const s=await watch({app,auth});
      assert.equal(s.autonomy,'off');
      assert.equal(s.experiences.length,1);
      assert.equal(s.dailyUsed,1);
    });
  });
}
