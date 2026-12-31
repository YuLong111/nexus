// Loopback only. Use a throwaway signing key and an injected OpenAI transport.
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempDisposableSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as wait } from 'node:timers/promises';
import { startServer } from '../server.mjs';

const auth = 'https://auth.openai.com';
const resource = 'https://api.openai.com/v1';
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const privateMarker = 'plan_canary';
const firstClient = 'oaiapp_example';
function clean(text) {
  assert.ok(!text.includes(privateMarker) && !text.includes('p.jones@') && !text.includes('eyJ'),
    'Private test data exposed in local state');
}

export async function verifyPlan(pass) {
  const { publicKey, privateKey } = generateKeyPairSync('rsa',{modulusLength:2048});
  const temp = mkdtempDisposableSync(join(tmpdir(),'nexus-plan-'));
  const stateFile = join(temp.path,'state.json');
  let client=firstClient;
  const sent=[];
  let pending, issue = '', behavior = '', server, unauthorized = false;
  let exchanges = 0, calls = 0, revokes = 0, refreshes = 0;
  const token = (type,suffix = '') => privateMarker+type+suffix;
  const metadata = () => readFileSync(join(temp.path,'plan-registration.json'),'utf8');
  const storage = () => readFileSync(stateFile,'utf8');
  let activeToken;
  async function mock(url, {body,headers,redirect,signal}) {
    assert.equal(redirect,'error');
    if (url === auth+'/.well-known/jwks.json') {
      return Response.json({keys:[{...publicKey.export({format:'jwk'}),kid:'example',use:'sig'}]});
    }
    if (url === auth+'/api/accounts/oauth/revoke') {
      assert.equal(body.get('client_id'), client);
      assert.ok(body.get('token').startsWith(token('refresh')));
      revokes++;
      return new Response(null,{status:200});
    }
    if (url === auth+'/api/accounts/oauth/token') {
      assert.equal(body.get('resource'),resource);
      assert.equal(body.get('client_id'),client);
      if (body.get('grant_type') === 'refresh_token') {
        refreshes++;
        assert.equal(body.get('refresh_token'),token('refresh'));
        await wait(50);
        activeToken = token('renewed');
        return Response.json({token_type:'Bearer',access_token:activeToken,refresh_token:token('refresh2'),expires_in:3600});
      }
      assert.equal(body.get('grant_type'),'authorization_code');
      assert.equal(body.get('code'),token('code'));
      assert.equal(body.get('redirect_uri'),server.url+'/auth/callback');
      assert.equal(createHash('sha256').update(body.get('code_verifier')).digest('base64url'),pending.get('code_challenge'));
      exchanges++;
      const now = Math.floor(Date.now()/1000);
      const claims = {iss:auth,aud:client,iat:now,exp:now+3600,sub:token('subject',client),email:'p.jones@example.invalid',nonce:pending.get('nonce')};
      if (issue === 'expired') claims.exp = now-1;
      if (issue === 'identity') claims.sub = 'different';
      if (issue === 'nonce') claims.nonce = 'stale';
      if (issue === 'aud') claims.aud = 'other';
      const data = encode({kid:'example',alg:'RS256'}) + '.' + encode(claims);
      const signature = sign('RSA-SHA256',Buffer.from(data+(issue==='signature'?'bad':'')),privateKey);
      activeToken = token('initial',client);
      return Response.json({
        token_type:'Bearer',id_token:data+'.'+signature.toString('base64url'),
        access_token:activeToken,refresh_token:token('refresh'),expires_in:issue==='short'?50:3600,
        scope:issue==='identityOnly'?'openid profile':'openid profile resource.invoke chatgpt.tokens.use.direct',
      });
    }
    if (behavior === 'multi' && url===resource+'/responses') sent.push(headers.Authorization);
    else if (headers.Authorization !== 'Bearer '+activeToken) unauthorized = true;
    if (url === resource+'/models') return Response.json({models:[
      {slug:'hidden',visibility:'hide'},
      {slug:'model-a',display_name:'A',visibility:'list'},
      {slug:'model-b',display_name:'B',visibility:'list'},
    ]});
    if (url !== resource+'/responses') {
      unauthorized = true;
      throw Error('Unexpected provider destination');
    }
    calls++;
    const request = JSON.parse(body);
    assert.equal(request.stream,true);
    assert.equal(request.store,false);
    assert.equal(request.model, 'model-b');
    assert.ok(!request.tools && request.input[0].role === 'user');
    clean(body);
    if (behavior === 'hold') await wait(12000,null,{signal});
    const events = [
      {type:'response.output_text.delta',delta:'Plan response'},
      behavior === 'limit' ? {type:'response.failed',response:{error:{
        code:'subscription_sharing_usage_limit_exceeded',message:token('error')}}} : {type:'response.completed'},
    ];
    return new Response(events.map(e=>'data: '+JSON.stringify(e)+'\n\n').join(''));
  }
  const start = () => startServer({stateFile, env:{OPENAI_API_KEY:token('api')},fetchImpl:mock});
  async function api(action, data, status=200) {
    const response = await fetch(server.url+'/api/'+action,{
      method:data?'POST':'GET',headers:{origin:server.url,'content-type':'application/json'},
      body:JSON.stringify(data),signal:AbortSignal.timeout(7000),
    });
    const raw = await response.text();
    clean(raw);
    assert.equal(response.status,status,action);
    return JSON.parse(raw);
  }
  const state = () => api('state');
  async function begin(index=null) {
    const response = await fetch(server.url+'/api/signin',{
      method:'POST',headers:{origin:server.url,'content-type':'application/json'},
      body:JSON.stringify({action:'start',account:index}),
    });
    assert.equal(response.status,200);
    const url = new URL((await response.json()).url);
    assert.equal(url.origin+url.pathname,auth+'/api/accounts/authorize');
    pending = url.searchParams;
    assert.equal(pending.get('client_id'),index===null?'dynamic_agent_client':client);
    assert.equal(pending.get('agent_name_hint'),index===null?'Nexus':null);
    assert.equal(pending.get('code_challenge_method'),'S256');
    assert.ok(pending.get('scope').split(' ').includes('chatgpt.tokens.use.direct'));
    const cookie = response.headers.get('set-cookie');
    assert.match(cookie,/HttpOnly; SameSite=Lax/);
    return cookie.split(';')[0];
  }
  async function callback(cookie, extras={}, status=303) {
    const params = new URLSearchParams({
      code:token('code'),state:pending.get('state'),...(pending.get('agent_name_hint')?{client_id:client}:{}),...extras,
    });
    const res = await fetch(server.url+'/auth/callback?'+params,{
      headers:{cookie,origin:auth},redirect:'manual',
    });
    assert.equal(res.status,status);
    if (status===303) assert.equal(res.headers.get('location'),'/auth/done');
    clean(await res.text());
  }
  async function completed(id) {
    for (let i=0; i<150; i++) {
      const chat = (await state()).chats.find(c=>c.id===id);
      if (['Completed','Failed','Cancelled'].includes(chat.status)) return chat;
      await wait(20);
    }
    throw Error('Missing terminal group result');
  }
  try {
    server = await start();
    const before = await state();
    assert.equal(before.providers.gpt.configured,false);
    assert.equal(before.providers.gemini.source,'simulated');
    const {id} = await api('chat',{space:'chat'});
    const send = (connectionId,status=200,mode='parallel') =>
      api('discuss',{id,connectionId,mode,text:'A harmless question'},status);
    await send(before.connectionId,409);
    await api('signin',{action:'start',account:null,redirect:'other'},400);
    await api('settings',{gptSource:'simulated'},409);
    const first = await begin();
    const host = pending.get('ext_agent_host_id');
    await callback(first,{state:'invalid'},400);
    await callback('wrong',{},400);
    await callback(first,{error:'access_denied'});
    await callback(first,{},400);
    const cancelled = await begin();
    await api('signin',{action:'cancel'});
    await callback(cancelled,{},400);
    assert.equal(exchanges,0);
    pass('Browser-bound single-use return, state, consent refusal, cancellation and no implicit API fallback');
    for (issue of ['signature','expired','nonce','aud','identityOnly']) {
      await callback(await begin());
      assert.equal((await state()).plan.connected,false);
    }
    assert.equal(exchanges,5);
    pass('Reject invalid signatures, expiry, nonce, audience and identity-only grants');
    issue = 'short';
    const valid = await begin();
    await callback(valid);
    await callback(valid,{},400);
    const accepted = await state();
    assert.ok(accepted.plan.connected && accepted.providers.gpt.configured);
    assert.equal(refreshes,1);
    assert.deepEqual(accepted.plan.models.map(m=>m.id),['model-a','model-b']);
    await api('settings',{planModel:'hidden'},409);
    await api('settings',{planModel:'model-b'});
    await send(accepted.connectionId,409);
    await send((await state()).connectionId);
    const both = await completed(id);
    assert.equal(both.status,'Completed');
    assert.deepEqual(both.replies.map(r=>r.source),['plan','simulated']);
    assert.equal(both.replies[0].text,'Plan response');
    assert.match(both.replies[1].text,/Simulated/);
    assert.equal(calls,1);
    assert.equal(unauthorized,false);
    clean(storage());
    clean(metadata());
    pass('Verified OAuth grant, PKCE exchange, refresh, model filtering and one plan call alongside simulated Gemini');
    behavior = 'limit';
    await send((await state()).connectionId,200,'gpt');
    const failed = await completed(id);
    assert.equal(failed.status,'Failed');
    assert.match(failed.error,/Manage usage/);
    await send((await state()).connectionId,409,'gpt');
    assert.equal(calls,2);
    await api('signin',{action:'reload'});
    behavior = 'hold';
    await send((await state()).connectionId,200,'gpt');
    await api('signin',{action:'signout'});
    assert.equal((await completed(id)).status,'Failed');
    assert.equal(revokes,1);
    assert.equal((await state()).providers.gpt.configured,false);
    assert.equal(unauthorized,false);
    pass('Terminal plan limits, no paid retries, sign-out revocation and in-flight cancellation');
    await server.close();
    server = await start();
    assert.equal((await state()).chats[0].history[0].replies[1].source,'simulated');
    assert.equal((await state()).plan.connected,false);
    const mismatch = await begin(0);
    assert.equal(pending.get('ext_agent_host_id'),host);
    await callback(mismatch,{client_id:'wrong_registration'});
    assert.equal((await state()).plan.connected,false);
    issue = 'identity';
    await callback(await begin(0));
    assert.equal((await state()).plan.connected,false);
    issue = '';
    await callback(await begin(0));
    assert.equal((await state()).plan.connected,true);
    assert.equal((await state()).plan.accounts.length,1);
    clean(storage());
    clean(metadata());
    pass('Stable registration, account binding, fresh login after restart and preserved reply attribution');
    client='oaiapp_second';
    behavior='multi';
    await callback(await begin());
    const multi=await state();
    assert.equal(multi.plan.sessions.length,2);
    assert.equal(multi.plan.active,0);
    await api('signin',{action:'use',account:2},409);
    await api('signin',{action:'use',account:1});
    await api('studio',{op:'save',kind:'agents',item:{...multi.studio.agents[0],account:0,model:'model-b'}});
    await api('studio',{op:'save',kind:'agents',item:{name:'Second',handle:'second',provider:'gpt',account:1,model:'model-b'}});
    const second=(await state()).studio.agents.at(-1);
    await api('room',{id,room:{members:['gpt',second.id]}});
    await send((await state()).connectionId);
    const combined=await completed(id);
    assert.deepEqual(combined.replies.map(r=>r.account),[0,1]);
    assert.deepEqual(sent,['Bearer '+token('initial',firstClient),'Bearer '+token('initial',client)]);
    await api('signin',{action:'signout'});
    assert.equal((await state()).plan.active,null);
    await send((await state()).connectionId,409);
    assert.equal(sent.length,2);
    await send((await state()).connectionId,200,'gpt');
    assert.equal((await completed(id)).status,'Completed');
    assert.equal(sent.at(-1),'Bearer '+token('initial',firstClient));
    clean(metadata());clean(storage());
    pass('Two connected registrations, explicit routing per agent, atomic missing-account rejection and no silent account switch');
  } finally {
    await server?.close();
    temp.remove();
  }
}
