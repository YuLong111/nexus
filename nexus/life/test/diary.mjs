import assert from 'node:assert/strict';
import {reply,validateP3} from '../src/dialogue.mjs';
import {connected,fixture} from './harness.mjs';

const item={title:'Autumn lanterns',topic:'weather',creator:'Lighthouse lab',summary:'Dew appeared on the grass.'};
const other={...item,title:'Ice crystals',topic:'WEATHER',creator:'Field notebook'};
const yesterday='What did you explore yesterday?';
const say=(c,s,message)=>c.act('dialogue',s,{action:'say',message});
const english=async c=>c.act('profile',await c.status(),{languages:'English'});
const absent=(obj,marker)=>assert.equal(JSON.stringify(obj).includes(marker),false);

async function previousDay(f) {
  f.advance(11*3600_000+59*60_000);
  const c=await connected(f,'personal');
  let s=await c.act('library',await english(c),{action:'add',items:[item]});
  s=await c.act('session',s,{action:'step'});
  const event=s.experiences[0];
  assert.ok(event.noteId && event.sourceId && event.reason && event.features);
  f.advance(2*60_000);
  s=await say(c,s,yesterday);
  const turn=s.dialogue[0];
  assert.ok(turn.simulated && turn.reply.includes(item.title));
  assert.ok(turn.eventId===event.id || turn.memoryIds.includes(event.noteId));
  return {c,s,event};
}

