// Exercise Nexus over loopback. All Windows operations use injected functions.
import assert from 'node:assert/strict';
import { mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs';
import { get } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { Readable } from 'node:stream';
import { setTimeout as delay } from 'node:timers/promises';
import { startServer } from '../server.mjs';

const manual = 'Gemini (Manual handoff)';
const windows = 'Local Windows Tool';
const inspect = 'inspect_system_health';
const launch = 'open_task_manager';
const sample = {
  cpuPercent: 12.5, totalKiB: 8388608, freeKiB: 3145728, timestamp: '2026-12-01T11:22:33.000Z',
};

function checkRedaction(text) {
  // Never echo an offending frame in the failure report.
  assert.ok(!/canary|@example\.invalid/i.test(text), 'Unmasked test input in state, SSE or storage');
}

async function guards(url) {
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/);
  const page = await fetch(url);
  assert.equal(page.status, 200);
  const csp = page.headers.get('content-security-policy');
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.doesNotMatch(csp, /unsafe-(eval|inline)/);
  assert.equal(page.headers.get('access-control-allow-origin'), null);
  await page.text();
  // fetch replaces the Host header. Use node:http to make the test meaningful.
  const wrongHost = await new Promise((resolve, reject) => {
    get(url + '/api/state', { headers: { host: 'wrong.invalid' } }, res => {
      res.resume();
      resolve(res.statusCode);
    }).on('error', reject);
  });
  assert.equal(wrongHost, 403);
  for (const path of ['/api/state', '/api/events']) {
    const res = await fetch(url + path, { headers: { origin: 'https://other.invalid' } });
    await res.body.cancel();
    assert.equal(res.status, 403);
  }
  for (const path of ['/data/state.json', '/server.mjs', '/start.ps1', '/%2e%2e%2ftools.mjs']) {
    assert.equal((await fetch(url + path)).status, 404);
  }
  const res = await fetch(url + '/api/tool', { method: 'POST', body: '{}' });
  assert.equal(res.status, 415);
}

