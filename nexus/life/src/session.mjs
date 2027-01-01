// A fixture session is confined to this process. No persisted state can restart
// a session. Only reservations survive, so a crash cannot free a used slot.
const GAP=60_000, DEADLINE=15*60_000, DAY=86_400_000;
const STEPS=5, DAILY=10;
const localDay=(wall,zone)=>Math.floor((wall-zone*60_000)/DAY);
const localHour=(wall,zone)=>new Date(wall-zone*60_000).getUTCHours();
const validZone=zone=>Number.isInteger(zone) && Math.abs(zone)<=14*60;
const positive=n=>Number.isFinite(n) && n>=0;
function check(ok,code,status=409) {
  if (!ok) throw Object.assign(Error(code),{status});
}

export function validMeter(meter) {
  return meter===null || (
    typeof meter==='object' && !Array.isArray(meter) && Object.keys(meter).length===5 &&
    Number.isInteger(meter.used) && meter.used>=1 && meter.used<=DAILY &&
    Number.isSafeInteger(meter.lastWall) && positive(meter.lastWall) &&
    validZone(meter.zone) && meter.day===localDay(meter.lastWall,meter.zone) &&
    typeof meter.reserved==='boolean'
  );
}

export function createSession({
  now=()=>performance.now(),wallNow=Date.now,offset=at=>new Date(at).getTimezoneOffset(),
  authorized=()=>true,ledger=null,save,apply,provider=()=>undefined,timers=true,
}={}) {
  check(validMeter(ledger),'INVALID_METER',503);
  check(typeof save==='function' && typeof apply==='function','INVALID_SESSION_CONFIG',503);
  let meter=ledger && {...ledger};
  let run=null,job=null,timer=null,closed=false,writing=false,epoch=0;
  let reason=meter?.reserved?'INTERRUPTED':null;
  let lastStart=-Infinity,aborting=false;
  const active=()=>run!==null && reason===null;
  const current=token=>job===token && epoch===token.epoch && !closed && !token.abort.signal.aborted;
  function sample() {
    const wall=wallNow();
    return {wall,mono:now(),zone:offset(wall)};
  }
  function validClock(t) {
    return positive(t.mono) && Number.isSafeInteger(t.wall) && positive(t.wall) &&
      t.wall<=8_640_000_000_000_000 && validZone(t.zone);
  }
  function used(t) {
    if (!meter) return 0;
    // Moving east across midnight cannot buy a second daily allowance.
    // Both the historical and current local days must advance.
    const date=Math.min(localDay(t.wall,meter.zone),localDay(t.wall,t.zone));
    return date>meter.day ? 0 : meter.used;
  }
  function cooldown(t) {
    return Math.max(0,GAP-(t.mono-lastStart),meter ? GAP-(t.wall-meter.lastWall) : 0);
  }
  function restriction(t) {
    if (!authorized()) return 'OWNER_UNAVAILABLE';
    if (!validClock(t) || (meter && t.wall<meter.lastWall)) return 'CLOCK_CHANGED';
    if (t.zone!==run.anchor.zone) return 'TIMEZONE_CHANGED';
    if (t.mono<run.last.mono || t.wall<run.last.wall ||
        Math.abs((t.wall-run.anchor.wall)-(t.mono-run.anchor.mono))>5000) return 'CLOCK_CHANGED';
    if (t.mono>=run.deadline) return 'DEADLINE';
    const hour=localHour(t.wall,t.zone);
    if (hour>=22 || hour<8) return 'QUIET_HOURS';
    if (t.mono-run.heartbeat>=GAP) return 'HEARTBEAT_LOST';
    run.last=t;
    return null;
  }
  function limit(t) {
    return run.steps>=STEPS ? 'STEP_LIMIT' : used(t)>=DAILY ? 'DAILY_LIMIT' : null;
  }
  function invalidate(why,finish) {
    epoch++;
    const pending=job;
    job=null;
    if (timer) clearInterval(timer);
    timer=null;
    if (finish) run=null;
    reason=why;
    if (meter?.reserved) meter={...meter,reserved:false};
    // Abort listeners execute synchronously and must not re-enter start.
    if (pending) {
      aborting=true;
      try { pending.abort.abort(); } finally { aborting=false; }
    }
  }
  function persist() {
    if (writing) return;
    writing=true;
    try {
      save(meter && {...meter});
    } catch {
      invalidate('STORAGE_ERROR',false);
      throw Object.assign(Error('STORAGE_ERROR'),{status:503});
    } finally {
      writing=false;
    }
  }
  function pause(why) {
    invalidate(why,false);
    persist();
  }
  function stop(why='owner') {
    if (closed) return;
    // Leaving the embedded page must also stale an earlier start request
    // that might still be arriving when there is no active job yet.
    const record=!!run || !!job || why==='owner' || why==='left-page';
    invalidate(null,true);
    if (record) {
      // A failed disk cannot restore the cleared timer or dispatch authority.
      try { persist(); } catch {}
    }
  }
  function close() {
    if (closed) return;
    stop('closed');
    closed=true;
  }
  function guard(t) {
    if (!active()) return false;
    const why=restriction(t);
    if (why) {pause(why);return false;}
    return true;
  }
  function permitted(token) {
    if (!current(token)) return false;
    if (token.manual) {
      if (authorized()) return true;
      invalidate('OWNER_UNAVAILABLE',true);
      return false;
    }
    return guard(sample()) && current(token);
  }
  function failure(token,code) {
    if (!current(token)) return;
    if (token.manual) invalidate(code,true);
    else pause(code);
  }
  function complete(token,value) {
    if (!permitted(token)) return;
    try {
      // apply and save are synchronous commit callbacks owned by the controller.
      // The provider gets no writer, session object or timer access.
      apply({at:token.at,value});
    } catch {
      invalidate('STORAGE_ERROR',false);
      throw Object.assign(Error('STORAGE_ERROR'),{status:503});
    }
    if (!current(token)) return;
    job=null;
    if (token.manual) return;
    meter={...meter,reserved:false};
    const t=sample();
    const why=restriction(t) || limit(t);
    if (why) pause(why);
    else persist();
  }
  function dispatch(t,manual) {
    const token={epoch,manual,at:t.wall,abort:new AbortController()};
    job=token;
    if (!manual) {
      const already=used(t);
      // Keep the original date boundary until both timezones have rolled.
      const zone=already?meter.zone:t.zone;
      meter={used:already+1,day:localDay(t.wall,zone),zone,lastWall:t.wall,reserved:true};
      run.steps++;
      lastStart=t.mono;
      persist();
    }
    if (!permitted(token)) return;
    let result;
    try {
      result=provider({at:token.at,signal:token.abort.signal});
    } catch {
      failure(token,'PROVIDER_ERROR');
      return;
    }
    if (result && typeof result.then==='function') {
      // Never await a provider under a global lock. Stop invalidates the token
      // immediately even if a provider ignores its AbortSignal forever.
      Promise.resolve(result).then(value=>complete(token,value),()=>failure(token,'PROVIDER_ERROR'))
        .catch(()=>{if(current(token)) invalidate('STORAGE_ERROR',false);});
    } else complete(token,result);
  }
  function tick() {
    if (!active()) return;
    const t=sample();
    if (!guard(t) || job) return;
    const why=limit(t);
    if (why) pause(why);
    else if (cooldown(t)<=0) dispatch(t,false);
  }
  function heartbeat() {
    // An expired tab cannot revive a session simply by becoming visible.
    tick();
    if (active()) run.heartbeat=now();
  }
  function begin(resume) {
    const t=sample();
    epoch++;
    reason=null;
    if (!resume) run={steps:0,deadline:t.mono+DEADLINE};
    run.anchor=run.last=t;
    run.heartbeat=t.mono;
    if (meter?.reserved) meter={...meter,reserved:false};
    const before=run.steps;
    tick();
    if (!active()) return;
    if (run.steps===before) persist(); // accepted command during cooldown
    if (!active() || !timers) return;
    const expected=epoch;
    timer=setInterval(()=>{
      if (epoch!==expected || !active()) return;
      try { tick(); } catch { if (active()) invalidate('STORAGE_ERROR',false); }
    },1000);
    timer.unref();
  }
  function command(action) {
    check(!closed,'CLOSED',503);
    if (action==='stop') return stop();
    check(!writing && !aborting,'SESSION_BUSY');
    if (action==='pause') {
      check(active(),'NOT_RUNNING');
      return pause('OWNER_PAUSED');
    }
    if (action==='resume') {
      check(run && reason && !job,'NOT_PAUSED');
      return begin(true);
    }
    check(action==='step' || action==='start','UNKNOWN_ACTION',400);
    check(!run && !job,'SESSION_BUSY');
    if (action==='start') return begin(false);
    check(authorized(),'OWNER_UNAVAILABLE',403);
    const t=sample();
    check(validClock(t),'CLOCK_CHANGED');
    reason=null;
    epoch++;
    // An explicit manual offline step uses neither an autonomous timer nor an
    // autonomous daily slot. Quiet hours still govern all automatic starts.
    dispatch(t,true);
  }
  function status() {
    const t=sample();
    if (active()) guard(t);
    return {
      autonomy:!run?'off':reason?'paused':job?'running':'waiting',
      pauseReason:reason,remaining:run?STEPS-run.steps:0,
      dailyUsed:used(t),dailyLimit:DAILY,
      nextInMs:active() && !job?Math.ceil(cooldown(t)):0,
      expiresInMs:run?Math.max(0,Math.ceil(run.deadline-t.mono)):0,
      inFlight:!!job,stopEpoch:epoch,
    };
  }
  return {command,heartbeat,tick,status,stop,close};
}
