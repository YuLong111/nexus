(() => {
'use strict';

const byId = id => document.getElementById(id);
const promptBox = byId('prompt');
const requestBox = byId('request');
const replyBox = byId('reply');
const localProvider = 'Local Windows Tool';
const manualProvider = 'Gemini (Manual handoff)';
const starters = [...document.querySelectorAll('#starters button')];
const templates = ['Explain a concept', 'Review a code snippet', 'Plan an implementation', 'Compare two approaches'];
const demos = starters.map(button => button.textContent);
const active = new Set(['Running', 'Generating response', 'Executing tools', 'Awaiting approval', 'Stopping']);
const mobile = matchMedia('(max-width: 820px)');
const flyout = matchMedia('(max-width: 1119px)');

let state = { chats: [], projects: [] };
let space = 'chat';
const previous = new Map();
const waiters = new Map();
let selected = null;
let connected = false;
let receivedAt = 0;
let displayedChat = null;
const drafts = new Map();
const requests = new Map();
const replies = new Map();
const replacing = new Set();
const notices = new Map();
const pending = new Set();

function chat() {
  return state.chats.find(entry => entry.id === selected);
}

function title(entry) {
  return (entry?.title || entry?.history[0]?.task || entry?.task || 'New chat').trim().replace(/\s+/g, ' ');
}

function color(status) {
  if (status === 'Failed' || status === 'Status unknown') return 'danger';
  if (['Awaiting approval', 'Stopping', 'Denied'].includes(status)) return 'amber';
  if (status === 'Completed') return 'good';
  if (active.has(status)) return 'working';
  return 'neutral';
}

function elapsed(entry) {
  if (!entry) return 0;
  const running = connected && active.has(entry.status);
  return entry.elapsedMs + (running ? performance.now() - receivedAt : 0);
}

function timer() {
  const tenths = Math.floor(elapsed(chat()) / 100);
  const pad = n => String(n).padStart(2, '0');
  const formatted = pad(Math.floor(tenths / 600)) + ':' + pad(Math.floor(tenths / 10) % 60) + '.' + tenths % 10;
  if (byId('elapsed').textContent !== formatted) byId('elapsed').textContent = formatted;
}

function showRail(open) {
  document.body.classList.toggle('rail-open', open && flyout.matches);
  document.body.classList.toggle('rail-hidden', !open && !flyout.matches);
  byId('toggle-rail').setAttribute('aria-expanded', String(open));
  byId('life-rail').setAttribute('aria-expanded', String(open));
  byId('rail').inert = !open;
  for (const panel of document.querySelectorAll('main, #monitor, #chat-page, #life-page')) panel.inert = open && flyout.matches;
}

function showMonitor(open) {
  document.body.classList.toggle('monitor-open', open && mobile.matches);
  if (mobile.matches && space === 'workspace') byId(open ? 'close-monitor' : 'open-monitor').focus();
}

function providerLabel(container, provider) {
  const line = container.querySelector('.agent-line');
  const icon = provider === localProvider ? 'manager' : provider === manualProvider ? 'spark' : 'terminal';
  if (line.dataset.icon !== icon) {
    line.dataset.icon = icon;
    line.querySelector('use').setAttribute('href', '#' + icon);
  }
  const name = line.querySelector('.provider, #provider');
  if (name.textContent !== provider) name.textContent = provider;
}

// POST and SSE travel over separate connections. Wait for the first snapshot
// of a newly-created chat before selecting it or sending its first message.
async function select(id) {
  if (id && !state.chats.some(entry => entry.id === id)) {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        waiters.delete(id);
        reject(new Error('Waiting for the new conversation. Reconnect or reload Nexus.'));
      }, 8000);
      waiters.set(id, () => { clearTimeout(timeout); resolve(); });
    });
  }
  const target = state.chats.find(entry => entry.id === id);
  if (target) space = target.space;
  selected = id;
  previous.set(space, selected);
  library.reveal(target);
  promptBox.value = drafts.get(id) || '';
  if (flyout.matches) showRail(false);
  showMonitor(false);
  render();
  resize();
}

function recentId(page) {
  const inbox = state.chats.filter(entry => entry.space === page && entry.location === 'inbox');
  return inbox.find(entry => entry.id === previous.get(page))?.id ??
    inbox.sort((a,b) => b.updatedAt.localeCompare(a.updatedAt))[0]?.id ?? null;
}

