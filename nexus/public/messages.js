'use strict';
(() => {
  const {node,button,row,input,select,panel,notify}=NX;
  const el=id=>document.getElementById(id);
  const positions=new Map(),quotes=new Map(),chosen=new Map();
  let current,searching=false,lastHeight,wasAway=false;
  const actions=panel('Message actions','nx-actions');
  const nav=()=>el('nx-nav');
  const feed=()=>el('room-feed');
  const list=()=>el('room-messages');
  const field=input('Find in conversation','','search');
  const filter=select('Show messages',[['all','All messages'],['pinned','Pinned'],['bookmark','Bookmarks'],['reaction','Reactions']]);
  const sender=select('Filter by sender',[['','All senders']]);
  let index=0;
  function jump(id) {
    const target=[...list().children].find(n=>n.dataset.turn===id);
    if (!target) return notify('The original message has been removed.');
    target.scrollIntoView({block:'center'});
    target.animate([{opacity:.3},{opacity:1}],450);
  }
  const counter=node('span');
  function find(step) {
    const hits=[...list().querySelectorAll('.nx-msg')].filter(n=>
      (!sender.value || n.dataset.sender===sender.value) && (filter.value==='all' || n.dataset[filter.value]) && n.querySelector('.nx-copy').textContent.toLowerCase().includes(field.value.toLowerCase()));
    index=hits.length?(index+step+hits.length)%hits.length:0;
    list().querySelectorAll('.nx-match').forEach(n=>n.classList.remove('nx-match'));
    counter.textContent=(hits.length?index+1:0)+' / '+hits.length;
    if (hits.length) {
      hits[index].classList.add('nx-match');hits[index].scrollIntoView({block:'center'});
    }
  }
  field.oninput=filter.onchange=sender.onchange=()=>{index=0;find(0);};
  field.onkeydown=e=>{if(e.key==='Enter') find(e.shiftKey?-1:1);};
  const latest=button('↓ Latest',()=>{feed().scrollTop=feed().scrollHeight;});
  function bar() {
    const box=nav();
    if (!box) return;
    const away=feed().scrollHeight-feed().scrollTop-feed().clientHeight>100;
    wasAway=away;
    box.hidden=!away && !searching && !chosen.size;
    box.replaceChildren();
    if (searching) box.append(field,filter,sender,counter,button('↑',()=>find(-1)),button('↓',()=>find(1)),button('Done',()=>{
      searching=false;bar();list().querySelectorAll('.nx-match').forEach(n=>n.classList.remove('nx-match'));
    }));
    if (chosen.size) box.append(node('span',chosen.size+' selected'),
      button('Copy',()=>copy([...chosen.values()].map(v=>v.value).join('\n\n'))),
      button('Delete',()=>remove([...chosen.values()].map(v=>v.item))),
      button('Clear',()=>{chosen.clear();selection();}));
    if (away) box.append(latest);
  }
  NX.find=()=>{
    const people=new Map([...list().querySelectorAll('.nx-msg')].map(n=>[n.dataset.sender,n.querySelector('strong').textContent]));
    sender.replaceChildren(new Option('All senders',''),...[...people].map(([key,label])=>new Option(label,key)));
    searching=true;bar();field.focus();find(0);
  };
  function selection() {
    for (const n of list().querySelectorAll('.nx-msg')) n.classList.toggle('nx-chosen',chosen.has(n.dataset.key));
    bar();
  }
  function displayQuote() {
    const id=quotes.get(current);
    const box=el('nx-reply');
    box.hidden=!id;
    box.replaceChildren();
    if (id) box.append(button('↩ Quoting an earlier message',()=>jump(id)),button('Remove link',()=>NX.clearQuote(current)));
  }
  NX.quote=id=>quotes.get(id);
  NX.clearQuote=id=>{quotes.delete(id);displayQuote();};
  async function post(op,items) {
    const result=await NX.context.api.post('message',{id:current,op,items});
    if (result.warning) notify(result.warning);
  }
  async function remove(items) {
    if (!confirm('Permanently delete these messages? Deleting a question also removes its replies. Copies in quotes and branches remain.')) return;
    await post('delete',items);
    chosen.clear();selection();
  }
  async function copy(value) {
    try { await navigator.clipboard.writeText(value);notify('Copied'); }
    catch {notify('Select the text and use Copy.');}
  }
  // Parse a small Markdown subset as text nodes only. Never mount model HTML,
  // remote images, executable URLs or untrusted SVG.
  function inline(parent,value) {
    for (const token of value.split(/(\x60[^\x60\n]+\x60|\*\*[^*\n]+\*\*)/g)) {
      if (token.startsWith('**') && token.endsWith('**') && token.length>4) parent.append(node('strong',token.slice(2,-2)));
      else if (token.startsWith('\x60') && token.endsWith('\x60') && token.length>2) parent.append(node('code',token.slice(1,-1)));
      else parent.append(document.createTextNode(token));
    }
  }
  function markdown(parent,text) {
    const lines=text.split('\n');
    for (let i=0;i<lines.length;i++) {
      const s=lines[i];
      if (/^\s*\x60{3}/.test(s)) {
        const code=[];
        while (++i<lines.length && !/^\s*\x60{3}/.test(lines[i])) code.push(lines[i]);
        const raw=code.join('\n');
        parent.append(row(node('small',s.trim().slice(3,40)||'Code'),button('Copy code',()=>copy(raw)),
          button('Open in Files',()=>NX.document('snippet.txt',raw))),node('pre',raw));
      } else if (s.includes('|') && /^[ |:-]*---[ |:-]*$/.test(lines[i+1]||'') && lines[i+1].includes('|')) {
        const table=node('table');
        function cells(line,tag) {
          const tr=node('tr');
          for (const v of line.trim().replace(/^\||\|$/g,'').split('|')) {
            const td=node(tag);inline(td,v.trim());tr.append(td);
          }
          table.append(tr);
        }
        cells(s,'th');i++;
        while (lines[i+1]?.includes('|')) cells(lines[++i],'td');
        const scroller=node('div',null,'nx-table');scroller.append(table);parent.append(scroller);
      } else if (s.trim()) {
        const title=/^#{1,6} /.test(s);
        const p=node(title?'h3':'p');
        inline(p,s.replace(/^#{1,6} /,'').replace(/^[-*] /,'• '));
        parent.append(p);
      }
    }
  }
  function menu(turn,idx,i,selectedText) {
    const {entry,api}=NX.context;
    const id=entry.id;
    const reply=turn.replies[idx], value=reply?reply.text:turn.task;
    const item={turnId:turn.turnId,index:idx,replyCount:turn.replies.length}, key=item.turnId+':'+idx;
    const state=turn.marks?.find(m=>m.index===idx)||{};
    const mark=async change=>{await post('mark',[{...state,...item,...change}]);actions.dlg.close();};
    const author=reply?.name||reply?.provider||'You';
    const agent=NX.context.state.studio.agents.find(a=>a.id===(reply?.agentId || reply?.provider.toLowerCase()));
    const jumpToDraft=fn=>{actions.dlg.close();fn();};
    actions.open();
    actions.body.replaceChildren(node('p',author+' · '+value.slice(0,115)));
    const c=row(button('Copy source',()=>copy(value)),button('Copy plain text',()=>{
      const original=[...list().querySelectorAll('.nx-msg')].find(n=>n.dataset.key===key)?.querySelector('.nx-copy');
      const clone=original.cloneNode(true);
      clone.querySelectorAll('.nx-row').forEach(n=>n.remove());
      clone.querySelectorAll('p,h3,pre,tr').forEach(n=>n.append('\n'));
      clone.querySelectorAll('td,th').forEach(n=>n.append('\t'));
      return copy(clone.textContent.trim());
    }),button('Open in Files',()=>jumpToDraft(()=>NX.document('message.md',value))),
      button('Branch here',()=>jumpToDraft(()=>api.branch(id,i))));
    if (entry.location==='inbox' && !api.active(entry)) {
      c.append(button(selectedText?'Quote selection':'Reply',()=>jumpToDraft(()=>{
        const quote=selectedText||value;
        if (NX.draft((agent && !el('room-text').value?'@'+agent.handle+' ':'')+'> '+author+' · '+quote.replaceAll('\n','\n> ')+'\n\n')) {
          quotes.set(id,turn.turnId);displayQuote();
        }
      })),button(idx===-1?'Edit as new':'Regenerate',()=>jumpToDraft(()=>window.nexusChat.compose(
        (agent?'@'+agent.handle+' ':'')+turn.task))),
      button(state.pinned?'Unpin':'Pin',()=>mark({pinned:!state.pinned})),
      button(state.bookmark?'Remove bookmark':'Bookmark',()=>mark({bookmark:!state.bookmark})),
      button(chosen.has(key)?'Deselect':'Select',()=>{
        if (chosen.has(key)) chosen.delete(key);else chosen.set(key,{item,value});
        actions.dlg.close();selection();
      }),
      button('Delete',async()=>{await remove([item]);actions.dlg.close();}));
      const reactions=row(...['👍','❤️','💡','👎'].map(v=>button(v,()=>mark({reaction:state.reaction===v?'':v}))));
      actions.body.append(reactions);
    }
    actions.body.append(c);
    const destinations=api.state.chats.filter(t=>t.space==='chat' && t.location==='inbox' && t.id!==id);
    if (destinations.length) {
      const to=select('Forward to',destinations.map(t=>[t.id,api.title(t).slice(0,50)]));
      actions.body.append(row(to,button('Forward as draft',async()=>{
        actions.dlg.close();await api.select(to.value);
        NX.draft('Forwarded from '+author+'\n'+value);
      })));
    }
  }
  function bubble(turn,idx,i) {
    const r=turn.replies[idx], user=!r, name=r?.name||r?.provider||'You', value=user?turn.task:r.text;
    const mark=turn.marks?.find(m=>m.index===idx);
    const wrap=node('article',null,'nx-msg'+(user?' nx-user':''));
    wrap.dataset.sender=user?'user':r.agentId||r.provider.toLowerCase();
    wrap.dataset.key=turn.turnId+':'+idx;
    for (const k of ['pinned','bookmark','reaction']) if (mark?.[k]) wrap.dataset[k]='1';
    wrap.classList.toggle('nx-chosen',chosen.has(wrap.dataset.key));
    const avatar=node('span',r?.avatar||name.slice(0,1),'nx-avatar');
    if (r?.color) avatar.style.backgroundColor=r.color;
    const time=r?.timestamp||turn.timestamp;
    const top=row(avatar,node('strong',name),node('small',[r?.role,r?.source==='simulated'?'Simulation':r?.source==='plan'?'ChatGPT plan':'',
      r?.account!=null?'Account '+(r.account+1):'',r?.restricted?'Memory · excluded from follow-ups':'',r?.round>1?'Round '+r.round:''].filter(Boolean).join(' · ')),
      node('small',r?.model,'nx-model'),node('small',time?new Date(time).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):''));
    const text=node('div',null,'nx-copy');
    const pending=r?.status==='Generating response';
    if (user || pending) text.textContent=value;
    else markdown(text,value);
    const footer=row();
    if (value.length>2600 && !pending) {
      footer.append(button('Collapse',(_,b)=>{b.textContent=text.classList.toggle('nx-collapsed')?'Expand':'Collapse';}));
    }
    if (mark) footer.append(node('small',[mark.pinned?'Pinned':'',mark.bookmark?'Saved':'',mark.reaction].filter(Boolean).join(' · ')));
    if (value) {
      let excerpt='';
      const more=button('•••',()=>menu(turn,idx,i,excerpt));
      more.setAttribute('aria-label','Message actions for '+name);
      more.onpointerdown=()=>{const s=window.getSelection();excerpt=text.contains(s.anchorNode)&&text.contains(s.focusNode)?String(s):'';};
      footer.append(button('Copy',()=>copy(value)),more);
      wrap.oncontextmenu=e=>{
        if (window.getSelection()?.toString()) return;
        e.preventDefault();menu(turn,idx,i,'');
      };
    }
    wrap.append(top);
    if (user && turn.quote) wrap.append(button('↩ Original message',()=>jump(turn.quote)));
    wrap.append(text);
    if (pending) wrap.append(node('small',NX.context.connected?'Writing…':'Connection lost · unconfirmed'));
    if (r && !pending && r.status!=='Completed') {
      wrap.append(node('strong',r.status+' · '+(r.error||'Reply incomplete'),'nx-failure'));
      const a=NX.context.state.studio.agents.find(a=>a.id===(r.agentId||r.provider.toLowerCase()));
      if (value && a) footer.append(button('Continue in draft',()=>window.nexusChat.compose('@'+a.handle+
        ' Continue the incomplete response below from where it stopped. Original request:\n'+turn.task.slice(0,4500)+
        '\n\nLast part of the unfinished answer:\n'+value.slice(-9000))));
    }
    wrap.append(footer);
    return wrap;
  }
  NX.messages=({entry,api,connected},switched)=>{
    const id=entry?.id??null, box=feed(), target=list();
    const turns=entry?[...entry.history,entry].filter(t=>t.task):[];
    const follow=box.scrollHeight-box.clientHeight-box.scrollTop<85;
    if (switched) {
      positions.set(current,box.scrollTop);
      current=id;
      chosen.clear();searching=false;
      target.replaceChildren();displayQuote();
    }
    box.onscroll=()=>{
      const away=box.scrollHeight-box.scrollTop-box.clientHeight>100;
      if (away!==wasAway) bar();
      positions.set(id,box.scrollTop);
    };
    el('room-empty').hidden=!!turns.length;
    target.hidden=!turns.length;
    while (target.children.length>turns.length) target.lastElementChild.remove();
    let date;
    turns.forEach((t,i)=>{
      const d=t.timestamp?new Date(t.timestamp).toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'}):'';
      const divider=d!==date?d:'';
      date=d;
      const old=target.children[i];
      const key=JSON.stringify([t.turnId,t.status,t.marks,t.error,t.replies.map(r=>[r.agentId,r.status,r.text.length]),divider,
        api.active(t)&&connected,entry.location]);
      if (old?.stamp===key) return;
      const section=node('section');
      section.stamp=key;section.dataset.turn=t.turnId;
      if (t.quote) section.classList.add('nx-thread');
      if (divider) section.append(node('p',divider,'nx-date'));
      section.append(bubble(t,-1,i));
      t.replies.forEach((_,j)=>section.append(bubble(t,j,i)));
      const status=api.active(t)&&!connected?'Unconfirmed':t.status;
      if (status!=='Completed') section.append(node('p',[status,t.error].filter(Boolean).join(' · '),
        status==='Failed'?'nx-failure':'nx-date'));
      if (old) old.replaceWith(section);else target.append(section);
    });
    if (switched) box.scrollTop=positions.get(id)??box.scrollHeight;
    else if (follow) box.scrollTop=box.scrollHeight;
    if (switched || lastHeight!==turns.length) bar();
    lastHeight=turns.length;
  };
})();
