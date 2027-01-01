'use strict';

// The server is the source of truth. Only search, grouping and menus are local.
window.buildLibrary = function (api) {
  const $ = id => document.getElementById(id);
  const nav = $('chats');
  const menu = $('lib-menu');
  const modal = $('lib-modal');
  const query = $('lib-query');
  const collapsed = new Set();
  let view = 'inbox';
  let lastLayout = '';
  let timeout;
  let dragging;
  let menuAnchor;

  function el(tag, cls, text) {
    const element = document.createElement(tag);
    if (cls) element.className = cls;
    if (text) element.textContent = text;
    return element;
  }

  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS(svg.namespaceURI, 'use');
    use.setAttribute('href', '#' + name);
    svg.setAttribute('aria-hidden', 'true');
    svg.append(use);
    return svg;
  }

  function button(name, glyph, fn, cls = '') {
    const node = el('button', cls);
    node.type = 'button';
    node.append(icon(glyph), el('span', '', name));
    node.onclick = fn;
    return node;
  }

  function compact(name, glyph, fn) {
    const node = button(name, glyph, fn, 'lib-small');
    node.lastChild.hidden = true;
    node.setAttribute('aria-label', name);
    node.title = name;
    return node;
  }

  function toast(text) {
    clearTimeout(timeout);
    $('lib-toast').textContent = text;
    $('lib-toast').hidden = false;
    timeout = setTimeout(() => { $('lib-toast').hidden = true; }, 3800);
  }

  async function run(action) {
    try { await action(); }
    catch (err) { toast(err instanceof TypeError ? 'Could not reach Nexus.' : err.message); }
  }

  function hideMenu() {
    menu.hidden = true;
    menuAnchor?.setAttribute('aria-expanded', 'false');
    menuAnchor = null;
  }

  function popup(event, options) {
    event.preventDefault();
    const anchor = event.currentTarget;
    const close = menuAnchor === anchor && event.type !== 'contextmenu';
    hideMenu();
    if (close) return;
    menuAnchor = anchor;
    anchor.setAttribute('aria-expanded', 'true');
    menu.replaceChildren();
    for (const [name, glyph, fn, danger] of options) {
      const item = button(name, glyph, () => { hideMenu(); run(fn); }, danger ? 'lib-danger' : '');
      item.disabled = !fn;
      menu.append(item);
    }
    const bounds = anchor.getBoundingClientRect();
    menu.hidden = false;
    const context = event.type === 'contextmenu';
    const x = context ? event.clientX : bounds.left;
    const y = context ? event.clientY : bounds.bottom + 3;
    menu.style.left = Math.max(8, Math.min(x, innerWidth - menu.offsetWidth - 8)) + 'px';
    menu.style.top = Math.max(8, Math.min(y, innerHeight - menu.offsetHeight - 8)) + 'px';
    menu.querySelector('button:enabled')?.focus({ preventScroll: true });
  }

  document.addEventListener('pointerdown', event => {
    if (!menu.hidden && !menu.contains(event.target) && !menuAnchor?.contains(event.target)) hideMenu();
  });
  document.addEventListener('focusin', event => {
    if (!menu.hidden && !menu.contains(event.target) && !menuAnchor?.contains(event.target)) hideMenu();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !menu.hidden) {
      event.preventDefault();
      const anchor = menuAnchor;
      hideMenu();
      anchor?.focus();
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' &&
        !document.querySelector('dialog[open]') && !event.composedPath().some(node=>node instanceof HTMLDialogElement)) {
      event.preventDefault();
      api.showRail(true);
      if (api.space === 'life') {
        $('lib-life').focus();
        return;
      }
      query.focus();
      query.select();
    }
  });
  window.addEventListener('resize', hideMenu);
  nav.addEventListener('scroll', hideMenu);

  function promptUser(caption, fields, confirm, submit, description = '') {
    $('lib-caption').textContent = caption;
    $('lib-description').textContent = description;
    $('lib-description').hidden = !description;
    $('lib-error').hidden = true;
    $('lib-fields').replaceChildren();
    for (const [name, label, value, size, choices] of fields) {
      const row = el('label', '', label);
      const input = el(choices ? 'select' : name === 'instructions' ? 'textarea' : 'input');
      input.name = name;
      if (choices) for (const [id, text] of choices) input.add(new Option(text, id));
      else {
        input.required = name !== 'instructions';
        input.maxLength = size;
        input.autocomplete = 'off';
      }
      input.value = value;
      row.append(input);
      $('lib-fields').append(row);
    }
    $('lib-submit').textContent = confirm;
    $('lib-submit').disabled = false;
    $('lib-form').onsubmit = async event => {
      event.preventDefault();
      $('lib-submit').disabled = true;
      try {
        await submit(Object.fromEntries(new FormData(event.target)));
        modal.close();
      } catch (err) {
        $('lib-error').textContent = err instanceof TypeError ? 'Could not reach Nexus.' : err.message;
        $('lib-error').hidden = false;
        $('lib-submit').disabled = false;
      }
    };
    modal.showModal();
    $('lib-fields').querySelector('input')?.select();
  }
  $('lib-cancel').onclick = () => modal.close();

  const folders = () => api.state.projects || [];
  const project = id => folders().find(p => p.id === id);
  function path(id) {
    const parents = [];
    for (let p = project(id); p && !parents.includes(p); p = project(p.parentId)) parents.unshift(p);
    return parents;
  }
  const projectName = id => path(id).map(p => p.name).join(' / ');
  const expand = id => path(id).forEach(p => collapsed.delete(p.id));

  function clearSearch() {
    view = 'inbox';
    query.value = '';
  }

  function reveal(chat) {
    view = chat?.location ?? 'inbox';
    expand(chat?.projectId);
  }

  function projectForm(parentId, existing) {
    const kind = parentId ? 'folder' : 'project';
    const fields = [
      ['name', 'Name', existing?.name ?? '', 100],
      ['instructions', 'Shared instructions (optional)', existing?.instructions ?? '', 4000],
    ];
    const description = 'Instructions apply to new requests in this group and its folders. Leave out private information.';
    promptUser((existing ? 'Edit ' : 'New ') + kind, fields, existing ? 'Save' : 'Create', async data => {
      const operation = existing ? { op: 'edit', id: existing.id } : { op: 'create', parentId };
      await api.post('project', { ...operation, ...data });
      clearSearch();
      expand(parentId);
      render();
    }, description);
  }

  async function newChat(projectId = null) {
    if ($('new-chat').disabled) return;
    $('new-chat').disabled = true;
    try { await api.create(projectId); }
    finally { $('new-chat').disabled = !api.connected; }
  }

  function folderMenu(folder, event) {
    const kind = folder.parentId ? 'folder' : 'project';
    popup(event, [
      ['New chat here', 'plus', () => newChat(folder.id)],
      ['New folder', 'lib-folder', () => projectForm(folder.id)],
      ['Edit ' + kind, 'lib-edit', () => projectForm(folder.parentId, folder)],
      ['Remove ' + kind, 'lib-trash', () => promptUser('Remove ' + kind + '?', [], 'Remove',
        () => api.post('project', { op: 'delete', id: folder.id }),
        'Conversations and folders in “' + folder.name + '” will move up one level. No chats will be deleted.'), true],
    ]);
  }

  async function move(id, projectId) {
    await api.post('manage', { id, op: 'move', projectId });
    expand(projectId);
    clearSearch();
    render();
    toast(projectId ? 'Moved to ' + projectName(projectId) : 'Moved to Recent');
  }

  function moveForm(chat) {
    const options = [['', 'Recent · No project'], ...folders().map(p => [p.id, projectName(p.id)])];
    promptUser('Move conversation', [['destination', 'Destination', chat.projectId || '', 0, options]], 'Move',
      data => move(chat.id, data.destination || null));
  }

  function exportChat(entry, format) {
    const turns = [...entry.history, entry].filter(t => t.task).map(turn => ({
      request: turn.task, provider: turn.replySource === 'user' ? 'Your notes' : turn.provider,
      status: turn.status, timestamp: turn.timestamp,
      mode: turn.mode, brief: turn.brief, output: turn.replies?.length ? undefined : turn.assistant,
      replies: turn.replies, tools: turn.tools, error: turn.error,
    }));
    const title = api.title(entry);
    const source = api.state.simulated ? 'Simulated' : entry.space === 'chat' ? 'Chat' : 'Workspace';
    const lines = ['# ' + title, source];
    for (const turn of turns) {
      lines.push('## You', turn.request, '## ' + turn.provider + ' · ' + turn.status);
      if (turn.timestamp) lines.push(turn.timestamp);
      if (turn.brief) lines.push('### Manual brief', turn.brief);
      if (turn.output) lines.push(turn.output);
      for (const r of turn.replies || []) lines.push('### ' + (r.name || r.provider) + ' · ' + r.status +
        (r.source === 'simulated' ? ' · Simulated' : r.source === 'plan' ? ' · ChatGPT plan' : ''), r.text, r.error);
      if (turn.tools) lines.push('### Tool output', turn.tools);
      if (turn.error) lines.push(turn.error);
    }
    const file = format === 'md' ? lines.filter(Boolean).join('\n\n') : JSON.stringify({ title, source, turns }, null, 2);
    const href = URL.createObjectURL(new Blob([file], { type: format === 'md' ? 'text/markdown' : 'application/json' }));
    const link = document.createElement('a');
    link.href = href;
    link.download = 'Nexus - ' + title.replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 65) + '.' + format;
    link.click();
    setTimeout(() => URL.revokeObjectURL(href), 10000);
  }

  const restore = id => run(async () => {
    await api.post('manage', { id, op: 'restore' });
    clearSearch();
    expand(api.state.chats.find(entry => entry.id === id)?.projectId);
    render();
    toast('Conversation restored.');
  });
  const branch = (id, index) => run(async () => {
    const created = await api.post('manage', { id, op: 'branch', index });
    clearSearch();
    await api.select(created.id);
    toast('Opened a separate conversation.');
  });

  function manage(id, event) {
    const entry = api.state.chats.find(chat => chat.id === id);
    if (!entry) return;
    const editable = !api.active(entry) && api.connected;
    const act = op => editable && (() => api.post('manage', { id, op }));
    const items = [];
    if (entry.location === 'inbox') {
      items.push(['Rename', 'lib-edit', editable && (() => promptUser('Rename conversation',
        [['title', 'Title', api.title(entry).slice(0, 160), 160]], 'Rename',
        data => api.post('manage', { id, op: 'rename', ...data })))],
      [entry.pinned ? 'Unpin' : 'Pin', 'lib-pin', act(entry.pinned ? 'unpin' : 'pin')],
      ['Move to…', 'lib-folder', editable && (() => moveForm(entry))]);
    } else items.push(['Restore', 'refresh', editable && (() => restore(id))]);
    if (entry.location !== 'trash' && entry.task) {
      items.push(['Branch conversation', 'lib-branch', editable && (() => branch(id, entry.history.length))]);
    }
    items.push(['Export Markdown', 'lib-export', () => exportChat(entry, 'md')],
      ['Export JSON', 'lib-export', () => exportChat(entry, 'json')]);
    if (entry.location === 'inbox') items.push(['Archive', 'lib-archive', act('archive')]);
    if (entry.location !== 'trash') items.push(['Move to Trash', 'lib-trash', act('trash'), true]);
    popup(event, items);
  }

  function dropTarget(row, id) {
    row.ondragover = event => {
      if (!dragging) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      row.classList.add('lib-drop');
    };
    row.ondragleave = () => row.classList.remove('lib-drop');
    row.ondrop = event => {
      event.preventDefault();
      row.classList.remove('lib-drop');
      if (dragging) run(() => move(dragging, id));
      dragging = null;
    };
  }

  function chatRow(entry, pinned = false) {
    const label = api.title(entry);
    const row = el('div', 'lib-row');
    const main = button(label, pinned ? 'lib-pin' : 'chat', () => api.select(entry.id), 'lib-item');
    main.title = [label, entry.replySource === 'user' ? 'Your notes' : entry.provider, entry.status].join(' · ');
    main.classList.toggle('nx-unread',NX.unread.has(entry.id));
    main.setAttribute('aria-current', String(entry.id === api.selected));
    if (api.active(entry) || ['Failed', 'Status unknown'].includes(entry.status)) {
      const dot = el('i');
      dot.dataset.tone = api.color(entry.status);
      dot.setAttribute('aria-label', entry.status);
      main.append(dot);
    }
    const more = compact('Options for ' + label, 'lib-more', e => manage(entry.id, e));
    row.append(main, more);
    row.oncontextmenu = e => manage(entry.id, e);
    row.draggable = entry.location === 'inbox' && !api.active(entry);
    row.ondragstart = event => {
      dragging = entry.id;
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', entry.id);
    };
    row.ondragend = () => { dragging = null; };
    return row;
  }

  function folderRow(folder, chats) {
    const group = el('div', 'lib-group');
    const row = el('div', 'lib-row');
    const open = !collapsed.has(folder.id);
    const main = button(folder.name, 'lib-folder', () => {
      if (open) collapsed.add(folder.id); else collapsed.delete(folder.id);
      render();
    }, 'lib-item lib-project');
    main.prepend(icon('lib-arrow'));
    main.title = projectName(folder.id);
    main.setAttribute('aria-expanded', String(open));
    row.append(main, compact('Options for ' + folder.name, 'lib-more', event => folderMenu(folder, event)));
    row.oncontextmenu = event => folderMenu(folder, event);
    dropTarget(row, folder.id);
    group.append(row);
    if (open) {
      const children = el('div', 'lib-nested');
      for (const child of folders().filter(p => p.parentId === folder.id)) children.append(folderRow(child, chats));
      for (const chat of chats.filter(c => c.projectId === folder.id)) children.append(chatRow(chat));
      if (!children.childElementCount) children.append(button('New chat here', 'plus',
        () => run(() => newChat(folder.id)), 'lib-item lib-muted'));
      group.append(children);
    }
    return group;
  }

  function matches(chat, term) {
    const texts = [api.title(chat), projectName(chat.projectId)];
    for (const turn of [...chat.history, chat]) {
      texts.push(turn.task, turn.assistant, turn.tools, turn.brief, turn.error);
      for (const reply of turn.replies || []) texts.push(reply.text);
    }
    return texts.some(value => value?.toLowerCase().includes(term));
  }

  function heading(name, action) {
    const row = el('div', 'lib-heading');
    row.append(el('h2', 'eyebrow', name));
    if (action) row.append(action);
    nav.append(row);
    return row;
  }

  function render() {
    const { state, space, selected, connected } = api;
    const term = query.value.trim().toLowerCase();
    const chats = state.chats.filter(c => c.space === space);
    for (const mode of ['chat', 'workspace', 'life']) {
      const tab = $('lib-' + mode);
      tab.setAttribute('aria-pressed', String(mode === space));
      tab.classList.toggle('lib-busy', mode !== space && state.chats.some(c => c.space === mode && api.active(c)));
    }
    if (space === 'life') return;
    for (const location of ['archive', 'trash']) {
      const link = $('lib-' + location + '-link');
      link.setAttribute('aria-pressed', String(view === location));
      link.querySelector('span').textContent = chats.filter(c => c.location === location).length || '';
    }
    $('connection').textContent = connected ? 'Event stream connected' : 'Reconnecting…';
    $('connection').dataset.tone = connected ? 'good' : 'danger';
    $('lib-settings-link').disabled = !connected;
    // Keep focused menu buttons, scroll position and drag sources stable during streaming.
    const list = chats.filter(c => c.location === view && (!term || matches(c, term)))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const layout = JSON.stringify([space, view, connected, selected, term, [...collapsed], folders(),
      list.map(c => [c.id, api.title(c), c.projectId, c.pinned, c.provider, c.replySource, c.status, NX.unread.has(c.id)])]);
    if (layout === lastLayout) return;
    lastLayout = layout;
    nav.replaceChildren();
    if (view !== 'inbox' || term) {
      const name = view === 'trash' ? 'Trash' : view === 'archive' ? 'Archived' : 'Search results';
      heading(name, compact('Show all chats', 'close', () => { clearSearch(); render(); }));
      for (const entry of list) nav.append(chatRow(entry));
      if (!list.length) nav.append(el('p', 'lib-empty', term ? 'No matches.' : 'No conversations here.'));
      return;
    }
    const pinned = list.filter(c => c.pinned);
    if (pinned.length) {
      heading('Pinned');
      for (const entry of pinned) nav.append(chatRow(entry, true));
    }
    const add = compact('New project', 'plus', () => projectForm(null));
    add.disabled = !connected;
    heading('Projects', add);
    for (const folder of folders().filter(p => !p.parentId)) nav.append(folderRow(folder, list));
    if (!folders().length) {
      const first = button('Create project', 'lib-folder', () => projectForm(null), 'lib-item lib-muted');
      first.disabled = !connected;
      nav.append(first);
    }
    dropTarget(heading('Recent'), null);
    const recent = list.filter(c => !c.projectId && !c.pinned);
    for (const entry of recent) nav.append(chatRow(entry));
    if (!recent.length) nav.append(el('p', 'lib-empty', 'No recent chats'));
  }

  $('new-chat').onclick = () => run(() => newChat());
  $('lib-settings-link').onclick = () => { api.showRail(!matchMedia('(max-width: 1119px)').matches); window.nexusChat.settings(); };
  for (const page of ['chat', 'workspace', 'life']) $('lib-' + page).onclick = () => api.switchPage(page);
  for (const location of ['archive', 'trash']) {
    $('lib-' + location + '-link').onclick = () => {
      view = view === location ? 'inbox' : location;
      query.value = '';
      render();
      nav.scrollTop = 0;
    };
  }
  query.oninput = render;
  return { render, clearSearch, reveal, branch, restore, manage };
};
