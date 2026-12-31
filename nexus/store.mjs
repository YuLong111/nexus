import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { redact } from './redact.mjs';

const workspaceProviders = new Set(['Codex', 'Gemini (Manual handoff)', 'Local Windows Tool']);
import {studio, groupSettings} from './studio.mjs';
import {markList} from './group.mjs';
import {memoryState} from './memory.mjs';
const modes = new Set(globalThis.NexusRouting.modes);
const frozen = new Set(['Idle', 'Completed', 'Cancelled', 'Failed', 'Denied', 'Manual handoff', 'Status unknown']);
const text = value => typeof value === 'string' ? redact(value) : '';

export function profile({tone = 'default', memory = '', enabled = false, ...extra} = {}) {
  if (Object.keys(extra).length || !['default','concise','warm','analytical'].includes(tone) ||
      typeof memory !== 'string' || memory.length > 2000 || typeof enabled !== 'boolean') {
    throw new Error('Invalid Chat preferences.');
  }
  return {tone, memory: text(memory.trim()), enabled};
}

function id(value) {
  if (value == null) return null;
  if (typeof value !== 'string' || !/^[\w.-]{1,160}$/.test(value) || text(value) !== value) {
    throw new Error('Invalid saved identifier.');
  }
  return value;
}

function projectReply(reply) {
  if (!['GPT', 'Gemini'].includes(reply.provider) || ![1, 2].includes(reply.round)) {
    throw new Error('Invalid saved reply.');
  }
  return {
    profileId:id(reply.profileId),account:Number.isInteger(reply.account)?reply.account:null, agentId:id(reply.agentId),name:text(reply.name),avatar:text(reply.avatar),role:text(reply.role),
    color:/^#[0-9a-f]{6}$/i.test(reply.color) ? reply.color : '', model:text(reply.model),
    timestamp:text(reply.timestamp), restricted:reply.restricted===true, privateTask:reply.privateTask===true,
    provider: reply.provider, round: reply.round, text: text(reply.text), error: text(reply.error),
    ...(['plan','simulated','api'].includes(reply.source) ? {source:reply.source} : {}),
    status: frozen.has(reply.status) ? reply.status : 'Status unknown',
  };
}

// An explicit projection in both directions. Never serialize raw RPC, pending
// approval capabilities, process handles or properties injected into a save.
function projectTurn(value, space) {
  if (space === 'workspace' && !workspaceProviders.has(value.provider)) {
    throw new Error('Invalid saved provider.');
  }
  const ended = frozen.has(value.status);
  const turn = {
    provider: value.provider, turnId: id(value.turnId),
    status: ended ? value.status : 'Status unknown',
    elapsedMs: Number.isSafeInteger(value.elapsedMs) && value.elapsedMs >= 0 ? value.elapsedMs : 0,
    task: text(value.task), assistant: text(value.assistant), tools: text(value.tools),
    error: ended ? text(value.error) : 'Nexus restarted before the outcome was confirmed.',
    approval: null,
  };
  if (value.provider === 'Gemini (Manual handoff)') {
    turn.brief = text(value.brief);
    if (turn.assistant) turn.replySource = value.replySource === 'user' ? 'user' : 'gemini';
  }
  if (space === 'chat') {
    const expected = value.mode === 'gpt' ? 'GPT' : value.mode === 'gemini' ? 'Gemini' : 'Group chat';
    if (!modes.has(value.mode) || !Array.isArray(value.replies) || value.provider !== expected ||
        (value.status !== 'Idle' && !turn.turnId)) throw new Error('Invalid saved chat turn.');
    turn.mode = value.mode;
    turn.quote = id(value.quote);
    turn.marks = markList(value.marks);
    turn.replies = value.replies.map(projectReply);
  }
  if (value.provider === 'Local Windows Tool') {
    if (!['inspect_system_health', 'open_task_manager'].includes(value.tool)) {
      throw new Error('Invalid saved tool.');
    }
    turn.tool = value.tool;
    turn.launched = value.tool === 'open_task_manager' && value.launched === true;
  }
  if (typeof value.timestamp === 'string' && Number.isFinite(Date.parse(value.timestamp))) {
    turn.timestamp = new Date(value.timestamp).toISOString();
  }
  return turn;
}

function projectFolders(projects) {
  const folders = new Map();
  for (const project of projects) {
    const key = id(project.id);
    const name = text(project.name).trim();
    if (!key || !name || folders.has(key)) throw new Error('Invalid saved folder.');
    folders.set(key, {
      id: key, name, parentId: id(project.parentId), instructions: text(project.instructions),
    });
  }
  for (const folder of folders.values()) {
    const seen = new Set();
    let key = folder.parentId;
    while (key !== null) {
      if (seen.has(key) || !folders.has(key)) throw new Error('Invalid folder ancestry.');
      seen.add(key);
      key = folders.get(key).parentId;
    }
  }
  return folders;
}

