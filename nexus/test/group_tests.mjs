// No service credentials, provider network, shell or Codex subprocess in these tests.
import assert from 'node:assert/strict';
import { existsSync, mkdtempDisposableSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createGroup } from '../group.mjs';
import { createProviders } from '../providers.mjs';
import { startServer } from '../server.mjs';

const sampleKeys = { gptKey:'canaryGPT',geminiKey:'canaryGemini' };

function clean(value) {
  assert.ok(!/canary|secret thought/i.test(JSON.stringify(value)), 'Private content was exposed');
}

function mockResults(provider, incomplete = false) {
  const events = [
    { type: 'response.output_text.delta', delta: 'Example ✓' },
    { type: 'response.output_text.delta', delta: ' token=canary' },
    { type: 'response.output_text.delta', delta: 'tail' },
    { type: 'response.completed' },
  ];
  if (incomplete) events.pop();
  const frames = events.map(event => ': comment\r\ndata: ' + JSON.stringify(event) + '\r\n\r\n').join('');
  const bytes = new TextEncoder().encode(frames);
  return new Response(new ReadableStream({
    start(controller) {
      for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7));
      controller.close();
    },
  }));
}

async function settle(chat) {
  for (let i = 0; chat.current.active && i < 200; i++) await delay(10);
  assert.equal(chat.current.active, false);
  return chat.snapshot();
}

