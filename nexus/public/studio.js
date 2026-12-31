'use strict';
(() => {
  const {node,button,row,input,field,select,panel,notify,pref,download}=NX;
  const {dlg,body,note,open}=panel('Chat studio','nx-studio');
  const tabs={room:'Group',agents:'Agents',memories:'Memory',styles:'Personalities',view:'Appearance'};
  const navigation=row(), main=node('div');
  body.append(navigation,main);
  let data,room,id,tab;
  const byId=(kind,id)=>data[kind].find(r=>r.id===id);
  const choices=(kind)=>data[kind].map(r=>[r.id,r.name]);
  const when=v=>new Date(v).toLocaleString();
  const dateInput=v=>v?new Date(Date.parse(v)-new Date(v).getTimezoneOffset()*60000).toISOString().slice(0,16):'';
  const current=()=>NX.context.state.chats.find(c=>c.id===id);
  const nameOf=a=>a.name+' · @'+a.handle;
  const flags=r=>r.archived?'Archived':!r.enabled?'Disabled':r.expires && Date.parse(r.expires)<=Date.now()?'Expired':'Enabled';
  const provider=a=>{
    const {plan,simulated}=NX.context.state;
    if (a.provider==='gemini' || simulated) return (a.provider==='gpt'?'GPT':'Gemini')+' · Simulated locally';
    const binding=a.account ?? plan?.active;
    const grant=plan?.sessions?.find(s=>s.index===binding);
    return 'ChatGPT plan · '+(plan?.accounts[binding]||'Current account')+' · '+
      (grant ? (grant.paused?'Paused':a.model || grant.model || 'No model'):'Sign-in required');
  };
  function go(to) {
    tab=to;
    note.textContent='';
    navigation.replaceChildren();
    for (const [k,label] of Object.entries(tabs)) {
      const b=button(label,()=>go(k));
      b.setAttribute('aria-pressed',String(tab===k));
      navigation.append(b);
    }
    main.replaceChildren();
    if (tab==='room') return group();
    if (tab==='view') return appearance();
    list();
  }
  async function saveItem(op,item) {
    const result=await NX.context.api.post('studio',{op,item,kind:tab});
    data=result.studio;
    go(tab);
    notify(result.warning || (op==='delete'?'Deleted.':'Saved.'));
  }
  function list() {
    const search=input('Search '+tabs[tab].toLowerCase(),'','search');
    const cards=node('div',null,'nx-cards');
    const actions=row(search,button('Create',()=>edit({}),'primary'));
    if (tab==='memories') {
      actions.append(button('Import JSON',()=>{
        const picker=input('Memory JSON','','file');
        picker.accept='.json';
        picker.onchange=async()=>{
          try {
            const file=picker.files[0];
            if (file.size>50000) throw Error();
            const {name,notes}=JSON.parse(await file.text());
            if (typeof name!=='string'||typeof notes!=='string') throw Error();
            edit({name,notes,enabled:false,access:[]});
          } catch {notify('Choose a Nexus memory JSON file under 50 KB.');}
        };
        picker.click();
      }));
      main.append(node('p','Local notes are written by you. Private notes apply only to a direct request to their assigned agent. Shared notes can reach the selected agents in groups. Their replies stay visible to you and are excluded from automatic follow-ups. Personalization in the sidebar applies across Chat.'));
    }
    if (tab==='agents') main.append(node('p','Agents have no tools or filesystem access. Sign in or switch accounts in Connections. Bind agents to connected accounts or use the selected account.'));
    main.append(actions,cards);
    search.oninput=()=>{
      cards.replaceChildren();
      for (const r of [...data[tab]].sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned))) {
        const allowed=r.access?.map(k=>byId('agents',k)?.name).join(', ');
        const description=tab==='agents'?provider(r):tab==='styles'?r.instructions:r.scope+' · '+(allowed||'No recipients');
        if (![r.name,r.handle,r.notes,r.instructions,description].join(' ').toLowerCase().includes(search.value.toLowerCase())) continue;
        const card=node('div',null,'nx-card');
        const controls=row(button('Edit',()=>edit(r)),button('Duplicate',()=>edit({...r,id:undefined,
          name:r.name.slice(0,52)+' copy',handle:'',access:[],enabled:false})),
          button(r.archived?'Restore':'Archive',()=>saveItem('save',{...r,archived:!r.archived})),
          button('Export',()=>download(tab+'.json',new Blob([JSON.stringify(r,null,2)],{type:'application/json'}))));
        if (!['gpt','gemini'].includes(r.id)) controls.append(button('Delete',()=>{
          const loss=tab==='agents'?' This removes all of this agent’s profiles, locked entries, rules and memory snapshots.':'';
          if (confirm('Permanently delete '+r.name+'?'+loss+' Prior messages will remain.')) return saveItem('delete',{id:r.id});
        }));
        card.append(node('strong',(r.pinned?'★ ':'')+(r.handle?nameOf(r):r.name)),node('p',flags(r)+' · '+description.slice(0,180)));
        if (tab==='memories') card.append(node('p',r.notes.slice(0,140)),node('small','You · Created '+when(r.created)+' · Updated '+when(r.updated)+(r.expires?' · Expires '+when(r.expires):'')));
        if (tab==='agents') card.append(node('small','Assigned notes · '+(data.memories.filter(m=>m.access.includes(r.id)).map(m=>m.name).join(', ')||'None')));
        card.append(controls);cards.append(card);
      }
      if (!cards.childElementCount) cards.append(node('p','No matches. Create a new entry above.'));
    };
    search.oninput();
  }
  function edit(r) {
    const {state,api}=NX.context, {plan}=state;
    const form=node('div',null,'nx-grid'), controls={};
    main.replaceChildren(node('h3',(r.id?'Edit':'Create')+' · '+tabs[tab]),form);
    function add(key,title,initial='',type='text',values) {
      const value=r[key] ?? initial;
      const c=values?select(title,values,value):input(title,value,type);
      controls[key]=c;
      form.append(field(title,c));
      if (type==='textarea') c.parentElement.classList.add('nx-wide');
      return c;
    }
    add('name','Name').maxLength=60;
    add('enabled','Enabled',true,'checkbox');
    let read=()=>({});
    if (tab==='agents') {
      const fixed=['gpt','gemini'].includes(r.id);
      add('handle','Handle without @').disabled=fixed;
      const providerField=add('provider','Provider','gpt','',[['gpt','ChatGPT plan'],['gemini','Gemini · Simulation']]);
      providerField.disabled=fixed;

      const accounts=[['','Use selected account'],...(plan?.accounts||[]).map((label,i)=>[i,label])];
      if (r.account!=null&&!plan?.accounts[r.account]) accounts.push([r.account,'Unavailable account']);
      const account=add('account','ChatGPT account','','',accounts);
      const model=add('model','ChatGPT model','','',[]);
      function models(value) {
        const binding=account.value===''?plan?.active:Number(account.value);
        const grant=plan?.sessions?.find(s=>s.index===binding);
        model.replaceChildren(new Option('Current selection',''),...(grant?.models||[]).map(m=>new Option(m.label,m.id)));
        if (value && !grant?.models.some(m=>m.id===value)) model.add(new Option(value+' · unavailable',value));
        model.value=value||'';
      }
      account.onchange=()=>models(model.value);
      models(r.model);
      providerField.onchange=()=>{ account.disabled=model.disabled=providerField.value!=='gpt'; };
      providerField.onchange();
      add('role','Role').maxLength=80;
      add('persona','Personality','','',[['','None'],...choices('styles')]);
      add('style','Reply style').maxLength=200;
      add('avatar','Avatar · initials or emoji').maxLength=8;
      add('color','Identity color','#4260aa','color');
      add('observer','Silent until mentioned',false,'checkbox');
      add('instructions','Agent instructions','','textarea').maxLength=3000;
      read=()=>({account:account.value===''?null:Number(account.value)});
    } else if (tab==='styles') {
      add('instructions','Tone, language, structure and behavior','','textarea').maxLength=3000;
    } else {
      const scope=add('scope','Scope','private','',[['private','Private · direct chats only'],['shared','Shared'],['user','User preferences'],
        ['chat','Conversation'],['project','Project'],['temporary','Temporary · until server stops']]);
      add('pinned','Pin to top',false,'checkbox');
      const owner=select('Scope target',[]);
      form.append(field('Scope target',owner));
      scope.onchange=()=>{
        const project=scope.value==='project';
        owner.parentElement.hidden=!['project','chat'].includes(scope.value);
        const rows=project?state.projects:state.chats.filter(c=>c.space==='chat'&&c.location!=='trash');
        owner.replaceChildren(new Option('Select…',''),...rows.map(v=>new Option(project?v.name:api.title(v).slice(0,55),v.id)));
        owner.value=(scope.value===r.scope?r.owner:project?current()?.projectId:id)||'';
      };
      scope.onchange();
      const expiry=input('Expires',dateInput(r.expires),'datetime-local');
      form.append(field('Expires · local time',expiry));
      add('notes','Memory content','','textarea').maxLength=6000;
      const access=data.agents.map(a=>[a.id,input(a.name,r.access?.includes(a.id) || false,'checkbox')]);
      main.append(node('h3','Allowed agents'),row(...access.map(([id,c])=>field(nameOf(byId('agents',id)),c))));
      read=()=>({owner:owner.value || null,expires:expiry.value?new Date(expiry.value).toISOString():'',
        access:access.filter(([,c])=>c.checked).map(([id])=>id)});
    }
    main.append(row(button('Back',()=>go(tab)),button('Save',async(e,b)=>{
      const props=Object.fromEntries(Object.entries(controls).map(([k,c])=>[k,c.type==='checkbox'?c.checked:c.value]));
      b.disabled=true;
      try { await saveItem('save',{id:r.id,archived:r.archived,...props,...read()}); }
      finally { b.disabled=false; }
    },'primary')));
  }
  function group() {
    const {api}=NX.context;
    if (!id) {
      main.append(node('p','Create a Chat conversation to choose its members.'),button('Create group chat',async()=>{
        if (api.space!=='chat') api.switchPage('chat');
        id=await api.create();room=structuredClone(NX.context.state.defaultRoom);go('room');
      },'primary'));
      return;
    }
    const members=node('div'), settings=node('div',null,'nx-grid');
    const instructions=input('Group instructions',room.instructions,'textarea');
    instructions.maxLength=2000;
    const pause=input('Pause memory',room.pause,'checkbox');
    const limits=[['rounds','Rounds',1,2],['concurrent','Simultaneous replies',1,4],['seconds','Time limit in seconds',15,3600],
      ['followups','Automatic follow-ups',0,8],['responses','Total replies',1,16]];
    const numbers=limits.map(([key,label,min,max])=>{
      const control=input(label,room[key],'number');
      control.min=min;control.max=max;
      settings.append(field(label+' ('+min+'–'+max+')',control));
      return [key,control];
    });
    function draw() {
      const keys=room.members.filter(k=>byId('agents',k));
      room.members=keys;
      members.replaceChildren();
      for (const [i,key] of keys.entries()) {
        const agent=byId('agents',key);
        const muted=room.muted.includes(key);
        const notes=NexusRouting.memories(data,{...room,pause:pause.checked},id,current()?.projectId,key);
        const card=node('div',null,'nx-card');
        const controls=row(button(muted?'Unmute':'Mute',()=>{
          room.muted=muted?room.muted.filter(k=>k!==key):[...room.muted,key];draw();
        }),button('Remove',()=>{room.members=keys.filter(k=>k!==key);draw();}));
        if (i) controls.append(button('Move up',()=>{keys.splice(i,1);keys.splice(i-1,0,key);draw();}));
        card.append(node('strong',(i+1)+'. '+nameOf(agent)),node('p',provider(agent)+' · '+flags(agent)+(muted?' · Muted':agent.observer?' · Observer':'')),
          node('small','Eligible notes · '+(notes.map(m=>m.name).join(', ')||'None')),controls);
        members.append(card);
      }
      const missing=choices('agents').filter(([k])=>!keys.includes(k));
      if (missing.length) {
        const agent=select('Add agent',missing);
        members.append(row(agent,button('Add member',()=>{keys.push(agent.value);draw();})));
      }
    }
    pause.onchange=draw;
    draw();
    main.append(node('h3',api.title(current()).slice(0,72)),node('p','The first member leads Supervisor and writes the consensus. Mention one or more agents with @handles. Group settings apply after saving.'),
      members,field('Group instructions',instructions),field('Pause memory for this group',pause),settings,
      row(button('Save group',async()=>{
        room.muted=room.muted.filter(k=>room.members.includes(k));
        for (const [k,c] of numbers) room[k]=Number(c.value);
        room.pause=pause.checked;room.instructions=instructions.value;
        const result=await api.post('room',{id,room});
        if (result.warning) notify(result.warning);
        else dlg.close();
      },'primary')));
  }
  function theme() {
    document.body.classList.toggle('nx-night',pref('theme')==='Dark');
    document.body.classList.toggle('nx-dense',pref('spacing')==='Compact');
    document.body.classList.toggle('nx-hide-model',pref('models')==='Hide');
    document.documentElement.style.setProperty('--nx-size',(({Small:14,Large:18})[pref('font')] || 16)+'px');
  }
  function appearance() {
    for (const [k,title,opts] of [['theme','Chat theme',['Light','Dark']],['font','Message text',['Medium','Small','Large']],
      ['spacing','Spacing',['Comfortable','Compact']],['models','Model names',['Show','Hide']]]) {
      const c=select(title,opts.map(v=>[v,v]),pref(k)||opts[0]);
      c.onchange=()=>{pref(k,c.value);theme();};
      main.append(field(title,c));
    }
  }
  theme();
  NX.studio=(to='room')=>{
    const {state,entry}=NX.context;
    data=state.studio;id=entry?.space==='chat'?entry.id:null;
    room=structuredClone(entry?.room || state.defaultRoom);
    open();go(to);
  };
})();
