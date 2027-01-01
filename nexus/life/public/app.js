import {lifeFeatures} from './features.js';

export function mountLife(root=document,bridge=null) {
  const $=id=>root.getElementById(id);
  let active=!bridge, leaving=Promise.resolve();
  const freshCode=bridge?'Request a new code above.':'Press Enter in the terminal for a fresh code.';
  function el(tag,text,cls) {
    const n=document.createElement(tag);
    if (text!=null) n.textContent=text;
    if (cls) n.className=cls;
    return n;
  }
  function group(cls,...children) {
    const n=el('div',null,cls); n.append(...children);return n;
  }
  function button(text,fn,cls) {
    const b=el('button',text,cls);
    b.type='button';
    b.onclick=async()=>{
      b.disabled=true;
      try { await fn(); } catch(e) { toast(e.message); }
      finally { b.disabled=false; }
    };
    return b;
  }
  let auth=null, state=null, toastTimer, generation=0, poll;
  const screen=$('screen');
  function toast(message) {
    if (!active || !auth) return;
    $('notice').textContent=message;
    clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>$('notice').textContent='',5800);
  }
  function locked(reason) {
    generation++;
    root.querySelectorAll('dialog').forEach(d=>d.close());
    clearInterval(poll);
    auth=state=null;pages.reset();page='Today';
    $('code').value='';
    $('notice').textContent='';
    $('nav').hidden=$('home').hidden=$('lock').hidden=true;
    $('nav').replaceChildren(); screen.replaceChildren(); $('ribbon').replaceChildren();
    $('gate').hidden=false;
    $('pairStatus').textContent='';
    $('pairError').textContent=reason;
    bridge?.onView({paired:false});
    if (active) (bridge?$('requestCode'):$('code')).focus();
  }
  async function request(path,body,keepalive=false) {
    const headers={};
    if (auth) { headers.Authorization='Bearer '+auth.session; headers['X-Life-CSRF']=auth.csrf; }
    if (path==='status' && active && !document.hidden)headers['X-Life-Visible']='1';
    if (body) headers['Content-Type']='application/json';
    let response,data;
    const epoch=generation;
    try {
      response=await fetch('/life/v1/'+path,{headers,method:body?'POST':'GET',
        credentials:'omit',redirect:'error',keepalive,body:JSON.stringify(body),signal:AbortSignal.timeout(8000)});
      data=await response.json();
    } catch { throw Error('Life is unavailable. Check the terminal and reconnect if needed.'); }
    if (epoch!==generation) throw Error('This tab has been locked.');
    if (!response.ok) {
      if (data.error==='PAIR_UNAVAILABLE') throw Error('Start Nexus in a visible terminal using the Nexus launcher, then try again.');
      if (data.error==='WRITER_BUSY') throw Error('This data set is open in another Life session. Close it first. '+freshCode);
      if (data.error==='DATASET_MISMATCH') throw Error('That code belongs to another data set. '+freshCode);
      if (data.error==='STORAGE_UNAVAILABLE') throw Error('Life could not open this data set safely. Check the recovery guide.');
      if (data.error==='PAIR_RATE_LIMIT') throw Error('Please wait a minute before requesting another code.');
      if (response.status===429) throw Error('Too many attempts. '+freshCode);
      if (path==='pair') throw Error('Code unavailable or expired. '+freshCode);
      if (response.status===401 || ['CSRF','ORIGIN'].includes(data.error)) locked('Session expired. Pair this tab again.');
      throw Error(String(data.error||'Action unavailable').replaceAll('_',' '));
    }
    return data;
  }
  async function sync(force=false) {
    if (!active || !auth) return;
    const next=await request('status');
    if (active && auth && (!state || next.revision>=state.revision || next.recovery))
      render(next,force || !state || next.revision!==state.revision || next.recovery!==state.recovery);
  }
  async function stop() {
    await request('session',{action:'stop'});
    await sync();toast('Stopped. Autonomy is off.');
  }
  function render(next,redraw) {
    const refresh=!state || next.autonomy!==state.autonomy;
    state=next;
    if (refresh)$('ribbon').replaceChildren(el('span',state.dataset==='demo'?'Demo data':'Personal data','badge'),
      el('span','Local only'),el('strong','Autonomy · '+state.autonomy.toUpperCase()),button('■  Stop',stop,'stop'));
    if (redraw||refresh) display();
    pages.refresh();
  }
  let page='Today';
  const nice=stamp=>new Date(stamp).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'});
  const kicker=text=>el('small',text,'kicker');
  const p=text=>el('p',text);
  const hint=text=>el('p',text,'hint');
  const row=(...nodes)=>group('row',...nodes);
  const card=(...nodes)=>group('sheet',...nodes);
  const statusLine=text=>el('span',text,'badge');
  function metrics(rows) {
    const dl=el('dl');
    for (const [k,v] of rows) dl.append(el('dt',k),el('dd',v));
    return dl;
  }
  function go(to) {page=to;display();}
  async function act(path,data,feedback,revision=state.revision) {
    await request(path,{...data,revision});
    await sync(true);
    if(feedback) toast(feedback);
  }
  function dialog(title,children,action,fn,danger=false) {
    const dlg=el('dialog');
    const close=()=>dlg.close();
    dlg.setAttribute('aria-label',title);
    const message=el('p',null,'error');message.setAttribute('role','alert');
    const controls=row(button('Cancel',close));
    if(state.autonomy!=='off')controls.append(button('■ Stop',async()=>{close();await stop();},'stop'));
    const revision=state.revision;
    const save=button(action,async()=>{
      try {await fn(revision);close();}
      catch(e){message.textContent=e.message;}
    },danger?'stop':'primary');
    controls.append(save);
    dlg.append(el('h3',title),...children,message,controls);
    dlg.onclose=()=>dlg.remove();
    (bridge?root:document.body).append(dlg);
    dlg.showModal();
    return dlg;
  }
  function field(title,value='',type='text',max=250) {
    const label=el('label',title);
    const c=el(Array.isArray(type)?'select':type==='area'?'textarea':'input');
    if (Array.isArray(type)) for(const v of type)c.add(new Option(v.replaceAll('_',' '),v));
    else if(type!=='area') c.type=type;
    c.value=value;c.maxLength=max;
    label.append(c);
    return {label,c};
  }
  function editProfile() {
    const entries=[['displayName','Name','text',48],['birthday','Chosen birthday','date',10],
      ['languages','Languages','text',100],['voice','Voice and values','area',240],['publicBio','Public biography','area',500]];
    const form=entries.map(([key,label,type,size])=>field(label,state.profile[key],type,size));
    dialog('Edit local identity',[...form.map(f=>f.label),hint('Changes stay on this computer. The persona ID stays the same.')],
      'Save profile',rev=>act('profile',Object.fromEntries(entries.map(([key],i)=>[key,form[i].c.value])),'Profile saved',rev));
  }
  function editNote(note) {
    const claim=field('Memory',note?.claim||'','area',8000);
    const kind=field('Category','semantic',['semantic','preference','relationship','episodic','intention','identity']);
    const audience=field('Audience','private_local',['private_local','owner_only','model_allowed']);
    const expiry=field('Optional expiry','','datetime-local');
    const contents=note?[claim.label,hint('This replaces the previous claim and invalidates records based on it. A related library source is retired from future choices.')]:
      [claim.label,kind.label,audience.label,expiry.label,hint('Model allowed only includes the note in a local preview. No model is connected.')];
    dialog(note?'Correct memory':'New memory',contents,'Save memory',rev=>act('memory',note?
      {action:'correct',id:note.id,claim:claim.c.value}:
      {action:'add',claim:claim.c.value,kind:kind.c.value,audience:audience.c.value,
        expiresAt:expiry.c.value?new Date(expiry.c.value).toISOString():null},'Memory saved',rev));
  }
  function forget(m) {
    dialog('Forget this memory?',[p(m.claim),hint('Source · '+m.origin+' · '+m.evidenceIds.join(', ')),
      p('Life will suppress this evidence, including on restore, and retire any linked library source. Copies outside Life cannot be recalled.')],
      'Forget memory',rev=>act('memory',{action:'forget',id:m.id},'Memory forgotten',rev),true);
  }
  function notesPage() {
    const search=field('Filter memories','','search');
    const list=group('stack');
    function draw() {
      list.replaceChildren();
      for(const m of [...state.memories].sort((a,b)=>Number(b.pinned)-Number(a.pinned))) {
        if (![m.claim,m.kind,m.origin].join(' ').toLowerCase().includes(search.c.value.toLowerCase())) continue;
        const source=el('details');
        source.append(el('summary','Source & retention'),hint(m.origin+' · '+nice(m.createdAt)+' · '+Math.round(m.confidence*100)+'% confidence'),
          hint('Evidence · '+m.evidenceIds.join(', ')),hint(m.expiresAt?'Expires '+nice(m.expiresAt):'Retained locally'));
        const controls=row(button(m.pinned?'Unpin':'Pin',()=>act('memory',{id:m.id,action:'pin'})),
          button('Correct',()=>editNote(m)),button('Forget',()=>forget(m),'stop'));
        if(m.status==='tentative') controls.prepend(button('Confirm',()=>act('memory',{action:'confirm',id:m.id}),'primary'));
        list.append(card(row(kicker(m.kind),statusLine(m.status),statusLine(m.audience.replaceAll('_',' ')),
          ...(m.simulated?[statusLine('Simulated')]:[])),el('h3',m.claim),source,controls));
      }
      if(!list.children.length)list.append(card(p('No matching memories.')));
    }
    search.c.oninput=draw;draw();
    return group('columns',group('stack',row(el('h2','Memories'),button('+ New memory',()=>editNote(),'primary')),search.label,list),
      group('stack',card(kicker('Context preview'),el('h3','On this device'),
        hint('Up to five confirmed notes, with a total of 3,000 characters.'),...state.recall.map(m=>p(m.claim)),
        el('h3','Eligible for a future model'),hint('Nothing is transmitted.'),...state.modelPreview.map(m=>p(m.claim)),
        ...(state.modelPreview.length?[]:[hint('No notes approved for models.')]))));
  }
  function settingsPage() {
    const profile=state.profile;
    return group('columns',group('stack',
      card(kicker('Identity'),el('h2',profile.displayName),p(profile.publicBio),metrics([
        ['Birthday',profile.birthday],['Languages',profile.languages],['Voice',profile.voice],['Revision',profile.revision]]),
        hint('Permanent ID · '+profile.personaId),button('Edit profile',editProfile,'primary')),
      card(kicker('Profile changes'),...(state.history.length?state.history.map(h=>p(nice(h.time)+' · '+h.fields.join(', '))):[p('No changes yet.')]))),
      group('stack',card(kicker('Local recovery'),el('h3','Backup & restore'),p('One recovery copy for this data set. Local files are readable by this Windows account.'),
        hint('Current revision '+state.revision+' · '+(state.backupAt==null?'No backup yet':'Backup revision '+state.backupAt)),
        row(button('Save backup',()=>dialog('Save a local backup?',[p('The current state will replace the previous backup.')],'Save backup',rev=>act('backup',{action:'create'},'Backup saved',rev))),
          ...(state.backupAt==null?[]:[button('Restore backup',()=>dialog('Restore revision '+state.backupAt+'?',
            [p('This replaces newer data. Forgotten evidence remains excluded. No authority will be restored.')],
            'Restore',rev=>act('backup',{action:'restore'},'Restored',rev),true))]))),
        card(kicker('Access'),metrics([['Data set',state.dataset],['Provider','Offline'],['Bilibili','Disabled'],['Platform requests',0]]),
          hint(state.temporary?'This temporary session is cleared when Nexus closes.':'Your identity and saved changes return after restart. Pairing and running sessions do not.'))));
  }
  function addSource() {
    const title=field('Title','','text',120),creator=field('Creator','','text',80),topic=field('Topic','','text',64);
    const summary=field('Your summary','','area',1800);
    dialog('New local source',[title.label,creator.label,topic.label,summary.label,
      hint('Only add material you can use for local analysis. Life reads this text on your device. No links are opened.')],
      'Allow local use',rev=>act('library',{action:'add',items:[{title:title.c.value,creator:creator.c.value,topic:topic.c.value,
        summary:summary.c.value}]},'Added to library',rev));
  }
  const stepButton=()=>state.autonomy==='off'?button('Run one step',()=>act('session',{action:'step'},'One local step complete'),'primary'):
    button('Session controls',()=>go('Today'));
  function eventCard(event) {
    if(!event)return card(kicker('First choice'),el('h2','A quiet start'),
      p('Run one step to explore a local summary and see what caught '+state.profile.displayName+'’s attention.'),
      row(stepButton(),button('Browse library',()=>go('Library'))));
    const source=state.library.find(s=>s.id===event.sourceId);
    const why=el('details');
    why.append(el('summary','Why this?'),p(event.reason));
    if(source) why.append(hint('Source · '+source.id+' · '+source.evidence.replace('_',' ')));
    if(event.features)why.append(metrics([...Object.entries(event.features),['Seed',event.seed]]));
    return card(row(kicker(event.decision+' · '+nice(event.at)),statusLine('Simulated')),
      el('h3',source?.title||'A moment of rest'),p(event.observation||event.reason),
      ...(event.after!=null?[hint(event.topic+' · '+event.signal+' · '+event.before.toFixed(2)+' → '+event.after.toFixed(2))]:
        [hint('No preference change')]),why);
  }
  function libraryPage(){
    const lib=(action,data,msg,rev)=>act('library',{action,...data},msg,rev);
    const items=state.library.map(s=>{
      const change=action=>lib(action,{id:s.id});
      const info=el('details');
      info.append(el('summary','Source details'),hint('Local analysis · '+s.evidence.replace('_',' ')+' · '+s.id),p(s.summary||'Metadata only'));
      return card(row(kicker(s.topic),statusLine(s.blocked?'Blocked':!s.permitted?'Retired':state.experiences.some(e=>e.decision==='select' && e.sourceId===s.id)?'Explored':'Available'),
        ...(s.simulated?[statusLine('Simulated')]:[])),el('h3',s.title),hint(s.creator),info,row(
        button(s.suggested?'Unrecommend':'Recommend',()=>change('suggest')),button('Skip 1h',()=>change('skip')),
        button(s.blocked?'Unblock topic':'Block topic',()=>change('block')),
        button('Forget',()=>dialog('Forget this source?',[p(s.title),hint('Removes equivalent copies, dependent notes, activity, preferences and drafts, including on restore.')],
          'Forget source',rev=>lib('forget',{id:s.id},'Source forgotten',rev),true),'stop')));
    });
    const topics=state.topics.map(({topic,score})=>{
      const sources=state.library.filter(s=>s.topic===topic);
      const detail=el('details');
      detail.append(el('summary',topic+' · '+score.toFixed(2)),hint(sources.length+' sources · '+state.signals.filter(s=>s.topic===topic).length+' learning events'),
        row(button('Reset score',()=>dialog('Reset '+topic+'?',[p('This clears learned preferences for this topic.')],
          'Reset',rev=>lib('reset',{topic},'Score reset',rev))),
          button(sources.every(s=>s.blocked)?'Unblock all':'Block all',()=>lib('blockTopic',{topic})),
          button('Forget topic',()=>dialog('Forget '+topic+'?',[...sources.map(s=>p(s.title)),
            hint('All these sources and dependent records will be removed. Historic files may still contain the original text.')],
            'Forget topic',rev=>lib('clearTopic',{topic},'Topic forgotten',rev),true),'stop')));
      return detail;
    });
    return group('columns',group('stack',row(el('h2','Local library'),button('+ Add summary',addSource,'primary')),
      ...(items.length?items:[card(p('Add your own first summary to get started.'))])),
      group('stack',card(kicker('Explore'),stepButton(),hint('One local decision. No playback, downloads or network access.')),
        ...(state.experiences.length?[eventCard(state.experiences[0])]:[]),
        card(kicker('Preferences'),p('Scores start at 0.50 and fade over time. Your recommendations only affect selection.'),...topics,
          button(state.learning?'Disable learning':'Enable learning',()=>lib('learning',{enabled:!state.learning})))));
  }
  function today() {
    return group('stack',group('homeGrid',group('scene',group('caption',el('small','Today'),el('h1',state.profile.displayName),el('span',state.profile.publicBio))),
      group('stack',eventCard(state.experiences[0]),...(state.experiences.length?[row(...(state.autonomy==='off'?[stepButton()]:[]),button('Browse library',()=>go('Library')),
        ...(state.draftSources.length?[button('View ideas',()=>go('Reviews'))]:[]))]:[]))),pages.sessions());
  }
  const pages=lifeFeatures({$,get:()=>state,el,group,button,p,hint,kicker,card,row,statusLine,field,dialog,nice,go,eventCard,stepButton,act,metrics,request,sync,toast});
  const views={Today:today,Dialogue:pages.dialogue,Diary:pages.diary,Library:libraryPage,Memory:notesPage,Reviews:pages.reviews,Settings:settingsPage};
  function display() {
    bridge?.onView({paired:true,page:state.recovery?'Recovery':page,labels:state.recovery?[]:Object.keys(views)});
    const nav=$('nav');
    nav.hidden=!!state.recovery;nav.replaceChildren();
    if (state.recovery) {
      screen.replaceChildren(card(kicker('Read-only recovery'),el('h2','Storage needs attention'),
        p('Changes are locked. Close Life and check the recovery guide.'),
        ...(state.profile?[el('h3',state.profile.displayName),hint('Recovery view · revision '+state.revision),...state.memories.map(m=>p(m.claim))]:[hint('No validated copy available.')])));
      return;
    }
    if (!bridge) for(const label of Object.keys(views)) {
      const b=button(label,()=>go(label));
      if(label===page)b.setAttribute('aria-current','page');
      nav.append(b);
    }
    screen.replaceChildren(views[page]());
    pages.refresh();
  }
  if (bridge) {
    $('choices').hidden=false;
    $('chooseData').hidden=bridge.demoOnly;
    if (bridge.demoOnly) $('dataset').options[1].remove();
    $('codeHint').textContent='Each code works once and expires in two minutes.';
    const instructions=()=>{
      $('code').value=$('pairStatus').textContent=$('pairError').textContent='';
      const name=$('dataset').value==='demo'?'demo':'personal';
      $('instructions').textContent=bridge.temporary?
        'Temporary '+name+' data. Changes are cleared when Nexus closes.':
        'Open your local '+name+' data with a code from the window that started Nexus.';
    };
    $('dataset').onchange=instructions;
    instructions();
    $('requestCode').onclick=async()=>{
      instructions();
      $('requestCode').disabled=$('dataset').disabled=true;
      try {
        await leaving;
        await request('request-code',{dataset:$('dataset').value});
        $('pairStatus').textContent='Copy the latest code from the Nexus terminal and paste it below.';
        if (active) $('code').focus();
      } catch(e) { $('pairError').textContent=e.message; }
      finally { $('requestCode').disabled=$('dataset').disabled=false; }
    };
  }
  async function openSession() {
    const epoch=generation;
    try {
      await leaving;
      if (epoch!==generation || !active || !auth) return;
      await sync(true);
      if (epoch!==generation || !active || !auth) return;
      $('gate').hidden=true;$('lock').hidden=$('home').hidden=false;
      $('pairError').textContent=$('pairStatus').textContent=$('notice').textContent='';
      clearInterval(poll);
      poll=setInterval(()=>{ if (active && !document.hidden) sync().catch(e=>toast(e.message)); },6000);
    } catch(e) {
      if (epoch===generation) {
        request('logout',{}).catch(()=>{});
        locked(e.message);
      }
    }
  }
  $('pair').onsubmit=async e=>{
    e.preventDefault();
    if (!active || auth || $('requestCode').disabled) return;
    const code=$('code').value.trim().toLowerCase(), submit=e.target.querySelector('button[type=submit]');
    $('code').value='';
    $('pairError').textContent='Connecting…';
    submit.disabled=$('requestCode').disabled=$('dataset').disabled=true;
    try {
      auth=await request('pair',bridge?{code,dataset:$('dataset').value}:{code});
      await openSession();
    } catch(e) {locked(e.message);}
    finally {submit.disabled=$('requestCode').disabled=$('dataset').disabled=false;}
  };
  $('lock').onclick=()=>{
    if (!auth) return;
    leaving=request('logout',{}).catch(()=>{});
    locked('Tab locked. '+freshCode);
  };
  document.addEventListener('visibilitychange',()=>{if(active && auth && !document.hidden)sync().catch(e=>toast(e.message));});
  window.addEventListener('pagehide',()=>{
    if (!auth) return;
    request('logout',{},true).catch(()=>{});
    locked('Pair again to continue.');
  });
  return {
    lock:()=>$('lock').click(),
    navigate(to){if(active && state && !state.recovery && Object.hasOwn(views,to))go(to);},
    activate(next){
      if (next===active) return;
      active=next;
      if (!active) $('code').value='';
      if (!auth) return;
      if (active) {
        $('notice').textContent='Checking session…';
        openSession();
        return;
      }
      // Keep the tab paired. Suspend visible heartbeats, stop timers on
      // the server and invalidate outstanding previews and stale requests.
      generation++;
      clearInterval(poll);
      pages.suspend();
      root.querySelectorAll('dialog').forEach(d=>d.close());
      $('home').hidden=true;
      $('notice').textContent='';
      leaving=request('leave',{},true).catch(()=>{});
    }
  };
}

if (document.body.hasAttribute('data-life-standalone')) {
  if (location.pathname==='/life/index.html') location.replace('/#life');
  else mountLife();
}
