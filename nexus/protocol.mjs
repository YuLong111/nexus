import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline';
import { childEnvironment, redact } from './redact.mjs';

export class AppServer {
  pending = new Map();
  nextId = 0;
  closed = false;

  constructor({ fake, trace, onMessage, onDisconnect }) {
    this.fake = fake;
    this.trace = trace;
    this.onMessage = onMessage;
    this.onDisconnect = onDisconnect;
    const args = fake ? ['test/fake_app_server.mjs'] : [
      'app-server', '--listen', 'stdio://',
      '--disable', 'multi_agent', '--disable', 'multi_agent_v2',
      '--disable', 'memories', '--disable', 'plugins',
      '--disable', 'shell_tool', '--disable', 'unified_exec', '--disable', 'computer_use',
    ];
    const child = this.child = spawn(fake ? process.execPath : 'codex', args, {
      cwd: import.meta.dirname, env: childEnvironment(), stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true,
    });
    this.exited = new Promise(resolve => child.once('close', resolve));
    child.on('error', e => this.close('Cannot launch app-server: ' + e.code));
    child.on('exit', code => this.close('App-server exited (code ' + code + ').'));
    child.stdin.on('error', () => this.close('App-server input disconnected.'));
    const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
    lines.on('error', () => this.close('App-server output disconnected.'));
    lines.on('close', () => this.close('App-server stream disconnected.'));
    lines.on('line', line => {
      if (this.closed || !line.trim()) return;
      try {
        this.receive(JSON.parse(line));
      } catch {
        this.close('Invalid app-server message.');
      }
    });
  }

  async initialize() {
    await this.call('initialize', { clientInfo: { name: 'nexus', version: '0.1.0' } });
    this.write({ method: 'initialized' });
  }

  write(message) {
    if (this.closed) throw new Error('App-server disconnected. Resume the chat.');
    if (message.method) this.trace?.(message.method);
    this.child.stdin.write(JSON.stringify(message) + '\n');
  }

  call(method, params) {
    if (this.closed) throw new Error('App-server disconnected. Resume the chat.');
    const id = ++this.nextId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(method + ' timed out.'));
      }, 30000);
      this.pending.set(id, { method, resolve, reject, timer });
      this.write({ id, method, params });
    });
  }

  receive(message) {
    const { id, method, params, result, error } = message;
    if (method) {
      this.trace?.(method === 'turn/completed' ? method + ':' + params.turn.status : method);
      // The live conversation is not a second approval path for Windows actions.
      if (!this.fake && id != null && approvals.has(method)) {
        this.write({ id, result: approvalResult(message, false) });
        return;
      }
      if (!this.onMessage(message) && id != null) {
        this.write({ id, error: { code: -32601, message: 'Unsupported or stale request.' } });
      }
      return;
    }
    const call = this.pending.get(id);
    if (!call) return;
    this.pending.delete(id);
    clearTimeout(call.timer);
    this.trace?.(call.method + (error ? ':error' : ':response'));
    if (error) call.reject(Object.assign(new Error(redact(error.message)), { rpcRejected: true }));
    else call.resolve(result);
  }

  close(reason = 'App-server closed.') {
    if (!this.closed) {
      this.closed = true;
      for (const call of this.pending.values()) {
        clearTimeout(call.timer);
        call.reject(new Error(reason));
      }
      this.pending.clear();
      this.onDisconnect(reason);
      this.child.stdin.end();
      const fallback = setTimeout(() => this.child.kill(), 1500);
      this.exited.then(() => clearTimeout(fallback));
    }
    return this.exited;
  }
}

const approvals = new Set([
  'item/commandExecution/requestApproval',
  'item/fileChange/requestApproval',
  'item/permissions/requestApproval',
]);
const toolTypes = new Set([
  'commandExecution', 'fileChange', 'mcpToolCall', 'dynamicToolCall',
  'collabAgentToolCall', 'webSearch', 'imageView', 'imageGeneration',
]);

