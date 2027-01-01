import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import { parseArgs } from 'node:util';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { createLifeMount } from './life/src/server.mjs';
import { createLibrary } from './library.mjs';
import {updateStudio,groupSettings,fields} from './studio.mjs';
import {createMonitor} from './monitor.mjs';
import { createGroup } from './group.mjs';
import { createProviders } from './providers.mjs';
import { createPlan } from './plan.mjs';
import { AppServer, createChat, restoreChat } from './protocol.mjs';
import { redact } from './redact.mjs';
import {expireMemory, memoryAction, memoryView, removeAgentMemory} from './memory.mjs';
import { openStore, profile } from './store.mjs';
import { createToolTurn, fakeRunners } from './tools.mjs';

const assets = new Map([
  ['/', ['index.html', 'text/html']],
  ...['routing','ui','memory','recap','life','studio','documents','files','messages','tasks'].map(name=>['/'+name+'.js',[name+'.js','text/javascript']]),
  ['/life.css',['life.css','text/css']],
  ['/memory.css',['memory.css','text/css']],
  ['/next.css',['next.css','text/css']],
  ['/app.js', ['app.js', 'text/javascript']],
  ['/styles.css', ['styles.css', 'text/css']],
  ['/library.js', ['library.js', 'text/javascript']],
  ['/library.css', ['library.css', 'text/css']],
  ['/chat.js', ['chat.js', 'text/javascript']],
  ['/chat.css', ['chat.css', 'text/css']],
  ['/collaborate.js', ['collaborate.js', 'text/javascript']],
  ['/collaborate.css', ['collaborate.css', 'text/css']],
  ['/favicon.ico', ['mark.svg', 'image/svg+xml']],
]);

function json(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

async function body(req, limit = 100_000) {
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > limit) throw new Error('Request too large.');
    chunks.push(chunk);
  }
  const data = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
  if (length > 100_000 && !['previewAgent','previewImport','import','importAgent'].includes(data?.op)) throw Error('Request too large.');
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
  return data;
}

// No generic command or file dispatch. Reject unexpected properties even if the
// named action is otherwise allowed, including on approval and Stop requests.
const actions = new Map([
  ['/api/chat', ['agent', 'space', 'projectId']],
  ['/api/discuss', ['id', 'text', 'mode', 'connectionId','quote']],
  ['/api/agent', ['id', 'agent']],
  ['/api/send', ['id', 'text']],
  ['/api/handoff', ['id', 'text']],
  ['/api/reply', ['id', 'turnId', 'text', 'source']],
  ['/api/tool', ['id', 'tool']],
  ['/api/stop-groups',[]],
  ['/api/stop', ['id', 'turnId']],
  ['/api/approval', ['id', 'turnId', 'approvalId', 'approve']],
  ['/api/resume', ['id']],
]);

function validAction(path, data) {
  if (['/api/memory','/api/studio','/api/room','/api/message','/api/tasks'].includes(path)) return true;
  if (path === '/api/project' || path === '/api/manage') return true; // library validates each operation
  if (path === '/api/profile') return ['tone','memory','enabled'].every(key => Object.hasOwn(data,key));
  if (path === '/api/signin') {
    if (data.action === 'use') return Object.keys(data).length===2 && Number.isSafeInteger(data.account) && data.account>=0;
    return data.action === 'start' ? Object.keys(data).length === 2 &&
      (data.account === null || Number.isSafeInteger(data.account) && data.account >= 0) :
      Object.keys(data).length === 1 && ['cancel','reload','signout'].includes(data.action);
  }
  if (path === '/api/settings') {
    return Object.entries(data).every(([key, value]) =>
      ['planModel','gptSource'].includes(key) &&
      typeof value === 'string' && value.length <= 1024);
  }
  const fields = actions.get(path);
  if (!fields || Object.keys(data).some(key => !fields.includes(key))) return false;
  return fields.every(key => {
    const value = data[key];
    if ((key === 'connectionId' || key === 'quote') && value === undefined) return true;
    if (key === 'source') return value === undefined || value === 'user' || value === 'gemini';
    if (key === 'space') return value === undefined || value === 'workspace' || value === 'chat';
    if (key === 'projectId' && value == null) return true;
    if (key === 'agent') return value === 'codex' || value === 'gemini' ||
      (path === '/api/chat' && value === undefined);
    if (key === 'approve') return typeof value === 'boolean';
    if (key === 'text') return typeof value === 'string' && value.length <= 16000 && value.trim();
    return typeof value === 'string' && value.length > 0 && value.length <= 160;
  });
}

