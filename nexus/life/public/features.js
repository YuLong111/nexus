'use strict';
export const lifeFeatures=({$,get,el,group,button,p,hint,kicker,card,row,statusLine,field,dialog,nice,go,eventCard,stepButton,act,metrics,request,sync,toast})=>{
  let draft='';
  function dialogue() {
    const state=get(),input=field('Message to '+state.profile.displayName,draft,'area',2000);
    const transcript=group('messages');
    transcript.setAttribute('role','log');
    for(const turn of [...state.dialogue].reverse()) {
      const notes=turn.memoryIds.map(id=>state.memories.find(m=>m.id===id)).filter(Boolean);
      const refs=el('details');
      refs.append(el('summary','Sources'),...notes.map(n=>p(n.claim+' · '+n.id)));
      if(turn.eventId)refs.append(hint('Diary · '+turn.eventId),button('Open diary',()=>go('Diary')));
      transcript.append(group('bubble mine',kicker('You · '+nice(turn.at)),p(turn.message)),
        group('bubble',kicker(state.profile.displayName+' · Simulated'),p(turn.reply),
          ...(notes.length || turn.eventId?[refs]:[])));
    }
    if(!state.dialogue.length)transcript.append(group('bubble',kicker('Private · Scripted'),
      p('Try asking about a memory or yesterday’s activity. To change a setting, use the controls in Life.')));
    const ask=async()=>{
      const message=input.c.value.trim();
      if(!message)return input.c.focus();
      const rev=get().revision;
      input.c.disabled=true;
      try {
        await request('dialogue',{revision:rev,action:'say',message});
        draft='';await sync(true);
      } finally {input.c.disabled=false;}
    };
    const send=button('Send locally',ask,'primary');
    input.c.oninput=()=>draft=input.c.value;
    input.c.onkeydown=e=>{if(e.key==='Enter' && !e.shiftKey && !e.isComposing){e.preventDefault();send.click();}};
    const sample=text=>button(text,()=>{input.c.value=draft=text;input.c.focus();});
    requestAnimationFrame(()=>{transcript.scrollTop=transcript.scrollHeight;});
    const clear=()=>dialog('Clear private dialogue?',[hint('All local messages and replies will be suppressed even after a restore.')],
      'Clear dialogue',rev=>act('dialogue',{action:'clear'},'Dialogue cleared',rev),true);
    return group('columns',card(row(el('h2','Private dialogue'),...(state.dialogue.length?[button('Clear',clear)]:[])),
      transcript,input.label,row(send,hint('Enter to send · Shift + Enter for a new line'))),
      group('stack',card(kicker('Try a question'),row(sample('What did you explore yesterday?'),sample('What do you remember?'))),
        card(kicker('Local context'),hint('Replies can use relevant confirmed memories and recorded activity. No model is connected.'),
          button('Preview context',()=>go('Memory')))));
  }
  function diary(){
    const state=get(),list=group('stack');
    for(const {day,entries} of state.diary){
      const seen=entries.filter(e=>e.decision==='select');
      const topics=[...new Set(seen.map(e=>e.topic))];
      list.append(card(kicker(day+' · Private diary'),el('h2',topics.join(' · ')||'A quiet day'),
        p(seen.length+' explored · '+entries.filter(e=>e.decision==='skip').length+' skipped · '+
          entries.filter(e=>e.decision==='rest').length+' rested'),
        ...(seen.length?[p(seen[0].observation),hint('Simulated · '+seen[0].sourceId)]:[])));
      for(const event of entries)list.append(eventCard(event));
    }
    if(!state.diary.length)list.append(card(el('h2','Your first entry'),p('Activity will appear here after a step.'),stepButton()));
    return group('columns',list,card(kicker('Activity timeline'),el('h3','Private by default'),
      p('Each entry records a local choice, the evidence available and any preference change.'),
      hint('Shown in local time. Activity stays for up to 90 days.'),button('Ask about yesterday',()=>{draft='What did you explore yesterday?';go('Dialogue');})));
  }
  function reviewAction(id,action,data={},rev=get().revision) {
    return act('review',{id,action,...data},action==='simulate'?'Simulation recorded. Nothing was published.':action==='approve'?'Private draft ready.':'Review updated',rev);
  }
  async function preview(review){
    const id=review.id,revision=get().revision;
    const {preview}=await request('review',{id,action:'preview',revision});
    const {snapshot:s,digest,challenge,expiresAt}=preview;
    const creating=s.action==='create';
    const text=creating?'Approve one draft':'Simulate publication';
    const facts=metrics([
      ['Actor',s.actor],['Destination',s.target],['Audience',s.visibility],
      ['Source',s.sourceTitle+' · '+s.sourceCreator+' · '+s.sourceId],
      ['Rights',s.rights],['Format',s.format+' · '+s.language+' · '+s.maxCharacters+' characters max'],
      ['Attachments','None'],['Warning',s.issues.join(' ')||'No issues flagged'],['Disclosure',s.disclosure],
      ['Valid until',new Date(expiresAt).toLocaleTimeString()],['Use limit','Once · no external requests']
    ]);
    let done=false;
    const until=hint('');
    const markup=[statusLine(creating?'Private creation':'Local simulation only'),
      ...(creating?[p(s.intent)]:[el('p',s.body,'copy')]),facts,
      hint('Review '+s.version+' · Policy '+s.policyRevision+' · SHA-256 '+digest),until];
    const dlg=dialog(creating?'Allow private drafting?':'Simulate this exact post?',markup,text,async()=>{
      await reviewAction(id,creating?'approve':'simulate',{snapshot:s,digest,challenge},revision);
      done=true;
    });
    const tick=()=>{
      const seconds=Math.ceil((expiresAt-Date.now())/1000);
      until.textContent=seconds>0?'Expires in '+seconds+' seconds':'Expired. Close this card and review again.';
      if(seconds<=0)dlg.querySelector('.primary').disabled=true;
    };
    tick();
    const timer=setInterval(tick,1000);
    dlg.addEventListener('close',()=>{
      clearInterval(timer);
      if(!done && get())request('review',{action:'cancel',revision,id,challenge}).catch(()=>{});
    },{once:true});
  }
  function reviewCard(r){
    const source=get().library.find(s=>s.id===r.sourceId);
    const actions=row();
    const canReview=['idea','draft','revision'].includes(r.stage);
    const labels={idea:'Idea',draft:'Private draft',revision:'Revision requested',rejected:'Rejected',
      simulated:'Simulated · never published',interrupted:'Interrupted · no automatic retry'};
    if(canReview && source?.blocked)actions.append(hint('Source blocked. Unblock the topic in Library to continue.'));
    else if(canReview && get().autonomy==='off') {
      actions.append(button(r.stage==='draft'?'Review simulation':r.stage==='revision'?'Review revision':'Review creation',()=>preview(r),'primary'));
      if(r.stage==='draft'){
        actions.append(button('Edit locally',()=>{
          const body=field('Private text',r.body,'area',800);
          dialog('Edit draft',[body.label,hint('An edit invalidates previous previews. Keep private notes out of simulated posts.')],
            'Save edit',rev=>reviewAction(r.id,'edit',{body:body.c.value},rev));
        }),button('Request revision',()=>reviewAction(r.id,'revise')));
      }
      actions.append(button('Reject',()=>dialog('Reject this item?',[p('This ends the request without creating or publishing anything.')],
        'Reject item',rev=>reviewAction(r.id,'reject',{},rev),true),'stop'));
    }
    const draft=r.body?[el('p',r.body,'copy'),hint(r.disclosure),...r.issues.map(hint)]:[];
    return card(row(kicker(labels[r.stage]),statusLine('v'+r.version)),el('h3',source?.title),p(r.intent),hint(r.reason),
      ...draft,hint('Local source · '+r.sourceId+' · '+nice(r.at)),
      ...(r.receipt?[statusLine('Synthetic receipt'),hint(r.receipt.receiptId+' · '+nice(r.receipt.at)),hint('SHA-256 '+r.receipt.digest)]:[]),
      ...(canReview?[actions]:[]));
  }
  function reviews() {
    const state=get(),idle=state.autonomy==='off';
    const candidates=state.library.filter(s=>s.permitted && !s.blocked && s.evidence==='owner_summary' &&
      s.simulated && state.dataset==='demo' && state.experiences.some(e=>e.sourceId===s.id && e.decision==='select') &&
      !state.reviews.some(r=>r.sourceId===s.id && r.stage!=='rejected') && state.draftSources.includes(s.id));
    const sources=candidates.map(s=>group('sourceLine',p(s.title),
      button('Propose idea',()=>act('review',{action:'idea',sourceId:s.id},'Idea ready for review'))));
    return group('columns',group('stack',el('h2','Reviews'),
      ...(!idle?[card(p('Stop the timed session before making a review decision.'))]:[]),
      ...(state.reviews.length?state.reviews.map(reviewCard):[card(kicker('No requests yet'),el('h3','Start with an idea'),
        p('Pick an explored demo source. You can read the idea before deciding whether to create any text.'))])),
      group('stack',card(kicker('Eligible summaries'),
        ...(!idle?[button('Session controls',()=>go('Today'))]:sources.length?sources:state.dataset==='demo'?
          [p('Run a step to explore a new fictional summary.'),stepButton()]:[p('Drafting is available for fictional demo content only.')])),
        card(kicker('Activity'),metrics([['Drafts created',state.reviewUsage.drafts],['Simulations',state.reviewUsage.simulations],['External posts',0]]),
          hint('Only demo fixtures can be used for drafting. Dialogue and private notes are excluded. All approvals expire.'))));
  }
  let countdown,clockTimer;
  function suspend(){
    clearInterval(clockTimer);
    clockTimer=countdown=null;
  }
  function remaining(ms) {
    const n=Math.max(0,Math.ceil(ms/1000));
    return Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
  }
  function tick(){
    const clock=$('countdown');
    if(!clock||!countdown)return;
    const elapsed=performance.now()-countdown.at;
    const {expiresInMs,nextInMs,inFlight}=countdown;
    clock.textContent=remaining(expiresInMs-elapsed)+' left · '+(inFlight?'Choosing an item':'Next step in '+remaining(nextInMs-elapsed));
  }
  function refresh(){
    const state=get();
    if (!state || !$('countdown')) return suspend();
    countdown={expiresInMs:state.expiresInMs,nextInMs:state.nextInMs,inFlight:state.inFlight,at:performance.now()};
    clockTimer??=setInterval(tick,1000);
    tick();
  }
  function sessions(){
    const state=get();
    const start=action=>act('session',{action},action==='pause'?'Paused':'');
    const active=['running','waiting'].includes(state.autonomy);
    const used=state.dailyUsed+' of '+state.dailyLimit+' automatic steps today';
    const clock=hint('Preparing a local step…');clock.id='countdown';
    const controls=row();
    if(active)controls.append(button('Pause',()=>start('pause')));
    else if(state.autonomy==='paused')controls.append(...(['STEP_LIMIT','DAILY_LIMIT','DEADLINE'].includes(state.pauseReason)?[]:[button('Resume',()=>start('resume'),'primary')]),
      hint('Stop to end this session and return to manual mode.'));
    else controls.append(button('Start 15 min',()=>dialog('Start a local session?',
      [p('Up to five steps, at least one minute apart. Only the local library is available. No drafts or posts.'),
       hint('Keep this tab visible. Life pauses after a minute without a check-in, and during quiet hours from 22:00 to 08:00.')],
      'Start session',rev=>act('session',{action:'start'},'',rev)),'primary'));
    const title=state.autonomy==='off'?'Explore on a timer':state.remaining+' steps remaining';
    return group('sessionBox',group('stack',kicker('Timed session · '+state.autonomy),el('h3',title),
      ...(active?[clock]:[]),
      ...(state.pauseReason?[p('Paused · '+state.pauseReason.toLowerCase().replaceAll('_',' '))]:[]),
      hint(used+' · Quiet hours 22:00–08:00')),controls);
  }
  return {dialogue,diary,reviews,sessions,refresh,suspend,reset:()=>{draft='';suspend();}};
};
