import { randomUUID, createHash } from 'node:crypto';
import { updateStudio } from './studio.mjs';
import { redact } from './redact.mjs';

// One independent set of profiles per permanent Studio agent. No provider,
// credentials, tools or model-derived permissions participate in this schema.
const types = ['preference','experience','fact','relationship','intention','identity','rule'];
const statuses = ['active','review','disabled','archived'];
const origins = ['owner','dialogue','import','correction','clone'];
const days = 86_400_000;
const maxEntries = 400;
const privileged = kind => kind === 'rule' || kind === 'identity';
const normalized = value => value.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu,' ').replace(/[。.!！]+$/u,'');
const digest = s => createHash('sha256').update(s).digest('hex');
const signature = s => digest(normalized(s));
const alive = e => !e.expires || Date.parse(e.expires)>Date.now();
const stamp = () => new Date().toISOString();
function check(ok,message='Invalid memory data.') {
  if (!ok) throw Error(message);
}
function fields(obj,allow) {
  check(obj && typeof obj==='object' && !Array.isArray(obj) &&
    Object.keys(obj).every(k=>allow.split(' ').includes(k)));
}
function array(rows,max) {
  check(Array.isArray(rows) && rows.length<=max,'Memory collection exceeds its supported size.');
  return rows;
}
function unique(rows,key='id') {
  check(new Set(rows.map(r=>r[key])).size===rows.length,'Duplicate memory identifiers.');
  return rows;
}
function string(value,max=640,empty=false) {
  check(typeof value==='string' && value.isWellFormed() && value.length<=max && (empty || normalized(value)),
    'Enter text within the displayed length limit.');
  const clean=value.trim();
  check(!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]|\[REDACTED\]/i.test(clean) &&
    redact(clean)===clean,'Remove private identifiers or credentials from this text.');
  return clean;
}
function id(v) {
  check(typeof v==='string' && /^[\w.-]{1,160}$/.test(v));
  return v;
}
function number(v) {
  check(Number.isSafeInteger(v) && v>=0);
  return v;
}
function flag(v) {
  check(typeof v==='boolean');
  return v;
}
function option(v,choices) {
  check(choices.includes(v));
  return v;
}
function date(v) {
  check(typeof v==='string' && v.length<=32 && Number.isFinite(Date.parse(v)));
  return new Date(v).toISOString();
}
function version(e) {
  return {kind:option(e.kind,types), text:string(e.text), topic:string(e.topic,60,true),
    status:option(e.status,statuses), source:option(e.source,origins), updated:date(e.updated)};
}
function entry(e) {
  fields(e,'id kind text topic status source updated created chatId turnId expires locked pinned history occurrences');
  const row={...version(e),id:id(e.id),created:date(e.created),chatId:e.chatId===null?null:id(e.chatId),
    turnId:e.turnId===null?null:id(e.turnId),expires:e.expires===null?null:date(e.expires),locked:flag(e.locked),
    pinned:flag(e.pinned),history:array(e.history,5).map(version),occurrences:number(e.occurrences)};
  check(!row.locked || (!row.expires && row.status==='active'),'Only permanent active entries can be locked.');
  return row;
}
function entries(rows,retainExpired) {
  const checked=unique(array(rows,maxEntries).map(entry));
  const items=retainExpired?checked:checked.filter(alive);
  ruleLimit({items});
  return items;
}
function snapshot(s,retainExpired) {
  fields(s,'id created label items');
  return {id:id(s.id),created:date(s.created),label:string(s.label,50),items:entries(s.items,retainExpired)};
}
function profile(p,retainExpired) {
  fields(p,'id contextId name learn paused group items snapshots forgotten');
  const forgotten=array(p.forgotten,50000).map(x=>{
    check(typeof x==='string' && /^[a-f0-9]{64}$/.test(x));
    return x;
  });
  return {id:id(p.id),contextId:id(p.contextId??p.id),name:string(p.name,48),learn:flag(p.learn),
    paused:flag(p.paused),group:flag(p.group),forgotten,items:entries(p.items,retainExpired),
    snapshots:unique(array(p.snapshots,6).map(s=>snapshot(s,retainExpired)))};
}
function vault(v,retainExpired=false) {
  fields(v,'agentId selected profiles');
  const profiles=unique(array(v.profiles,12).map(p=>profile(p,retainExpired)));
  unique(profiles,'contextId');
  check(profiles.some(p=>p.id===v.selected) && profiles.some(p=>p.id==='main'));
  return {agentId:id(v.agentId),selected:id(v.selected),profiles};
}
export function memoryState(raw,{retainExpired=false}={}) {
  if (raw===undefined) return {schema:1,revision:0,vaults:[]};
  fields(raw,'schema revision vaults');
  check(raw.schema===1,'Unsupported memory format.');
  return {schema:1,revision:number(raw.revision),vaults:unique(array(raw.vaults,100).map(v=>vault(v,retainExpired)),'agentId')};
}
function newProfile(name,id=randomUUID()) {
  return {id,contextId:id,name,learn:false,paused:false,group:false,items:[],snapshots:[],forgotten:[]};
}
function getVault(memory,agentId) {
  return memory?.vaults.find(v=>v.agentId===agentId) ??
    {agentId,selected:'main',profiles:[newProfile('Default','main')]};
}
function selected(v) {return v.profiles.find(p=>p.id===v.selected);}
function summarize(p) {
  return {profileId:p.id,name:p.name,learn:p.learn,paused:p.paused,group:p.group,
    count:p.items.filter(e=>alive(e) && e.status==='active').length,
    pending:p.items.filter(e=>alive(e) && e.status==='review').length};
}
export function memoryView(memory) {
  const active=memory.vaults.map(v=>({agentId:v.agentId,...summarize(selected(v))}));
  return {revision:memory.revision,active,pending:active.reduce((n,a)=>n+a.pending,0)};
}
export function expireMemory(current) {
  const due=rows=>rows.some(e=>!alive(e));
  if (!current.vaults.some(v=>v.profiles.some(p=>due(p.items) || p.snapshots.some(s=>due(s.items))))) {
    return current;
  }
  return memoryState({...current,revision:current.revision+1});
}
export function removeAgentMemory(current,agentId) {
  const vaults=current.vaults.filter(v=>v.agentId!==agentId);
  return vaults.length===current.vaults.length ? current : {...current,vaults,revision:current.revision+1};
}
function commit(current,v) {
  const next=removeAgentMemory(current,v.agentId);
  return {schema:1,revision:current.revision+1,vaults:[...next.vaults,vault(v)]};
}
function backup(p,label) {
  const items=p.items.filter(alive).map(e=>({...e,history:[]}));
  p.snapshots=[{id:randomUUID(),label,created:stamp(),items},...p.snapshots].slice(0,6);
}
function daily(p) {
  if (p.items.length && !p.snapshots.some(s=>s.created.slice(0,10)===stamp().slice(0,10))) backup(p,'Daily snapshot');
}
function revise(row,updates) {
  row.history=[version(row),...row.history].slice(0,5);
  Object.assign(row,updates,{updated:stamp()});
}
function tag(text) {
  if (/^(?:please )?(?:(?:always|usually|never|default to|prefer|i prefer|from now on)[, ]+)?(?:reply|respond|speak|write|answer|use|communicate)\b.*\b(?:english|chinese|mandarin|french|spanish|german|japanese|korean)\b|(?:用|使用)(?:中|英|日|法)文(?:答|回)/iu.test(text)) return 'Reply language';
  if (/^(?:please )?(?:call|address) me\b|^叫我/iu.test(text)) return 'Form of address';
  if (/\b(?:prefer|preferring|like|love|enjoy|dislike|hate)\b.*\b(?:weather|rain|rainy|raining|sunny|sunshine)\b/i.test(text)) return 'Weather';
  return '';
}
function create(kind,text,topic,source,status,extra={}) {
  return entry({id:randomUUID(),kind,text,topic:topic||tag(text),source,status,created:stamp(),updated:stamp(),
    chatId:null,turnId:null,locked:false,pinned:false,history:[],occurrences:1,expires:null,...extra});
}
function conflict(p,e,skip=e) {
  return e.topic && p.items.find(r=>r!==skip && r.status==='active' && alive(r) &&
    r.kind===e.kind && normalized(r.topic)===normalized(e.topic) && normalized(r.text)!==normalized(e.text));
}
function duplicate(p,e,skip=e) {
  return p.items.find(r=>r!==skip && alive(r) && r.kind===e.kind && normalized(r.text)===normalized(e.text));
}
function retention(n) {
  return option(n,[0,1,7,30,90]) ? new Date(Date.now()+n*days).toISOString() : null;
}
function ruleLimit(p) {
  const rules=p.items.filter(e=>alive(e) && privileged(e.kind) && e.status==='active');
  check(rules.length<=12 && rules.reduce((a,r)=>a+r.text.length,0)<=3200,
    'Keep at most 12 active identity and rule entries totaling 3,200 characters.');
}

