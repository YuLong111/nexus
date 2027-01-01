// Run with no flags for offline checks. --live and --cycle use real Codex.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { startServer } from '../server.mjs';
import { redact } from '../redact.mjs';
import {verifyLife} from './life_tests.mjs';
import {verifyLifeDisk} from './life_disk_tests.mjs';
import {verifyRecap} from './recap_tests.mjs';
import {verifyMemory} from './memory_tests.mjs';
import { verifyPrototype } from './prototype_tests.mjs';
import { verifyGroup } from './group_tests.mjs';
import { verifyNext } from './next_tests.mjs';
import { verifyPlan } from './plan_tests.mjs';
import { verifyLibrary } from './library_tests.mjs';

const cycle = process.argv[2] === '--cycle';
const live = process.argv[2] === '--live' || cycle;
const timeout = live ? 90_000 : 8_000;
const terminal = ['Failed', 'Completed', 'Cancelled', 'Status unknown'];
const trace = [];
const events = [];
const latest = new Map();
const controller = new AbortController();
let server;
let stream;
let streamError;
let step = 'startup';

// Observe public SSE frames, including transient states, rather than polling only
// the final result. Do not print any raw frames, prompts, replies or identifiers.
async function observe() {
  const response = await fetch(server.url + '/api/events', { signal: controller.signal });
  assert.match(response.headers.get('content-type'), /^text\/event-stream/);
  let buffer = '';
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    buffer += chunk;
    const lines = buffer.split('\n');
    buffer = lines.pop();
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      if (!live && /canary|@example\.invalid/i.test(line)) throw Error('Sensitive SSE frame');
      const state = JSON.parse(line.slice(5));
      assert.equal(state.simulated, !live);
      events.push(state.chats);
    }
  }
  if (!controller.signal.aborted) throw Error('SSE closed unexpectedly');
}

async function post(action, body, expectedError = false) {
  const response = await fetch(server.url + '/api/' + action, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body), signal: AbortSignal.timeout(timeout),
  });
  const data = await response.json();
  if (expectedError) assert.ok(response.status >= 400 && response.status < 500);
  else if (!response.ok) throw Error(data.error ?? 'HTTP ' + response.status);
  return data;
}

async function until(id, predicate, from = 0) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    if (streamError) throw streamError;
    while (from < events.length) {
      const row = events[from++].find(chat => chat.id === id);
      if (row && predicate(row)) return row;
    }
    await wait(10);
  }
  throw Error('SSE deadline expired');
}

async function create() {
  const { id } = await post('chat', {});
  const row = await until(id, chat => chat.status === 'Idle');
  assert.ok(row.threadId);
  return row;
}

async function send(id, text) {
  const from = events.length;
  await post('send', { id, text });
  const started = await until(id, row => row.turnId && row.turnId !== latest.get(id), from);
  const { turnId } = started;
  latest.set(id, turnId);
  const match = row => row?.id === id && row.turnId === turnId;
  return {
    id, turnId,
    status: name => until(id, row => match(row) && row.status === name, from),
    done: () => until(id, row => match(row) && terminal.includes(row.status), from),
    frames: () => events.slice(from).flatMap(rows => rows.filter(match)),
    stop: () => post('stop', { id, turnId }),
  };
}

async function frozen(end) {
  assert.ok(end.elapsedMs > 0);
  await wait(100);
  const state = await (await fetch(server.url + '/api/state')).json();
  const current = state.chats.find(chat => chat.id === end.id);
  assert.equal(current.elapsedMs, end.elapsedMs);
  assert.equal(current.status, end.status);
  assert.equal(current.assistant, end.assistant);
}

function pass(name) {
  console.log('PASS ' + name);
}