function switchPage(page) {
  if (!['chat','workspace','life'].includes(page)) return;
  if (space !== page && selected) previous.set(space,selected);
  space = page;
  library.clearSearch();
  select(page==='life' ? null : recentId(page));
}

async function create(projectId = null) {
  if (space === 'life') throw Error('Choose Chat or Workspace to create a conversation.');
  const source = space, before = selected;
  const options = { space, projectId };
  if (space === 'workspace') options.agent = chat()?.agent ?? 'codex';
  const { id } = await post('chat', options);
  if (source === space && before === selected) {
    library.clearSearch();
    await select(id);
  }
  return id;
}

function nearEnd(element) {
  return element.scrollHeight - element.scrollTop - element.clientHeight < 48;
}

function renderMessages(entry, status, switched) {
  const list = byId('messages');
  const scroll = byId('conversation');
  const manual = entry?.agent === 'gemini' && entry.location === 'inbox';
  const follow = switched || manual === byId('manual').hidden || nearEnd(scroll);
  if (switched) list.replaceChildren();
  const turns = entry ? [...entry.history, entry].filter(turn => turn.task) : [];
  byId('welcome').hidden = manual || turns.length > 0;
  list.hidden = !turns.length;
  while (list.childElementCount > turns.length) list.lastElementChild.remove();
  turns.forEach((turn, index) => {
    if (!list.children[index]) list.append(byId('turn').content.cloneNode(true));
    const node = list.children[index];
    const outcome = turn === entry ? status : turn.status;
    const set = (selector, value) => {
      const target = node.querySelector(selector);
      if (target.textContent !== value) target.textContent = value;
    };
    providerLabel(node, turn.replySource === 'user' ? 'Your notes · Manual input' : turn.provider);
    set('.request', turn.task);
    set('.answer', turn.assistant || '');
    set('.result', outcome === 'Manual handoff' ? '' : outcome);
    node.querySelector('.result').dataset.tone = color(outcome);
    const time = node.querySelector('time');
    time.hidden = !turn.timestamp;
    if (turn.timestamp) {
      time.dateTime = turn.timestamp;
      const prefix = turn.provider === manualProvider ? 'Attached ' : '';
      set('time', prefix + new Date(turn.timestamp).toLocaleString());
    }
    node.querySelector('.failure').hidden = !turn.error;
    set('.failure', turn.error || '');
    node.querySelector('.context').hidden = !turn.brief || (turn === entry && manual && !turn.assistant);
    set('.context pre', turn.brief || '');
    const output = node.querySelector('.tool-output');
    if (output.hidden && turn.tools && turn.provider === localProvider) output.open = true;
    output.hidden = !turn.tools;
    set('.tool-output pre', turn.tools || '');
    const branch = node.querySelector('.branch-workspace');
    branch.hidden = entry.location === 'trash';
    branch.disabled = !connected || active.has(entry.status);
    branch.onclick = () => library.branch(entry.id, index);
  });
  renderManual(entry, manual, switched);
  if (follow && (turns.length || manual)) scroll.scrollTop = scroll.scrollHeight;
}

function renderManual(entry, manual, switched) {
  byId('manual').hidden = !manual;
  const wasManual = byId('composer').hidden;
  byId('composer').hidden = byId('shortcut').hidden = manual;
  if (wasManual && !manual) resize();
  if (switched) requestBox.value = requests.get(selected) || '';
  const brief = byId('brief');
  const current = manual && entry.brief && !entry.assistant;
  const preparing = !current || replacing.has(entry.turnId);
  byId('archive-hint').hidden = !entry?.brief || !!entry?.assistant;
  byId('return-brief').hidden = !current;
  byId('context-hint').hidden = !!current;
  byId('prepare').hidden = !preparing;
  byId('handoff').hidden = preparing;
  if (switched || brief.dataset.id !== (entry?.turnId || '')) {
    brief.dataset.id = entry?.turnId || '';
    byId('copy-feedback').textContent = '';
    replyBox.value = replies.get(entry?.turnId) || '';
  }
  if (brief.value !== (entry?.brief || '')) brief.value = entry?.brief || '';
}

