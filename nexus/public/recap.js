'use strict';
// Local, extractive recap. It is never part of model input or a capture
// pipeline. Only an edited and explicitly saved experience can be recalled.
globalThis.NexusRecap = (() => {
  const clip=(text,n)=>text.length<=n ? text : text.slice(0,n-1).toWellFormed().trimEnd()+'…';
  function excerpts(chat,owner,contextId) {
    if (!contextId || chat.space!=='chat' || chat.location!=='inbox' || chat.room?.pause) return [];
    const seen=new Set(),rows=[];
    for(const turn of [...chat.history.slice(-40),chat].reverse()) {
      if (!turn.turnId || turn.quote || turn.status!=='Completed' || !['gpt','gemini','manual'].includes(turn.mode) ||
          turn.replies?.length!==1) continue;
      const response=turn.replies[0];
      if(response.agentId!==owner || response.status!=='Completed' || response.privateTask ||
          (response.profileId || 'main')!==contextId) continue;
      const text=turn.task?.trim();
      if(!text || text.length>600 || /[\r\n<>{}\x60]|^\s*\/|https?:|(?:password|token|secret|credential|api[ _-]?key|private key|authorization|redacted|验证码|账号|密码|密钥|口令|保密)/iu.test(text)) continue;
      const first=text.split(/(?<=[。？！])|(?<=[.?!])\s+/u)[0];
      const key=first.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ');
      if(seen.has(key)) continue;
      seen.add(key);
      rows.unshift({id:turn.turnId,text:clip(first,138),date:turn.timestamp?.slice(0,10)||''});
      if(rows.length===4)break;
    }
    return rows;
  }
  function summarize(rows) {
    if(!rows.length)return '';
    const title=rows.some(r=>/\p{Script=Han}/u.test(r.text))?'我的对话摘录':'From my messages';
    return title+'\n'+rows.map(r=>'• '+r.date+'  '+r.text).join('\n');
  }
  return {excerpts,summarize};
})();
if (typeof window!=='undefined') {
  const {node,button,panel,row,field,select}=window.NX;
  const {body,dlg,open}=panel('Recap a chat','mem-panel');
  NX.recap=(info,review)=>{
    const {excerpts,summarize}=NexusRecap;
    const read=chat=>excerpts(chat,info.agentId,info.profile.contextId);
    const state=NX.context.state;
    const choices=state.chats.flatMap(chat=>{
      const rows=read(chat);
      if(!rows.length)return [];
      return [[chat.id,rows.at(-1).date+' · '+rows[0].text.slice(0,60)]];
    });
    open();
    body.replaceChildren(node('p','Pick a direct conversation. This local recap shows up to four recent, distinct opening sentences from your own messages to this agent and profile. It omits model replies, quotes, proposed memories, paused and archived chats. Check the excerpts for sensitive information before saving.'));
    if(!choices.length) {
      body.append(node('strong','No eligible messages yet.'),node('p','Complete a direct chat with this agent using the selected profile, then reopen this window.'));
      return;
    }
    const current=NX.context.entry?.id;
    const chats=select('Direct conversation',choices,choices.some(([k])=>k===current)?current:choices[0][0]);
    const preview=node('div',null,'mem-card mem-text');
    const readNow=()=>{
      const chat=NX.context.state.chats.find(c=>c.id===chats.value);
      return chat?summarize(read(chat)):'';
    };
    const refresh=()=>{ preview.textContent=readNow(); };
    chats.onchange=refresh;
    refresh();
    const next=button('Review as experience',()=>{
      const text=readNow();
      if(!text || text!==preview.textContent || info.revision!==NX.context.state.memory.revision)
        throw Error('The conversation or profile changed. Reopen the recap.');
      dlg.close();
      review(text);
    },'primary');
    body.append(field('Source conversation',chats),preview,node('small','No model request or automatic save. Saving creates a separate copy in this profile.'),
      row(button('Cancel',()=>dlg.close()),next));
  };
}
