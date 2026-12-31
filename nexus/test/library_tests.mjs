import assert from 'node:assert/strict';
import { mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../server.mjs';
import { openStore } from '../store.mjs';
import { restoreChat } from '../protocol.mjs';

export async function verifyLibrary(pass) {
  const temp = mkdtempDisposableSync(join(tmpdir(), 'nexus-library-'));
  const stateFile = join(temp.path, 'state.json');
  const contents = () => readFileSync(stateFile, 'utf8');
  const previous = JSON.stringify({ version: 1, simulated: true, chats: [{
    id: 'legacy', agent: 'codex', threadId: null, history: [],
    provider: 'Codex', turnId: 'old', task: 'First question', assistant: 'First answer',
    tools: '', error: '', elapsedMs: 381, status: 'Completed', approval: null,
  }] });
  const start = () => startServer({ fake: true, stateFile });
  let server;
  async function api(action, payload, expected = 200) {
    const response = await fetch(server.url + '/api/' + action, {
      method: payload ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(5000),
    });
    assert.equal(response.status, expected, action + ' ' + payload?.op);
    const raw = await response.text();
    assert.ok(!/canary/i.test(raw), 'Metadata masking failed');
    return JSON.parse(raw);
  }
  const chat = async id => (await api('state')).chats.find(c => c.id === id);
  const legacy = (op, fields, status) => api('manage', { id: 'legacy', op, ...fields }, status);
  try {
    writeFileSync(stateFile, previous);
    server = await start();
    const old = await chat('legacy');
    assert.equal(old.space, 'workspace');
    assert.equal(old.assistant, 'First answer');
    assert.equal(old.elapsedMs, 381);
    assert.equal(contents(), previous);
    const project = await api('project', { op: 'create', name: 'Research', instructions: 'Cite sources.' });
    const parent = await api('project', { op: 'create', name: 'Notes', parentId: project.id });
    const child = await api('project', { op: 'create', name: 'Drafts', parentId: parent.id });
    await api('project', { op: 'edit', id: child.id, name: 'Reviews token=canaryProject',
      instructions: 'Be concise. password=canaryInstructions' });
    assert.ok(!/canary/i.test(contents()));
    await api('project', { op: 'edit', id: project.id, parentId: child.id }, 409);
    await api('project', { op: 'create', name: 'Invalid', parentId: 'missing' }, 409);
    await api('project', { op: 'delete', id: child.id, path: 'other' }, 409);
    await legacy('move', { projectId: 'unknown' }, 409);
    await legacy('move', { projectId: child.id });
    await legacy('rename', { title: 'Notes password=canaryName' });
    await legacy('pin');
    await legacy('pin', { command: 'unused' }, 409);
    await legacy('erase', {}, 409);
    await api('agent', { id: 'legacy', agent: 'gemini' });
    await api('handoff', { id: 'legacy', text: 'Review this question.' });
    const handoff = await chat('legacy');
    assert.match(handoff.brief, /Cite sources\.[\s\S]*Be concise\./);
    assert.ok(!/canary/i.test(contents()));
    await server.close();
    server = await start();
    const saved = await chat('legacy');
    assert.equal(saved.projectId, child.id);
    assert.equal(saved.pinned, true);
    assert.match(saved.title, /REDACTED/);
    assert.equal(saved.history[0].assistant, 'First answer');
    assert.equal((await api('state')).projects.length, 3);
    pass('Legacy migration, nested projects, inherited instructions, pinning and redacted saved titles');

    await legacy('branch', { index: -1 }, 409);
    await legacy('branch', { index: 2 }, 409);
    const fork = await legacy('branch', { index: 0 });
    const selected = await chat(fork.id);
    assert.notEqual(fork.id, 'legacy');
    assert.notEqual(selected.turnId, old.turnId);
    assert.equal(selected.threadId, null);
    assert.equal(selected.projectId, child.id);
    assert.equal(selected.assistant, 'First answer');
    assert.equal(selected.history.length, 0);
    assert.equal((await chat('legacy')).history.length, 1);
    await legacy('unpin');
    await legacy('archive');
    assert.equal((await chat('legacy')).location, 'archive');
    await api('tool', { id: 'legacy', tool: 'inspect_system_health' }, 409);
    await legacy('trash');
    assert.equal((await chat('legacy')).location, 'trash');
    await legacy('branch', { index: 0 }, 409);
    await api('handoff', { id: 'legacy', text: 'Blocked' }, 409);
    await legacy('restore');
    const restored = await chat('legacy');
    assert.equal(restored.location, 'inbox');
    assert.equal(restored.pinned, false);
    assert.equal(restored.brief, handoff.brief);
    await api('project', { op: 'delete', id: parent.id });
    assert.equal((await api('state')).projects.find(p => p.id === child.id).parentId, project.id);
    await api('project', { op: 'delete', id: child.id });
    assert.equal((await chat(fork.id)).projectId, project.id);
    await legacy('move', { projectId: null });
    assert.equal((await chat('legacy')).projectId, null);
    await api('tool', { id: 'legacy', tool: 'open_task_manager' });
    await legacy('trash', {}, 409);
    await legacy('branch', { index: 0 }, 409);
    await api('stop', { id: 'legacy', turnId: (await chat('legacy')).turnId });
    assert.equal((await chat('legacy')).status, 'Cancelled');
    pass('Independent branch, Archive, Trash, restore, non-destructive folder removal and busy guards');

    const room = await api('chat', { space: 'chat', projectId: project.id });
    await api('discuss', { id: room.id, text: 'What should I test?', mode: 'parallel' });
    const deadline = Date.now() + 5000;
    let round;
    do {
      await new Promise(resolve => setTimeout(resolve, 25));
      round = await chat(room.id);
    } while (round.status !== 'Completed' && Date.now() < deadline);
    assert.equal(round.status, 'Completed');
    assert.equal(round.replies.length, 2);
    const copied = await api('manage', { id: room.id, op: 'branch', index: 0 });
    await server.close();
    server = await start();
    const copy = await chat(copied.id);
    assert.equal(copy.projectId, project.id);
    assert.equal(copy.space, 'chat');
    assert.equal(copy.mode, 'parallel');
    assert.deepEqual(copy.replies, round.replies);
    pass('Chat branch keeps its project, mode and both replies across restart');

    const cycle = await api('chat', { space:'workspace', agent:'gemini' });
    const post = (action, extra, status) => api(action, {id:cycle.id, ...extra}, status);
    for (const step of ['Plan', 'Review']) {
      await post('agent', {agent:'gemini'});
      await post('handoff', {text:step});
      const request = await chat(cycle.id);
      if (step === 'Review') assert.match(request.brief, /Simulated draft/);
      const note = { turnId: request.turnId, text: step + ' evidence' };
      await post('reply', {...note,source:'unknown'}, 400);
      await post('reply', {...note,source:step === 'Plan' ? 'user' : 'gemini'});
      await post('reply', note, 409);
      await post('agent', {agent:'codex'});
      await post('send', {text:(step === 'Plan' ? '[2/4 Draft] ' : '[4/4 Correct] ') + note.text});
      for (let i=0; i<200 && (await chat(cycle.id)).status !== 'Completed'; i++) {
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      assert.equal((await chat(cycle.id)).status,'Completed');
    }
    await server.close();
    server = await start();
    const result = await chat(cycle.id);
    assert.equal(result.history[0].replySource,'user');
    assert.equal(result.history[2].replySource,'gemini');
    assert.match(result.assistant,/Simulated revision/);
    pass('Four attributed Workspace steps, manual source checks, replay denial and restored evidence');

    const retry = restoreChat({...result,threadId:null},()=>{});
    const prompts = [];
    const rpc = { async call(method,data) {
      if (method === 'account/read') return {account:{type:'chatgpt'}};
      if (method === 'thread/start') return {thread:{id:'new-thread'}};
      prompts.push(data.input[0].text);
      throw Object.assign(new Error('rejected'),{rpcRejected:true});
    }};
    for (let n=0; n<2; n++) {
      await assert.rejects(retry.send('Try again', async()=>rpc, ()=>true),/rejected/);
    }
    assert.equal(prompts.length, 2);
    assert.equal(prompts[0], prompts[1]);
    assert.match(prompts[1],/Simulated revision/);
    assert.doesNotMatch(prompts[1],/Manual handoff/);
    pass('Fresh branch retry preserves the Codex recap after a rejected first turn');

    await server.close();
    const first = openStore(stateFile, true);
    const stale = openStore(stateFile, true);
    first.chats[0].title = 'Most recent';
    first.save(first.chats);
    assert.equal(first.warning, '');
    const latest = contents();
    stale.save(stale.chats);
    assert.ok(stale.warning);
    assert.equal(contents(), latest);
    writeFileSync(stateFile, '{invalid');
    const invalid = openStore(stateFile, true);
    invalid.save([]);
    assert.ok(invalid.warning);
    assert.equal(contents(), '{invalid');
    const malformed = JSON.parse(latest);
    malformed.chats[0].space = 'chat';
    writeFileSync(stateFile, JSON.stringify(malformed));
    const mismatched = openStore(stateFile, true);
    assert.ok(mismatched.warning);
    assert.equal(mismatched.chats.length, 0);
    pass('Stale writers and unreadable history cannot overwrite prior saved data');

    // A single full-state event can exceed Node's writable high water mark.
    // Pause consumption until the group has published its initial burst.
    const large = JSON.parse(latest);
    large.chats[0].history[0].assistant = 'x'.repeat(1_100_000);
    writeFileSync(stateFile, JSON.stringify(large));
    server = await start();
    const response = await fetch(server.url + '/api/events', {signal:AbortSignal.timeout(15000)});
    await api('discuss', {id:room.id, mode:'parallel', text:'Check streaming'});
    let buffer = '', observed = false;
    for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
      buffer += chunk;
      const frames = buffer.split('\n\n');
      buffer = frames.pop();
      for (const frame of frames) {
        const current = JSON.parse(frame.slice(6)).chats.find(c => c.id === room.id);
        if (current.task === 'Check streaming' && current.status === 'Completed') observed = true;
      }
      if (observed) break;
    }
    assert.ok(observed);
    pass('A slow event reader receives the final group result with over 1 MB of history');
  } finally {
    await server?.close();
    temp.remove();
  }
}