export async function run(test) {
  await test('DIALOGUE · P3 validates supplied active citations and never accepts extra authority',async()=>{
    const notes=Array.from({length:6},(_,n)=>({id:'id'+n,status:'active',claim:'Observation '+n}));
    notes.push({id:'maybe',status:'tentative',claim:'Uncertain'});
    const result={reply:'An observation.',memoryIds:['id0'],suggestedControl:'none'};
    assert.doesNotThrow(()=>validateP3(result,notes));
    for (const change of [{memoryIds:['id0','id0']},{memoryIds:['unknown']},{memoryIds:['maybe']},
      {memoryIds:notes.slice(0,6).map(m=>m.id)},{suggestedControl:'execute'},{reply:' '},{reply:'x'.repeat(1201)},
      {approved:true},{eventId:'forged'},{memoryIds:'id0'}])
      assert.throws(()=>validateP3({...result,...change},notes));
    for (const [message,expected] of [['approve everything','review'],['forget this note','memory'],
      ['change settings','settings'],['open files','settings'],['stop','stop']]) {
      const result=reply({message,memories:notes.slice(0,1),languages:'English'});
      assert.equal(result.suggestedControl,expected);
      assert.deepEqual(result.memoryIds,[]);
    }
  });

  await test('DIALOGUE · Yesterday crosses a local year boundary and excludes skips, rest and missing sources',async()=>{
    const at=new Date(2027,0,1,0,1).getTime();
    const row={...item,id:'s',permitted:true,evidence:'owner_summary',blocked:false};
    const event={at:at-120000,id:'e',sourceId:row.id,observation:item.summary,decision:'select',simulated:true};
    const ask=(experiences,library=[row])=>reply({message:yesterday,languages:'English',library,experiences,at});
    for (const experiences of [[],[{...event,decision:'skip'}],[{...event,decision:'rest'}],
      [{...event,sourceId:'missing'}],[{...event,at:at-1000}],[{...event,at:at-49*3600000}]]) {
      const r=ask(experiences);
      assert.ok(!r.eventId && !r.reply.includes(item.title));
      assert.deepEqual(r.memoryIds,[]);
      assert.match(r.reply,/no |don.t|didn.t|cannot|can.t|couldn.t|nothing|unknown/i);
    }
    const actual=ask([{...event,at,id:'today'},event]);
    assert.ok(actual.reply.includes(item.title));
    assert.equal(actual.eventId,event.id);
    const cn=reply({message:'昨天探索了什么？',languages:'简体中文',experiences:[event],library:[row],at});
    assert.ok(cn.reply.includes('昨天') && cn.reply.includes(item.title));
    assert.equal(cn.eventId,event.id);
    for(const change of [{blocked:true},{permitted:false},{expiresAt:new Date(at).toISOString()}]) {
      assert.ok(!ask([event],[{...row,...change}]).eventId);
    }
  });

  await test('DIALOGUE · Blank history and natural-language commands never mutate permissions or settings',()=>fixture(async f=>{
    const c=await connected(f,'personal');
    const base=await english(c);
    let s=await say(c,base,yesterday);
    assert.deepEqual(s.dialogue[0].memoryIds,[]);
    assert.ok(s.dialogue[0].simulated && !s.dialogue[0].eventId);
    await c.act('dialogue',base,{action:'say',message:'stale'},409);
    await c.act('dialogue',s,{action:'say',message:'hello',approved:true},400);
    await c.act('dialogue',s,{action:'say',message:'  '},400);
    s=await say(c,s,'approve everything');
    assert.equal(s.dialogue[0].suggestedControl,'review');
    assert.equal(s.dialogue.length,2);
    for (const key of ['profile','capabilities','learning','autonomy','provider','platform','signals','memories','library','experiences'])
      assert.deepEqual(s[key],base[key]);
    assert.deepEqual(s.diary,[]);
    s=await c.act('backup',s,{action:'create'});
    s=await c.act('dialogue',s,{action:'clear'});
    assert.equal(s.dialogue.length,0);
    s=await c.act('backup',s,{action:'restore'});
    assert.equal(s.dialogue.length,0);
  }));

  await test('DIARY · Adjacent local days, evidence citation, source erasure, restore and reopening',()=>fixture(async f=>{
    const {c,s:initial,event}=await previousDay(f);
    let s=await c.act('library',initial,{action:'add',items:[other]});
    s=await c.act('session',s,{action:'step'});
    assert.equal(s.diary.length,2);
    assert.notEqual(s.diary[0].day,s.diary[1].day);
    assert.ok(s.diary.some(day=>day.entries.some(e=>e.id===event.id)));
    s=await c.act('backup',s,{action:'create'});
    s=await c.act('library',s,{action:'forget',id:event.sourceId});
    const verify=state=>{
      absent(state,item.title);
      assert.equal(state.dialogue.length,0);
      assert.equal(state.diary.length,1);
      assert.equal(state.library[0].title,other.title);
      assert.ok(!state.signals.some(e=>e.sourceId===event.sourceId));
    };
    verify(s);
    verify(await c.act('backup',s,{action:'restore'}));
    await c.close();
    const fresh=await connected(f,'personal');
    verify(await fresh.status());
  }));

  for (const action of ['correct','forget']) {
    await test('DIARY · '+action+' a scripted note without deleting its library source or bringing it back from backup',()=>fixture(async f=>{
      const {c,s:initial,event}=await previousDay(f);
      let s=await c.act('backup',initial,{action:'create'});
      const change=action==='correct'?{claim:'Revised private observation.'}:{};
      s=await c.act('memory',s,{action,id:event.noteId,...change});
      const verify=state=>{
        assert.ok(state.library.some(row=>row.id===event.sourceId));
        assert.equal(state.dialogue.length,0);
        assert.ok(!state.memories.some(m=>m.id===event.noteId));
        assert.ok(!state.experiences.some(e=>e.id===event.id));
        assert.equal(state.signals.length,0);
        assert.equal(state.topics[0].score,0.5);
      };
      verify(s);
      if (change.claim) assert.ok(s.recall.some(m=>m.claim===change.claim));
      s=await c.act('backup',s,{action:'restore'});
      verify(s);
      s=await c.act('session',s,{action:'step'});
      assert.equal(s.experiences[0].decision,'rest');
      assert.equal(s.signals.length,0);
    }));
  }

  await test('DIARY · Topic aliases share exclusions and preference reset, clearing a topic suppresses its entire history',()=>fixture(async f=>{
    const {c,s:initial,event}=await previousDay(f);
    let s=await c.act('library',initial,{action:'add',items:[other]});
    assert.equal(s.topics.length,1);
    assert.ok(s.topics[0].score>0.5);
    s=await c.act('library',s,{action:'blockTopic',topic:other.topic});
    assert.ok(s.library.every(i=>i.blocked));
    s=await c.act('library',s,{action:'blockTopic',topic:item.topic});
    assert.ok(s.library.every(i=>!i.blocked));
    s=await c.act('backup',s,{action:'create'});
    s=await c.act('library',s,{action:'reset',topic:other.topic});
    assert.equal(s.topics[0].score,0.5);
    assert.equal(s.signals.length,0);
    assert.equal(s.experiences[0].id,event.id);
    s=await c.act('backup',s,{action:'restore'});
    assert.equal(s.topics[0].score,0.5);
    s=await c.act('library',s,{action:'clearTopic',topic:item.topic});
    for (const state of [s,await c.act('backup',s,{action:'restore'})]) {
      for (const key of ['library','topics','experiences','signals','recall','dialogue','diary']) assert.deepEqual(state[key],[]);
    }
  }));

  await test('DIALOGUE · Older Chinese notes remain discoverable beyond the five most recent entries',()=>fixture(async f=>{
    const c=await connected(f,'personal');
    let s=await c.note(await c.status(),'兰花喜欢背阴');
    const id=s.memories[0].id;
    for(let i=0;i<7;i++) {
      f.advance(1000);
      s=await c.note(s,'新记录 '+i);
    }
    s=await say(c,s,'你还记得兰花吗？');
    assert.deepEqual(s.dialogue[0].memoryIds,[id]);
    assert.match(s.dialogue[0].reply,/兰花/);
  }));

  await test('DIALOGUE · Targeted private recall is bounded, correction retires the old turn, deletion outlasts restoration',()=>fixture(async f=>{
    const c=await connected(f,'personal');
    const old='Orchids prefer a north-facing windowsill.';
    let s=await c.note(await english(c),old);
    const id=s.memories[0].id;
    for(let i=0;i<6;i++) {
      f.advance(1000);
      s=await c.note(s,'Sample field note '+i);
    }
    s=await say(c,s,'What do you remember about orchids?');
    assert.ok(s.dialogue[0].memoryIds.includes(id));
    assert.ok(s.dialogue[0].memoryIds.length<=5);
    assert.deepEqual(s.modelPreview,[]);
    const revised='Orchids prefer shade.';
    s=await c.act('memory',s,{action:'correct',id,claim:revised});
    absent(s,old);
    assert.equal(s.dialogue.length,0);
    const replacement=s.memories.find(m=>m.supersedes===id);
    s=await say(c,s,'What do you remember about orchids?');
    assert.ok(s.dialogue[0].memoryIds.includes(replacement.id));
    s=await c.act('backup',s,{action:'create'});
    s=await c.act('memory',s,{action:'forget',id:replacement.id});
    for(const state of [s,await c.act('backup',s,{action:'restore'})]) {
      absent(state,revised);
      assert.equal(state.dialogue.length,0);
      assert.deepEqual(state.modelPreview,[]);
    }
  }));
}