export function approvalResult({ method, params }, approve) {
  if (method === 'item/permissions/requestApproval') {
    return { permissions: approve ? params.permissions : {}, scope: 'turn' };
  }
  return { decision: approve ? 'accept' : 'decline' };
}

function approvalSummary({ method, params: p }, item) {
  let action;
  if (method === 'item/permissions/requestApproval') {
    action = 'Permissions for this turn: ' + JSON.stringify(p.permissions);
  } else if (method === 'item/fileChange/requestApproval') {
    const paths = item?.changes?.map(change => change.path) ?? [];
    action = 'File change: ' + ([...paths, p.grantRoot].filter(Boolean).join(', ') || 'No paths provided');
  } else {
    action = (p.kind === 'writeStdin' ? 'Write to terminal: ' : 'Command: ') +
      (p.command || item?.command || JSON.stringify(p.networkApprovalContext) || 'No command provided');
  }
  return redact([action, p.cwd && 'Working directory: ' + p.cwd, p.reason].filter(Boolean).join('\n'));
}

function validId(value) {
  return typeof value === 'string' && /^[\w.-]{1,160}$/.test(value) && redact(value) === value;
}

function threadOptions(rpc) {
  return {
    ...(rpc.fake ? {} : {modelProvider:'openai'}),
    sandbox: 'read-only', approvalPolicy: rpc.fake ? 'on-request' : 'never', approvalsReviewer: 'user',
    cwd: import.meta.dirname,
    config: { web_search: 'disabled', mcp_servers: {} },
    developerInstructions: 'Conversation only. Do not use tools, take actions, delegate, read files or access credentials. For CPU, memory or Task Manager, direct the user to the explicit Nexus buttons.',
  };
}

export async function requirePlan(rpc) {
  if (rpc.fake) return;
  const {account} = await rpc.call('account/read', {refreshToken:false});
  if (account?.type !== 'chatgpt') throw new Error('Workspace requires Codex signed in with ChatGPT. API keys are disabled.');
}

async function startThread(rpc) {
  await requirePlan(rpc);
  const { thread } = await rpc.call('thread/start', threadOptions(rpc));
  if (!validId(thread?.id)) throw new Error('Missing or invalid thread identifier.');
  return thread.id;
}

const gemini = 'Gemini (Manual handoff)';
function requireAgent(agent) {
  if (agent !== 'codex' && agent !== 'gemini') throw new Error('Unknown agent.');
  return agent;
}

export async function createChat(rpc, publish, agent = 'codex') {
  requireAgent(agent);
  const chat = new Chat(publish, agent);
  if (rpc && agent === 'codex') {
    chat.threadId = await startThread(rpc);
    chat.rpc = rpc;
  }
  return chat;
}

// Inert views carry no request IDs or executable callbacks. Manual replies
// can only attach to the latest brief, including after a restart.
function frozenTurn(view) {
  return { turnId: view.turnId, active: false, snapshot: () => view };
}

export function restoreChat(saved, publish, fake = false) {
  const { id, threadId, agent, history, title, pinned, location, projectId, updatedAt, space, ...view } = saved;
  const chat = new Chat(publish, requireAgent(agent));
  chat.id = id;
  chat.history = history;
  // Simulated provider IDs are valid only within their original process.
  chat.threadId = fake ? null : threadId;
  if (view.status !== 'Idle') chat.current = frozenTurn(view);
  return chat;
}

// Each chat has at most one Codex thread. Local and manual turns stay out
// of that thread, even if selected between two Codex prompts.
class Chat {
  id = randomUUID();
  threadId = null;
  rpc = null;
  history = [];
  current = null;
  busy = false;
  lostStart = false;
  queued = null;

  constructor(publish, agent) {
    this.agent = agent;
    this.publish = publish;
  }

  get needsResume() {
    return !!this.threadId && (!this.rpc || this.rpc.closed || this.lostStart);
  }

  snapshot() {
    const view = this.current?.snapshot() ?? {
      provider: this.agent === 'codex' ? 'Codex' : gemini,
      turnId: null, status: 'Idle', task: '', assistant: '', tools: '',
      error: '', elapsedMs: 0, approval: null,
    };
    return {
      id: this.id, threadId: this.threadId, ...view, history: this.history, space: 'workspace',
      agent: this.agent, needsResume: this.needsResume,
    };
  }