// Only the CLI chooses a persistent file. Embedded tests opt in with a temp path.
export async function startServer({ fake = false, port = 0, trace, stateFile = null,
  runners = fake ? fakeRunners : undefined, providers, fetchImpl = fetch, env = process.env,
  lifeCode, lifeScratchId } = {}) {
  const store = openStore(stateFile, fake);
  const chats = new Map();
  const clients = new Set();
  let url, rpc, ready, closing = false;
  let connectionId = randomUUID();
  function connectionChanged() {
    connectionId = randomUUID();
    if (!closing) broadcast();
  }
  const plan = !fake && !providers ? createPlan({
    file: stateFile && join(dirname(stateFile),'plan-registration.json'),
    changed:connectionChanged, fetchImpl,
  }) : null;
  providers ??= createProviders({fake, plan, fetchImpl, env});
  const projects = store.projects;
  const monitor = createMonitor({fake,connect,available});
  const library = createLibrary({chats, projects, publish, branch});

  function restore(saved) {
    return saved.space === 'chat'
      ? createGroup({publish, saved, providers})
      : restoreChat(saved, publish, fake);
  }

  function branch(source, index) {
    // Fork only display history. Never inherit a live thread or an approval.
    const { history, id, threadId, agent, space, needsResume, title, pinned,
      location, projectId, updatedAt, ...last } = source;
    const turns = [...history, last].slice(0, index + 1);
    const chat = restore({ ...turns.pop(), id: randomUUID(), turnId: randomUUID(), threadId: null,
      preferredMode: source.preferredMode, room: source.room,
      space, agent, history: turns, approval: null });
    chats.set(chat.id, chat);
    return chat.id;
  }

  for (const saved of store.chats) {
    const chat = restore(saved);
    chats.set(chat.id, chat);
    library.initialize(saved);
  }

  function available(threadId) {
    return ![...chats.values()].some(c => c.threadId === threadId);
  }

  function snapshot() {
    return {
      simulated: fake, persistent: Boolean(stateFile), warning: store.warning,
      providers: providers.status(), plan:plan?.status(), connectionId, profile: store.profile, projects, studio:store.studio, memory:memoryView(store.memory), defaultRoom:groupSettings(),
      chats: [...chats.values()].map(chat => library.decorate(chat.snapshot())),
    };
  }

  // Stream every delta, but avoid rewriting the entire history for every token.
  // Approvals, completed results, and other transitions commit immediately.
  let saveTimer, frameTimer;
  function flush() {
    clearTimeout(saveTimer);
    saveTimer = undefined;
    store.save(snapshot().chats, projects);
  }

  function publish(delta = false) {
    if (closing) return;
    if (stateFile && delta === true) {
      saveTimer ??= setTimeout(flush, 300);
    } else if (stateFile) {
      flush();
    }
    // Coalesce deltas before serializing large snapshots. State transitions
    // still reach all tabs immediately, particularly Stop and failures.
    if (delta === true) {
      frameTimer ??= setTimeout(()=>{frameTimer=undefined;broadcast();},45);
    } else {
      clearTimeout(frameTimer);
      frameTimer=undefined;
      broadcast();
    }
  }

  // A frame supersedes all previous snapshots. Keep just the newest pending
  // state for a slow reader, even if a single conversation is very large.
  function subscribe(res) {
    let blocked = false, pending;
    function write(frame) {
      if (blocked) { pending = frame; return; }
      blocked = !res.write(frame);
    }
    res.on('drain', () => {
      blocked = false;
      if (pending) {
        const frame = pending;
        pending = undefined;
        write(frame);
      }
    });
    const client = { write, end: () => res.end() };
    clients.add(client);
    res.on('close', () => clients.delete(client));
    write('data: ' + JSON.stringify(snapshot()) + '\n\n');
  }
  function broadcast() {
    if (!clients.size) return;
    const frame = 'data: ' + JSON.stringify(snapshot()) + '\n\n';
    for (const client of clients) client.write(frame);
  }

  async function connect() {
    if (closing) throw new Error('Server closing.');
    if (!rpc || rpc.closed) {
      const child = new AppServer({
        fake, trace,
        onMessage(message) {
          const threadId = message.params?.threadId;
          if (!threadId) return false;
          const chat = [...chats.values()].find(c => c.threadId === threadId);
          return chat?.rpc === child && chat.event(message);
        },
        onDisconnect(reason) {
          for (const chat of chats.values()) {
            if (chat.rpc === child) chat.disconnect(reason);
          }
          publish();
        },
      });
      rpc = child;
      ready = child.initialize().then(() => child, error => {
        child.close();
        throw error;
      });
    }
    return ready;
  }

  // A profile mutation can also create or delete its Studio identity. Keep the
  // pair together, and never advertise an uncommitted operation as successful.
  function commitProfiles(memory, studio = store.studio) {
    if ([...chats.values()].some(c=>c.configure && c.current?.active))
      throw Error('Wait for active discussions to finish or stop them before changing memory.');
    const before = {memory:store.memory,studio:store.studio};
    try {
      Object.assign(store,{memory,studio});
      store.save(snapshot().chats,projects);
      if (store.warning) throw Error(store.warning);
    } catch (error) {
      Object.assign(store,before);
      broadcast();
      throw error;
    }
    connectionChanged();
  }

  async function action(path, data) {
    if (path === '/api/tasks') return monitor(data);
    if (path === '/api/stop-groups') {
      for (const c of chats.values()) if (c.configure && c.current?.active) c.stop(c.current.turnId);
      return {};
    }
    if (path === '/api/memory') {
      const {memory,nextStudio,...result} = memoryAction(store.memory,data,store.studio);
      if (memory === store.memory && !nextStudio) return result;
      commitProfiles(memory,nextStudio);
      return {...result,persistent:Boolean(stateFile)};
    }
    if (path === '/api/studio') {
      const next = updateStudio(store.studio,data,chats,projects);
      if (data.kind === 'agents' && data.op === 'delete') {
        commitProfiles(removeAgentMemory(store.memory,data.item.id),next);
      } else {
        store.studio = next;
        connectionId = randomUUID();
        publish();
      }
      return {warning:store.warning,studio:store.studio};
    }
    if (path === '/api/profile') {
      store.profile = profile(data);
      connectionId = randomUUID();
      publish();
      return { warning: store.warning };
    }
    if (path === '/api/settings') {
      if (fake) throw new Error('Provider keys are disabled in demo mode.');
      providers.configure(data);
      connectionChanged();
      return {};
    }
    if (path === '/api/manage' || path === '/api/project') return library.action(path, data);
    if (path === '/api/chat') {
      // The original M1 API starts a thread immediately. Explicit agent choice
      // defers Codex until the first send so offline tools and handoffs work.
      const chat = data.space === 'chat'
        ? createGroup({publish, providers})
        : await createChat(data.agent || data.space || data.projectId ? null : await connect(), publish, data.agent);
      if (data.projectId && !projects.some(project => project.id === data.projectId)) {
        throw new Error('Project no longer exists.');
      }
      if (chat.threadId && !available(chat.threadId)) {
        throw new Error('Provider returned a duplicate thread.');
      }
      chats.set(chat.id, chat);
      library.metadata(chat.id).projectId = data.projectId ?? null;
      publish();
      return { id: chat.id };
    }
    const chat = chats.get(data.id);
    if (!chat) throw new Error('Chat not found.');
    const meta = library.metadata(chat.id);
    if (meta.location !== 'inbox') throw new Error('Restore this conversation before continuing.');
    if (path === '/api/stop') {
      await chat.stop(data.turnId);
      return {};
    }
    if (chat.snapshot().space === 'chat') {
      if (path === '/api/room') {
        fields(data,'id room');
        if (!data.room) throw Error('Missing group settings.');
        chat.configure(data.room,store.studio);
        connectionChanged();
        return {warning:store.warning};
      }
      if (path === '/api/message') {
        fields(data,'id op items');
        chat.manage(data);
        return {warning:store.warning};
      }
      if (path !== '/api/discuss') throw new Error('This action is only available in Workspace.');
      if (plan && data.connectionId !== connectionId) {
        throw new Error('Connections changed. Check the recipients and send again.');
      }
      await chat.send({text: data.text, mode: data.mode, instructions: library.instructions(chat.id),
        profile: store.profile, studio:store.studio, projectId:meta.projectId, quote:data.quote,
        memory:store.memory, capture:next=>{store.memory=next;}});
      return {};
    }
    switch (path) {
      case '/api/agent':
        chat.selectAgent(data.agent);
        break;
      case '/api/handoff':
        chat.handoff(data.text, library.instructions(chat.id));
        break;
      case '/api/reply':
        chat.reply(data.turnId, data.text, data.source);
        break;
      case '/api/tool':
        chat.beginTool(createToolTurn(data.tool, publish, runners));
        break;
      case '/api/send':
        await chat.send(data.text, connect, available, library.instructions(chat.id));
        break;
      case '/api/resume':
        if (!chat.threadId || chat.agent !== 'codex') throw new Error('Select an existing Codex thread.');
        await chat.resume(await connect());
        break;
      case '/api/approval':
        chat.answer(data);
        break;
      default:
        throw new Error('Unknown action.');
    }
    return {};
  }

  // Life owns its pairing, budget, data set and writer lock. Its private
  // records never participate in the Chat/Workspace snapshot or SSE stream.
  const life = createLifeMount({
    origin:()=>url, demoOnly:fake, temporary:!stateFile && !lifeScratchId,
    scratchId:lifeScratchId, onCode:lifeCode,
  });
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy',
      "default-src 'self'; img-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    const { host, origin } = req.headers;
    if ('http://' + host !== url) return json(res, 403, {error:'Local requests only.'});
    const cookieName = 'nx_oauth_' + server.address().port;
    const cookieFlags = '; Path=/auth/callback; HttpOnly; SameSite=Lax';
    // Only this top-level return from the identity provider can cross sites.
    // Bind the response to the browser that initiated sign-in as well as state.
    if (plan && req.method === 'GET' && req.url.startsWith('/auth/callback?')) {
      const cookie = (req.headers.cookie || '').split(/;\s*/).find(c=>c.startsWith(cookieName+'='));
      const accepted = await plan.callback(new URL(req.url,url).searchParams, cookie?.slice(cookieName.length+1));
      if (!accepted) return json(res, 400, {error:'Invalid or expired sign-in. Return to Nexus and try again.'});
      res.writeHead(303, {'Set-Cookie':cookieName+'=; Max-Age=0'+cookieFlags, Location:'/auth/done'});
      return res.end();
    }
    if (plan && req.method === 'GET' && req.url === '/auth/done') {
      res.writeHead(200, {'Content-Type':'text/html; charset=utf-8'});
      return res.end('<!doctype html><meta name="viewport" content="width=device-width"><title>Nexus · Sign-in</title>'+
        '<link rel="stylesheet" href="/chat.css"><main class="plan-return"><h1>Return to Nexus</h1>'+
        '<p>Check the connection in your original Nexus tab. You can close this tab now.</p></main>');
    }
    if ((origin !== undefined && origin !== url) ||
        ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'])) {
      return json(res, 403, { error: 'Local requests only.' });
    }
    if (req.url.startsWith('/life/')) return life.handle(req,res);
    if (req.method === 'GET') {
      if (req.url === '/api/state') return json(res, 200, snapshot());
      if (req.url === '/api/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
        subscribe(res);
        return;
      }
      const asset = assets.get(req.url);
      if (asset) {
        try {
          const file = await readFile(new URL('./public/' + asset[0], import.meta.url));
          res.writeHead(200, { 'Content-Type': asset[1] + '; charset=utf-8' });
          res.end(file);
        } catch {
          json(res, 500, { error: 'Local asset unavailable.' });
        }
        return;
      }
    }
    if (req.method !== 'POST' || !req.url.startsWith('/api/')) {
      return json(res, 404, { error: 'Not found.' });
    }
    if (req.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
      return json(res, 415, { error: 'Use application/json.' });
    }
    if (req.url === '/api/memory' && origin !== url) return json(res,403,{error:'Local UI only.'});
    let data;
    try {
      data = await body(req,req.url === '/api/memory' ? 1_500_000 : 100_000);
    } catch {
      return json(res, 400, { error: 'Invalid JSON request or request too large.' });
    }
    if (!validAction(req.url, data)) {
      return json(res, 400, { error: 'Unknown action or invalid fields. Messages must be 1–16,000 characters.' });
    }
    try {
      if (req.url === '/api/signin') {
        if (!plan || origin !== url) return json(res,403,{error:'Sign-in is unavailable here.'});
        if (data.action === 'start') {
          const auth = plan.begin(url,data.account);
          connectionChanged();
          res.setHeader('Set-Cookie',cookieName+'='+auth.cookie+'; Max-Age=300'+cookieFlags);
          return json(res,200,{url:auth.url});
        }
        await plan.command(data.action,data.account);
        return json(res,200,{});
      }
      if (req.url === '/api/tasks' && origin !== url) return json(res,403,{error:'Local UI only.'});
      json(res, 200, await action(req.url, data));
    } catch (error) {
      json(res, 409, { error: redact(error.message) });
    }
  });

  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  url = 'http://127.0.0.1:' + server.address().port;
  function expireNotes() {
    const keep = store.studio.memories.filter(m=>!m.expires || Date.parse(m.expires)>Date.now());
    const cleanMemory = expireMemory(store.memory);
    if (keep.length === store.studio.memories.length && cleanMemory === store.memory) return;
    store.memory = cleanMemory;
    store.studio = {...store.studio,memories:keep};
    connectionId=randomUUID();
    publish();
  }
  expireNotes();
  const expiryTimer=setInterval(expireNotes,60_000);
  expiryTimer.unref();
  return {
    url,
    closeLife:life.close,
    async close() {
      if (closing) return;
      for (const chat of chats.values()) {
        if (chat.configure && chat.current?.active) chat.stop(chat.current.turnId);
      }
      closing = true;
      try { life.close(); } catch { console.error('Life could not release its instance. See the recovery guide.'); }
      clearInterval(expiryTimer);
      clearTimeout(frameTimer);
      plan?.close();
      if (saveTimer) flush();
      const stopped = new Promise(resolve => server.close(resolve));
      for (const res of clients) res.end();
      server.closeAllConnections();
      await Promise.all([stopped, rpc?.close()]);
    },
  };
}

if (import.meta.main) {
  const { values } = parseArgs({ options: {
    fake: { type: 'boolean' }, port: { type: 'string', default: '4317' },
    temporary: { type: 'boolean' }, 'life-console': { type: 'boolean' },
  } });
  try {
    const stateFile = values.temporary ? null :
      join(import.meta.dirname, 'data', values.fake ? 'simulated.json' : 'state.json');
    // PowerShell forwards only the URL and the requested pairing notice
    // to the interactive console. Never send a pairing code through SSE.
    const lifeCode = process.stdout.isTTY || values['life-console']
      ? ({dataset,code}) => console.log('Life '+dataset+' pairing code (2 min)  '+code)
      : undefined;
    const server = await startServer({ fake: values.fake, port: Number(values.port), stateFile, lifeCode });
    process.once('exit',()=>{try {server.closeLife();} catch { /* keep an uncertain lock intact */ }});
    console.log(server.url);
    process.once('SIGINT', server.close);
    process.once('SIGTERM', server.close);
  } catch (error) {
    console.error('Cannot start Nexus: ' + redact(error.code || 'invalid port'));
    process.exitCode = 1;
  }
}
