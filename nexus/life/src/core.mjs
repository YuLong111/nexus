import {randomUUID} from 'node:crypto';

import {createConsent,filterQueue,preserveLedger,validQueue} from './consent.mjs';
import {createSession,validMeter} from './session.mjs';
import {reply} from './dialogue.mjs';
import {affinity,choose,fixtures} from './chooser.mjs';

const DAY=86400000;
const kinds=['identity','episodic','semantic','preference','relationship','intention'];
const audiences=['private_local','owner_only','model_allowed'];
const stamp=ms=>new Date(ms).toISOString();
function check(ok,code='INVALID_FIELDS',status=400) {
  if (!ok) throw Object.assign(Error(code),{status});
}
function fields(data,keys) {
  check(data && typeof data==='object' && !Array.isArray(data) &&
    Object.keys(data).every(k=>keys.split(' ').includes(k)));
}
function clean(value,max=8000,optional=false) {
  check(typeof value==='string' && value.length<=max && value.isWellFormed() &&
    !/[\0-\x08\x0b\x0c\x0e-\x1f]/.test(value) && (optional || value.trim()));
  check(!/\b(?:bearer\s+\S+|sk-[a-z0-9_-]{8,}|gh[pousr]_\w+|eyJ[\w-]{5,}\.[\w-]+\.|(?:password|api[_ -]?key|secret|token|cookie|authorization)\s*[:=])/i.test(value),'REMOVE_CREDENTIALS');
  return value.trim();
}
const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim();
function makeNote(db,at,claim,kind,extra={}) {
  const id=randomUUID();
  return {id,personaId:db.profile.personaId,claim:clean(claim),kind,createdAt:stamp(at),
    status:'active',origin:'owner',confidence:1,sensitivity:'private',audience:'private_local',
    evidenceIds:[randomUUID()],lastUsedAt:null,pinned:false,expiresAt:null,supersedes:null,
    simulated:db.dataset==='demo',...extra};
}
function fresh(dataset,at) {
  const profile={personaId:randomUUID(),revision:1,createdAt:stamp(at),birthday:stamp(at).slice(0,10),
    displayName:dataset==='demo'?'Lumi':'Life',languages:'简体中文',voice:'Curious and thoughtful',
    publicBio:dataset==='demo'?'A collector of small discoveries, from cloud shapes to star maps.':'',
    disclosure:'Simulated local persona',ownerLockedFields:['personaId','disclosure','createdAt']};
  const db={version:1,dataset,profile,revision:0,history:[],memories:[],library:dataset==='demo'?fixtures():[],
    reviews:[],attempts:[],reviewUsage:{drafts:0,simulations:0},meter:null,nextSeed:42,signals:[],dialogue:[],learning:true,experiences:[]};
  if (dataset==='demo') {
    const demo={origin:'fictional fixture',simulated:true};
    db.memories=[
      makeNote(db,at,'Our first field notebook had a green cover.','semantic',demo),
      makeNote(db,at,'I prefer sketches to long lists when observing the sky.','preference',demo),
      makeNote(db,at,'The first lights over the ridge might be fireflies.','episodic',
        {...demo,confidence:0.35,status:'tentative',expiresAt:stamp(at+7*DAY)})];
  }
  return db;
}
function validate(db,dataset) {
  check(db?.version===1 && db.dataset===dataset && Number.isSafeInteger(db.revision) && db.revision>=0);
  check(Array.isArray(db.history) && Array.isArray(db.memories) && db.profile?.personaId);
  for (const key of ['displayName','voice','languages','birthday','publicBio','createdAt','disclosure'])
    check(typeof db.profile[key]==='string');
  check(validQueue(db));
  check(db.meter===null || validMeter(db.meter));
  check(Array.isArray(db.dialogue) && Array.isArray(db.library) && Array.isArray(db.signals) && Array.isArray(db.experiences) &&
    Number.isSafeInteger(db.nextSeed) && typeof db.learning==='boolean');
  for(const s of db.library) {
    check(typeof s.id==='string' && typeof s.blocked==='boolean' && typeof s.permitted==='boolean');
    clean(s.title,120);clean(s.creator,80);clean(s.topic,64);
  }
  const ids=new Set();
  for (const m of db.memories) {
    check(m.id && !ids.has(m.id) && m.personaId===db.profile.personaId && audiences.includes(m.audience) &&
      kinds.includes(m.kind) && ['active','tentative'].includes(m.status) &&
      Array.isArray(m.evidenceIds) && m.evidenceIds.length && m.evidenceIds.every(x=>typeof x==='string') &&
      (!m.expiresAt || Number.isFinite(Date.parse(m.expiresAt))) && Number.isFinite(Date.parse(m.createdAt)));
    clean(m.claim);
    ids.add(m.id);
  }
  return db;
}
function suppress(db,removed,at) {
  db.library=db.library.filter(s=>!removed.has(s.id) && (!s.expiresAt || Date.parse(s.expiresAt)>at));
  for(const item of db.library)if(removed.has('retired:'+item.id))item.permitted=false;
  const ids=new Set(db.library.map(s=>s.id));
  db.experiences=db.experiences.filter(e=>!removed.has(e.id) && (!e.sourceId || ids.has(e.sourceId)) &&
    at-e.at<90*DAY).slice(0,800);
  db.signals=db.signals.filter(e=>ids.has(e.sourceId) && !removed.has(e.id) && !removed.has(e.eventId) && at-e.at<90*DAY);
  db.memories=db.memories.filter(m=>!removed.has(m.id) && !m.evidenceIds.some(id=>removed.has(id)) &&
    (!m.expiresAt || Date.parse(m.expiresAt)>at));
  filterQueue(db,at);
  const notes=new Set(db.memories.map(m=>m.id)),events=new Set(db.experiences.map(e=>e.id));
  db.dialogue=db.dialogue.filter(turn=>!removed.has(turn.id) && turn.memoryIds.every(id=>notes.has(id)) &&
    (!turn.eventId || events.has(turn.eventId)) && at-turn.at<90*DAY).slice(0,150);
  return db;
}
function recall(db,at,query='',model=false) {
  const words=normalize(query).match(/[\p{L}\p{N}]+/gu)||[];
  const terms=[...new Set(words.flatMap(word=>{
    if(!/\p{Script=Han}/u.test(word))return [word];
    const chars=[...word];return chars.slice(1).map((c,i)=>chars[i]+c);
  }))].filter(w=>w.length>1).slice(0,96);
  const ranked=db.memories.filter(m=>m.personaId===db.profile.personaId && m.status==='active' &&
    (!model || m.audience==='model_allowed') && (!m.expiresAt || Date.parse(m.expiresAt)>at))
    .map(m=>{
      const content=normalize(m.claim);
      const hits=terms.filter(w=>w.length>1 && content.includes(w)).length;
      const score=hits*4+Number(m.pinned)*2+m.confidence+1/(1+Math.max(0,at-Date.parse(m.createdAt))/DAY);
      return {m,score,hits};
    }).sort((a,b)=>b.score-a.score || a.m.id.localeCompare(b.m.id));
  let budget=3000;
  const result=[],seen=new Set();
  for (const {m} of ranked) {
    const key=normalize(m.claim);
    if (seen.has(key)) continue;
    seen.add(key);
    const claim=m.claim.slice(0,Math.min(1000,budget)).toWellFormed();
    result.push({...m,claim});
    budget-=claim.length;
    if (budget<=0 || result.length===5) break;
  }
  return result;
}
function profileEdit(db,data,at) {
  const limits={displayName:48,publicBio:500,voice:240,languages:100,birthday:10};
  fields(data,'revision '+Object.keys(limits).join(' '));
  const profile={...db.profile};
  const changed=[];
  for (const [key,max] of Object.entries(limits)) if (Object.hasOwn(data,key)) {
    const value=clean(data[key],max,key==='publicBio');
    if (key==='birthday') check(/^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) &&
      stamp(Date.parse(value)).slice(0,10)===value,'INVALID_DATE');
    if (value!==profile[key]) {profile[key]=value;changed.push(key);}
  }
  if (changed.length) {
    profile.revision++;
    db.history.unshift({time:stamp(at),fields:changed,revision:profile.revision});
    db.history.length=Math.min(db.history.length,40);
    db.profile=profile;
  }
}
function editMemory(db,data,at) {
  const {action,id,kind,claim,audience='private_local',expiresAt}=data;
  if (action==='add') {
    fields(data,'revision action claim kind expiresAt audience');
    check(kinds.includes(kind) && audiences.includes(audience));
    if (expiresAt!=null) check(typeof expiresAt==='string' && Number.isFinite(Date.parse(expiresAt)) && Date.parse(expiresAt)>at,'INVALID_EXPIRY');
    const note=makeNote(db,at,claim,kind,{audience,expiresAt:expiresAt?stamp(Date.parse(expiresAt)):null});
    check(!db.memories.some(m=>normalize(m.claim)===normalize(note.claim)),'DUPLICATE_NOTE',409);
    check(db.memories.length<1000,'MEMORY_FULL',409);
    db.memories.unshift(note);
    return [];
  }
  fields(data,'revision action id'+(action==='correct'?' claim':''));
  const note=db.memories.find(m=>m.id===id);
  check(note,'NOTE_UNAVAILABLE',404);
  const source=db.library.find(s=>note.evidenceIds.includes(s.id));
  const retire=source?[id,...note.evidenceIds.filter(k=>k!==source.id),
    ...db.library.filter(s=>normalize(s.creator)===normalize(source.creator) && normalize(s.title)===normalize(source.title))
      .map(s=>'retired:'+s.id)]:[id,...note.evidenceIds];
  switch (action) {
    case 'forget': return retire;
    case 'correct': {
      const replacement=makeNote(db,at,claim,note.kind,{supersedes:id,origin:'owner correction',
        audience:note.audience,pinned:note.pinned,simulated:note.simulated,expiresAt:note.expiresAt});
      check(!db.memories.some(m=>m.id!==id && normalize(m.claim)===normalize(replacement.claim)),'DUPLICATE_NOTE',409);
      if(source)replacement.evidenceIds.push(source.id);
      db.memories.unshift(replacement);
      return retire;
    }
    case 'confirm': check(note.status==='tentative','ALREADY_CONFIRMED',409);note.status='active';note.confidence=1;note.origin='owner confirmed · '+note.origin;note.expiresAt=null;break;
    case 'pin': note.pinned=!note.pinned;if(note.pinned)note.expiresAt=null;break;
    default: check(false);
  }
  return [];
}