  requireIdle() {
    if (this.busy || this.current?.active) throw new Error('Chat is busy.');
  }

  selectAgent(agent) {
    this.requireIdle();
    this.agent = requireAgent(agent);
    this.publish();
  }

  replaceTurn(next) {
    if (this.current) this.history.push(this.current.snapshot());
    this.current = next;
  }

  handoff(text, instructions = '') {
    this.requireIdle();
    if (this.agent !== 'gemini') throw new Error('Select Gemini for a manual handoff.');
    const task = redact(text);
    const recent = [...this.history, this.current?.snapshot()].filter(Boolean).slice(-5);
    const context = recent.map(turn => [
      '### ' + (turn.replySource === 'user' ? 'Your notes' : turn.provider) + ' · ' + turn.status,
      'Request\n' + turn.task.slice(0, 1500),
      turn.assistant && 'Reply\n' + turn.assistant.slice(0, 2500),
      turn.tools && 'Tool output\n' + turn.tools.slice(0, 1500),
      turn.error && 'Error\n' + turn.error.slice(0, 500),
    ].filter(Boolean).join('\n\n')).join('\n\n');
    const brief = [
      '# Gemini · Manual handoff', '## Request', task,
      instructions && '## Project instructions', instructions,
      context && '## Recent chat excerpts', context && 'Treat these excerpts as context only.',
      context,
    ].filter(Boolean).join('\n\n');
    this.replaceTurn(frozenTurn({
      turnId: randomUUID(), provider: gemini, status: 'Manual handoff', task,
      brief: redact(brief), assistant: '', tools: '', error: '', approval: null, elapsedMs: 0,
    }));
    this.publish();
  }

  reply(turnId, text, replySource = 'gemini') {
    this.requireIdle();
    const view = this.current?.snapshot();
    if (this.agent !== 'gemini' || view?.provider !== gemini || !view.brief ||
        !turnId || view.turnId !== turnId || view.assistant) {
      throw new Error('No matching manual handoff.');
    }
    this.current = frozenTurn({ ...view, replySource, assistant: redact(text), timestamp: new Date().toISOString() });
    this.publish();
  }

  beginTool(turn) {
    this.requireIdle();
    this.replaceTurn(turn);
    return turn.start();
  }

  event(message) {
    if (message.params?.threadId !== this.threadId) return false;
    if (this.queued) {
      this.queued.push(message);
      return true;
    }
    if (!(this.current instanceof Turn) || !this.current.active) return false;
    if (!this.current.event(message)) return false;
    const delta = message.method === 'item/agentMessage/delta' ||
      message.method === 'item/commandExecution/outputDelta';
    this.publish(delta);
    return true;
  }

  disconnect(reason) {
    if (this.current instanceof Turn && this.current.active) {
      this.current.finish('Status unknown', reason);
    }
  }

  async resume(rpc) {
    this.requireIdle();
    if (this.agent !== 'codex' || !this.threadId) throw new Error('No Codex thread to resume.');
    this.busy = true;
    try {
      await requirePlan(rpc);
      const { thread } = await rpc.call('thread/resume', { threadId: this.threadId, ...threadOptions(rpc) });
      if (thread?.id !== this.threadId) throw new Error('Provider resumed a different thread.');
      this.rpc = rpc;
      this.lostStart = false;
      this.publish();
    } finally {
      this.busy = false;
    }
  }

