import { setTimeout as wait } from 'node:timers/promises';
import { redact } from './redact.mjs';

// Never propagate provider error bodies (or arbitrary fetch exception text)
// to the browser, transcript, or console.
class ProviderError extends Error {}
function planFailure(plan, status, code) {
  if (code === 'subscription_sharing_usage_limit_exceeded' || status === 429) {
    const reason = 'ChatGPT usage limit reached. Check Manage usage, then refresh models in Settings to retry.';
    plan.pause(reason);
    return new ProviderError(reason);
  }
  if (status === 401 || code === 'subscription_sharing_invalid_user') {
    return new ProviderError('Reconnect your ChatGPT account in Settings.');
  }
  if (status === 403 || code === 'subscription_sharing_user_not_eligible') {
    return new ProviderError('ChatGPT plan access is unavailable for this account or workspace.');
  }
  if (status === 400 || code === 'subscription_sharing_unsupported_capability') {
    return new ProviderError('The selected ChatGPT model rejected this request. Check the model in Settings.');
  }
  return new ProviderError('ChatGPT plan request failed. Try again later.');
}
// HTTP chunk boundaries need not line up with UTF-8 characters or SSE events.
async function* events(body, progress) {
  let pending = '';
  for await (const chunk of body.pipeThrough(new TextDecoderStream())) {
    if (chunk) progress();
    pending += chunk;
    let match;
    while ((match = /\r?\n\r?\n/.exec(pending))) {
      const frame = pending.slice(0, match.index);
      pending = pending.slice(match.index + match[0].length);
      const data = frame.split(/\r?\n/).filter(line => line.startsWith('data:'))
        .map(line => line.slice(5).trimStart()).join('\n');
      if (data && data !== '[DONE]') yield JSON.parse(data);
    }
    if (pending.length > 2_000_000) throw new ProviderError('Invalid stream from the provider.');
  }
  const last = pending.split(/\r?\n/).filter(line => line.startsWith('data:')).map(s => s.slice(5).trimStart()).join('\n');
  if (last && last !== '[DONE]') yield JSON.parse(last);
}

async function stream(fetchImpl, plan, model, { system, input, onText, signal }, idleMs) {
  const url = 'https://api.openai.com/v1/responses';
  const auth = {Authorization:'Bearer ' + await plan.token()};
  signal.throwIfAborted();
  const body = { model, instructions:system, input:[{role:'user',content:input}], stream:true, store:false };
  const timeout = new AbortController();
  let timer;
  function progress() {
    clearTimeout(timer);
    timer = setTimeout(() => timeout.abort(), idleMs);
  }
  progress();
  try {
    const response = await fetchImpl(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.any([signal, timeout.signal]),
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', ...auth },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      const detail = await response.json().catch(()=>null);
      throw planFailure(plan, response.status, detail?.error?.code);
    }
    for await (const event of events(response.body, progress)) {
      signal.throwIfAborted();
      if (event.error || event.type === 'error' || event.type === 'response.failed' || event.response?.error) {
        throw planFailure(plan, 0, event.response?.error?.code || event.error?.code || event.code);
      }
      if (event.type === 'response.completed' && (!event.response?.status || event.response.status === 'completed')) return;
      if (event.type === 'response.incomplete' || event.type === 'response.completed') break;
      if (['response.output_text.delta', 'response.refusal.delta'].includes(event.type) &&
          typeof event.delta === 'string') onText(event.delta);
    }
    throw new ProviderError('Incomplete reply. The provider did not confirm a finished response.');
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    if (plan?.signal.aborted) throw new ProviderError('ChatGPT was disconnected.');
    throw new ProviderError(timeout.signal.aborted ? 'Incomplete reply. ChatGPT stopped sending data.' : 'Could not read the provider stream.');
  } finally { clearTimeout(timer); }
}

async function simulate(name, { cue, task, previous, history, onText, signal }) {
  const topic = task.slice(0, 110);
  const opening = name === 'gpt'
    ? 'I would start by clarifying what a good outcome looks like for “' + topic + '”.'
    : 'For “' + topic + '”, I would compare two approaches and test the smaller one first.';
  let answer = opening;
  if (cue === 'synthesis') answer = 'Both perspectives suggest defining success and testing one small step. The open question is how to measure it.';
  else if (previous.length && cue === 'challenge') answer = name === 'gpt'
    ? 'I would challenge Gemini’s suggestion to test the smaller option first. Will it show enough to make a decision?'
    : 'GPT suggests defining success first. Could we run a small experiment to learn what success should mean?';
  else if (previous.length) answer = 'Building on ' + previous.at(-1).provider +
    '’s reply, I would add a concrete example and agree on a way to check the result.';
  else if (history.length) answer = 'Following up on “' + history.at(-1).task.slice(0, 55) + '”, ' + opening;
  for (const piece of ('Simulated · ' + answer).match(/[\s\S]{1,14}/gu)) {
    await wait(65, null, { signal });
    onText(piece);
  }
}

// The only live transport requires a server-owned ChatGPT grant. A missing
// account or model fails before the first participant starts.
export function createProviders({ fake = false, fetchImpl = fetch, plan, idleMs = 120_000 } = {}) {
  function status() {
    const account = plan?.status();
    return {
      gpt: { configured: fake || !!account?.model && !account.paused && !account.busy,
        source: fake ? 'simulated' : 'plan', model: account?.model || '' },
      gemini: { configured: true, source: 'simulated', model: '' },
    };
  }
  function configure(values) {
    if (fake || !plan || Object.keys(values).length !== 1 || typeof values.planModel !== 'string') {
      throw new Error('Only ChatGPT plan models are supported.');
    }
    plan.select(values.planModel);
  }
  function session(names, agents = []) {
    const routes = status();
    const grants = new Map();
    if (!fake && names.includes('gpt')) {
      if (!plan) throw new Error('Connect ChatGPT in Settings.');
      const participants = agents.length ? agents.filter(a=>a.provider==='gpt') : [{id:'gpt'}];
      for (const a of participants) {
        const grant = plan.lease(a.account ?? undefined);
        if (a.account != null && grant.index!==a.account) throw Error('Connect the account assigned to '+a.name+'.');
        if (a.model && !grant.models.some(m=>m.id === a.model)) throw Error('Choose an available model for '+a.name+'.');
        grants.set(a.id,grant);
      }
    }
    return {
      clean:redact,
      source: name => routes[name].source,
      model: id => grants.get(id)?.model || '',
      account: id => grants.get(id)?.index ?? null,
      run(name, request) {
        if (routes[name].source === 'simulated') return simulate(name, request);
        const grant = grants.get(request.agentId || 'gpt');
        if (!grant) throw Error('The selected account is unavailable.');
        request.signal = AbortSignal.any([request.signal, grant.signal]);
        return stream(fetchImpl, grant, request.model || grant.model, request, idleMs);
      },
    };
  }
  return { status, configure, session };
}
