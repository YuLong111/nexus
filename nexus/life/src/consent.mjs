import {randomUUID} from 'node:crypto';
import {idea,draft,simulate,digest} from './reviews.mjs';

const allowed=['idea','draft','revision','rejected','simulated','interrupted'];
const DAY=86400000;
function ensure(ok,code='REVIEW_UNAVAILABLE',status=409) {
  if(!ok)throw Object.assign(Error(code),{status});
}
function exact(data,keys) {
  const expected=['revision','action',...keys];
  ensure(Object.keys(data).length===expected.length && expected.every(k=>Object.hasOwn(data,k)),'INVALID_FIELDS',400);
}
export function validQueue(db) {
  const {reviews,attempts,reviewUsage:u}=db;
  const distinct=rows=>Array.isArray(rows) && new Set(rows.map(r=>r.id)).size===rows.length;
  return distinct(reviews) && reviews.every(r=>allowed.includes(r.stage) && typeof r.id==='string' &&
    Number.isSafeInteger(r.version) && r.version>0 && Array.isArray(r.issues) && r.issues.every(i=>typeof i==='string') &&
    ['intent','reason','language','disclosure','eventId'].every(k=>typeof r[k]==='string') &&
    typeof r.body==='string' && r.body.length<=800 && typeof r.sourceId==='string' && Number.isSafeInteger(r.at)) &&
    distinct(attempts) && attempts.every(a=>['create','simulate'].includes(a.action) &&
      ['interrupted','completed'].includes(a.state) && typeof a.id==='string' && Number.isSafeInteger(a.at)) && u && [u.drafts,u.simulations].every(n=>Number.isSafeInteger(n) && n>=0);
}
export function filterQueue(db,at) {
  db.reviews=db.reviews.filter(r=>at-r.at<90*DAY && db.experiences.some(e=>e.id===r.eventId && e.sourceId===r.sourceId) &&
    db.library.some(s=>s.id===r.sourceId && s.permitted));
  db.attempts=db.attempts.filter(r=>at-r.at<30*DAY || r.state==='interrupted');
}
export function preserveLedger(next,db) {
  next.reviewUsage=structuredClone(db.reviewUsage);
  next.attempts=structuredClone(db.attempts);
  // Restoring a backup cannot reset a newer decision or regenerate authority.
  next.reviews=next.reviews.filter(r=>db.reviews.some(live=>live.id===r.id))
    .map(r=>structuredClone(db.reviews.find(live=>live.id===r.id)));
}
function reviewPayload(db,review,source,epoch) {
  const simulation=review.stage==='draft';
  ensure(simulation || ['idea','revision'].includes(review.stage));
  return {
    id:review.id,action:simulation?'simulate':'create',revision:db.revision,version:review.version,
    persona:db.profile.personaId,policyRevision:1,actor:'Life · fictional demo account',run:'manual',epoch,
    sourceId:source.id,sourceTitle:source.title,sourceCreator:source.creator,sourceDigest:digest(source),
    rights:'Fictional sample · local demonstration only',
    target:simulation?'Recording fake · demo-feed-01':'Local private notebook',
    visibility:simulation?'Simulated public preview · stays on this device':'Private on this device',
    intent:review.intent,language:review.language,format:'Short text',maxCharacters:800,maxUses:1,
    attachments:[],body:simulation?review.body:'',disclosure:review.disclosure,
    issues:review.issues,externalRequests:0
  };
}
export function createConsent({now,wallNow,authorized,control,store,clean}) {
  // A preview challenge authorizes nothing. A matching explicit button press
  // creates and consumes exactly one grant in a synchronous critical section.
  let pending=null;
  function revoke(){pending=null;}
  function valid(p) {
    const mono=now()-p.mono,wall=wallNow()-p.at;
    return authorized() && mono>=0 && mono<p.ttl && wall>=0 && wall<p.ttl && Math.abs(wall-mono)<=5000 &&
      p.epoch===control().stopEpoch;
  }
  function act(db,data,at) {
    const session=control();
    ensure(authorized() && session.autonomy==='off' && !session.inFlight,'STOP_SESSION_FIRST');
    const {id,action}=data;
    const review=db.reviews.find(r=>r.id===id);
    if(action==='cancel') {
      exact(data,['id','challenge']);
      ensure(typeof id==='string' && typeof data.challenge==='string' && data.challenge.length>0,'INVALID_FIELDS',400);
      if(pending?.challenge===data.challenge && pending.id===id)revoke();
      return {};
    }
    const sourceId=action==='idea'?data.sourceId:review?.sourceId;
    const source=db.library.find(s=>s.id===sourceId);
    const event=db.experiences.find(e=>e.decision==='select' && e.sourceId===sourceId);
    ensure(source && db.dataset==='demo' && event && source.permitted && !source.blocked,'SOURCE_UNAVAILABLE');
    if(action==='idea') {
      exact(data,['sourceId']);
      ensure(!db.reviews.some(r=>r.sourceId===sourceId && r.stage!=='rejected'),'ALREADY_QUEUED');
      const proposal=idea(source,db.profile.languages,at);
      ensure(proposal.kind==='idea','SOURCE_UNAVAILABLE');
      const language=/chinese|中文|汉语|國語|(^|\W)zh\b/i.test(db.profile.languages)?'简体中文':'English';
      db.reviews.unshift({id:randomUUID(),stage:'idea',eventId:event.id,at,version:1,
        sourceId,intent:proposal.intent,reason:proposal.reason,language,issues:[],body:'',
        disclosure:language==='English'?'AI-generated · simulated':'人工智能生成 · 模拟',simulated:true});
      revoke();store(db);return {};
    }
    ensure(review && review.eventId===event.id && ['idea','draft','revision'].includes(review.stage));
    if(['reject','edit','revise'].includes(action)) {
      exact(data,action==='edit'?['id','body']:['id']);
      revoke();
      if(action==='reject') review.stage='rejected';
      else {
        ensure(review.stage==='draft');
        if(action==='edit')review.body=clean(data.body,800);
        else review.stage='revision';
      }
      review.version++;store(db);return {};
    }
    const snapshot=reviewPayload(db,review,source,session.stopEpoch);
    const hash=digest(snapshot);
    if(action==='preview') {
      exact(data,['id']);
      const ttl=snapshot.action==='create'?600000:120000;
      pending={id,mono:now(),at,ttl,challenge:randomUUID(),hash,epoch:session.stopEpoch};
      return {preview:{snapshot,digest:hash,challenge:pending.challenge,expiresAt:at+ttl}};
    }
    exact(data,['id','challenge','digest','snapshot']);
    const p=pending;
    revoke();
    ensure(p && p.id===id && data.challenge===p.challenge && valid(p),'REVIEW_EXPIRED');
    ensure((action==='simulate' && snapshot.action==='simulate') ||
      (action==='approve' && snapshot.action==='create'),'WRONG_ACTION');
    ensure(p.hash===hash && data.digest===hash && digest(data.snapshot)===hash,'REVIEW_CHANGED');
    const record={id:randomUUID(),at,action:snapshot.action,state:'interrupted',digest:hash,version:review.version};
    // No timer, persisted grant or automatic retry. If storage fails before
    // this reservation, no provider is called. A crash leaves an inert item.
    db.attempts.unshift(record);
    review.stage='interrupted';
    store(structuredClone(db));
    ensure(valid(p),'REVIEW_EXPIRED');
    if(action==='approve') {
      const value=draft({source,languages:review.language,revision:review.version,at});
      db.reviewUsage.drafts++;
      ensure(value.status==='draft' && value.disclosure===snapshot.disclosure,'DRAFT_BLOCKED');
      Object.assign(review,{stage:'draft',body:value.body,issues:value.issues,disclosure:value.disclosure});
    } else {
      review.receipt=simulate(snapshot,at);
      review.stage='simulated';
      db.reviewUsage.simulations++;
    }
    record.state='completed';
    review.version++;
    store(db);
    return {};
  }
  return {act,revoke};
}