function renderMonitor(entry, status, switched) {
  providerLabel(byId('monitor'), entry?.replySource === 'user' ? 'Your notes · Manual input' : entry?.provider || 'Codex');
  const label = byId('status');
  if (label.textContent !== status) label.textContent = status;
  label.dataset.tone = color(status);
  const task = byId('task');
  const description = entry?.task || 'No active task';
  if (task.textContent !== description) task.textContent = description;
  task.classList.toggle('muted', !entry?.task);
  timer();
  const unavailable = !connected || pending.has(selected) || (entry && entry.location !== 'inbox');
  byId('stop').disabled = unavailable || !entry?.turnId || (!active.has(status) && !entry.launched) || status === 'Stopping';
  byId('stop').title = entry?.launched ? 'Already launched — cannot recall' : 'Stop this task';
  byId('resume').hidden = entry?.agent !== 'codex' || !entry.threadId || active.has(status) || (status === 'Idle' && !entry.needsResume);
  byId('resume').disabled = unavailable;
  const approval = entry?.approval;
  const newProposal = byId('approval').hidden && approval && status === 'Awaiting approval';
  byId('approval').hidden = !approval || status !== 'Awaiting approval';
  const proposal = byId('proposal');
  if (proposal.textContent !== (approval?.summary || '')) {
    proposal.textContent = approval?.summary || '';
    proposal.scrollTop = 0;
  }
  byId('deny').disabled = byId('approve').disabled = unavailable || !approval;
  const error = !connected && receivedAt ? 'Event stream disconnected. Reconnecting…' : entry?.error;
  byId('provider-error').hidden = !error;
  byId('provider-error').textContent = error || '';
  for (const key of ['assistant', 'tools']) {
    const output = byId(key);
    const follow = switched || nearEnd(output);
    const value = entry?.[key];
    const fallback = key === 'tools' ? 'No tool activity yet'
      : entry?.provider === localProvider ? 'Local tool only'
      : entry?.provider === manualProvider ? 'No reply attached' : 'No response yet';
    output.classList.toggle('empty', !value);
    if (output.textContent !== (value || fallback)) output.textContent = value || fallback;
    if (follow) output.scrollTop = output.scrollHeight;
  }
  if (switched || newProposal) document.querySelector('.monitor-body').scrollTop = 0;
}

function controls() {
  const entry = chat();
  const manual = entry?.agent === 'gemini';
  const busy = pending.has(selected);
  const locked = !connected || busy || active.has(entry?.status) || (entry && entry.location !== 'inbox');
  byId('new-chat').disabled = space === 'life' || !connected || pending.has(null);
  for (const agent of ['codex', 'gemini']) {
    byId(agent).disabled = locked;
    byId(agent).setAttribute('aria-pressed', String((entry?.agent || 'codex') === agent));
  }
  byId('health').disabled = byId('manager-action').disabled = locked;
  promptBox.disabled = !connected || busy || manual;
  byId('send').disabled = manual || locked || entry?.needsResume || !promptBox.value.trim();
  for (const button of starters) button.disabled = manual || locked || entry?.needsResume;
  requestBox.disabled = replyBox.disabled = !manual || busy;
  byId('create-brief').disabled = !manual || locked || !requestBox.value.trim();
  byId('attach').disabled = !manual || locked || !entry?.brief || !!entry?.assistant || !replyBox.value.trim();
  byId('replace-brief').disabled = locked;
}

byId('nx-memory').onclick = () => window.NX.memoryCenter();

