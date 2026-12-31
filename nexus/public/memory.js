'use strict';
(() => {
  const {node,button,row,input,select,panel,field,download,notify}=NX;
  const {dlg,head,body,note,open}=panel('Memory Center','mem-panel');
  const kinds={preference:'Preference',fact:'Fact',relationship:'Relationship',experience:'Experience',
    intention:'Open intention',identity:'Core identity',rule:'Standing rule'};
  const sources={owner:'Entered by you',dialogue:'From a solo message',import:'Imported',clone:'Local clone',correction:'Edited by you'};
  const labels={active:'Active',disabled:'Disabled',archived:'Archived',review:'Needs review'};
  const privileged=kind=>kind==='rule'||kind==='identity';
  const date=value=>new Date(value).toLocaleString();
  let info,view='Memory',busy=false,command;
  const activeAgent=()=>NX.context.state.studio.agents.find(a=>a.id===info.agentId);
  const small=text=>node('small',text);
  const line=text=>node('p',text);
  const card=(...children)=>{
    const el=node('div',null,'mem-card');
    el.append(...children);
    return el;
  };
  function status(message) { note.textContent=message; }
  function notice() {
    const state=NX.context.state;
    return state.warning || (state.persistent?'Saved on this computer.':'Temporary session. Changes disappear when Nexus stops.');
  }
  async function send(op,payload={},agentId=info?.agentId) {
    if (busy) throw Error('Wait for the current operation.');
    busy=true;
    body.inert=true;
    dlg.setAttribute('aria-busy','true');
    try {
      const result=await NX.context.api.post('memory',{agentId,op,...(op==='inspect'?{}:{revision:info.revision}),...payload});
      if (result.warning) throw Error(result.warning);
      return result;
    } finally {
      busy=false;
      body.inert=false;
      dlg.removeAttribute('aria-busy');
    }
  }
  async function inspect(agentId,tab='Memory') {
    info=await send('inspect',{},agentId);
    draw(tab);
  }
  async function change(op,payload,tab=view) {
    info=await send(op,payload);
    draw(tab);
    status(notice());
  }
  function summarize(p) {
    return p.paused?'Paused':(p.count+' active · '+(p.learn?'Suggestions on':'Suggestions off')+
      (p.group?' · Available in groups':' · Solo only'));
  }
  function scopeNotice() {
    const {paused,group}=info.profile;
    const audience=group?'direct and group replies':'direct replies only';
    return (paused?'When this profile resumes, approved':'Approved')+
      ' entries may be sent to this agent’s selected model for '+audience+'.';
  }
  head.insertBefore(button('Refresh',()=>inspect(info?.agentId || NX.context.state.studio.agents[0].id,view)),head.lastChild);
  function draw(tab=view) {
    view=tab;
    dlg.scrollTop=0;
    body.replaceChildren();
    status('');
    const {profile:p,profiles}=info;
    const agents=NX.context.state.studio.agents;
    const agent=select('Memory owner',agents.map(a=>[a.id,a.name+' · @'+a.handle]),info.agentId);
    const profile=select('Memory profile',profiles.map(a=>[a.profileId,a.name+(a.pending?' · '+a.pending+' to review':'')]),p.profileId);
    agent.onchange=async()=>{
      try {await inspect(agent.value);}
      catch(e) {agent.value=info.agentId;status(e.message);}
    };
    profile.onchange=async()=>{
      try {await change('select',{profileId:profile.value},'Memory');}
      catch(e) {profile.value=p.profileId;status(e.message);}
    };
    const controls=row(field('Agent',agent),field('Active profile',profile),button('+ Profile',createProfile));
    controls.classList.add('mem-switch');
    const tabs=row();
    tabs.classList.add('mem-tabs');
    for (const name of ['Memory','Review','Backups','Settings']) {
      const b=button(name+(name==='Review' && p.pending?' ('+p.pending+')':''),()=>draw(name));
      b.setAttribute('aria-pressed',String(view===name));
      tabs.append(b);
    }
    body.append(controls,small(summarize(p)+' · '+(NX.context.state.persistent?'Local':'Temporary')),tabs);
    if (view==='Backups') backups();
    else if (view==='Settings') settings();
    else list(view==='Review');
    if (NX.context.state.warning) status(NX.context.state.warning);
  }
  function createProfile() {
    const name=input('Profile name');name.maxLength=48;
    body.replaceChildren(node('h3','New profile · '+activeAgent().name),field('Profile name',name),
      line('Switch to a fresh set of notes and rules. It has its own chat context. Your agent, personality and global preferences stay the same.'),
      row(button('Cancel',()=>draw()),button('Create and switch',()=>change('createProfile',{name:name.value},'Memory'),'primary')));
    name.focus();
  }
  function settings() {
    const p=info.profile;
    const learn=input('Suggest memories',p.learn,'checkbox');
    const paused=input('Pause profile',p.paused,'checkbox');
    const group=input('Allow in group replies',p.group,'checkbox');
    const prefs=node('div',null,'mem-settings');
    prefs.append(field('Suggest memories from direct messages',learn),
      line('Local English and Chinese patterns look for preferences, names, plans and simple rules in direct Chat messages. Suggestions stay out of prompts until approved and expire after seven days. There is no extra model request.'),
      field('Allow this agent to use the profile in group replies',group),
      line('Other agents do not receive these notes. A reply may mention them. Nexus excludes memory-influenced replies from automatic follow-ups.'),
      field('Pause retrieval and learning',paused),
      line('This pauses profile notes, rules and assigned Studio notes. Global Personalization stays unchanged. The room’s Pause control also pauses global Personalization memory. Tone and other instructions stay separate.'),
      button('Save settings',()=>change('settings',{learn:learn.checked,group:group.checked,paused:paused.checked}),'primary'));
    body.append(prefs,node('h3','How context works'),
      line('Nexus ranks approved notes by word overlap, priority and recency. Each request can use up to five notes or 3,000 characters, plus separately approved identity and rules. Matching needs no embedding service.'),
      line('Manage the shared persona and model in Chat studio. Assigned Studio notes apply to the original profile. Private Studio notes stay out of groups. Model changes keep the same agent ID.'),
      row(button('Agent settings',()=>{dlg.close();NX.studio('agents');}),button('Studio notes',()=>{dlg.close();NX.studio('memories');})),
      line('Memory is stored in local readable history. Other tabs on this server can manage the same library. Avoid secrets. To edit these records without a model, type /memories, /remember text or /rule text in Chat.'));
    const name=input('Profile name',p.name);name.maxLength=48;
    const remove=op=>{
      const action=op==='resetProfile'?'Reset':'Delete';
      if (!confirm(action+' “'+p.name+'” and permanently remove its memory entries, earlier versions and snapshots? Previous conversations, Studio notes, other profiles and external copies remain.')) return;
      return change(op,{confirm:true},'Memory');
    };
    const controls=row(button('Reset profile',()=>remove('resetProfile'),'mem-destructive'));
    if (p.profileId!=='main') controls.append(button('Delete profile',()=>remove('deleteProfile'),'mem-destructive'));
    body.append(node('h3','Manage this profile'),row(field('Profile name',name),
      button('Rename',()=>change('renameProfile',{name:name.value}))),
      line('A reset starts a fresh context and turns off suggestions and group access. Deleting a profile switches to the original one. Unlock protected entries before either action.'),controls);
  }
  function tryRecall() {
    status('');
    const query=input('Sample message','','textarea');
    query.maxLength=16000;
    const group=input('Simulate a group message',false,'checkbox');
    const result=node('div');
    result.setAttribute('aria-live','polite');
    const run=button('Preview recall',async()=>{
      const {notes,rules}=await send('tryRecall',{text:query.value,group:group.checked});
      result.replaceChildren(node('h3','Profile notes · '+notes.length+' of 5'),
        ...notes.map(text=>card(node('div',text,'mem-text'))),
        node('h3','Rules and identity · '+rules.length),
        ...rules.map(text=>card(node('div',text,'mem-text'))));
      if (!notes.length && !rules.length) {
        result.append(line(info.profile.paused?'This profile is paused.':
          group.checked && !info.profile.group?'This profile is available in direct chats only.':
            'No approved entries match this sample.'));
      }
    },'primary');
    query.oninput=group.onchange=()=>result.replaceChildren();
    body.replaceChildren(node('h3',activeAgent().name+' · '+info.profile.name),
      line('See what this profile alone would contribute. This local preview sends nothing to a provider and saves no message. It excludes Studio notes, Personalization, recent chats and room settings.'),
      field('Sample message',query),field('Simulate a group message',group),
      row(button('Back',()=>draw()),run),result);
    query.focus();
  }
  function list(pending) {
    const search=input('Search this profile','','search');
    const kind=select('Memory type',[['','All types'],...Object.entries(kinds)]);
    const state=select('State',[['active','Active'],['disabled','Disabled'],['archived','Archived'],['','All saved']]);
    const filters=row(search,kind);
    if (!pending) filters.append(state);
    const cards=node('div',null,'mem-stack');
    if (pending) body.append(line('Review proposed memories before they become usable. Imported items never activate automatically.'));
    else body.append(row(button('+ Memory',()=>edit(),'primary'),button('+ Rule',()=>edit(null,{kind:'rule'})),
      button('Try recall',tryRecall),
      ...(NX.recap?[button('Recap a chat',()=>NX.recap(info,draft=>edit(null,{kind:'experience',text:draft})))]:[]),
      button('Suggestion settings',()=>draw('Settings'))));
    body.append(filters,cards);
    function show() {
      const term=search.value.toLowerCase().trim();
      const items=info.items.filter(e=>(pending?e.status==='review':e.status!=='review'&&(!state.value||e.status===state.value)) &&
        (!kind.value || kind.value===e.kind) && (e.text+' '+e.topic).toLowerCase().includes(term))
        .sort((a,b)=>Number(b.pinned)-Number(a.pinned) || b.updated.localeCompare(a.updated));
      cards.replaceChildren();
      if (!items.length) {
        cards.append(card(node('strong',term || kind.value?'No matches':pending?'All caught up':'No entries here yet'),
          line(pending?'Suggestions and imported memories will appear here.':'Create a memory or enable suggestions. Rules and memories belong to this specific agent and profile.')));
        return;
      }
      for (const e of items) {
        const meta=row(node('strong',(e.pinned?'★ ':'')+kinds[e.kind]),small(e.topic),small(e.locked?'Locked':labels[e.status]));
        const content=node('div',e.text,'mem-text');
        const details=row(small(sources[e.source]+' · '+date(e.updated)),button(pending?'Review':'Details',()=>detail(e)));
        if (e.conflict) meta.append(node('small','Topic conflict','mem-conflict'));
        cards.append(card(meta,content,details));
      }
    }
    search.oninput=kind.onchange=state.onchange=show;
    show();
  }
  function edit(old=null,initial=old || {},localCommand=false) {
    status('');
    const kind=select('Type',Object.entries(kinds),initial.kind || 'preference');
    const topic=input('Topic',initial.topic||'');
    topic.maxLength=60;
    const text=input('Entry',initial.text||'','textarea');text.maxLength=640;
    const pinned=input('Pin',old?.pinned||false,'checkbox');
    const expiry=select('Retention',[...(old?[['','Keep current expiry']]:[]),['0','Until forgotten'],['1','One day'],['7','Seven days'],['30','Thirty days'],['90','Ninety days']]);
    const suggestion=old?.status==='review' && old.chatId;
    const authorize=input('Confirm instruction',false,'checkbox');
    const approve=field('Treat this as an instruction governing this agent’s replies',authorize);
    const authorizing=()=>privileged(kind.value)&&old?.status!=='review';
    kind.onchange=()=>{approve.hidden=!authorizing();authorize.checked=false;};
    kind.onchange();
    const save=button(old?.status==='review'?'Update proposal':'Save',async()=>{
      if (authorizing()&&!authorize.checked) throw Error('Review and approve the instruction before saving.');
      const data={text:text.value,kind:kind.value,topic:topic.value,pinned:pinned.checked,authorize:authorize.checked};
      if (!suggestion && expiry.value!=='') data.days=Number(expiry.value);
      if (old) data.id=old.id;
      await change('save',data,old?.status==='review'?'Review':'Memory');
      if (localCommand && command) {
        const box=document.getElementById('room-text');
        if (box.value===command) {box.value='';box.dispatchEvent(new Event('input',{bubbles:true}));}
        command=null;
      }
      if (info.items.some(e=>e.status==='review' && e.text===data.text.trim()))
        status(notice()+' Review the proposal before it can be used.');
    },'primary');
    body.replaceChildren(node('h3',activeAgent().name+' · '+info.profile.name),
      field('Type',kind),field('Text · up to 640 characters',text),field('Topic · use the same topic to flag conflicts',topic),
      suggestion?line('This proposal expires '+date(old.expires)+'. Adjust its retention after approval.'):field('Retention',expiry),
      field('Pin this entry',pinned),approve,
      line(scopeNotice()+' Use a separate profile to isolate a topic.'),
      row(button('Cancel',()=>old?detail(old):draw()),save));
    text.focus();
  }
  function detail(e) {
    status('');
    const pending=e.status==='review';
    const back=button('Back',()=>draw());
    const options=row(back);
    body.replaceChildren(node('h3',kinds[e.kind]+' · '+(e.topic||labels[e.status])),
      card(node('div',e.text,'mem-text'),
        line(e.priority+' · '+labels[e.status]+' · '+sources[e.source]+(e.confirmed?' · Approved':' · Unconfirmed')),
        small('Created '+date(e.created)+' · Updated '+date(e.updated)+(e.expires?' · Expires '+date(e.expires):''))));
    if (e.chatId) {
      const chat=NX.context.state.chats.find(c=>c.id===e.chatId);
      const exists=chat && [...chat.history,chat].some(t=>t.turnId===e.turnId);
      body.append(line('Seen '+e.occurrences+' time'+(e.occurrences===1?'':'s')+'. Repetition does not confirm a claim.'));
      if (exists) body.append(button('Open source chat',async()=>{
        dlg.close();
        await NX.context.api.select(e.chatId);
        const section=[...document.querySelectorAll('#room-messages section')].find(el=>el.dataset.turn===e.turnId);
        section?.scrollIntoView({block:'center'});
      }));
      else body.append(line('The source message is unavailable.'));
    }
    if (pending) {
      const prior=info.items.find(item=>item.id===e.conflict);
      if (prior) body.append(card(node('strong','Current entry · '+(prior.locked?'locked':'will be archived on replacement')),line(prior.text)));
      const authorize=input('Approve behavioral instruction',false,'checkbox');
      if (privileged(e.kind)) body.append(field('I approve this instruction for future replies',authorize));
      body.append(line(scopeNotice()+' Recheck imported text. Dialogue suggestions become permanent when approved. Imported entries keep their shown expiry.'));
      const approve=button(prior?'Approve and archive prior':'Approve',async()=>{
        if (privileged(e.kind)&&!authorize.checked) throw Error('Review and approve the instruction.');
        if (prior && !confirm('Archive the existing entry and use this one instead?')) return;
        await change('approve',{id:e.id,authorize:authorize.checked,replace:!!prior});
      },'primary');
      approve.disabled=!!prior?.locked;
      options.append(approve);
    }
    if (!e.locked) {
      options.append(button('Edit',()=>edit(e)));
      if (!pending) {
        for (const [key,label] of [['active','Enable'],['disabled','Disable'],['archived','Archive']]) {
          if (e.status!==key) options.append(button(label,()=>change('status',{id:e.id,status:key})));
        }
      }
      options.append(button(pending?'Discard':'Forget',()=>{
        if (confirm('Remove this entry and its versions from this profile and its snapshots? A local text fingerprint prevents repeat suggestions and imports. Prior messages, exports and already sent text remain.')) {
          return change('forget',{id:e.id,confirm:true});
        }
      },'mem-destructive'));
    }
    if (e.status==='active') options.append(button(e.locked?'Unlock':'Lock',()=>{
      if (e.locked && !confirm('Allow changes to this protected entry?')) return;
      if (!e.locked && e.expires && !confirm('Lock permanently and remove its expiration?')) return;
      return change('lock',{id:e.id,locked:!e.locked});
    }));
    body.append(options);
    if (e.history.length) body.append(node('h3','Earlier versions'));
    for (const old of e.history) {
      const previous=card(small(date(old.updated)+' · '+labels[old.status]),line(old.text));
      if (!e.locked) previous.append(button('Use as draft',()=>edit(e,old)));
      body.append(previous);
    }
  }
  function preview(kind,payload,result) {
    dlg.scrollTop=0;
    const {preview}=result;
    const importing=kind==='import';
    body.replaceChildren(node('h3',preview.name),
      line(importing?'Imported entries require review. No instructions or access settings activate automatically.':
        'Restore this snapshot over the current entries. Your learning and sharing settings will stay the same. Review all instructions and notes before replacing.'),
      small(preview.items.length+' entries'+(preview.skipped?' · '+preview.skipped+' duplicates, expired or forgotten entries skipped':'')));
    for (const e of preview.items) body.append(card(node('strong',kinds[e.kind]+' · '+(importing?'Needs review':labels[e.status])),line(e.text)));
    const proceed=button(importing?'Import for review':'Restore snapshot',()=>{
      if (!importing && !confirm('Replace the current entries with these versions? A rollback copy will be saved.')) return;
      return change(kind,{...payload,confirm:true},importing?'Review':'Memory');
    },'primary');
    if (importing && !preview.items.length) proceed.disabled=true;
    body.append(row(button('Cancel',()=>draw()),proceed));
  }
  function createAgent(preview=null,payload={}) {
    dlg.scrollTop=0;
    const importing=!!preview;
    const source=preview?.display || activeAgent();
    const name=input('Agent name',importing?source.name:(source.name.slice(0,53)+' copy'));
    const avatar=input('Avatar',source.avatar);
    const color=input('Color',source.color,'color');
    name.maxLength=60;
    avatar.maxLength=8;
    body.replaceChildren(node('h3',importing?'Restore as a new agent':'Clone this agent'),
      line('This creates a separate, disabled agent with a new ID and handle. It has no account binding, shared notes or group membership. Review the provider in Chat studio before enabling it.'),
      row(field('Name',name),field('Avatar',avatar),field('Color',color)));
    const approve=input('Approve imported behavior',false,'checkbox');
    if (importing) {
      body.append(line('Imported agents start on the Gemini setting. Review the following behavior before opting in. Leaving the checkbox off skips it entirely.'));
      for (const [fieldName,value] of Object.entries(preview.behavior)) {
        if (value) body.append(card(node('strong',fieldName),node('div',value,'mem-text')));
      }
      body.append(field('Include the above role, style and personality instructions',approve),
        node('h3',preview.name+' · '+preview.items.length+' entries for review'),
        line('Each imported entry, including identity and rules, needs separate approval in Review.'));
      for (const item of preview.items) body.append(card(node('strong',kinds[item.kind]),line(item.text)));
    } else {
      body.append(line('Copy the current local personality, role, instructions and '+info.profile.count+' approved entries in '+info.profile.name+'. The clone has its own copies of these memories. Suggestions and group access start off. Conversation history, earlier versions and other profiles stay with the original.'));
    }
    body.append(row(button('Cancel',()=>draw()),button(importing?'Create disabled agent':'Create disabled clone',async()=>{
      const display={name:name.value,avatar:avatar.value,color:color.value};
      const result=await send(importing?'importAgent':'clone',{display,confirm:true,...payload,
        ...(importing?{authorize:approve.checked}:{})});
      const agent=result.createdAgent;
      body.replaceChildren(node('h3',agent.name+' · @'+agent.handle),
        line('Created a disabled agent. '+notice()),
        row(button('Open memories',()=>NX.memoryCenter(agent.id),'primary'),
          button('Chat studio',()=>{dlg.close();NX.studio('agents');})));
      status('');
    },'primary')));
  }
  function backups() {
    const file=input('Memory package','','file');
    file.accept='.json,application/json';
    file.hidden=true;
    file.onchange=async()=>{
      try {
        const document=file.files[0];
        if (!document || document.size>1_400_000) throw Error('Choose a Nexus agent or memory package under 1.4 MB.');
        const payload={package:JSON.parse(await document.text())};
        if (payload.package?.format==='nexus-agent') {
          const {preview:checked}=await send('previewAgent',payload);
          createAgent(checked,payload);
        } else preview('import',payload,await send('previewImport',payload));
      } catch(e) { status(e instanceof SyntaxError?'This JSON file is invalid.':e.message); }
      finally { file.value=''; }
    };
    body.append(node('h3','Portable agent'),
      line('Agent JSON includes appearance, personality, role, instructions and active entries for the current profile. It excludes chat history, accounts, models and sharing settings. A local clone copies approved behavior to an independent disabled agent.'),
      row(button('Export agent JSON',async()=>{
        const result=await send('exportAgent');
        download('nexus-agent.json',new Blob([JSON.stringify(result.package,null,2)],{type:'application/json'}));
        status('Export requested. Check your browser downloads.');
      }),button('Clone agent',()=>createAgent())),
      node('h3','Portable memory'),
      line('Export this profile’s active entries as a readable JSON file. This includes private notes and rules. The package excludes conversations, other profiles, provider settings and credentials.'),
      row(button('Export memory JSON',async()=>{
        const result=await send('export');
        download('nexus-memory.json',new Blob([JSON.stringify(result.package,null,2)],{type:'application/json'}));
        status('Export requested. Check your browser downloads.');
      }),button('Import either JSON…',()=>file.click()),file),
      node('h3','Local snapshots'),
      line('This profile keeps its six latest snapshots, including automatic copies before imports, restores and the first content edit each day (UTC) when entries exist. These copies share the local history file. Use Export for a separate backup.'),
      button('Take snapshot',()=>change('snapshot',{}),'primary'));
    for (const s of info.snapshots) body.append(card(row(node('strong',s.label),
      small(s.count+' entries · '+date(s.created)),button('Preview',async()=>{
        const payload={id:s.id};
        preview('restore',payload,await send('previewRestore',payload));
      }))));
  }
  NX.memoryHint=(targets,state,room,mode)=>{
    if (room?.pause || !state.memory) return '';
    const solo=targets.length===1 && ['gpt','gemini','manual'].includes(mode);
    const profiles=state.memory.active.filter(p=>targets.some(a=>a.id===p.agentId));
    const parts=[];
    if (profiles.some(p=>!p.paused && p.count && (solo || p.group))) parts.push('Profile memory on');
    if (solo && profiles.some(p=>!p.paused && p.learn)) parts.push('Suggestions on');
    if (state.memory.pending) parts.push(state.memory.pending+' to review');
    return parts.join(' · ');
  };
  NX.memoryCenter=async agentId=>{
    const {state,connected}=NX.context;
    if (!state.memory || !connected) return notify('Connect to the updated Nexus server to manage memories.');
    if (agentId && !state.studio.agents.some(a=>a.id===agentId)) return notify('This agent is unavailable. Refresh and try again.');
    const agent=state.studio.agents.find(a=>a.id===agentId) ||
      state.studio.agents.find(a=>state.memory.active.some(p=>p.pending && p.agentId===a.id)) || state.studio.agents[0];
    command=null;
    open();body.replaceChildren(line('Opening local profile…'));
    try {await inspect(agent.id);}
    catch(e){status(e.message);}
  };

  // Only exact local slash commands are intercepted. This listener runs before
  // Chat checks provider credentials for Enter or the Send button.
  NX.memoryCommand=raw=>/^((?:@[\w-]+[\s,:，：]+)*)\/(memories|rule|remember)(?![\p{L}\p{N}_-])([\s\S]*)$/iu.exec(raw.trim());
  document.addEventListener('submit',async event=>{
    if (event.target.id!=='room-form') return;
    const box=document.getElementById('room-text');
    const raw=box.value;
    const match=NX.memoryCommand(raw);
    if (!match) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!NX.context?.state.memory || !NX.context.connected) return notify('Memory is unavailable.');
    const target=document.querySelector('[data-target][aria-pressed=true]')?.dataset.target;
    const handles=match[1].match(/@[\w-]+/gu) || [];
    if (handles.length>1) return notify('Choose only one @handle for a local memory command.');
    const handle=handles[0]?.slice(1).toLowerCase();
    const agents=NX.context.state.studio.agents;
    const agent=handle?agents.find(a=>a.handle===(handle==='chatgpt'?'gpt':handle)):agents.find(a=>a.id===target);
    if (handle && !agent) return notify('Unknown agent. Check the @handle.');
    const action=match[2].toLowerCase();
    if (action==='memories') {
      if (/[^\p{P}\s]/u.test(match[3])) return notify('Use /memories by itself. Your draft was kept.');
      await NX.memoryCenter(agent?.id);
      if (box.value===raw) {box.value='';box.dispatchEvent(new Event('input',{bubbles:true}));}
      return;
    }
    const value=match[3].replace(/^[,:，：]\s*/u,'').trim();
    if (value.length>640) return notify('Shorten the entry to 640 characters.');
    const draft=async id=>{
      await inspect(id);
      command=raw;
      edit(null,{text:value,kind:action==='rule'?'rule':'preference'},true);
    };
    open();
    if (agent) {
      try { await draft(agent.id); } catch(e) {status(e.message);}
    } else {
      body.replaceChildren(node('h3','Choose one memory owner'),line('This local command does not send a conversation message.'),
        row(...agents.map(a=>button(a.name+' · @'+a.handle,()=>draft(a.id)))));
    }
  },true);
})();
