// A scripted stdio peer. Nothing in a simulated command, patch or grant is executed.
import { createInterface } from 'node:readline';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

const cwd = 'C:\\demo';
const run = randomUUID(); // Namespace the IDs after a simulated crash and restart.
const threads = new Map();
const active = new Map();
const approvals = new Map();
let turnNumber = 0;
let phase = 'initialize';
const write = message => process.stdout.write(JSON.stringify(message) + '\n');
const reply = (id, result) => write({ id, result });
const reject = (id, message) => write({ id, error: { code: -32602, message } });
const emit = (method, params) => write({ method, params });

function createThread() {
  const id = run + '-' + (threads.size + 1);
  const now = Math.floor(Date.now() / 1000);
  const thread = {
    id, sessionId: id, projectId: null, source: 'appServer', cliVersion: 'fake',
    modelProvider: 'simulated', cwd, ephemeral: false, preview: '', turns: [],
    status: { type: 'idle' }, createdAt: now, updatedAt: now,
  };
  threads.set(id, thread);
  return thread;
}

const aliases = new Map([
  ['request command approval', '/approve'], ['show tool output', '/tool'],
  ['run a slow task', '/slow'], ['simulate a failure', '/fail'],
]);

function start(id, { threadId, input }) {
  const thread = threads.get(threadId);
  const text = input?.[0]?.text;
  if (!thread || active.has(threadId) || input?.[0]?.type !== 'text' || !text) {
    return reject(id, 'Invalid turn/start');
  }
  const key = text.split('Current request:\n').at(-1).trim().toLowerCase();
  const mode = aliases.get(key) ?? key.split(/\s/)[0];
  if (mode === '/lost-start') process.exit(7);
  const turn = { id: 'turn-' + ++turnNumber, status: 'inProgress', items: [] };
  const ref = { threadId, turnId: turn.id };
  const running = () => active.get(threadId)?.turn === turn;
  const playing = () => running() && !active.get(threadId).stopping;

  function finish(status, message) {
    if (!running()) return;
    active.delete(threadId);
    approvals.delete(turn.id);
    turn.status = status;
    if (message) turn.error = { message };
    thread.turns.push(turn);
    emit('turn/completed', { threadId, turn });
  }
  function item(type) {
    const result = { type, id: turn.id + '-' + type };
    if (type === 'agentMessage') result.text = '';
    else if (type === 'fileChange') {
      result.status = 'inProgress';
      result.changes = [{ kind: { type: 'add' }, path: 'demo.txt', diff: '+Example' }];
    } else {
      Object.assign(result, {
        command: 'Get-ChildItem -Name', cwd, commandActions: [],
        status: 'inProgress', aggregatedOutput: '',
      });
    }
    turn.items.push(result);
    emit('item/started', { ...ref, item: result, startedAtMs: Date.now() });
    return result;
  }
  function complete(result, status = 'completed') {
    if ('status' in result) result.status = status;
    emit('item/completed', { ...ref, item: result, completedAtMs: Date.now() });
  }
  function delta(result, value) {
    if (result.type === 'agentMessage') result.text += value;
    else result.aggregatedOutput += value;
    const method = result.type === 'agentMessage'
      ? 'item/agentMessage/delta' : 'item/commandExecution/outputDelta';
    emit(method, { ...ref, itemId: result.id, delta: value });
  }
  function ask() {
    const permissions = mode === '/permissions';
    const file = mode === '/file';
    const kind = permissions ? 'permissions' : file ? 'fileChange' : 'commandExecution';
    const tool = item(file ? 'fileChange' : 'commandExecution');
    const params = { ...ref, itemId: tool.id, startedAtMs: Date.now() };
    if (permissions) Object.assign(params, { cwd, permissions: { network: { enabled: true } } });
    else if (file) params.reason = 'Create demo.txt';
    else Object.assign(params, { command: tool.command, cwd });
    approvals.set(turn.id, result => {
      const grant = result?.permissions;
      let accepted;
      if (permissions && grant && !('decision' in result) && (result.scope ?? 'turn') === 'turn') {
        if (grant.network?.enabled === true && Object.keys(grant).length === 1) accepted = true;
        if (Object.keys(grant).length === 0) accepted = false;
      } else if (!permissions && !grant && ['accept', 'decline'].includes(result?.decision)) {
        accepted = result.decision === 'accept';
      }
      if (accepted === undefined) return finish('failed', 'Invalid approval response');
      if (!accepted) {
        complete(tool, 'declined');
        return finish('failed', 'Action denied by user');
      }
      if (!file) delta(tool, 'demo.txt\n');
      complete(tool);
      const message = item('agentMessage');
      delta(message, 'Approved. The simulated action finished.');
      complete(message);
      finish('completed');
    });
    write({ id: turn.id, method: 'item/' + kind + '/requestApproval', params });
  }

  async function play() {
    await delay(40);
    if (!playing()) return;
    if (['/approve', '/file', '/permissions'].includes(mode)) return ask();
    if (mode === '/redact') {
      // Artificial canaries only, split at boundaries a token stream might use.
      const tool = item('commandExecution');
      delta(tool, 'Cookie: sid=canaryCookie; other=canaryOther\n');
      delta(tool, 'password=canaryPassword\n');
      complete(tool);
      const message = item('agentMessage');
      for (const piece of ['token=canary', 'Token\nBea', 'rer canaryBearer\nsk-',
        'canaryKey1234567890\n', 'sample', '@example.invalid\n']) delta(message, piece);
      complete(message);
      return finish('completed');
    }
    if (['/tool', '/slow', '/hold', '/race'].includes(mode)) {
      const tool = item('commandExecution');
      delta(tool, 'demo.txt\nnotes.md\n');
      if (mode === '/hold') delta(tool, 'first-only.log\n');
      else if (mode === '/tool') delta(tool, 'second-only.log\n');
      await delay(180);
      if (!playing()) return;
      complete(tool);
    }
    const message = item('agentMessage');
    if (mode === '/exit' || mode === '/fail') {
      delta(message, 'Partial result');
      await delay(75);
      if (!playing()) return;
      if (mode === '/exit') process.exit(7);
      return finish('failed', 'Simulated failure');
    }
    if (mode === '/stale') {
      const previous = thread.turns.at(-1);
      if (previous) {
        emit('item/agentMessage/delta', {
          threadId, turnId: previous.id, itemId: previous.id + '-agentMessage', delta: 'stale',
        });
        emit('turn/completed', { threadId, turn: previous });
      }
      // The tool already finished. Neither late text nor an obsolete approval
      // can revive it, even though the thread and turn still match.
      const tool = item('commandExecution');
      complete(tool);
      const scope = { ...ref, itemId: tool.id };
      emit('item/commandExecution/outputDelta', { ...scope, delta: 'stale' });
      const rejected = new Promise(resolve => {
        approvals.set(turn.id, (_, error) => resolve(error?.code === -32601));
      });
      write({ id: turn.id, method: 'item/commandExecution/requestApproval',
        params: { ...scope, command: tool.command, startedAtMs: Date.now() } });
      if (!await rejected) return finish('failed', 'Stale approval accepted');
      approvals.delete(turn.id);
    }
    if (mode === '/hold' || mode === '/race') {
      delta(message, 'Waiting for Stop.');
      return;
    }
    const parts = key.startsWith('[2/4 draft] ')
      ? ['Simulated draft for the welcome example\n\n', 'Welcome to the team! ', 'We’re glad you’re here.\n\n', 'Check · two sentences. A next step is missing.']
      : key.startsWith('[4/4 correct] ')
      ? ['Simulated revision for the welcome example\n\n', 'Welcome to the team! ', 'We’re glad you’re here. ', 'Please choose a time for your introduction call.\n\n', 'Check · three sentences, with a next step in the third.']
      : mode === '/tool'
      ? ['I found ', 'three files ', 'in the simulated workspace.']
      : mode === '/slow'
        ? ['The simulated task is running.', ' Checking inputs.', ' Preparing results.', ' Done.']
        : ['Hello! ', 'This reply ', 'is streaming ', 'from the local simulator.'];
    for (const part of parts) {
      if (!playing()) return;
      delta(message, part);
      await delay(mode === '/slow' ? 3750 : 180);
    }
    if (!playing()) return;
    complete(message);
    finish('completed');
  }

  active.set(threadId, { turn, interrupt() {
    // Acknowledgement alone must not mark a task Cancelled. A late Stop may lose.
    active.get(threadId).stopping = true;
    if (mode === '/race') emit('turn/completed', { threadId, turn }); // Still inProgress.
    setTimeout(() => {
      if (mode === '/race') {
        const message = turn.items.find(entry => entry.type === 'agentMessage');
        if (message) delta(message, ' Finished before cancellation.');
        finish('completed');
      } else finish('interrupted');
    }, 170);
  } });
  if (mode === '/stale') emit('turn/started', { threadId, turn });
  reply(id, { turn });
  if (mode !== '/stale') emit('turn/started', { threadId, turn });
  void play();
}