export async function verifyGroup(pass) {
  const calls = [];
  let behavior = 'ok';
  let connected = false;
  const plan = {
    status:()=>({model:connected?'test':'',models:[]}),
    lease() {
      if (!connected) throw Error('Sign in first.');
      return {model:'test',signal:new AbortController().signal,token:async()=>sampleKeys.gptKey,pause(){}};
    },
  };
  const providers = createProviders({
    plan,
    async fetchImpl(url, {headers, body, redirect, signal}) {
      assert.equal(url,'https://api.openai.com/v1/responses');
      const json = JSON.parse(body);
      assert.equal(redirect,'error');
      clean([url,body]);
      assert.ok(!('tools' in json));
      assert.ok(headers.Authorization === 'Bearer '+sampleKeys.gptKey);
      assert.equal(json.store,false);
      assert.equal(json.stream,true);
      if (behavior === 'fail-gpt') return new Response('canaryProvider',{status:429});
      if (behavior === 'hold') await delay(3000,null,{signal});
      return mockResults('gpt',behavior==='incomplete');
    },
  });
  // Capture scheduling separately from network arrival. The second participant
  // is an offline stand-in even with ambient credentials present.
  const session = providers.session;
  providers.session = (...args)=>{
    const client = session(...args);
    return {...client,async run(provider,request) {
      const {input,system,signal,onText} = request;
      calls.push({provider,input:JSON.parse(input),system,signal});
      if (provider==='gpt') return client.run(provider,request);
      if (behavior==='hold') await delay(3000,null,{signal});
      if (behavior==='incomplete') throw Error('Interrupted');
      onText('Other answer');
    }};
  };
  let frames = 0;
  const chat = createGroup({ providers, publish() { clean(chat.snapshot()); frames++; } });
  assert.throws(()=>chat.send({text:'Both',mode:'parallel'}),/Sign in/);
  assert.throws(()=>providers.configure(sampleKeys));
  assert.equal(providers.status().gemini.source,'simulated');
  assert.equal(calls.length,0);
  assert.equal(chat.snapshot().status,'Idle');
  connected = true;
  clean(providers.status());
  chat.send({ text: 'First password=canaryGPT', mode: 'parallel', instructions: 'Use short answers.' });
  assert.equal(calls.length, 2);
  const first = await settle(chat);
  assert.equal(first.status, 'Completed');
  assert.equal(first.replies.length, 2);
  assert.ok(first.replies[0].text.includes('✓') && first.replies[0].text.includes('[REDACTED]'));
  assert.equal(first.replies[1].text, 'Other answer');
  assert.ok(frames > 6 && calls.every(call => call.system.includes('Use short answers.')));
  assert.deepEqual(calls[0].input, calls[1].input);
  pass('Provider preflight, fixed endpoints, fragmented SSE, private settings and independent parallel replies');

  for (const [text, mode, plan] of [
    ['@ChatGPT, one', 'parallel', 'gpt'],
    ['@Gemini: two', 'gpt', 'gemini'],
    ['@everyone three', 'gemini', 'gpt gemini'],
    ['In order', 'sequential', 'gpt gemini'],
    ['Discuss', 'discussion', 'gpt gemini gpt gemini'],
    ['@debate challenge', 'gemini', 'gpt gemini gpt gemini'],
    ['Agree', 'consensus', 'gpt gemini gpt'],
  ]) {
    calls.length = 0;
    chat.send({ text, mode });
    const result = await settle(chat);
    assert.equal(result.status, 'Completed');
    assert.equal(result.preferredMode, mode);
    assert.equal(calls.map(c => c.provider).join(' '), plan);
    assert.ok(calls[0].input.history.length);
    assert.ok(result.replies.every(r => r.round === 1 || r.round === 2));
    if (mode === 'sequential') assert.equal(calls[1].input.previous[0].provider, 'GPT');
    if (mode === 'consensus') assert.equal(calls[2].input.previous.length, 2);
    if (result.mode === 'debate') assert.deepEqual(calls[2].input.previous, calls[3].input.previous);
  }
  pass('Single-provider mentions, shared follow-up context, sequential turns, bounded discussion, debate and consensus');

  behavior = 'fail-gpt';
  chat.send({ text: 'Keep one result', mode: 'consensus' });
  const partial = await settle(chat);
  assert.equal(partial.status, 'Failed');
  assert.equal(partial.replies.length, 2);
  assert.equal(partial.replies[1].status, 'Completed');
  assert.match(partial.error, /usage limit/);
  behavior = 'incomplete';
  chat.send({ text: 'Cut short', mode: 'parallel' });
  assert.ok((await settle(chat)).replies.every(r => r.status === 'Failed'));
  behavior = 'hold';
  calls.length = 0;
  chat.send({ text: 'Wait', mode: 'debate' });
  assert.throws(() => chat.stop('wrong'));
  assert.throws(() => chat.send({ text: 'Overlap' }));
  chat.stop(chat.snapshot().turnId);
  const cancelled = chat.snapshot();
  assert.equal(cancelled.status, 'Cancelled');
  assert.ok(calls.every(c => c.signal.aborted));
  await delay(25);
  assert.equal(calls.length, 2);
  assert.deepEqual(chat.snapshot(), cancelled);
  pass('Partial failure isolation, interrupted streams, correlated abort and frozen Stop with no further rounds');

  behavior = 'ok';
  const temp = mkdtempDisposableSync(join(tmpdir(), 'nexus-chat-'));
  const stateFile = join(temp.path, 'state.json');
  let server;
  const api = async (action, data, status = 200) => {
    const res = await fetch(server.url + '/api/' + action, {
      headers: { 'Content-Type': 'application/json', origin: server.url },
      method: data ? 'POST' : 'GET', body: JSON.stringify(data),
    });
    assert.equal(res.status, status);
    const result = await res.json();
    clean(result);
    return result;
  };
  try {
    connected = false;
    server = await startServer({ stateFile, providers, runners: {} });
    await api('settings',sampleKeys,400);
    assert.equal(existsSync(stateFile), false);
    await api('settings',{geminiSource:'api'},400);
    const { id } = await api('chat', { space: 'chat' });
    await api('discuss', { id, mode: 'gpt', text: 'Test' }, 409);
    await api('tool', { id, tool: 'inspect_system_health' }, 409);
    await api('settings',sampleKeys,400);
    connected = true;
    const profile = { memory:'Use examples in French. password=canary', enabled:false, tone:'warm' };
    await api('profile', {...profile, command:'no'}, 409);
    await api('profile', {...profile, enabled:'yes'}, 409);
    await api('profile', {...profile, memory:'a'.repeat(2001)}, 409);
    await api('profile', profile);
    await api('discuss', { id, mode: 'gemini', text: '@GPT Round trip' });
    for (let n = 0; n < 100 && (await api('state')).chats[0].status !== 'Completed'; n++) await delay(10);
    assert.equal((await api('state')).chats[0].status, 'Completed');
    assert.match(calls.at(-1).system, /warm/);
    assert.doesNotMatch(calls.at(-1).system, /French/);
    await api('profile', {...profile, enabled:true});
    await api('discuss', { id, mode: 'gemini', text: '@GPT Again' });
    for (let n = 0; n < 100 && (await api('state')).chats[0].status !== 'Completed'; n++) await delay(10);
    assert.match(calls.at(-1).system, /French/);
    const work = await api('chat', { space:'workspace', agent:'gemini' });
    await api('handoff', { id:work.id, text:'Review' });
    assert.doesNotMatch((await api('state')).chats[1].brief, /French|warm/);
    await server.close();
    clean(readFileSync(stateFile, 'utf8'));
    const reset = createProviders({ env: {}, fetchImpl: async () => { throw Error('No calls expected'); } });
    server = await startServer({ stateFile, providers: reset, runners: {} });
    const restored = await api('state');
    assert.equal(restored.providers.gpt.configured, false);
    assert.equal(restored.chats[0].replies[0].provider, 'GPT');
    assert.equal(restored.chats[0].preferredMode, 'gemini');
    assert.equal(restored.chats[0].status, 'Completed');
    pass('Chat-only API, local reply persistence and no restored provider credentials');
    assert.match(restored.profile.memory, /French.*REDACTED/);
    assert.equal(restored.profile.enabled, true);
    await api('profile', {memory:'', tone:'default', enabled:false});
    assert.doesNotMatch(readFileSync(stateFile, 'utf8'), /French/);
    pass('Opt-in Chat memory, reply style, clearing notes and Workspace isolation');
  } finally {
    await server?.close();
    temp.remove();
  }
}