async function simulate() {
  step = 'startup and loopback';
  assert.match(server.url, /^http:\/\/127\.0\.0\.1:\d+$/);
  const crossOrigin = await fetch(server.url + '/api/chat', {
    method: 'POST', headers: { origin: 'https://example.invalid', 'content-type': 'application/json' },
    body: '{}',
  });
  assert.equal(crossOrigin.ok, false);
  const a = await create();
  assert.equal(a.elapsedMs, 0);
  assert.deepEqual(trace.slice(0, 3), ['initialize', 'initialize:response', 'initialized']);
  pass('Loopback, origin guard, handshake and Idle');

  step = 'stream';
  const first = await send(a.id, 'Stream a short reply');
  const end = await first.done();
  assert.equal(end.status, 'Completed');
  assert.equal(end.assistant, 'Hello! This reply is streaming from the local simulator.');
  assert.ok(first.frames().some(row => row.status === 'Running'));
  const deltas = first.frames().filter(row => row.status === 'Generating response' && row.assistant);
  assert.ok(deltas[0].assistant.length < deltas.at(-1).assistant.length);
  assert.ok(deltas[0].elapsedMs < deltas.at(-1).elapsedMs);
  await frozen(end);
  pass('Running, streaming deltas, live elapsed time and frozen Completed result');

  step = 'resume';
  await post('resume', { id: a.id });
  assert.ok(trace.includes('thread/resume:response'));
  const next = await send(a.id, '/stale');
  const resumed = await next.done();
  assert.equal(resumed.threadId, a.threadId);
  assert.notEqual(resumed.turnId, first.turnId);
  assert.equal(resumed.history.at(-1).assistant, end.assistant);
  assert.equal(resumed.assistant, end.assistant);
  assert.ok(next.frames().every(row => !row.approval && !/stale/.test(row.assistant + row.tools)));
  pass('Resume, history, early turn/started and stale turn, item and approval rejection');

  for (const command of ['/approve', '/file', '/permissions']) {
    for (const approve of [true, false]) {
      step = 'approval ' + command;
      const task = await send(a.id, command);
      const prompt = await task.status('Awaiting approval');
      const { id, turnId, approval } = prompt;
      const expected = { '/approve': /Get-ChildItem/, '/file': /demo\.txt/, '/permissions': /network/ };
      assert.match(approval.summary, expected[command]);
      await post('approval', { id, turnId, approvalId: 'stale', approve }, true);
      await post('approval', { id, turnId, approvalId: approval.id, approve });
      const result = await task.done();
      assert.equal(result.status, approve ? 'Completed' : 'Failed');
      assert.equal(result.approval, null);
      if (approve) assert.match(result.assistant, /Approved/);
      else {
        assert.match(result.error, /denied/i);
        assert.doesNotMatch(result.assistant, /Approved/);
      }
    }
  }
  pass('Command, file and permissions approvals, denials and stale approval IDs');

  step = 'failure';
  const failed = await (await send(a.id, '/fail')).done();
  assert.equal(failed.status, 'Failed');
  assert.match(failed.error, /Simulated failure/);
  assert.equal(failed.assistant, 'Partial result');
  await frozen(failed);
  pass('Failed result preserves output, error and elapsed time');

  step = 'redaction';
  const clean = await (await send(a.id, '/redact token=canaryInput')).done();
  assert.equal(clean.status, 'Completed');
  for (const text of [clean.task, clean.assistant, clean.tools]) assert.match(text, /\[REDACTED\]/);
  pass('Every SSE frame masks synthetic tokens, split keys, Bearer, email, password and cookies');

  step = 'concurrent Stop';
  const b = await create();
  assert.notEqual(a.threadId, b.threadId);
  const left = await send(a.id, '/hold');
  await left.status('Generating response');
  const right = await send(b.id, '/tool');
  await right.status('Executing tools');
  await post('stop', { id: a.id, turnId: right.turnId }, true);
  await left.stop();
  await left.status('Stopping');
  assert.ok(trace.includes('turn/interrupt:response'));
  const cancelled = await left.done();
  assert.equal(cancelled.status, 'Cancelled');
  assert.ok(trace.includes('turn/completed:interrupted'));
  await frozen(cancelled);
  const complete = await right.done();
  assert.equal(complete.status, 'Completed');
  assert.ok(right.frames().every(row => !['Stopping', 'Cancelled'].includes(row.status)));
  assert.match(cancelled.tools, /first-only/);
  assert.doesNotMatch(cancelled.tools, /second-only/);
  assert.match(cancelled.assistant, /Waiting/);
  assert.doesNotMatch(cancelled.assistant, /three files/);
  assert.match(complete.tools, /second-only/);
  assert.doesNotMatch(complete.tools, /first-only/);
  assert.match(complete.assistant, /three files/);
  assert.doesNotMatch(complete.assistant, /Waiting|second-only/);
  assert.doesNotMatch(complete.tools, /three files/);
  pass('Concurrent chat and tool isolation, scoped Stop, Stopping and confirmed Cancelled');

  step = 'interrupt race';
  const race = await send(a.id, '/race');
  await race.status('Generating response');
  await race.stop();
  await race.status('Stopping');
  const winner = await race.done();
  assert.ok(trace.includes('turn/completed:inProgress'));
  assert.equal(winner.status, 'Completed');
  assert.match(winner.assistant, /Finished before cancellation/);
  assert.ok(race.frames().every(row => row.status !== 'Cancelled'));
  pass('Interrupt acknowledgement and inProgress cannot override a completed turn');

  step = 'disconnect';
  const lost = await (await send(a.id, '/exit')).done();
  assert.equal(lost.status, 'Status unknown');
  assert.ok(lost.error);
  assert.ok(lost.needsResume);
  assert.equal(lost.assistant, 'Partial result');
  await frozen(lost);
  await frozen(complete);
  const fresh = await create();
  assert.notEqual(fresh.threadId, a.threadId);
  assert.notEqual(fresh.threadId, b.threadId);
  const offset = events.length;
  await post('send', { id: fresh.id, text: '/lost-start' }, true);
  const unacknowledged = await until(fresh.id, row => row.status === 'Status unknown', offset);
  assert.equal(unacknowledged.turnId, null);
  assert.ok(unacknowledged.error && unacknowledged.needsResume);
  pass('Provider exit shows Status unknown, preserves the other chat and allows a fresh chat');
}