function projectChats(chats, folders) {
  const ids = new Set();
  const threads = new Set();
  return chats.map(chat => {
    const chatId = id(chat.id);
    const threadId = id(chat.threadId);
    const { space = 'workspace', location = 'inbox' } = chat;
    const projectId = id(chat.projectId);
    if (!chatId || ids.has(chatId) || (threadId && threads.has(threadId)) ||
        !['workspace', 'chat'].includes(space) || (space === 'chat' && threadId) ||
        (projectId && !folders.has(projectId)) ||
        !['inbox', 'archive', 'trash'].includes(location) ||
        !['codex', 'gemini'].includes(chat.agent) || !Array.isArray(chat.history)) {
      throw new Error('Invalid saved chat.');
    }
    ids.add(chatId);
    if (threadId) threads.add(threadId);
    return {
      id: chatId, threadId, agent: chat.agent, history: chat.history.map(turn => projectTurn(turn, space)),
      title: text(chat.title), pinned: chat.pinned === true, location, space, projectId,
      ...(space === 'chat' ? {room:groupSettings(chat.room)} : {}),
      ...(space === 'chat' && modes.has(chat.preferredMode) ? { preferredMode: chat.preferredMode } : {}),
      updatedAt: typeof chat.updatedAt === 'string' && Number.isFinite(Date.parse(chat.updatedAt))
        ? new Date(chat.updatedAt).toISOString() : new Date().toISOString(),
      ...projectTurn(chat, space),
    };
  });
}

// Synchronous same-directory replacement keeps writes ordered, including the
// final update at shutdown. A null path provides an in-memory test session.
export function openStore(file, fake = false) {
  const store = { chats: [], projects: [], memory:memoryState(), studio:studio(), profile: profile(), warning: '', save };
  if (!file) return store;
  let revision = null;
  let readonly = false;
  try {
    revision = readFileSync(file);
    const data = JSON.parse(revision.toString('utf8'));
    if (![1, 2, 3, 4].includes(data.version) || data.simulated !== fake) throw new Error('Incompatible save.');
    // Legacy workspaces acquire library metadata in memory. A successful
    // subsequent change writes the new format without a second history copy.
    const folders = projectFolders(data.version === 1 ? [] : data.projects);
    if (data.version===4 && !data.memory) throw Error('Missing memory profiles.');
    // Leave overdue records for the server's immediate expiry sweep. This
    // schedules an on-disk cleanup even if the owner only starts Nexus.
    const memory = memoryState(data.version===4 ? data.memory : undefined,{retainExpired:true});
    store.studio = studio(data.studio);
    store.profile = profile(data.version === 1 ? undefined : data.profile);
    store.chats = projectChats(data.chats, folders);
    store.projects = [...folders.values()];
    store.memory = memory;
  } catch (error) {
    if (error.code !== 'ENOENT') {
      readonly = true;
      store.warning = 'Cannot read chat history. The original file is untouched. This session is temporary.';
    }
  }
  return store;

  function save(chats, projects = store.projects) {
    if (!file || readonly) return;
    const temporary = file + '.' + randomUUID() + '.tmp';
    try {
      const folders = projectFolders(projects);
      const next = Buffer.from(JSON.stringify({
        studio:studio({...store.studio, memories:store.studio.memories.filter(m=>m.scope !== 'temporary' &&
          (!m.expires || Date.parse(m.expires)>Date.now()))}),
        ...(store.memory.revision ? {version:4, memory:memoryState(store.memory)} : {version:3}),
        simulated: fake, profile: profile(store.profile),
        chats: projectChats(chats, folders), projects: [...folders.values()],
      }));
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(temporary, next, { mode: 0o600, flag: 'wx' });
      // Catch a stale server or external edit before replacing local history.
      let current = null;
      try { current = readFileSync(file); } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
      if (revision ? !current?.equals(revision) : current !== null) {
        readonly = true;
        throw new Error('History changed externally.');
      }
      renameSync(temporary, file);
      revision = next;
      store.warning = '';
    } catch {
      try { unlinkSync(temporary); } catch { /* No temporary file to remove. */ }
      store.warning = readonly
        ? 'History changed outside this session. Saving stopped. Export any new work before restarting.'
        : 'Could not save chats. Changes may be lost when Nexus closes.';
    }
  }
}
