'use strict';
(() => {
  const {node,button,row,input,field,select,panel,notify,pref} = NX;
  const {dlg,body,open} = panel('Tasks','nx-tasks');
  const trigger=document.getElementById('nx-tasks'), badge=trigger.querySelector('span');
  const search=input('Find a task','','search');
  const scope=select('Task source',[['all','All sources'],['nexus','Nexus'],['external','Local Codex'],['active','Needs attention / active']]);
  const watch=input('Watch local Codex',pref('watch')==='yes','checkbox');
  const list=node('div',null,'nx-list'), detail=node('div',null,'nx-detail'), layout=node('div',null,'nx-split');
  const status=node('p'), history=new Map(), unread=new Set(), notices=[];
  let external=[], selected, refreshing=false, monitored, stamp, stale=false;
  function event(key,label,value) {
    const before=history.get(key);
    if (before && before!==value && ['Completed','Failed','Awaiting approval','Approval requested','System error','completed','failed','interrupted'].includes(value)) {
      const message=label.slice(0,50)+' · '+value;
      notices.unshift(message);
      notices.length=Math.min(notices.length,12);
      if (NX.context.api.selected!==key) unread.add(key);
      if (!dlg.open && (NX.context.api.selected!==key || value!=='Completed')) notify(message);
    }
    history.set(key,value);
  }
  async function refresh() {
    if (!watch.checked || refreshing || !NX.context.connected || NX.context.state.simulated) return;
    refreshing=true;
    status.textContent='Checking local records…';
    try {
      const {tasks}=await NX.context.api.post('tasks',{});
      if (!watch.checked) return;
      external=tasks;
      stale=false;
      for (const t of tasks) event(t.id,t.name,t.state);
      if (tasks.some(t=>t.id===selected)) await inspect(selected);
      status.textContent='Local records checked '+new Date().toLocaleTimeString()+' · Up to 50 recent threads';
    } catch(e) { stale=true;status.textContent='Last check failed. Showing cached data. '+e.message; }
    finally {refreshing=false;render();}
  }
  async function inspect(key) {
    try {
      const turn=await NX.context.api.post('tasks',{detail:key});
      if (!watch.checked || key!==selected) return;
      monitored={key,turn};
      event('last-'+key,'Selected Codex turn',turn.status);
    } catch {monitored=null;status.textContent='Latest turn unavailable.';}
  }
  function time(ms) { return ms ? new Date(ms).toLocaleString() : 'Unknown'; }
  function duration(ms) { return ms==null?'Unavailable':Math.round(ms/1000)+'s'; }
  function render() {
    const {state,api,connected}=NX.context;
    badge.textContent=unread.size || '';
    if (!dlg.open) return;
    const local=state.chats.filter(c=>c.turnId && c.location!=='trash').map(c=>({id:c.id,local:c,
      name:api.title(c),origin:c.space==='chat'?'Chat':c.provider,state:connected?c.status:'Status unknown',
      updated:Date.parse(c.timestamp||c.updatedAt),started:Date.parse(c.timestamp)}));
    const items=[...local,...external].sort((a,b)=>b.updated-a.updated).filter(t=>
      (scope.value==='all' || (scope.value==='nexus' && t.local) || (scope.value==='external' && !t.local) ||
        (scope.value==='active' && (t.local?api.active(t.local):['Active','Approval requested'].includes(t.state)))) &&
      [t.name,t.origin,t.project,t.state].join(' ').toLowerCase().includes(search.value.toLowerCase()));
    const scroll=list.scrollTop;
    list.replaceChildren();
    for (const t of items) {
      const b=button('',async()=>{
        selected=t.id;unread.delete(t.id);render();
        if (!t.local) { await inspect(t.id);render(); }
      });
      b.append(node('strong',(unread.has(t.id)?'• ':'')+t.name.slice(0,80)),node('small',t.origin+' · '+t.state));
      b.setAttribute('aria-pressed',String(t.id===selected));
      list.append(b);
    }
    if (!items.length) list.append(node('p','No matching tasks.'));
    list.scrollTop=scroll;
    const t=items.find(t=>t.id===selected);
    detail.replaceChildren();
    if (!t) {
      detail.append(node('h3','Activity'),node('p','Choose a task to inspect it. External threads are read-only. Live progress and account identity may be unavailable.'));
      for (const text of notices) detail.append(node('p',text));
      return;
    }
    detail.append(node('h3',t.name),node('p',t.origin+' · '+t.state+(!t.local && stale?' · stale':'')),
      node('p','Started '+time(t.started)+' · Updated '+time(t.updated)));
    const c=t.local;
    if (c) {
      const actions=row(button('Open conversation',async()=>{dlg.close();await api.select(c.id);}));
      if (api.active(c)) actions.append(button('Stop task',()=>api.post('stop',{id:c.id,turnId:c.turnId})));
      detail.append(actions,node('p','Duration '+duration(c.elapsedMs)),node('p',c.task),node('pre',[c.error,c.tools,c.assistant].filter(Boolean).join('\n').slice(-6000)));
    } else {
      detail.append(node('p',[t.project,t.branch].filter(Boolean).join(' · ')));
      const turn=monitored?.key===t.id && monitored.turn;
      if (turn) detail.append(node('h3','Last recorded turn'),node('p',turn.status+' · '+duration(turn.duration)),
        node('pre',turn.events.join('\n') || 'No activity details available.'));
      else detail.append(node('p','No turn details yet.'));
    }
  }
  trigger.onclick=()=>{
    open();
    watch.disabled=NX.context.state.simulated;
    status.textContent=watch.disabled?'Demo only · external discovery disabled':'';
    render();refresh();
  };
  watch.onchange=()=>{
    pref('watch',watch.checked?'yes':'no');
    if (watch.checked) refresh();
    else {external=[];monitored=null;status.textContent='';render();}
  };
  search.oninput=scope.onchange=render;
  layout.append(list,detail);
  body.append(row(search,scope,button('Refresh',refresh)),row(field('Watch local Codex every 20 seconds',watch),
    button('Mark read',()=>{unread.clear();document.querySelectorAll('.nx-unread').forEach(n=>n.classList.remove('nx-unread'));render();}),
    button('Stop all group chats',()=>NX.context.api.post('stop-groups',{}))),status,layout,
    node('p','Local CLI, IDE, Exec and app-server records only. Web, cloud, GitHub and other machines are unavailable. Alerts appear in this tab.'));
  NX.unread=unread;
  NX.tasks=()=>{
    const {state,api}=NX.context;
    for (const c of state.chats) event(c.id,api.title(c),c.status);
    unread.delete(api.selected);
    badge.textContent=unread.size||'';
    const key=state.chats.map(t=>[t.id,t.status,t.turnId].join()).join();
    if (stamp!==key) {stamp=key;render();}
    if (dlg.open && !refreshing && !stale && selected && state.chats.some(c=>c.id===selected && api.active(c))) {
      const details=state.chats.find(c=>c.id===selected);
      const output=detail.querySelector('pre');
      if (output) output.textContent=[details.tools,details.assistant].filter(Boolean).join('\n').slice(-6000);
    }
  };
  setInterval(()=>{if(NX.context) refresh();},20_000);
})();