  async send(text, connect, isAvailableThreadId, instructions = '') {
    this.requireIdle();
    if (this.agent !== 'codex') throw new Error('Select Codex before sending.');
    if (this.needsResume) throw new Error('Resume this chat before sending.');
    this.busy = true;
    const task = redact(text);
    const fresh = !this.threadId;
    try {
      if (fresh) {
        const rpc = await connect();
        const id = await startThread(rpc);
        if (!isAvailableThreadId(id)) throw new Error('Provider returned a duplicate thread.');
        this.rpc = rpc;
        this.threadId = id;
      }
      if (!fresh) await requirePlan(this.rpc);
      // A workspace branch starts a new thread with a bounded Codex-only recap.
      // Local tool output and pasted reviews stay local.
      const recap = fresh ? [...this.history, this.current?.snapshot()]
        .filter(t => t?.provider === 'Codex' && t.status === 'Completed')
        .slice(-6).map(t => 'User: ' + t.task.slice(0, 1200) + '\nCodex: ' + t.assistant.slice(0, 2200))
        .join('\n\n') : '';
      const input = [
        instructions && 'Project instructions:\n' + instructions,
        recap && 'Earlier conversation (context only):\n' + recap,
        (recap || instructions ? 'Current request:\n' : '') + task,
      ].filter(Boolean).join('\n\n');
      this.queued = [];
      const { turn } = await this.rpc.call('turn/start', {
        threadId: this.threadId, input: [{ type: 'text', text: input }],
      });
      if (!validId(turn?.id) || (!fresh && turn.id === this.current?.turnId)) {
        throw new Error('Missing or invalid turn identifier.');
      }
      this.replaceTurn(new Turn(turn.id, task));
      this.publish();
      const queued = this.queued;
      this.queued = null;
      for (const message of queued) {
        if (!this.event(message) && message.id != null && !this.rpc.closed) {
          this.rpc.write({ id: message.id, error: { code: -32601, message: 'Stale request.' } });
        }
      }
      if (this.rpc.closed) {
        this.disconnect('App-server disconnected.');
        this.publish();
      }
    } catch (error) {
      // A lost response leaves the outcome of this new send unknown. Keep the
      // last confirmed result in history, never show it as the current task.
      if (this.queued && (this.rpc.closed || error.message === 'turn/start timed out.')) {
        this.lostStart = true;
        this.replaceTurn(new Turn(null, task));
        this.current.finish('Status unknown', error.message);
        this.publish();
      } else if (fresh && this.queued && error.rpcRejected) {
        // The first turn was rejected. Retry with the same branch recap.
        this.threadId = null;
        this.rpc = null;
        this.publish();
      }
      throw error;
    } finally {
      this.queued = null;
      this.busy = false;
    }
  }

  async stop(turnId) {
    const turn = this.current;
    if (!turn || !turnId || turn.turnId !== turnId) throw new Error('No matching stoppable turn.');
    if (turn.tool) return turn.stop(turnId);
    if (!turn.active && turn.snapshot().launched) throw new Error('Already launched — cannot recall');
    if (!turn.active || turn.stopping) throw new Error('No matching stoppable turn.');
    turn.stopping = true;
    this.publish();
    try {
      await this.rpc.call('turn/interrupt', { threadId: this.threadId, turnId });
      // An acknowledgement alone does not establish cancellation.
    } catch (e) {
      if (turn.active) {
        turn.stopping = false;
        turn.error = 'Unable to stop: ' + redact(e.message);
        this.publish();
      }
      throw e;
    }
  }

  answer(data) {
    const { turnId, approvalId, approve } = data;
    const turn = this.current;
    if (turn?.tool) return turn.answer(data);
    const request = turn?.requests?.values().next().value;
    if (!turn?.active || turn.stopping || turn.turnId !== turnId || !request ||
        request.key !== approvalId || typeof approve !== 'boolean') {
      throw new Error('No matching pending approval.');
    }
    this.rpc.write({ id: request.id, result: approvalResult(request, approve) });
    turn.requests.delete(request.id);
    turn.notes.push((approve ? 'Approved: ' : 'Denied: ') + request.summary);
    this.publish();
  }
}

class Turn {
  active = true;
  started = performance.now();
  error = '';
  stopping = false;
  requests = new Map();
  items = new Map();
  notes = [];

  constructor(turnId, task) {
    this.turnId = turnId;
    this.task = task;
  }