export async function verifyPrototype(pass) {
  const temp = mkdtempDisposableSync(join(tmpdir(), 'nexus-check-'));
  const stateFile = join(temp.path, 'state.json');
  const trace = [];
  const frames = [];
  let launches = 0;
  let checks = 0;
  let inspectFn = () => sample;
  let launchFn = () => {};
  const runners = {
    inspect(signal) { checks++; return inspectFn(signal); },
    launch(...args) { launches++; assert.equal(args.length, 0); return launchFn(); },
  };
  const start = () => startServer({ fake: true, stateFile, runners, trace: name => trace.push(name) });
  let server;
  let stream;
  let streamError;
  const abort = new AbortController();
  const stored = () => {
    const raw = readFileSync(stateFile, 'utf8');
    checkRedaction(raw);
    return raw;
  };
  async function post(action, data, expected = 200) {
    const res = await fetch(server.url + '/api/' + action, {
      method: 'POST', body: JSON.stringify(data), signal: AbortSignal.timeout(5000),
      headers: { origin: server.url, 'content-type': 'application/json' },
    });
    assert.equal(res.status, expected, action + ' HTTP ' + res.status + ', expected ' + expected);
    return res.json();
  }
  async function state() {
    const raw = await (await fetch(server.url + '/api/state')).text();
    checkRedaction(raw);
    return JSON.parse(raw);
  }
  async function chat(id, status) {
    const deadline = Date.now() + 5000;
    do {
      if (streamError) throw streamError;
      const entry = (await state()).chats.find(c => c.id === id);
      assert.ok(entry);
      if (!status || entry.status === status) return entry;
      await delay(10);
    } while (Date.now() < deadline);
    throw Error('Chat did not reach ' + status);
  }
  async function propose(id) {
    const before = launches;
    await post('tool', { id, tool: launch });
    const task = await chat(id, 'Awaiting approval');
    assert.equal(task.provider, windows);
    assert.match(task.approval.summary, /open_task_manager/);
    assert.match(task.approval.summary, /Task Manager/);
    assert.equal(launches, before);
    assert.ok(!stored().includes(task.approval.id), 'Pending approval saved to disk');
    return { id, turnId: task.turnId, approvalId: task.approval.id, approve: true };
  }
  try {
    server = await start();
    await guards(server.url);
    const response = await fetch(server.url + '/api/events', { signal: abort.signal });
    const lines = createInterface({ input: Readable.fromWeb(response.body), crlfDelay: Infinity });
    stream = (async () => {
      for await (const line of lines) {
        if (!line.startsWith('data:')) continue;
        checkRedaction(line);
        for (const row of JSON.parse(line.slice(5)).chats) {
          for (const turn of [row, ...row.history]) {
            assert.ok(['Codex', manual, windows].includes(turn.provider), 'Unattributed turn');
            if (turn.provider === manual) assert.ok(['Idle', 'Manual handoff'].includes(turn.status));
          }
          frames.push(row);
        }
      }
    })().catch(error => { if (error.name !== 'AbortError') streamError = error; });

    const { id } = await post('chat', { agent: 'codex' });
    const { id: other } = await post('chat', { agent: 'gemini' });
    await post('chat', { agent: 'auto' }, 400);
    await post('exec', { id, command: 'unused' }, 400);
    await post('tool', { id, tool: 'not_allowed' }, 409);
    for (const extra of [{ command: 'unused' }, { args: [] }, { path: 'unused' }, { approve: true }]) {
      await post('tool', { id, tool: launch, ...extra }, 400);
      await post('tool', { id, tool: inspect, ...extra }, 400);
    }
    assert.deepEqual([checks, launches, trace.length], [0, 0, 0]);
    pass('HTTP host, origin, CSP, static files, strict tool names and request fields');

    await post('send', { id, text: '/redact token=canaryCodex' });
    const original = await chat(id, 'Completed');
    assert.equal(original.provider, 'Codex');
    assert.match(original.assistant, /REDACTED/);
    const calls = trace.length;
    await post('agent', { id, agent: 'gemini' });
    assert.equal((await chat(id)).provider, 'Codex');
    await post('send', { id, text: 'Never route this to Codex' }, 409);
    await post('handoff', { id, text: 'Review the examples password=canaryBrief' });
    const brief = await chat(id, 'Manual handoff');
    assert.equal(brief.provider, manual);
    assert.equal(brief.assistant, '');
    assert.match(brief.brief, /^# .*Gemini/);
    assert.match(brief.brief, /Review the examples/);
    assert.match(brief.brief, /Codex/);
    assert.match(brief.brief, /REDACTED/);
    const reply = { id, turnId: brief.turnId, text: 'Pasted review Bearer canaryReview' };
    await post('reply', { ...reply, id: other }, 409);
    await post('reply', reply);
    await post('reply', reply, 409);
    const attached = await chat(id, 'Manual handoff');
    assert.equal(attached.elapsedMs, brief.elapsedMs);
    assert.ok(Number.isFinite(Date.parse(attached.timestamp)));
    assert.match(attached.assistant, /^Pasted review .*REDACTED/);
    assert.ok(stored().includes('Pasted review'));
    await post('agent', { id, agent: 'codex' });
    assert.equal((await chat(id)).provider, manual);
    assert.equal(trace.length, calls);
    pass('Agent switching, original attribution, private manual brief and timestamped pasted reply');

    await post('tool', { id: other, tool: inspect });
    const health = await chat(other, 'Completed');
    assert.equal(health.provider, windows);
    assert.equal(health.assistant, '');
    for (const field of ['12.5%', '5.00 GiB', '3.00 GiB', '8.00 GiB', sample.timestamp]) {
      assert.ok(health.tools.includes(field), 'Missing health metric');
    }
    inspectFn = () => { throw Error('CIM unavailable token=canaryError'); };
    await post('tool', { id: other, tool: inspect });
    const failed = await chat(other, 'Failed');
    assert.match(failed.error, /CIM unavailable .*REDACTED/);
    assert.equal(failed.tools, '');
    inspectFn = () => ({ ...sample, cpuPercent: null });
    await post('tool', { id: other, tool: inspect });
    assert.equal((await chat(other, 'Failed')).tools, '');
    const deferred = Promise.withResolvers();
    let signal;
    inspectFn = s => { signal = s; return deferred.promise; };
    await post('tool', { id: other, tool: inspect });
    const reading = await chat(other, 'Executing tools');
    await post('stop', { id: other, turnId: reading.turnId });
    assert.ok(signal.aborted);
    deferred.resolve(sample);
    assert.equal((await chat(other)).status, 'Cancelled');
    pass('CIM metrics, tool-only output, redacted errors, invalid readings and cancellation');

    const denied = await propose(id);
    const cancelled = await propose(other);
    await post('approval', { ...denied, id: other }, 409);
    await post('approval', { ...denied, turnId: cancelled.turnId }, 409);
    await post('approval', { ...denied, approvalId: cancelled.approvalId }, 409);
    await post('approval', { ...denied, args: [] }, 400);
    await post('approval', { ...denied, approve: 'true' }, 400);
    await post('agent', { id, agent: 'gemini' }, 409);
    await post('tool', { id, tool: inspect }, 409);
    await post('stop', { id: other, turnId: denied.turnId }, 409);
    await post('stop', { id: other, turnId: cancelled.turnId });
    await post('approval', cancelled, 409);
    assert.equal((await chat(other)).status, 'Cancelled');
    await post('approval', { ...denied, approve: false });
    await post('approval', denied, 409);
    assert.match((await chat(id, 'Denied')).tools, /Denied/);
    assert.equal(launches, 0);
    pass('Task Manager requires matching chat, turn and approval, with Deny and Stop before launch');

    const ordinary = await propose(other);
    await post('approval', ordinary);
    const confirmed = await chat(other, 'Completed');
    assert.ok(confirmed.launched);
    assert.equal(confirmed.approval, null);
    assert.match(confirmed.tools, /Task Manager/);
    assert.equal(launches, 1);
    await post('stop', { id: other, turnId: ordinary.turnId });
    assert.match((await chat(other)).tools, /Already launched — cannot recall/);

    const opening = Promise.withResolvers();
    launchFn = () => opening.promise;
    const approved = await propose(id);
    await post('approval', approved);
    await post('approval', approved, 409);
    await post('stop', { id, turnId: approved.turnId });
    assert.equal((await chat(id)).status, 'Executing tools');
    opening.resolve();
    const done = await chat(id, 'Completed');
    assert.ok(done.launched);
    assert.match(done.tools, /Already launched — cannot recall/);
    await post('stop', { id, turnId: approved.turnId });
    await post('approval', approved, 409);
    const after = await chat(id);
    assert.equal(after.status, 'Completed');
    assert.equal(after.elapsedMs, done.elapsedMs);
    assert.match(after.tools, /Already launched — cannot recall/);
    assert.equal(launches, 2);
    launchFn = () => { throw Error('Launch failed'); };
    await post('approval', await propose(other));
    const failure = await chat(other, 'Failed');
    assert.match(failure.error, /Launch failed/);
    assert.equal(failure.launched, false);
    assert.equal(trace.length, calls);
    pass('Single-use launch approval, dispatch race, Stop after launch and spawn failure');

    const draft = await post('chat', { agent: 'gemini' });
    await post('handoff', { id: draft.id, text: 'Review this draft' });
    const pendingBrief = await chat(draft.id, 'Manual handoff');
    const abandoned = await propose(other);
    await server.close();
    await stream;
    if (streamError) throw streamError;
    assert.ok(frames.some(t => t.provider === manual && t.assistant.includes('Pasted review')));
    assert.ok(frames.some(t => t.provider === windows && t.tools.includes(sample.timestamp)));
    assert.ok(frames.some(t => t.approval?.id === abandoned.approvalId));
    assert.ok(stored().includes('REDACTED'));
    server = await start();
    const restored = await chat(id);
    assert.equal(restored.provider, windows);
    assert.equal(restored.status, done.status);
    assert.equal(restored.elapsedMs, done.elapsedMs);
    assert.equal(restored.tools, done.tools);
    assert.equal(restored.agent, 'codex');
    assert.deepEqual(restored.history.map(t => t.provider), ['Codex', manual, windows]);
    assert.equal(restored.history[1].assistant, attached.assistant);
    assert.equal(restored.history[1].timestamp, attached.timestamp);
    const orphan = await chat(other, 'Status unknown');
    assert.equal(orphan.approval, null);
    assert.equal(orphan.agent, 'gemini');
    await post('approval', abandoned, 409);
    assert.equal(launches, 3);
    assert.equal((await chat(draft.id)).brief, pendingBrief.brief);
    await post('reply', { id: draft.id, turnId: pendingBrief.turnId, text: 'Review after restart' });
    assert.equal((await chat(draft.id)).assistant, 'Review after restart');
    assert.equal(trace.length, calls);
    await server.close();
    writeFileSync(stateFile, '{malformed');
    server = await start();
    const fallback = await state();
    assert.ok(fallback.warning);
    assert.deepEqual(fallback.chats, []);
    pass('Redacted SSE and restart storage, frozen results, expired approvals and corrupt-state fallback');
  } finally {
    abort.abort();
    await server?.close();
    await stream;
    temp.remove();
  }
}