// Package only this agent's active profile. Never export credentials, message
// history, account bindings, old text, automatic grants or cross-profile IDs.
function portable(e) {
  return {kind:option(e.kind,types),text:string(e.text),topic:string(e.topic,60,true),
    pinned:flag(e.pinned),expires:e.expires===null?null:date(e.expires)};
}
function packageFor(p) {
  const payload={format:'nexus-memory',version:1,name:p.name,
    items:p.items.filter(e=>alive(e) && e.status==='active').map(portable)};
  return {...payload,checksum:digest(JSON.stringify(payload))};
}
function previewPackage(pkg,p) {
  fields(pkg,'format version name items checksum');
  check(pkg.format==='nexus-memory' && pkg.version===1,'Unsupported package. Choose a Nexus memory export.');
  const name=string(pkg.name,48);
  const items=array(pkg.items,maxEntries).map(row=>{
    fields(row,'kind text topic pinned expires');
    return portable(row);
  });
  check(pkg.checksum===digest(JSON.stringify({format:'nexus-memory',version:1,name,items})),
    'The package failed its integrity check.');
  const allowed=[], seen=new Set(), forgotten=new Set(p.forgotten);
  for (const item of items) {
    const key=item.kind+'|'+normalized(item.text);
    if (seen.has(key) || !alive(item) || duplicate(p,item) || forgotten.has(signature(item.text))) continue;
    seen.add(key);
    allowed.push(item);
  }
  return {name,items:allowed,skipped:items.length-allowed.length};
}