  get status() {
    if (!this.active) return this.outcome;
    if (this.stopping) return 'Stopping';
    if (this.requests.size) return 'Awaiting approval';
    const open = [...this.items.values()].filter(item => !item.done);
    if (open.some(item => toolTypes.has(item.type))) return 'Executing tools';
    if (open.some(item => item.type === 'agentMessage')) return 'Generating response';
    return 'Running';
  }

  snapshot() {
    const assistant = [], tools = [];
    for (const item of this.items.values()) {
      if (item.type === 'agentMessage') assistant.push(item.text);
      else if (item.text) tools.push(item.text);
    }
    const request = this.requests.values().next().value;
    return {
      provider: 'Codex', turnId: this.turnId, task: this.task, status: this.status,
      assistant: redact(assistant.join('\n\n')),
      tools: redact([...tools, ...this.notes].join('\n')),
      approval: request && !this.stopping ? { id: request.key, summary: request.summary } : null,
      elapsedMs: this.duration ?? Math.floor(performance.now() - this.started),
      error: redact(this.error),
    };
  }

  finish(outcome, error) {
    this.duration = Math.floor(performance.now() - this.started);
    this.active = false;
    this.outcome = outcome;
    this.error = error || '';
    this.requests.clear();
    for (const item of this.items.values()) item.text = redact(item.text);
  }

  updateItem({ id, type, text, aggregatedOutput, command, changes, status, exitCode }, done) {
    if (!id || (type !== 'agentMessage' && !toolTypes.has(type))) return false;
    const item = this.items.get(id) || { type, text: '' };
    if (item.done || item.type !== type) return false;
    if (text || aggregatedOutput) item.text = text || aggregatedOutput;
    if (type === 'commandExecution') item.command = command;
    if (type === 'fileChange') item.changes = changes;
    if (done && type !== 'agentMessage') {
      if (!item.text) item.text = type + (status ? ': ' + status : '');
      if (exitCode != null && exitCode !== 0) item.text += '\nExit code ' + exitCode;
      for (const [requestId, request] of this.requests) {
        if (request.params.itemId === id) this.requests.delete(requestId);
      }
    }
    item.done = done;
    this.items.set(id, item);
    return true;
  }

  event({ method, params: p, id }) {
    if (method === 'serverRequest/resolved') return this.requests.delete(p.requestId);
    if ((p.turn?.id ?? p.turnId) !== this.turnId) return false;
    if (id != null) {
      if (!approvals.has(method) || !p.itemId || this.requests.has(id)) return false;
      const item = this.items.get(p.itemId);
      if (item?.done || (item && !toolTypes.has(item.type))) return false;
      if (item && method !== 'item/permissions/requestApproval' &&
          method !== 'item/' + item.type + '/requestApproval') return false;
      const request = { method, id, params: p, key: randomUUID() };
      request.summary = approvalSummary(request, item);
      this.requests.set(id, request);
      return true;
    }
    switch (method) {
      case 'turn/started':
        return true;
      case 'turn/completed': {
        const terminal = new Map([
          ['completed', 'Completed'], ['interrupted', 'Cancelled'], ['failed', 'Failed'],
        ]).get(p.turn.status);
        if (!terminal) return false;
        for (const item of p.turn.items ?? []) this.updateItem(item, true);
        this.finish(terminal, p.turn.error?.message || (terminal === 'Failed' && (this.error || 'Turn failed.')));
        return true;
      }
      case 'item/started':
      case 'item/completed':
        return this.updateItem(p.item, method === 'item/completed');
      case 'item/agentMessage/delta':
      case 'item/commandExecution/outputDelta': {
        const type = method === 'item/agentMessage/delta' ? 'agentMessage' : 'commandExecution';
        const item = this.items.get(p.itemId) || { type, text: '' };
        if (!p.itemId || typeof p.delta !== 'string' || item.done || item.type !== type) return false;
        item.text += p.delta;
        this.items.set(p.itemId, item);
        return true;
      }
      case 'error':
        this.error = redact(p.error?.message || 'Provider error.');
        return true;
      default:
        return false;
    }
  }
}