async function verifyLive() {
  const instructions = 'Read-only check. Do not use tools, read files or take any actions. ';
  const word = 'IRIS' + randomBytes(4).toString('hex').toUpperCase();
  async function check(chat, prompt, expected) {
    const offset = trace.length;
    const task = await send(chat.id, instructions + prompt);
    const end = await task.done();
    if (end.status !== 'Completed') throw Error(end.error || 'Provider turn did not complete');
    assert.ok(end.threadId === chat.threadId, 'Unexpected thread');
    assert.ok(end.assistant.trim() === expected, 'Unexpected reply');
    const count = trace.slice(offset).filter(method => method === 'item/agentMessage/delta').length;
    assert.ok(count && task.frames().some(row => row.status === 'Generating response' && row.assistant),
      'Live assistant delta missing');
    await frozen(end);
    console.log('PASS ' + step + ': Completed, exact reply, ' + count + ' deltas, frozen ' + end.elapsedMs + ' ms');
  }
  step = 'A';
  const a = await create();
  await check(a, 'Remember the word ' + word + ' for this chat. Reply exactly ' + word, word);
  step = 'B';
  const b = await create();
  assert.ok(a.threadId !== b.threadId, 'Expected two distinct threads');
  await check(b, 'Reply exactly BLUEBIRD', 'BLUEBIRD');
  pass('Distinct threads and isolated output');

  step = 'interrupt B';
  const offset = trace.length;
  const task = await send(b.id, instructions + 'Write a numbered list of 100 common nouns.');
  if (!terminal.includes(task.frames().at(-1).status)) {
    try {
      await task.stop();
    } catch (error) {
      if ((await task.done()).status !== 'Completed') throw error;
    }
  }
  const stopped = await task.done();
  if (stopped.status === 'Cancelled') {
    assert.ok(trace.slice(offset).includes('turn/completed:interrupted'), 'Interruption unconfirmed');
    await frozen(stopped);
    pass('B interrupt confirmed by turn/completed interrupted');
  } else if (stopped.status === 'Completed') {
    console.log('UNVERIFIED / BLOCKED B completed before interruption');
    process.exitCode = 1;
  } else throw Error(stopped.error || 'Unexpected interrupt outcome');

  step = 'resume A';
  await post('resume', { id: a.id });
  assert.ok(trace.includes('thread/resume:response'), 'Resume acknowledgement missing');
  await check(a, 'Reply with only the word I asked you to remember earlier in this chat.', word);
}