function render() {
  const entry = chat();
  const isChat = space === 'chat';
  const isLife = space === 'life';
  document.body.classList.toggle('chat-mode', isChat);
  document.body.classList.toggle('life-mode', isLife);
  byId('life-page').hidden = byId('life-sidebar').hidden = !isLife;
  byId('rail').setAttribute('aria-label',isLife?'Pages and Life navigation':'Conversations');
  byId('chat-page').hidden = !isChat;
  byId('new-chat').disabled = isLife || !connected || pending.has(null);
  window.NX.context = {state,entry,connected,api};
  window.NX.tasks();
  const memoryLink=byId('nx-memory');
  memoryLink.disabled=!connected || !state.memory;
  memoryLink.querySelector('span').textContent=state.memory?.pending || '';
  library.render();
  life.update(isLife);
  if (isLife) return;
  window.nexusChat.render({ state, entry: isChat ? entry : undefined, connected, api });
  window.nexusCollaborate.render({ state, entry: isChat ? undefined : entry, connected, api });
  if (isChat) return;
  const status = connected ? (entry?.status || 'Idle') : 'Status unknown';
  const switched = displayedChat !== selected;
  displayedChat = selected;
  byId('title').textContent = title(entry);
  byId('workspace-more').hidden = !entry;
  const readOnly = entry && entry.location !== 'inbox';
  document.querySelector('main').classList.toggle('read-only', !!readOnly);
  byId('workspace-restore').hidden = !readOnly;
  byId('workspace-restore').querySelector('span').textContent = entry?.location === 'trash'
    ? 'This conversation is in Trash.' : 'This conversation is archived.';
  byId('workspace-restore').querySelector('button').disabled = !connected;
  byId('simulated').hidden = !state.simulated;
  byId('monitor-simulated').hidden = !state.simulated;
  byId('stream-error').hidden = connected;
  byId('storage-warning').hidden = !state.warning;
  byId('storage-warning').textContent = state.warning || '';
  byId('connection').textContent = connected ? 'Event stream connected' : 'Reconnecting…';
  byId('connection').dataset.tone = connected ? 'good' : 'danger';
  byId('intro').textContent = state.simulated
    ? 'Try a simulated task and follow it in the monitor.'
    : 'Ask Codex a question or pick a starting point.';
  starters.forEach((button, index) => {
    button.querySelector('span').textContent = (state.simulated ? demos : templates)[index];
  });
  const notice = notices.get(selected) || (entry?.agent === 'codex' && entry?.needsResume
    ? 'Resume the Codex thread in the monitor before sending a message.'
    : '');
  byId('notice').hidden = !notice;
  byId('notice').textContent = notice || '';
  // On narrow screens the monitor replaces the chat and its action feedback.
  const feedback = notices.get(selected);
  byId('monitor-notice').hidden = !feedback;
  byId('monitor-notice').textContent = feedback || '';
  byId('activity').hidden = !entry?.task && !entry?.needsResume;
  byId('activity').dataset.tone = color(status);
  byId('activity').querySelector('span').textContent = status + ' · View monitor';
  renderMessages(entry, status, switched);
  renderMonitor(entry, status, switched);
  controls();
}