function handle({ id, method, params = {}, result, error, jsonrpc }) {
  if (jsonrpc !== undefined) return reject(id, 'Unexpected JSON-RPC header');
  if (phase === 'initialize' && method === phase && params.clientInfo?.name && params.clientInfo.version) {
    phase = 'initialized';
    return reply(id, { userAgent: 'fake', codexHome: cwd, platformFamily: 'windows', platformOs: 'windows' });
  }
  if (phase === 'initialized' && method === phase && id === undefined) {
    phase = 'ready';
    return;
  }
  if (phase !== 'ready') return reject(id, 'Invalid handshake');
  if (!method) return approvals.get(id)?.(result, error);
  if (method === 'thread/start' || method === 'thread/resume') {
    const thread = method === 'thread/start' ? createThread() : threads.get(params.threadId);
    if (!thread) return reject(id, 'Unknown thread');
    return reply(id, {
      thread, model: 'fake', modelProvider: 'simulated', cwd,
      sandbox: { type: 'readOnly' }, approvalPolicy: 'on-request', approvalsReviewer: 'user',
    });
  }
  if (method === 'turn/start') return start(id, params);
  if (method === 'turn/interrupt') {
    const task = active.get(params.threadId);
    if (!task || task.turn.id !== params.turnId) return reject(id, 'No matching active turn');
    reply(id, {});
    return task.interrupt();
  }
  reject(id, 'Unsupported method');
}

const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
lines.on('line', line => handle(JSON.parse(line)));
lines.on('close', () => process.exit(0));