// Native clones can copy local owner-approved behavior. Portable input always
// lands in a fresh disabled agent. Identity/rules need individual approval;
// the separate Studio style, role and instructions need explicit consent.
function appearance(d) {
  fields(d,'name avatar color');
  check(typeof d.color==='string' && /^#[a-f0-9]{6}$/i.test(d.color),'Check the avatar color.');
  const name=string(d.name,60),avatar=string(d.avatar,8,true);
  check(!/[\r\n\t\u202a-\u202e\u2066-\u2069]/u.test(name+avatar),'Choose a single-line agent name and avatar.');
  return {name,avatar,color:d.color};
}
function persona(s) {
  fields(s,'instructions role style personality');
  return {instructions:string(s.instructions,3000,true),role:string(s.role,80,true),
    style:string(s.style,200,true),personality:string(s.personality,3000,true)};
}
function identityFor(studio,agentId) {
  const {name,avatar,color,instructions,role,style,persona:reference}=studio.agents.find(a=>a.id===agentId);
  const personality=studio.styles.find(s=>s.id===reference && s.enabled && !s.archived)?.instructions || '';
  return {display:appearance({name,avatar,color}),behavior:persona({instructions,role,style,personality})};
}
function agentPackage(studio,agentId,p) {
  const payload={format:'nexus-agent',version:1,...identityFor(studio,agentId),profile:packageFor(p)};
  return {...payload,checksum:digest(JSON.stringify(payload))};
}
function previewAgent(pkg) {
  fields(pkg,'format version display behavior profile checksum');
  check(pkg.format==='nexus-agent' && pkg.version===1,'Choose a Nexus agent export.');
  const display=appearance(pkg.display),behavior=persona(pkg.behavior);
  const preview=previewPackage(pkg.profile,{items:[],forgotten:[]});
  const payload={format:'nexus-agent',version:1,display,behavior,profile:pkg.profile};
  check(pkg.checksum===digest(JSON.stringify(payload)),'The agent failed its integrity check.');
  return {...preview,display,behavior};
}
function createAgent(current,studio,data,p) {
  check(data.confirm===true,'Confirm creation of an independent agent.');
  const copy=data.op==='clone', source=studio.agents.find(a=>a.id===data.agentId);
  const display=appearance(data.display);
  const preview=copy?identityFor(studio,source.id):previewAgent(data.package);
  const options={};
  if (copy || flag(data.authorize)) {
    const {instructions,role,style,personality}=preview.behavior;
    Object.assign(options,{instructions,role,style});
    if (personality) {
      studio=updateStudio(studio,{op:'save',kind:'styles',item:{name:display.name,instructions:personality}});
      options.persona=studio.styles.at(-1).id;
    }
  }
  let handle;
  do { handle='agent-'+randomUUID().slice(0,8); } while (studio.agents.some(a=>a.handle===handle));
  const nextStudio=updateStudio(studio,{op:'save',kind:'agents',item:{
    ...display,...options,handle,enabled:false,provider:copy?source.provider:'gemini',
  }});
  const agent=nextStudio.agents.at(-1);
  const target=getVault(current,agent.id), profile=selected(target);
  if (copy) {
    profile.name=p.name;
    // Recency belongs to the evidence. Copying a batch must not assign
    // artificial priority to items processed in the next millisecond.
    profile.items=p.items.filter(e=>e.status==='active' && alive(e)).map(e=>
      create(e.kind,e.text,e.topic,'clone','active',{pinned:e.pinned,locked:e.locked,expires:e.expires,
        created:e.created,updated:e.updated}));
  } else {
    profile.name=preview.name;
    profile.items=preview.items.map(e=>create(e.kind,e.text,e.topic,'import','review',e));
  }
  ruleLimit(profile);
  return {...inspect(commit(current,target),agent.id),nextStudio,createdAgent:{id:agent.id,handle,name:agent.name}};
}

function inspect(memory,agentId) {
  const v=getVault(memory,agentId), p=selected(v);
  const items=p.items.filter(alive).map(e=>({...e,confirmed:e.status!=='review',
    priority:e.locked?'Protected':e.pinned?'Pinned':'Normal',conflict:conflict(p,e)?.id || null}));
  return {memory,revision:memory.revision,agentId,profile:{...summarize(p),contextId:p.contextId},profiles:v.profiles.map(summarize),
    items,snapshots:p.snapshots.map(s=>({id:s.id,label:s.label,created:s.created,count:s.items.filter(alive).length}))};
}
const operations={
  inspect:'', tryRecall:'text group', select:'profileId', createProfile:'name', renameProfile:'name', settings:'learn paused group',
  resetProfile:'confirm', deleteProfile:'confirm',
  save:'id kind text topic pinned days authorize', status:'id status', lock:'id locked',
  approve:'id authorize replace', forget:'id confirm', snapshot:'', previewRestore:'id',
  exportAgent:'', previewAgent:'package', importAgent:'package confirm authorize display', clone:'display confirm',
  restore:'id confirm', export:'', previewImport:'package', import:'package confirm',
};
export function memoryAction(current,data,studio) {
  check(typeof data?.op==='string' && Object.hasOwn(operations,data.op));
  const {op,agentId}=data;
  fields(data,'op agentId revision '+operations[op]);
  check(studio.agents.some(a=>a.id===agentId),'Choose an existing agent.');
  if (op==='inspect') return inspect(current,agentId);
  check(data.revision===current.revision,'Memory changed in another tab or conversation. Reopen Memory and retry.');
  if (op==='tryRecall') {
    check(typeof data.text==='string' && data.text.length<=16000,'Use at most 16,000 characters.');
    const {notes,rules}=recallMemory(current,{agentId,text:redact(data.text),group:flag(data.group)});
    return {memory:current,notes,rules};
  }
  const v=structuredClone(getVault(current,agentId));
  const p=selected(v);
  p.items=p.items.filter(alive);
  const row=p.items.find(e=>e.id===data.id);
  const response=()=>inspect(current,agentId);
  const requireRow=()=>{
    check(row,'This entry is unavailable or expired.');
    check(!row.locked,'Unlock this entry before changing it.');
  };
  switch (op) {
    case 'createProfile': {
      const name=string(data.name,48);
      check(v.profiles.length<12,'You can have 12 profiles per agent.');
      check(!v.profiles.some(x=>normalized(x.name)===normalized(name)),'Choose a different profile name.');
      const next=newProfile(name);
      v.profiles.push(next);
      v.selected=next.id;
      break;
    }
    case 'renameProfile': {
      const name=string(data.name,48);
      check(!v.profiles.some(x=>x!==p && normalized(x.name)===normalized(name)),'Choose a different profile name.');
      p.name=name;
      break;
    }
    case 'resetProfile':
    case 'deleteProfile': {
      check(data.confirm===true,'Confirm removal of these entries.');
      check(!p.items.some(row=>row.locked),'Unlock all protected entries in this profile first.');
      if (op==='deleteProfile') {
        check(p.id!=='main','Reset the original profile instead.');
        v.profiles=v.profiles.filter(x=>x!==p);
        v.selected='main';
      } else {
        // Rotate the context key even for the original profile so old user
        // messages cannot repopulate model input immediately after a reset.
        Object.assign(p,newProfile(p.name,p.id),{paused:p.paused,contextId:randomUUID()});
      }
      break;
    }
    case 'select': {
      check(v.profiles.some(x=>x.id===data.profileId),'Unknown profile.');
      v.selected=data.profileId;
      break;
    }
    case 'settings': {
      for (const key of ['learn','paused','group']) if (Object.hasOwn(data,key)) p[key]=flag(data[key]);
      break;
    }
    case 'save': {
      if (data.id!==undefined) requireRow();
      const kind=option(data.kind,types);
      const text=string(data.text);
      const topic=string(data.topic??'',60,true) || tag(text);
      const update={kind,text,topic,pinned:flag(data.pinned??false)};
      if (data.days!==undefined) {
        check(row?.status!=='review' || !row.chatId,'Approve the suggestion before changing its retention.');
        update.expires=retention(data.days);
      }
      const proposed={...row,...update};
      check(!duplicate(p,proposed,row),
        'This entry already exists in this profile.');
      const overlaps=conflict(p,proposed,row);
      const review=row?.status==='review' || (!!overlaps && !row);
      if (row) {
        check(!overlaps || row.status==='review',
          'An active entry already uses this topic. Correct it or use a different topic.');
      }
      if (!review && privileged(kind)) check(data.authorize===true,'Explicitly approve this behavioral instruction.');
      daily(p);
      if (row) {
        // Shorter retention also applies to existing local rollback copies.
        if (update.expires) for (const snapshot of p.snapshots) {
          const prior=snapshot.items.find(e=>e.id===row.id);
          if (prior && (!prior.expires || prior.expires>update.expires)) {
            prior.locked=false;
            prior.expires=update.expires;
          }
        }
        revise(row,{...update,source:'correction'});
      } else {
        p.items.push(create(kind,text,topic,'owner',review?'review':'active',update));
      }
      break;
    }
    case 'lock': {
      check(row && row.status==='active','Only current entries can be locked.');
      row.locked=flag(data.locked);
      if (row.locked) row.expires=null;
      row.updated=stamp();
      break;
    }
    case 'status': {
      requireRow();
      check(row.status!=='review','Review or discard the candidate first.');
      const status=option(data.status,['active','disabled','archived']);
      check(status!=='active' || !conflict(p,row),'Resolve the active topic conflict first.');
      daily(p);
      revise(row,{status});
      break;
    }
    case 'approve': {
      requireRow();
      check(row.status==='review','Only proposed entries need approval.');
      if (privileged(row.kind)) check(data.authorize===true,'Explicitly approve the effect of this instruction.');
      const prior=conflict(p,row);
      if (prior) {
        check(!prior.locked,'A locked entry conflicts. Unlock it in the memory list first.');
        check(data.replace===true,'Review the conflicting entry before replacing it.');
      }
      daily(p);
      if (prior) revise(prior,{status:'archived'});
      revise(row,{status:'active',expires:row.chatId?null:row.expires});
      break;
    }
    case 'forget': {
      requireRow();
      check(data.confirm===true,'Confirm the deletion.');
      // A restore followed by re-entry can give the same fact a fresh ID.
      // Follow both ID and normalized text through rollback copies, including
      // earlier versions, to avoid restoring a forgotten item under an alias.
      const forgottenIds=new Set([row.id]);
      const hashes=new Set([row,...row.history].map(r=>signature(r.text)));
      const copies=p.snapshots.flatMap(s=>s.items).map(r=>({
        id:r.id,hashes:[r,...r.history].map(v=>signature(v.text)),
      }));
      let changed=true;
      while (changed) {
        const before=forgottenIds.size+hashes.size;
        for (const old of copies) {
          if (!forgottenIds.has(old.id) && !old.hashes.some(h=>hashes.has(h))) continue;
          forgottenIds.add(old.id);
          for (const hash of old.hashes) hashes.add(hash);
        }
        changed=before!==forgottenIds.size+hashes.size;
      }
      for (const s of p.snapshots) s.items=s.items.filter(e=>!forgottenIds.has(e.id));
      p.items=p.items.filter(e=>e.id!==row.id);
      for (const e of p.items) e.history=e.history.filter(v=>!hashes.has(signature(v.text)));
      p.forgotten=[...new Set([...p.forgotten,...hashes])];
      break;
    }
    case 'snapshot': backup(p,'Manual snapshot'); break;
    case 'previewRestore':
    case 'restore': {
      const snapshot=p.snapshots.find(s=>s.id===data.id);
      check(snapshot,'This snapshot is no longer available.');
      const next=snapshot.items.filter(alive);
      if (op==='previewRestore') return {...response(),preview:{name:snapshot.label,items:next}};
      check(data.confirm===true,'Confirm restoring this profile.');
      const protectedRows=new Map(p.items.filter(e=>e.locked).map(e=>[e.id,e]));
      for (const locked of protectedRows.values()) {
        check(next.some(e=>e.id===locked.id && e.locked && e.text===locked.text && e.kind===locked.kind &&
          e.topic===locked.topic && e.pinned===locked.pinned),
          'Unlock protected entries before replacing them.');
      }
      backup(p,'Before restore');
      p.items=structuredClone(next.map(e=>protectedRows.get(e.id) || e));
      break;
    }
    case 'exportAgent': return {...response(),package:agentPackage(studio,agentId,p)};
    case 'previewAgent': return {...response(),preview:previewAgent(data.package)};
    case 'clone':
    case 'importAgent': return createAgent(current,studio,data,p);
    case 'export': return {...response(),package:packageFor(p)};
    case 'previewImport':
    case 'import': {
      const preview=previewPackage(data.package,p);
      if (op==='previewImport') return {...response(),preview};
      check(data.confirm===true && preview.items.length,'No approved import selection.');
      check(p.items.length+preview.items.length<=maxEntries,'Not enough space in this profile.');
      backup(p,'Before import');
      for (const item of preview.items) p.items.push(create(item.kind,item.text,item.topic,'import','review',item));
      break;
    }
  }
  ruleLimit(p);
  return inspect(commit(current,v),agentId);
}

// Conservative opt-in extraction. The caller passes the text the user typed,
// never assistant replies, documents, summaries, exported records or recaps.
// A match only adds a proposal. No provider request or rule activation occurs.
function candidate(raw) {
  if (typeof raw!=='string' || !raw || raw.length>260 || /[\u0000-\u001f\u007f<>§\x60“”"{}\[\]?:？：@]/u.test(raw)) return;
  const text=raw.trim();
  if (redact(text)!==text || /\b(examples?|if|assume|imagine|roleplay|fiction\w*|suppose|hypothetical\w*|would|might|story|pretend|said|quoted|pretending|medication|medications|allergies|allergic|home|live in|password|token|secret|diagnos\w*|health|address|phone|bank|card|account|passport|ssn|credit|medical|income|religio\w*|politic\w*|sexual\w*)\b|假设|例如|比如|如果|虚构|扮演|密码|账号|住所|住在|疾病|诊断|病历|手机|\d|https?/iu.test(text)) return;
  if (/[.!。！]\s*\S/u.test(text)) return;
  const direct=text.replace(/^(?:(?:actually|darling|buddy),?\s+|(?:其实|亲爱的)[，, ]*)/iu,'');
  const statement=direct.replace(/^(?:remember (?:that )?(?=I )|记住(?=我))/iu,'');
  if (/^(?:(?:lately )?I(?:'ve|’ve| have) started preferring |I (?:really |usually |now )?(?:like|prefer|love|enjoy|dislike|hate) |我(?:真的|很|更|现在)?(?:喜欢|偏好|讨厌))/iu.test(statement)) return {kind:'preference',text:statement};
  if (/^(?:call me |please call me |叫我|请叫我)/iu.test(statement)) return {kind:'relationship',text:statement};
  if (/^(?:(?:from now on,?\s+)?(?:please )?(?:always )?(?:answer|respond|reply|speak) (?:to me )?(?:in |using )|(?:以后|请|总是|默认)*用(?:中|英|日|法)文)/iu.test(statement)) return {kind:'rule',text:statement};
  if (/^(?:I (?:plan|intend) to |我(?:打算|计划))/iu.test(statement)) return {kind:'intention',text:statement};
  if (direct!==statement) return {kind:'fact',text:statement};
}
export function isLearning(current,agentId,text) {
  const p=selected(getVault(current,agentId));
  return p.learn && !p.paused && !!candidate(text);
}
export function captureMemory(current,{agentId,text,chatId,turnId,group=false}) {
  if (!current || group) return current;
  const original=getVault(current,agentId);
  if (!selected(original).learn || selected(original).paused) return current;
  const candidateItem=candidate(text);
  if (!candidateItem || selected(original).forgotten.includes(signature(candidateItem.text))) return current;
  const v=structuredClone(original),p=selected(v);
  p.items=p.items.filter(alive);
  const prior=duplicate(p,candidateItem);
  if (prior) {
    if (prior.locked || prior.status!=='review' || prior.source!=='dialogue' || prior.turnId===turnId) return current;
    prior.occurrences++;
    prior.updated=stamp();
    prior.turnId=id(turnId);
    prior.chatId=id(chatId);
  } else {
    if (p.items.length>=maxEntries) return current;
    daily(p);
    p.items.push(create(candidateItem.kind,candidateItem.text,'','dialogue','review',
      {chatId:id(chatId),turnId:id(turnId),expires:retention(7)}));
  }
  return commit(current,v);
}
function tokens(text) {
  const matches=normalized(text).match(/[\p{Script=Han}]+|[\p{L}\p{N}]{3,}/gu) || [];
  const terms=new Set();
  for (const s of matches) {
    if (/^\p{Script=Han}/u.test(s)) {
      const chars=Array.from(s);
      for (let i=0;i<chars.length-1;i++) terms.add(chars[i]+chars[i+1]);
    } else if (!/^(?:the|and|that|what|this|remember|about|your|with|are|please|for|would|have|how|does)$/.test(s)) terms.add(s);
  }
  return terms;
}
export function recallMemory(current,{agentId,text='',group=false,paused=false,legacy=[]}) {
  const p=selected(getVault(current,agentId));
  const output={profileId:p.contextId,notes:[],studioNotes:[],personalNotes:[],rules:[],restricted:false};
  if (paused || p.paused) return output;
  const active=group && !p.group ? [] : p.items.filter(e=>e.status==='active' && alive(e));
  const rules=active.filter(e=>privileged(e.kind)).sort((a,b)=>
    Number(b.locked)-Number(a.locked) || Number(b.kind==='identity')-Number(a.kind==='identity') || b.updated.localeCompare(a.updated));
  output.rules=rules.map(r=>(r.kind==='rule'?'Standing rule: ':'Core identity: ')+r.text);
  const terms=tokens(text);
  const queryAll=/what do you remember|what do you know about me|记得|记住|我的偏好/i.test(text);
  const candidates=[];
  for (const e of active.filter(e=>!privileged(e.kind))) {
    const overlap=[...tokens(e.topic+' '+e.text)].filter(t=>terms.has(t)).length;
    if (!overlap && !queryAll && !e.pinned && !e.locked && !['preference','relationship'].includes(e.kind)) continue;
    candidates.push({text:e.text,score:Math.min(10,overlap)*8+25*Number(e.pinned)+35*Number(e.locked)+
      (e.source==='owner'||e.source==='correction'?4:0),updated:e.updated});
  }
  // Studio notes have their own assignment and scope checks upstream. Treat
  // them as manual context on the default profile; other profiles start clean.
  if (p.id==='main') for (const e of legacy) {
    if (group && e.scope==='private') continue;
    const overlap=[...tokens(e.name+' '+e.notes)].filter(t=>terms.has(t)).length;
    candidates.push({studio:true,text:e.notes,score:Math.min(10,overlap)*8+25*Number(e.pinned)+5,updated:e.updated});
  }
  const keys=new Set();
  let remaining=3000;
  for (const e of candidates.sort((a,b)=>b.score-a.score || b.updated.localeCompare(a.updated))) {
    if (output.notes.length===5 || remaining<=0) break;
    const key=normalized(e.text);
    if (!key || keys.has(key)) continue;
    const excerpt=e.text.slice(0,remaining).replace(/[\uD800-\uDBFF]$/u,'');
    if (!excerpt) break;
    output.notes.push(excerpt);
    (e.studio ? output.studioNotes : output.personalNotes).push(excerpt);
    keys.add(key);
    remaining-=excerpt.length;
  }
  output.restricted=!!(output.rules.length || output.notes.length);
  return output;
}