async function post(action, data) {
  const response = await fetch('/api/' + action, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Request failed');
  return result;
}

// Snapshot identifiers before sending. Switching chats cannot redirect an in-flight action.
async function perform(action, extra = {}) {
  const entry = chat();
  const origin = selected;
  let id = action === 'chat' ? null : origin;
  if (!connected || pending.has(id)) return;
  pending.add(id);
  notices.delete(origin);
  render();
  try {
    if (id === null) {
      const created = await post('chat', { space: 'workspace', agent: extra.agent ?? entry?.agent ?? 'codex' });
      pending.delete(null);
      id = created.id;
      pending.add(id);
      if (origin === null) {
        drafts.set(id, drafts.get(null) || '');
        drafts.delete(null);
      }
      if (space === 'workspace' && (selected === origin || selected === id)) await select(id);
      if (action === 'chat' || action === 'agent') return;
    }
    const target = ['stop', 'approval', 'reply'].includes(action) ? { id, turnId: entry.turnId } : { id };
    await post(action, { ...target, ...extra });
    if (action === 'send') {
      drafts.delete(id);
      if (selected === id) {
        promptBox.value = '';
        resize();
      }
    }
    if (action === 'resume') notices.set(id, 'Codex thread resumed. You can continue the conversation.');
    if (action === 'handoff') {
      requests.delete(id);
      if (selected === id) requestBox.value = '';
    }
    if (action === 'reply') {
      replies.delete(entry.turnId);
      if (selected === id) replyBox.value = '';
    }
    if (action === 'tool' && extra.tool === 'open_task_manager' && selected === id) showMonitor(true);
  } catch (error) {
    notices.set(id ?? origin, error instanceof TypeError ? 'Could not reach Nexus.' : error.message);
  } finally {
    pending.delete(id);
    render();
    if (selected === id && !mobile.matches && ['chat', 'send', 'resume', 'agent'].includes(action)) {
      (chat()?.agent === 'gemini' ? requestBox : promptBox).focus();
    }
  }
}

function resize() {
  promptBox.style.height = 'auto';
  if (promptBox.scrollHeight) promptBox.style.height = promptBox.scrollHeight + 'px';
}

const api = {
  post, select, create, title, showRail, switchPage, color,
  get space() { return space; },
  get state() { return state; },
  get connected() { return connected; },
  get activeProjectId() { return chat()?.projectId ?? null; },
  get selected() { return selected; },
  active: entry => active.has(entry.status) || pending.has(entry.id),
  branch: (id, index) => library.branch(id, index),
  restore: id => library.restore(id),
  manage: (id,event) => library.manage(id,event),
};
const library = window.buildLibrary(api);
const life = window.createLifePane(api);
byId('life-rail').onclick = () => showRail(byId('rail').inert);
byId('workspace-more').onclick = event => library.manage(selected, event);
byId('workspace-restore').querySelector('button').onclick = () => library.restore(selected);
for (const agent of ['codex', 'gemini']) {
  byId(agent).onclick = () => {
    if (agent !== (chat()?.agent || 'codex')) perform('agent', { agent });
  };
}
byId('health').onclick = () => perform('tool', { tool: 'inspect_system_health' });
byId('manager-action').onclick = () => perform('tool', { tool: 'open_task_manager' });
byId('stop').onclick = () => perform('stop');
byId('resume').onclick = () => perform('resume');
for (const choice of ['approve', 'deny']) {
  byId(choice).onclick = () => perform('approval', {
    approvalId: chat().approval.id, approve: choice === 'approve'
  });
}
for (const button of starters) {
  button.onclick = () => {
    if (state.simulated) return perform('send', { text: button.textContent });
    promptBox.value = button.textContent + ' ';
    promptBox.dispatchEvent(new Event('input'));
    promptBox.focus();
  };
}
byId('composer').onsubmit = event => {
  event.preventDefault();
  if (!byId('send').disabled) perform('send', { text: promptBox.value.trim() });
};
requestBox.oninput = () => {
  requests.set(selected, requestBox.value);
  controls();
};
replyBox.oninput = () => {
  replies.set(chat().turnId, replyBox.value);
  controls();
};
byId('prepare').onsubmit = event => {
  event.preventDefault();
  if (!byId('create-brief').disabled) perform('handoff', { text: requestBox.value.trim() });
};
byId('handoff').onsubmit = event => {
  event.preventDefault();
  if (!byId('attach').disabled) perform('reply', { text: replyBox.value.trim() });
};
byId('replace-brief').onclick = () => {
  replacing.add(chat().turnId);
  render();
  requestBox.focus();
};
byId('return-brief').onclick = () => {
  replacing.delete(chat().turnId);
  render();
  replyBox.focus();
};
byId('copy').onclick = async () => {
  const brief = byId('brief');
  const value = brief.value;
  try {
    await navigator.clipboard.writeText(value);
    if (value === brief.value) byId('copy-feedback').textContent = 'Copied. Paste the brief into Gemini.';
  } catch {
    if (value !== brief.value) return;
    brief.focus();
    brief.select();
    byId('copy-feedback').textContent = 'Brief selected. Use your device’s Copy command.';
  }
};
promptBox.oninput = () => {
  drafts.set(selected, promptBox.value);
  resize();
  controls();
};
promptBox.onkeydown = event => {
  if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    byId('composer').requestSubmit();
  }
};

byId('toggle-rail').onclick = () => showRail(byId('rail').inert);
byId('close-rail').onclick = byId('scrim').onclick = () => showRail(false);
byId('activity').onclick = byId('open-monitor').onclick = () => showMonitor(true);
byId('close-monitor').onclick = () => showMonitor(false);
document.onkeydown = event => {
  if (space==='life' && !document.body.classList.contains('rail-open')) return;
  if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog[open]')) return;
  if (flyout.matches) showRail(false);
  showMonitor(false);
};
flyout.onchange = () => showRail(!flyout.matches);
mobile.onchange = () => showMonitor(false);
showRail(!flyout.matches);
setInterval(timer, 100);

// Each event is a complete, already redacted view of all threads, including after reconnect.
const stream = new EventSource('/api/events');
stream.onmessage = event => {
  const next = JSON.parse(event.data);
  for (const entry of next.chats) {
    if (entry.needsResume && !state.chats.find(old => old.id === entry.id)?.needsResume) {
      notices.delete(entry.id);
    }
  }
  const first = !receivedAt;
  state = next;
  if (first && location.hash==='#life') space='life';
  if (first || (selected && !state.chats.some(entry => entry.id === selected))) {
    selected = recentId(space);
    library.reveal(chat());
    promptBox.value = drafts.get(selected) || '';
  }
  for (const [id, resolve] of waiters) {
    if (!next.chats.some(entry => entry.id === id)) continue;
    waiters.delete(id);
    resolve();
  }
  connected = true;
  receivedAt = performance.now();
  render();
};
stream.onerror = () => {
  if (connected) for (const entry of state.chats) entry.elapsedMs = elapsed(entry);
  connected = false;
  render();
};
})();