// Optional two-request check of the manual fallback using a deliberately
// incomplete first draft. No human or external reviewer is implied.
async function verifyCycle() {
  step = 'manual planning';
  const {id} = await post('chat', {space:'workspace', agent:'gemini'});
  const goal = 'Write a two-sentence welcome. End with an invitation to choose a time.';
  const plan = 'Check the sentence count and a concrete next step.';
  async function manual(text, note) {
    const offset = events.length;
    await post('agent', {id, agent:'gemini'});
    await post('handoff', {id, text});
    const brief = await until(id, c => c.task === text && c.brief, offset);
    await post('reply', {id, turnId:brief.turnId,text:note,source:'user'});
    await until(id, c => c.turnId === brief.turnId && c.replySource === 'user', offset);
    latest.set(id, brief.turnId);
    return brief;
  }
  async function draft(text, expected) {
    await post('agent',{id,agent:'codex'});
    const turn = await send(id, 'Read-only text exercise. Do not use tools or access files. ' + text);
    const result = await turn.done();
    if (result.status !== 'Completed') throw Error(result.error || 'Codex did not complete.');
    assert.ok(result.provider === 'Codex' && result.assistant.trim() === expected, 'Unexpected draft.');
    return result;
  }
  await manual('[1/4 Plan] ' + goal,plan);
  step = 'draft';
  const first = 'Welcome to the team!';
  const initial = await draft('[2/4 Draft] ' + goal + ' ' + plan +
    ' For this review exercise deliberately leave the second sentence for revision. Reply exactly: ' + first,first);
  pass('Local plan attributed to user, live Codex draft contains the expected one-sentence fixture');
  step = 'manual review';
  const review = 'Only one sentence and no invitation. Add an invitation to choose a time.';
  const brief = await manual('[3/4 Review] Check the actual draft against the plan.',review);
  assert.ok(brief.brief.includes(first) && brief.brief.includes(plan));
  pass('Local review brief contains both plan and actual draft, scripted finding attached as user input');
  step = 'revision';
  const final = first + ' Please choose a time for your introduction call.';
  const last = await draft('[4/4 Correct] ' + review + ' Reply with this corrected text exactly: ' + final,final);
  assert.ok(initial.threadId === last.threadId && last.history.length === 3);
  assert.ok(last.history[2].replySource === 'user' && last.history[2].assistant === review);
  pass('Same Codex thread returns exact two-sentence revision, four attributed steps retained');
}

try {
  server = await startServer({ fake: !live, port: 0, trace(method) {
    trace.push(/^[a-zA-Z/:]+$/.test(method) ? method : '[omitted]');
  } });
  stream = observe().catch(error => { streamError = error; });
  if (cycle) await verifyCycle();
  else if (live) await verifyLive();
  else {
    await simulate();
    step = 'prototype';
    await verifyPrototype(pass);
    step = 'library';
    await verifyLibrary(pass);
    step = 'group';
    await verifyGroup(pass);
    step = 'plan';
    await verifyPlan(pass);
    step = 'studio';
    await verifyNext(pass);
    step = 'memory';
    await verifyMemory(pass);
    step = 'recap and persistence';
    await verifyRecap(pass);
    step = 'integrated Life';
    await verifyLife(pass);
    await verifyLifeDisk(pass);
  }
  if (streamError) throw streamError;
} catch (error) {
  const message = live ? redact(error.message) : redact(error.stack);
  console.error((live ? 'UNVERIFIED / BLOCKED ' : 'FAIL ') + step + ': ' + message);
  process.exitCode = 1;
} finally {
  controller.abort();
  await server?.close();
  await stream;
  if (live) console.log('Trace: ' + trace.join(' > '));
}