function daily(events) {
  const groups=new Map();
  for(const e of events) {
    const d=new Date(e.at),day=[d.getFullYear(),d.getMonth()+1,d.getDate()].map(n=>String(n).padStart(2,'0')).join('-');
    if(!groups.has(day)) groups.set(day,{day,entries:[]});
    groups.get(day).entries.push(e);
  }
  return Array.from(groups.values());
}
function converse(db,data,at) {
  if(data.action==='clear') {
    fields(data,'revision action');
    return db.dialogue.map(t=>t.id);
  }
  fields(data,'revision action message');check(data.action==='say');
  const message=clean(data.message,2000);
  const memories=recall(db,at,message);
  const answer=reply({message,memories,experiences:db.experiences,library:db.library,at,languages:db.profile.languages});
  check(!answer.eventId || db.experiences.some(e=>e.id===answer.eventId),'UNKNOWN_EVENT',409);
  db.dialogue.unshift({id:randomUUID(),message,...answer,at,simulated:true});
  return [];
}
function editLibrary(db,data,at) {
  const {action,id,items,topic}=data;
  if(action==='add') {
    fields(data,'revision action items');
    check(Array.isArray(items) && items.length>0 && items.length<=20 && db.library.length+items.length<=250);
    for(const item of items) {
      fields(item,'title creator summary topic suggested');
      check(!Object.hasOwn(item,'suggested') || typeof item.suggested==='boolean');
      const title=clean(item.title,120),creator=clean(item.creator,80),summary=clean(item.summary,1800);
      const label=clean(item.topic,64);
      const topic=db.library.find(s=>normalize(s.topic)===normalize(label))?.topic??label;
      check(!db.library.some(s=>normalize(s.title)===normalize(title) && normalize(s.creator)===normalize(creator)),
        'DUPLICATE_SOURCE',409);
      db.library.unshift({id:randomUUID(),title,creator,summary,topic,evidence:'owner_summary',
        suggested:item.suggested===true,blocked:db.library.some(s=>normalize(s.topic)===normalize(topic) && s.blocked),
        permitted:true,expiresAt:null,simulated:db.dataset==='demo'});
    }
    return [];
  }
  if(action==='learning') {
    fields(data,'revision action enabled');check(typeof data.enabled==='boolean');db.learning=data.enabled;return [];
  }
  if(['reset','clearTopic','blockTopic'].includes(action)) {
    fields(data,'revision action topic');
    const key=normalize(clean(topic,64));
    const sources=db.library.filter(s=>normalize(s.topic)===key);
    check(sources.length);
    if(action==='reset') return db.signals.filter(s=>normalize(s.topic)===key).map(s=>s.id);
    if(action==='clearTopic') return sources.map(s=>s.id);
    const block=!sources.every(s=>s.blocked);
    for(const source of sources)source.blocked=block;
    return [];
  }
  fields(data,'revision action id');
  const item=db.library.find(s=>s.id===id);
  check(item,'SOURCE_UNAVAILABLE',404);
  if(action==='forget') return db.library.filter(s=>s.id===id ||
    (normalize(s.title)===normalize(item.title) && normalize(s.creator)===normalize(item.creator))).map(s=>s.id);
  else if(action==='block') {
    const block=!item.blocked;
    for(const s of db.library)if(normalize(s.topic)===normalize(item.topic)) s.blocked=block;
  }
  else if(action==='suggest')item.suggested=!item.suggested;
  else if(action==='skip')db.experiences.unshift({id:randomUUID(),decision:'skip',sourceId:id,topic:item.topic,
    reason:'Skipped by owner for one hour.',observation:'No analysis.',at,simulated:true,features:null,signal:'neutral'});
  else check(false);
  return [];
}
function applyStep(db,at) {
  const seed=db.nextSeed;
  const result=choose({library:db.library,signals:db.signals,experiences:db.experiences,seed,at,languages:db.profile.languages});
  db.nextSeed=(seed+1)>>>0;
  const {memory,...event}=result;
  const id=randomUUID(),{sourceId,signal,topic}=event;
  if (event.decision==='select' && db.learning && topic && signal!=='neutral') {
    event.before=affinity(db.signals,topic,at);
    db.signals.unshift({id:randomUUID(),sourceId,topic,signal,at,eventId:id});
    event.after=affinity(db.signals,topic,at);
    if (memory && db.memories.length<1000 && !db.memories.some(m=>normalize(m.claim)===normalize(memory))) {
      const m=makeNote(db,at,memory,'episodic',{origin:'scripted reflection',evidenceIds:[id,sourceId],
        confidence:0.8,expiresAt:stamp(at+90*DAY),simulated:true});
      db.memories.unshift(m);
      event.noteId=m.id;
    }
  }
  db.experiences.unshift({...event,id,at,simulated:true});
}

