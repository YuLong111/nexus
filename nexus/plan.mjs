// Public native client for Sign in with ChatGPT. The registration file contains
// opaque identifiers only. Credentials never leave this process for local storage.
import { createHash, createPublicKey, randomBytes, randomUUID, verify } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const issuer = 'https://auth.openai.com';
const account = issuer + '/api/accounts/';
const resource = 'https://api.openai.com/v1';
const direct = 'chatgpt.tokens.use.direct';
const dynamic = 'dynamic_agent_client';
const random = () => randomBytes(32).toString('base64url');
const digest = value => createHash('sha256').update(value).digest('base64url');
const validClient = value => typeof value === 'string' && value !== dynamic && /^[a-zA-Z0-9_.-]{4,256}$/.test(value);
const invalid = 'Could not verify this ChatGPT sign-in. Please try again.';
const expired = 'Reconnect ChatGPT in Settings to continue.';
class PlanError extends Error {}
function requireValue(ok, message = invalid) {
  if (!ok) throw new PlanError(message);
}

function registry(file) {
  let version = null;
  let data = {host:'urn:uuid:' + randomUUID(), accounts:[]};
  if (file) {
    try {
      version = readFileSync(file, 'utf8');
      const saved = JSON.parse(version);
      if (!/^urn:uuid:[a-f0-9-]{36}$/.test(saved.host) || !Array.isArray(saved.accounts) ||
          !saved.accounts.every(a => validClient(a.client) && /^[\w-]{43}$/.test(a.identity))) {
        throw new Error();
      }
      data = {host:saved.host, accounts:saved.accounts.map(({client, identity}) => ({client, identity}))};
    } catch (error) {
      if (error.code !== 'ENOENT') return {accounts:[], error:true};
    }
  }
  return {
    ...data,
    save(accounts) {
      if (file) {
        const next = JSON.stringify({host:data.host, accounts});
        const tmp = file + '.' + randomUUID() + '.tmp';
        try {
          mkdirSync(dirname(file), {recursive:true});
          if (version === null) writeFileSync(file, next, {flag:'wx', mode:0o600});
          else {
            requireValue(readFileSync(file, 'utf8') === version);
            if (version !== next) {
              writeFileSync(tmp, next, {flag:'wx', mode:0o600});
              renameSync(tmp, file);
            }
          }
          version = next;
        } catch {
          try { unlinkSync(tmp); } catch { /* No staging file */ }
          throw new PlanError('Cannot update the ChatGPT registration. Close any other Nexus servers and restart.');
        }
      }
      this.accounts = accounts;
    },
  };
}

function decode(part) {
  requireValue(/^[\w-]+$/.test(part));
  return JSON.parse(Buffer.from(part,'base64url').toString('utf8'));
}

async function identity(idToken, expected, request) {
  const parts = idToken.split('.');
  requireValue(parts.length === 3 && /^[\w-]+$/.test(parts[2]));
  const header = decode(parts[0]);
  requireValue(header.alg === 'RS256' && typeof header.kid === 'string' && !header.crit);
  const jwks = await request(issuer + '/.well-known/jwks.json');
  const key = jwks.keys.find(k => k.kid === header.kid && k.kty === 'RSA' &&
    (!k.use || k.use === 'sig') && (!k.alg || k.alg === 'RS256'));
  requireValue(key && verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]),
    createPublicKey({key, format:'jwk'}), Buffer.from(parts[2], 'base64url')));
  const claims = decode(parts[1]);
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  const now = Date.now()/1000;
  requireValue(claims.iss === issuer && claims.nonce === expected.nonce &&
    audience.includes(expected.client) && (audience.length === 1 && !claims.azp || claims.azp === expected.client) &&
    Number.isFinite(claims.exp) && claims.exp > now && Number.isFinite(claims.iat) && claims.iat <= now+90 &&
    (claims.nbf === undefined || Number.isFinite(claims.nbf) && claims.nbf <= now+90) &&
    typeof claims.sub === 'string' && claims.sub.length > 0);
  return digest(expected.client + '\n' + claims.sub);
}

function credentials(data, prior) {
  const scope = data.scope ?? prior?.scope;
  requireValue(typeof scope === 'string' && scope.split(/\s+/).includes(direct),
    'ChatGPT plan access wasn’t granted. Check the account and permission in ChatGPT.');
  requireValue(/^bearer$/i.test(data.token_type) && typeof data.access_token === 'string' &&
    /^[!-~]+$/.test(data.access_token) && Number.isFinite(data.expires_in) && data.expires_in > 0);
  const refresh = data.refresh_token ?? prior?.refresh;
  requireValue(!refresh || typeof refresh === 'string');
  return {access:data.access_token, refresh, scope, expires:Date.now()+data.expires_in*1000};
}

