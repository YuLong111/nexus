'use strict';

(() => {
  const page = document.getElementById('chat-page');
  const icon = name => '<svg aria-hidden="true"><use href="#' + name + '"/></svg>';
  const mark = name => '<span class="room-avatar ' + name + '">' +
    (name === 'gpt' ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 18.5A9 9 0 1 1 10 21L4 22Z"/><path d="M8 12h.1m3.9 0h.1m3.9 0h.1" stroke-width="2.6"/></svg>'
      : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1Q13 11 23 12Q13 13 12 23Q11 13 1 12Q11 11 12 1" stroke="none" fill="currentColor"/></svg>') + '</span>';
  const options = {
    parallel: ['Parallel', 'Members answer independently', 2],
    sequential: ['Sequential', 'Members read earlier answers in order', 2],
    discussion: ['Discussion', 'Two rounds of follow-up', 4],
    debate: ['Debate', 'Two rounds to challenge assumptions', 4],
    consensus: ['Consensus', 'The first member summarizes the group’s answers', 3],
    manual:['Manual','Mention recipients'],
    review:['Review','First member answers, others review'],
    supervisor:['Supervisor','First member coordinates and summarizes'],
    gpt: ['GPT', 'Only GPT replies', 1],
    gemini: ['Gemini', 'Only Gemini replies', 1],
  };
  const el = id => document.getElementById('room-' + id);
  const participants = {gpt:'GPT', gemini:'Gemini'};
  const starters = [
    ['parallel', 'spark', 'Explore an idea', 'Suggest two creative ways to spend a free afternoon.'],
    ['debate', 'chat', 'Debate a trade-off', 'Should I specialize early or keep my options open?'],
    ['consensus', 'lib-branch', 'Find common ground', 'Help me balance focused work, exercise and time with friends.'],
  ];
  // Only fixed markup and bundled icon IDs are templated. All conversation,
  // provider and project data goes through textContent or form values.
  page.innerHTML = [
    '<header class="topbar"><button class="icon-button" id="room-rail" aria-label="Toggle sidebar">'+icon('sidebar')+'</button>',
    '<h1 id="room-title">New chat</h1><button id="room-more" aria-label="Conversation actions" class="icon-button">'+icon('lib-more')+'</button>',
    '<button id="room-studio">Group</button><button id="room-search" class="icon-button" aria-label="Find messages">'+icon('lib-search')+'</button>'+
    '<button id="room-config">'+icon('lib-settings')+'<span></span></button></header>',
    '<div id="room-warning" role="alert" hidden></div>',
    '<div id="room-feed"><div id="room-empty">',
    '<div class="room-orbit" aria-hidden="true"><i></i>'+mark('gpt')+mark('gemini')+icon('spark')+'</div>',
    '<h2>What’s on your mind?</h2><p>Ask GPT and Gemini together, or choose one to reply.</p>',
    '<div class="room-starters">'+starters.map(([mode,glyph,label],i)=>'<button type="button" data-starter="'+i+'">'+icon(glyph)+label+'</button>').join('')+'</div>',
    '<div id="room-setup" hidden><button type="button" id="room-link" data-oai-siwc-button>Continue with ChatGPT</button><span id="room-help"></span><button type="button" id="room-work">Use Codex in Workspace</button></div>',
    '</div><div id="room-messages" aria-label="Chat transcript"></div></div>',
    '<div id="nx-nav" hidden></div><div id="room-bottom"><div id="nx-reply" hidden></div><div id="room-error" role="alert" hidden></div>',
    '<div id="room-readonly" hidden><span></span><button>Restore</button></div>',
    '<form id="room-form"><div class="room-choices" role="group" aria-label="Recipients">',
    '<button type="button" data-target="both">'+mark('gpt')+mark('gemini')+'Group</button>',
    '<button type="button" data-target="gpt">'+mark('gpt')+'GPT</button>',
    '<button type="button" data-target="gemini">'+mark('gemini')+'Gemini</button><button type="button" id="room-mention" aria-label="Mention agents">@</button><button type="button" id="room-files">'+icon('lib-folder')+'Files</button></div>',
    '<div class="room-compose"><textarea id="room-text" aria-label="Chat message" placeholder="Message both, or start with @GPT or @Gemini…" maxlength="16000" rows="2"></textarea>',
    '<div class="room-foot"><select aria-label="Discussion style" id="room-style">'+Object.keys(options).slice(0,8).map(key=>'<option value="'+key+'">'+options[key][0]+'</option>').join('')+'</select>',
    '<span id="room-plan"></span><button type="button" id="room-stop">'+icon('stop-icon')+'Stop</button><button id="room-send" class="primary" aria-label="Send chat message">'+icon('up')+'</button></div></div>',
    '<small id="room-privacy"></small><small id="room-plan-usage" hidden>Using ChatGPT plan · <a href="https://chatgpt.com/settings/usage" rel="noopener noreferrer" target="_blank">Manage usage ↗</a></small></form></div>',
  ].join('');
  const dialog = document.createElement('dialog');
  dialog.id = 'room-settings';
  dialog.setAttribute('aria-labelledby','room-heading');
  const usage = '<a href="https://chatgpt.com/settings/usage" rel="noopener noreferrer" target="_blank">Manage usage ↗</a>';
  dialog.innerHTML = '<form autocomplete="off"><div class="room-setting-head"><h2 id="room-heading">Chat connections</h2><button type="button" id="room-close" aria-label="Close settings" class="icon-button">'+icon('close')+'</button></div>'+
    '<p id="room-explain"></p><fieldset><legend>OpenAI · GPT</legend>'+
    '<div id="room-plan-panel"><p id="room-account" role="status"></p>'+
    '<div id="room-connected"></div>'+
    '<select id="room-accounts" aria-label="ChatGPT registration"></select>'+
    '<button type="button" id="room-login" data-oai-siwc-button>Continue with ChatGPT</button>'+
    '<button type="button" id="room-cancel-login" class="room-reset">Cancel sign-in</button>'+
    '<select id="room-plan-model" aria-label="ChatGPT model"></select>'+
    '<div id="room-plan-options"><button type="button" id="room-reload" class="room-reset">Refresh models</button>'+
    '<button type="button" id="room-signout" class="room-reset">Sign out</button>'+usage+'</div>'+
    '<p id="room-plan-error" role="status"></p></div></fieldset>'+
    '<fieldset><legend>Gemini · Simulation</legend><p>Scripted replies on this computer. Nothing goes to Google.</p></fieldset>'+
    '<p>Live recipients receive your message, recent chat history, shared instructions and enabled personalization.</p>'+
    '<p id="room-note" role="status"></p><button id="room-save" class="primary">Apply for this session</button></form>';
  document.body.append(dialog);
  const welcome = document.createElement('dialog');
  welcome.id = 'room-welcome';
  welcome.setAttribute('aria-labelledby','room-welcome-title');
  welcome.innerHTML = '<h2 id="room-welcome-title">You’re using your ChatGPT plan</h2>'+
    '<p>Eligible GPT replies in Nexus use your ChatGPT plan. Review access and usage in ChatGPT settings.</p>'+usage+
    '<button type="button" class="primary">Got it</button>';
  welcome.querySelector('button').onclick = () => welcome.close();
  document.body.append(welcome);

  const drafts = new Map(), styles = new Map(), pending = new Set(), notices = new Map();
  let context, selected, lastFeed, target = 'both', groupStyle = 'parallel';
  const text = el('text'), feed = el('feed'), style = el('style');
  const personal = document.createElement('dialog');
  personal.id = 'room-profile';
  personal.setAttribute('aria-labelledby','room-profile-label');
  personal.innerHTML = '<form><div class="room-setting-head"><h2 id="room-profile-label">Personalization</h2>'+
    '<button type="button" id="room-dismiss" class="icon-button" aria-label="Close personalization">'+icon('close')+'</button></div>'+
    '<p>These preferences apply to Chat only. Workspace stays separate.</p>'+
    '<label for="room-tone">Reply style</label><select id="room-tone"><option value="default">Default</option><option value="concise">Concise</option><option value="warm">Warm</option><option value="analytical">Analytical</option></select>'+
    '<label for="room-memory">Saved memory</label><textarea id="room-memory" rows="5" maxlength="2000" autocomplete="off" placeholder="For example, I’m learning French. Use simple examples."></textarea>'+
    '<label class="room-use"><input id="room-enabled" type="checkbox"> Include memory in every Chat request</label>'+
    '<p id="room-local"></p><p>These global notes go to every selected model when enabled. Manage individual agents and learning in Memory Center. Clearing these notes leaves past messages intact.</p>'+
    '<p id="room-profile-note" role="alert"></p><div class="room-setting-head"><button type="button" id="room-forget">Clear notes</button><button id="room-apply" class="primary">Save preferences</button></div></form>';
  document.body.append(personal);
  el('customize').onclick = () => {
    const {state,api} = context;
    api.showRail(!matchMedia('(max-width:1119px)').matches);
    el('tone').value = state.profile.tone;
    el('memory').value = state.profile.memory;
    el('enabled').checked = state.profile.enabled;
    el('local').textContent = state.persistent
      ? 'Nexus stores these preferences on this computer with your conversation history.'
      : 'Temporary session. Preferences disappear when this server stops.';
    el('profile-note').textContent = '';
    personal.showModal();
  };
  el('dismiss').onclick = () => personal.close();
  el('forget').onclick = () => {
    el('memory').value = '';
    el('enabled').checked = false;
    el('profile-note').textContent = 'Save preferences to finish clearing your notes.';
  };
  personal.querySelector('form').onsubmit = async event => {
    event.preventDefault();
    el('apply').disabled = true;
    try {
      const result = await context.api.post('profile', {
        tone:el('tone').value, memory:el('memory').value, enabled:el('enabled').checked,
      });
      if (result.warning) el('profile-note').textContent = result.warning;
      else personal.close();
    } catch (error) { el('profile-note').textContent = error.message; }
    finally { el('apply').disabled = false; }
  };
  let lastPlan, welcomed = false;
  function syncPlan(force = false) {
    const plan = context.state.plan;
    if (!plan) return;
    const stamp = JSON.stringify(plan);
    if (!force && stamp === lastPlan) return;
    lastPlan = stamp;
    el('save').hidden = !plan.connected;
    el('account').textContent = plan.busy ? 'Updating the connection…' : plan.pending
      ? 'Finish signing in on the OpenAI tab, then return here.' : plan.connected
      ? 'Connected · '+plan.accounts[plan.active] : 'Sign in through OpenAI to use your ChatGPT plan in Nexus.';
    const accounts = el('accounts');
    const connected=plan.sessions || [];
    el('connected').replaceChildren(...connected.map(s=>NX.row(
      NX.node('span',plan.accounts[s.index]+' · '+(s.paused?'Usage paused':s.model || 'No model')),
      s.index===plan.active?NX.node('small','Selected'):NX.button('Select account',()=>context.api.post('signin',{action:'use',account:s.index})))));
    accounts.hidden = !plan.accounts.length || plan.pending || plan.busy;
    accounts.replaceChildren(...plan.accounts.map((label,i)=>new Option(label,String(i))).filter(o=>!connected.some(s=>s.index===Number(o.value))),new Option('Add an account','new'));
    el('login').hidden = plan.pending || plan.busy;
    el('signout').textContent = 'Sign out of selected account';
    el('login').disabled = plan.unavailable;
    el('cancel-login').hidden = !plan.pending;
    el('plan-options').hidden = !plan.connected;
    el('signout').disabled = el('reload').disabled = plan.busy;
    el('plan-error').textContent = plan.message || '';
    const models = el('plan-model');
    models.hidden = !plan.models.length;
    models.replaceChildren(...plan.models.map(m=>new Option(m.label,m.id)));
    models.value = plan.model;
    if (plan.connected && plan.model && !welcomed) {
      welcomed = true;
      try {
        if (localStorage.getItem('nexus.planWelcome')) return;
        localStorage.setItem('nexus.planWelcome','1');
      } catch { /* The in-memory flag still avoids repeats in this tab. */ }
      welcome.showModal();
    }
  }
  function settings() {
    const {state} = context;
    el('note').textContent = '';
    el('explain').textContent = state.simulated
      ? 'Demo mode uses scripted replies and simulated Windows tools. Launch Start Nexus.cmd for real providers.'
      : 'ChatGPT sign-in lasts until Nexus stops. No API keys. Keep credit sharing off in ChatGPT Usage to stay within plan allowances. Remaining usage and reset times are managed there.';
    el('plan-panel').hidden = !!state.simulated;
    el('save').hidden = !!state.simulated || !state.plan?.connected;
    if (!dialog.open) dialog.showModal();
    syncPlan(true);
  }
  async function signIn(action) {
    const start = action === 'start';
    const tab = start && window.open('about:blank','_blank');
    if (start && !tab) {
      el('note').textContent = 'Allow pop-ups for Nexus to open the OpenAI sign-in tab.';
      return;
    }
    el('note').textContent = '';
    try {
      if (tab) tab.opener = null;
      const account = el('accounts').value;
      const request = start ? {action, account:account==='new' ? null : Number(account)} : {action};
      const result = await context.api.post('signin',request);
      if (tab) {
        const location = new URL(result.url);
        if (location.origin !== 'https://auth.openai.com' || location.pathname !== '/api/accounts/authorize') {
          throw new Error('Unexpected sign-in destination.');
        }
        tab.location.replace(location.href);
      }
    } catch (error) {
      if (tab) tab.close();
      el('note').textContent = error instanceof TypeError ? 'Cannot reach Nexus.' : error.message;
    }
  }
  el('login').onclick = () => signIn('start');
  el('cancel-login').onclick = () => signIn('cancel');
  el('reload').onclick = () => signIn('reload');
  el('signout').onclick = () => signIn('signout');
  el('close').onclick = () => dialog.close();
  dialog.querySelector('form').onsubmit = async event => {
    event.preventDefault();
    try {
      if (el('plan-model').value) await context.api.post('settings',{planModel:el('plan-model').value});
      dialog.close();
    } catch(e) { el('note').textContent=e.message; }
  };
  el('config').onclick = settings;
  el('link').onclick = () => {
    settings();
    const p = context.state.plan;
    if (p && !p.accounts.length && !p.pending && !p.busy && !p.connected && !p.unavailable) signIn('start');
  };
  el('work').onclick = () => context.api.switchPage('workspace');
  el('rail').onclick = () => context.api.showRail(document.getElementById('rail').inert);
  el('more').onclick = event => context.api.manage(selected, event);
  el('readonly').querySelector('button').onclick = () => context.api.restore(selected);

  function preference() { return target === 'both' ? groupStyle : target; }
  el('studio').onclick = () => NX.studio();
  el('files').onclick = () => NX.openFiles();
  el('search').onclick = () => NX.find();
  const picker = NX.panel('Mention agents');
  el('mention').onclick = () => {
    const {state,entry}=context;
    const room=entry?.room || state.defaultRoom;
    const agents=room.members.map(id=>state.studio.agents.find(a=>a.id===id)).filter(a=>a?.enabled && !a.archived && !room.muted.includes(a.id));
    const pick=tag=>{
      text.value=('@'+tag+' '+text.value).trimStart();
      text.oninput();picker.dlg.close();text.focus();
    };
    picker.body.replaceChildren(NX.node('p','Choose another @handle to add more recipients.'),
      NX.row(...agents.map(a=>NX.button(a.name+' · @'+a.handle,()=>pick(a.handle))),NX.button('@all',()=>pick('all'))));
    picker.open();
  };
  function recipients() {
    const {state,entry}=context;
    return NexusRouting.route(text.value,preference(),entry?.room || state.defaultRoom,state.studio);
  }
  function choose(mode) {
    target = mode in participants ? mode : 'both';
    groupStyle = target === 'both' ? mode : 'parallel';
  }
  function controls() {
    const {entry,state,connected,api} = context;
    if (!state.studio) { el('send').disabled=true;return; }
    const running = entry && api.active(entry);
    const busy = pending.has(selected);
    const blocked = !connected || busy || running;
    let plan,problem;
    try { plan=recipients(); } catch(e) { problem=e.message; }
    const room=entry?.room || state.defaultRoom;
    for (const button of page.querySelectorAll('[data-target]')) {
      const key=button.dataset.target;
      const agent=state.studio?.agents.find(a=>a.id===key);
      if (key!=='both') {
        button.hidden=!room?.members.includes(key) || room?.muted.includes(key) || !agent?.enabled || agent.archived;
        if (agent) button.lastChild.textContent=agent.name;
      }
      button.setAttribute('aria-pressed',String(key === (plan?.mentioned ? (plan.targets.length===1 ? plan.targets[0].id : 'both') : target)));
      button.disabled=!!blocked || !!plan?.mentioned;
    }
    style.hidden=target!=='both' && !plan?.mentioned;
    const activeNames=room?.members.map(k=>state.studio.agents.find(a=>a.id===k))
      .filter(a=>a?.enabled && !a.archived && !room.muted.includes(a.id)).map(a=>'@'+a.handle);
    el('empty').querySelector('p').textContent=activeNames?.length?'Ask the group or mention '+activeNames.join(', ')+'.':'Choose participants in Group.';
    style.value=plan?.mentioned && !participants[plan.mode]?plan.mode:groupStyle;
    style.disabled=!!blocked || !!plan?.mentioned;
    text.placeholder='Message the group or mention @agents…';
    el('plan').textContent=plan ? plan.targets.map(a=>a.name).join(', ')+' · '+plan.count+(plan.count===1?' reply':' replies') : '';
    el('plan').title=options[plan?.mode]?.[1] || '';
    const live=plan?.targets.some(a=>a.provider==='gpt') && !state.simulated;
    const accounts=[...new Set((plan?.targets || []).filter(a=>a.provider==='gpt').map(a=>
      state.plan?.accounts[a.account ?? state.plan?.active] || 'Sign-in required'))];
    el('plan-usage').hidden=!live || !state.plan?.sessions?.length;
    const notes=plan?.targets.some(a=>{
      const active=state.memory?.active?.find(p=>p.agentId===a.id);
      return (!active || active.profileId==='main' && !active.paused) &&
        NexusRouting.memories(state.studio,room,entry?.id,entry?.projectId,a.id)
          .some(m=>m.scope!=='private' || plan.targets.length===1 && ['gpt','gemini','manual'].includes(plan.mode));
    });
    const localCommand=NX.memoryCommand?.(text.value);
    el('privacy').textContent=localCommand?'Local memory command · review before saving · no model request':problem || [live?'GPT · '+accounts.join(', ')+' · Includes recent history and instructions':'Local simulation',
      live && plan.targets.some(a=>a.provider==='gemini') && 'Gemini simulated locally',
      plan && NX.memoryHint(plan.targets,state,room,plan.mode),
      !room?.pause && (notes || state.profile?.enabled && state.profile.memory) && 'Memory on'].filter(Boolean).join(' · ');
    el('send').hidden = !!running;
    el('send').disabled = !!blocked || (!plan?.task && !localCommand);
    el('stop').hidden = !running;
    el('stop').disabled = !connected || busy || entry?.status === 'Stopping';
    text.disabled = !connected || busy;
    el('error').textContent = notices.get(selected) || '';
    el('error').hidden = !notices.get(selected);
  }
  function remember() {
    styles.set(selected,preference());
    controls();
    text.focus();
  }
  page.querySelectorAll('[data-target]').forEach(button => button.onclick = () => {
    target = button.dataset.target;
    remember();
  });
  style.onchange = () => { groupStyle = style.value; remember(); };
  page.querySelectorAll('[data-starter]').forEach(button => button.onclick = () => {
    const [mode,,,value] = starters[Number(button.dataset.starter)];
    choose(mode);
    text.value = value;
    text.oninput();
    remember();
  });
  text.oninput = () => {
    drafts.set(selected,text.value);
    notices.delete(selected);
    text.style.height = 'auto';
    text.style.height = Math.min(168,text.scrollHeight)+'px';
    controls();
  };
  text.onkeydown = event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      if (!el('send').disabled && !el('send').hidden) el('form').requestSubmit();
    }
  };
  el('form').onsubmit = async event => {
    event.preventDefault();
    if (el('send').disabled || el('send').hidden) return;
    const preferred = preference(), value = text.value.trim(), origin = selected;
    const absent = [...new Set(recipients().targets.filter(a=>{
      if (a.provider==='gpt' && !context.state.simulated && a.account!=null)
        return !context.state.plan?.sessions?.some(s=>s.index===a.account && s.model && !s.paused);
      return !context.state.providers[a.provider]?.configured;
    }).map(a=>a.provider))];
    const quote=NX.quote(origin);
    if (absent.length) {
      settings();
      el('note').textContent = 'Connect '+absent.map(n=>participants[n]).join(' and ')+' to continue. Your draft has not been sent.';
      return;
    }
    const {api,state:{connectionId}} = context;
    let id = origin;
    pending.add(id);
    notices.delete(id);
    controls();
    try {
      if (!id) {
        id = await api.create(api.activeProjectId);
        pending.add(id);
        drafts.set(id,value);
        styles.set(id,preferred);
        drafts.delete(origin);
        if (id === selected) { text.value = value; choose(preferred); controls(); }
      }
      await api.post('discuss',{id,text:value,mode:preferred,connectionId,quote});
      NX.clearQuote(origin);
      drafts.delete(id);
      if (selected === id) {
        text.value = '';
        text.style.height = '';
      }
    } catch (error) { notices.set(id,error.message); }
    finally {
      pending.delete(origin);
      pending.delete(id);
      controls();
      if (selected === id && api.space === 'chat' && !matchMedia('(max-width:820px)').matches) text.focus();
    }
  };
  el('stop').onclick = async () => {
    const {entry,api} = context;
    const {id,turnId} = entry;
    pending.add(id);
    controls();
    try { await api.post('stop',{id,turnId}); }
    catch (e) { notices.set(id,e.message); }
    finally { pending.delete(id); controls(); }
  };
  function render(next) {
    context = next;
    const {state,entry,api,connected} = next;
    if (connected && !state.studio) {
      el('warning').hidden=false;
      el('warning').textContent='Restart the Nexus server to use the updated Chat features.';
      el('form').hidden=true;
      return;
    }
    el('customize').disabled = !connected;
    el('config').disabled = el('studio').disabled = el('mention').disabled = !connected || !state.studio;
    syncPlan();
    if (api.space !== 'chat') return;
    const id = entry?.id ?? null;
    const switched = lastFeed !== id;
    selected = lastFeed = id;
    if (switched) {
      text.value = drafts.get(id) || '';
      if (id !== null && !entry?.task && !drafts.has(id)) NX.clearQuote(id);
      text.style.height = '';
      choose(styles.get(id) || entry?.preferredMode || entry?.mode || 'parallel');
    }
    el('title').textContent = entry ? api.title(entry) : 'New chat';
    el('more').hidden = !entry;
    const gpt = state.providers?.gpt;
    const plan = gpt?.source === 'plan';
    el('config').querySelector('span').textContent = state.simulated ? 'Simulated' : !gpt?.configured ?
      'Connect models' : plan ? 'ChatGPT plan' : 'Connections';
    el('setup').hidden = gpt?.configured || !connected;
    el('link').textContent = plan && !state.plan?.pending && !state.plan?.connected ? 'Continue with ChatGPT' : 'Chat connections';
    el('help').textContent = plan ? 'Use your plan for GPT. No API key needed.' : 'Set up your selected connection.';
    el('warning').hidden = connected && !state.warning;
    el('warning').textContent = connected ? state.warning || '' : 'Connection lost. Status unknown. Reconnecting…';
    const locked = entry && entry.location !== 'inbox';
    el('form').hidden = !!locked;
    el('readonly').hidden = !locked;
    if (locked) {
      el('readonly').querySelector('span').textContent = entry.location === 'trash' ? 'In Trash' : 'Archived';
      el('readonly').querySelector('button').onclick = () => api.restore(id);
    }
    NX.messages(next,switched);
    controls();
  }
  window.nexusChat = {render,settings,compose(message) {
    if (NX.draft(message,true)) { choose('parallel');remember(); }
  }};
})();