export function createCore({storage,dataset='demo',now=()=>performance.now(),wallNow=Date.now,authorized=()=>true}) {
  let db,recovery=false,backupAt=null;
  const removed=new Set();
  function load(value) {
    return suppress(validate(structuredClone(value),dataset),removed,wallNow());
  }
  try {
    for (const id of storage.forgotten?.() || []) removed.add(id);
    const saved=storage.load();
    if (saved===null) {
      db=fresh(dataset,wallNow());
      storage.save(db);
    } else db=load(saved);
    try {
      const backup=storage.readBackup?.();
      if (backup) backupAt=load(backup).revision;
    } catch { recovery=true; }
  } catch {
    recovery=true;
    db=null;
    // Never expose an older backup if its deletion ledger is unavailable.
    try {
      for (const id of storage.forgotten?.() || []) removed.add(id);
      const safe=storage.readBackup();
      if (safe) {db=load(safe);backupAt=db.revision;}
    } catch { db=null; }
  }
  const session=createSession({now,wallNow,authorized:()=>!recovery && authorized(),
    ledger:recovery?null:db.meter,save:meter=>store({...db,meter:structuredClone(meter)}),
    apply:({at})=>{
      const next=suppress(structuredClone(db),removed,at);
      applyStep(next,at);
      store(next);
    }});
  const consent=createConsent({now,wallNow,authorized:()=>!recovery && authorized(),control:session.status,store,clean});
  function heartbeat() {if(!recovery) session.heartbeat();}
  function status() {
    if (!db) return {recovery:true,profile:null,memories:[],recall:[],modelPreview:[]};
    const control=session.status();
    const at=wallNow();
    const visible=suppress(structuredClone(db),removed,at);
    const topics=[...new Set(visible.library.map(s=>s.topic))].map(topic=>({topic,score:affinity(visible.signals,topic,at)}));
    const draftSources=dataset==='demo'?fixtures().filter(f=>f.evidence==='owner_summary' && !f.blocked && f.id!=='untrusted-01' &&
      visible.experiences.some(e=>e.sourceId===f.id && e.decision==='select') &&
      visible.library.some(s=>s.id===f.id && !s.blocked && s.permitted)).map(f=>f.id):[];
    return {...visible,...control,topics,draftSources,diary:daily(visible.experiences),recovery,backupAt,recall:recall(visible,at),modelPreview:recall(visible,at,'',true)};
  }
  function store(next,erase=[]) {
    check(!recovery,'READ_ONLY',503);
    consent.revoke();
    try {
      if (erase.length) {
        storage.forget(erase);
        for (const id of erase) removed.add(id);
      }
      next.revision=db.revision+1;
      storage.save(suppress(next,removed,wallNow()));
      db=next;
    } catch {
      recovery=true;
      throw Object.assign(Error('STORAGE_ERROR'),{status:503});
    }
  }
  function command(path,data) {
    check(!recovery,'READ_ONLY',503);
    check(data.revision===db.revision,'STALE_REVISION',409);
    const at=wallNow();
    if(path==='session') {
      consent.revoke();
      fields(data,'revision action');
      check(['step','start','resume','pause'].includes(data.action));
      session.command(data.action);
      return status();
    }
    let next=suppress(structuredClone(db),removed,at),erase=[];
    if (path==='review') {
      const extra=consent.act(next,data,at);
      return {...status(),...extra};
    }
    if (path==='profile') profileEdit(next,data,at);
    else if (path==='memory') erase=editMemory(next,data,at);
    else if (path==='dialogue') erase=converse(next,data,at);
    else if (path==='library') erase=editLibrary(next,data,at);
    else if (path==='backup') {
      fields(data,'revision action');
      check(['create','restore'].includes(data.action));
      if (data.action==='restore') {
        check(backupAt!=null,'NO_BACKUP',409);
        check(session.status().autonomy==='off','STOP_SESSION_FIRST',409);
        consent.revoke();
      }
      try {
        if (data.action==='create') {
          storage.backup();backupAt=load(storage.readBackup()).revision;
          return status();
        }
        session.stop('restore');
        next=load(storage.readBackup());
        next.meter=db.meter;
        preserveLedger(next,db);
        check(next.profile.personaId===db.profile.personaId);
      } catch {
        recovery=true;
        check(false,'RECOVERY_REQUIRED',503);
      }
    } else check(false,'UNKNOWN_ACTION');
    store(next,erase);
    return status();
  }
  function stop(reason) {consent.revoke();session.stop(reason);}
  function close() {consent.revoke();session.close();}
  return {status,command,stop,close,heartbeat};
}