export function createPlan({file, fetchImpl = fetch, changed = () => {}} = {}) {
  const records = registry(file);
  const sessions = new Map();
  const present = s => sessions.get(s.index) === s;
  function drop(s) {
    sessions.delete(s.index);
    s.controller.abort();
    if (active === s) active = undefined;
  }
  let active, pending, timer, busy = false, closed = false;
  let message = records.error ? 'Cannot read the local ChatGPT registration. Sign-in is unavailable.' : '';
  function status() {
    return {
      accounts: records.accounts.map((_,i) => 'Account ' + (i+1)),
      sessions: [...sessions.values()].map(({index,model,models,paused})=>({index,model,models,paused:!!paused})),
      active: active?.index ?? null, pending: !!pending, busy, message,
      unavailable: !!records.error, models:active?.models || [], model:active?.model || '',
      connected: !!active, paused: !!active?.paused,
    };
  }
  async function request(url, {form, token, signal} = {}) {
    const timeout = AbortSignal.timeout(15_000);
    const response = await fetchImpl(url, {
      method: form ? 'POST' : 'GET', redirect:'error',
      headers: token ? {Authorization:'Bearer '+token} : {},
      body: form ? new URLSearchParams(form) : undefined,
      signal: signal ? AbortSignal.any([signal,timeout]) : timeout,
    });
    if (!response.ok) {
      await response.body?.cancel();
      const problem = new PlanError(response.status === 401 ? expired :
        response.status === 403 ? 'ChatGPT access was declined. Check plan and workspace permissions.' :
        'ChatGPT could not complete the request. Try again.');
      problem.status = response.status;
      throw problem;
    }
    if (url.endsWith('/revoke')) return;
    return response.json();
  }
  function clearAttempt() {
    clearTimeout(timer);
    pending = null;
  }
  function begin(base, index) {
    requireValue(!closed && !busy && !records.error && !sessions.has(index), 'This account is already connected or sign-in is unavailable.');
    const saved = index === null ? null : records.accounts[index];
    requireValue(index === null || Number.isSafeInteger(index) && saved);
    records.save(records.accounts);
    clearAttempt();
    const p = pending = {
      saved, state:random(), cookie:random(), nonce:random(), verifier:random(),
      redirect:base+'/auth/callback', deadline:Date.now()+300_000,
    };
    timer = setTimeout(() => {
      clearAttempt();
      message = 'Sign-in timed out. Start again when ready.';
      changed();
    },300_000);
    timer.unref();
    const query = new URLSearchParams({
      client_id:saved?.client || dynamic, ext_agent_host_id:records.host,
      response_type:'code', redirect_uri:p.redirect, resource,
      scope:'openid profile email offline_access resource.invoke '+direct,
      state:p.state, nonce:p.nonce, code_challenge_method:'S256', code_challenge:digest(p.verifier),
    });
    if (!saved) query.set('agent_name_hint','Nexus');
    message = '';
    changed();
    return {url: account+'authorize?'+query, cookie:p.cookie};
  }
  async function access(session) {
    requireValue(present(session) && !closed, expired);
    if (session.creds.expires > Date.now()+60_000) return session.creds.access;
    if (!session.creds.refresh) {
      drop(session); message=expired; changed();
      throw new PlanError(expired);
    }
    session.refreshing ??= (async () => {
      try {
        const data = await request(account+'oauth/token',{form:{
          grant_type:'refresh_token', client_id:session.client,
          refresh_token:session.creds.refresh, resource,
        }});
        session.creds = credentials(data,session.creds);
        requireValue(present(session) && !closed);
        return session.creds.access;
      } catch (error) {
        if (present(session) && (error.status === 400 || error.status === 401 || error.message === invalid)) {
          drop(session);
          message = expired;
          changed();
        }
        throw new PlanError(present(session) ? 'ChatGPT could not renew access. Try again or reconnect.' : expired);
      } finally { session.refreshing = null; }
    })();
    return session.refreshing;
  }

  async function catalog(session) {
    const listing = await request(resource+'/models', {
      token: await access(session), signal:session.controller.signal,
    });
    const models = listing.models.filter(m => m.visibility === 'list' && typeof m.slug === 'string' &&
      /^[\w.-]{1,120}$/.test(m.slug)).map(m => ({
        id:m.slug, label:typeof m.display_name === 'string' ? m.display_name.slice(0,100) : m.slug,
      }));
    requireValue(models.length, 'No models are available for this account. Check ChatGPT plan access.');
    requireValue(present(session) && !closed);
    session.models = models;
    if (!models.some(m => m.id === session.model)) session.model = models[0].id;
    session.paused = false;
  }

  async function callback(params, cookie) {
    const p = pending;
    if (!p || busy || p.cookie !== cookie || Date.now() > p.deadline ||
        params.get('state') !== p.state || ['state','code','client_id','iss','error'].some(k => params.getAll(k).length>1) ||
        (params.has('iss') && params.get('iss') !== issuer)) return false;
    clearAttempt();
    busy = true;
    changed();
    try {
      requireValue(!params.has('error'), 'ChatGPT sign-in was cancelled or declined.');
      const client = params.get('client_id') ?? p.saved?.client;
      const code = params.get('code');
      requireValue(code && validClient(client) && (!p.saved || client === p.saved.client));
      const data = await request(account+'oauth/token', {form:{
        grant_type:'authorization_code', code, client_id:client, code_verifier:p.verifier,
        redirect_uri:p.redirect, resource,
      }});
      const subject = await identity(data.id_token, {client,nonce:p.nonce}, request);
      const creds = credentials(data);
      let index = records.accounts.findIndex(a => a.client === client);
      requireValue(!closed && (index < 0 || records.accounts[index].identity === subject));
      if (index < 0) {
        index = records.accounts.length;
        records.save([...records.accounts,{client,identity:subject}]);
      }
      requireValue(!sessions.has(index), 'This ChatGPT registration is already connected.');
      const session = { index, client, creds, controller:new AbortController(), models:[], model:'' };
      sessions.set(index,session);
      active ??= session;
      message = '';
      await catalog(session);
    } catch (error) {
      message = error instanceof PlanError ? error.message : active
        ? 'Signed in. Refresh the model list to continue.' : 'ChatGPT sign-in failed. Check the connection and try again.';
    } finally {
      busy = false;
      if (!closed) changed();
    }
    return true;
  }

  async function command(action, index) {
    if (action === 'use') {
      requireValue(!closed && !busy && !pending && sessions.has(index),'Select a connected account.');
      active = sessions.get(index);
      message = active.paused ? 'Usage paused. Check Manage usage before refreshing models.' : '';
      changed();
      return;
    }
    requireValue(!closed && !busy, 'Wait for the current account operation.');
    if (action === 'cancel') {
      clearAttempt();
      message = '';
      changed();
      return;
    }
    const session = active;
    requireValue(session && ['reload','signout'].includes(action), expired);
    busy = true;
    message = '';
    changed();
    try {
      if (action === 'reload') {
        await catalog(session);
        return;
      }
      drop(session);
      changed();
      await session.refreshing?.catch(()=>{});
      let revoked = false;
      if (session.creds.refresh) {
        for (let i=0; i<2; i++) {
          try {
            await request(account+'oauth/revoke',{form:{
              token:session.creds.refresh, token_type_hint:'refresh_token', client_id:session.client,
            }, signal:AbortSignal.timeout(4500)});
            revoked = true;
            break;
          } catch (e) {
            if (e.status < 500) break;
            if (!i) await delay(400);
          }
        }
      }
      session.creds = {};
      message = revoked ? 'Signed out of Nexus.' :
        'Signed out locally. Remote revocation was not confirmed. Disconnect Nexus in ChatGPT settings.';
    } catch (error) {
      message = error instanceof PlanError ? error.message : 'Could not load models. Try again.';
    } finally {
      busy = false;
      if (!closed) changed();
    }
  }

  function select(model) {
    requireValue(active && active.models.some(m => m.id === model), 'Choose an available ChatGPT model.');
    active.model = model;
  }

  // A discussion holds a lease on a particular account. A subsequent login
  // must never run the follow-up round of an older session.
  function lease(index = active?.index) {
    const session = sessions.get(index);
    if (session?.paused) throw new PlanError('Usage limit reached. Check Manage usage for Account '+(index+1)+'.');
    requireValue(session?.model && !busy && !session.paused, message || 'Connect ChatGPT in Settings first.');
    return {
      index, models:session.models, model:session.model, signal:session.controller.signal,
      async token() {
        requireValue(!session.paused, message);
        return access(session);
      },
      pause(reason) {
        if (!present(session)) return;
        session.paused = true;
        message = reason;
        changed();
      },
    };
  }
  function close() {
    closed = true;
    clearAttempt();
    for (const session of sessions.values()) drop(session);
  }
  return {status, begin, callback, command, select, lease, close};
}
