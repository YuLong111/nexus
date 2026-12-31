import { randomUUID } from 'node:crypto';
import { redact } from './redact.mjs';

const now = () => new Date().toISOString();
const active = new Set(['Running', 'Generating response', 'Executing tools', 'Awaiting approval', 'Stopping']);
const operations = new Map([
  ['rename', ['title']], ['move', ['projectId']], ['branch', ['index']],
  ['pin', []], ['unpin', []], ['archive', []], ['trash', []], ['restore', []],
]);

function fields(data, valid) {
  if (Object.keys(data).some(key => !valid.includes(key))) throw new Error('Unexpected fields.');
}

function label(value, limit, optional = false) {
  if (typeof value !== 'string' || value.length > limit || (!optional && !value.trim())) {
    throw new Error('Enter ' + (optional ? 'up to ' : '1 to ') + limit + ' characters.');
  }
  return redact(value.trim());
}

// Projects and folders are virtual. Their names never become filesystem paths.
export function createLibrary({ chats, projects, publish, branch }) {
  const entries = new Map();
  const activity = new Map();

  function initialize(saved) {
    const { id, title = '', pinned = false, location = 'inbox',
      projectId = null, updatedAt = now() } = saved;
    entries.set(id, { title, pinned, location, projectId, updatedAt });
    activity.set(id, saved.turnId);
  }

  function metadata(id) {
    if (!entries.has(id)) initialize({ id });
    return entries.get(id);
  }

  function decorate(view) {
    const entry = metadata(view.id);
    // Reordering the list on every streaming delta disrupts chat selection.
    if (view.turnId && activity.get(view.id) !== view.turnId) {
      entry.updatedAt = now();
      activity.set(view.id, view.turnId);
    }
    return { space: 'workspace', ...view, ...entry };
  }

  function project(id) {
    const item = projects.find(p => p.id === id);
    if (!item) throw new Error('Project or folder not found.');
    return item;
  }

  function ancestors(id) {
    const path = [];
    const seen = new Set();
    while (id !== null) {
      if (seen.has(id)) throw new Error('Folder cannot contain itself.');
      seen.add(id);
      const item = project(id);
      path.push(item);
      id = item.parentId;
    }
    return path;
  }

  function instructions(id) {
    return ancestors(metadata(id).projectId).reverse()
      .map(p => p.instructions).filter(Boolean).join('\n\n');
  }

  function organize(data) {
    const { op, id } = data;
    if (op === 'delete') {
      fields(data, ['op', 'id']);
      const item = project(id);
      for (const child of projects) if (child.parentId === id) child.parentId = item.parentId;
      for (const entry of entries.values()) if (entry.projectId === id) entry.projectId = item.parentId;
      projects.splice(projects.indexOf(item), 1);
      return { id };
    }
    if (op !== 'create' && op !== 'edit') throw new Error('Unknown project action.');
    fields(data, op === 'create' ? ['op', 'name', 'instructions', 'parentId']
      : ['op', 'id', 'name', 'instructions', 'parentId']);
    const item = op === 'create' ? { id: randomUUID(), parentId: null, instructions: '' } : project(id);
    const { parentId = item.parentId, name = item.name, instructions = item.instructions } = data;
    if (ancestors(parentId).includes(item)) throw new Error('Folder cannot contain itself.');
    Object.assign(item, { name: label(name, 100), instructions: label(instructions, 4000, true), parentId });
    if (op === 'create') projects.push(item);
    return { id: item.id };
  }

  function manage(data) {
    const { id, op } = data;
    const extras = operations.get(op);
    if (!extras) throw new Error('Unknown conversation action.');
    fields(data, ['op', 'id', ...extras]);
    const chat = chats.get(id);
    if (!chat) throw new Error('Conversation not found.');
    const view = decorate(chat.snapshot());
    if (chat.busy || chat.current?.active || active.has(view.status)) {
      throw new Error('Finish or stop this task first.');
    }
    const entry = metadata(id);
    if ((entry.location === 'trash' && op !== 'restore') ||
        (entry.location === 'archive' && !['restore', 'trash', 'branch'].includes(op))) {
      throw new Error('Restore this conversation first.');
    }
    switch (op) {
      case 'rename': entry.title = label(data.title, 160); break;
      case 'pin': case 'unpin': entry.pinned = op === 'pin'; break;
      case 'archive': entry.location = 'archive'; break;
      case 'trash': entry.location = 'trash'; break;
      case 'restore': entry.location = 'inbox'; break;
      case 'move':
        if (data.projectId !== null) project(data.projectId);
        entry.projectId = data.projectId;
        break;
      case 'branch': {
        const turn = [...view.history, view][data.index];
        if (!Number.isInteger(data.index) || !turn?.task) throw new Error('Choose an existing message.');
        const newId = branch(view, data.index);
        const name = entry.title || view.history[0]?.task || view.task;
        Object.assign(metadata(newId), { title: ('Branch · ' + name).slice(0, 160), projectId: entry.projectId });
        return { id: newId };
      }
    }
    entry.updatedAt = now();
    return { id };
  }

  function action(path, data) {
    if (path !== '/api/manage' && path !== '/api/project') throw new Error('Unknown action.');
    const result = path === '/api/manage' ? manage(data) : organize(data);
    publish();
    return result;
  }

  return { initialize, metadata, decorate, instructions, action };
}
