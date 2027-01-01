import {createServer} from 'node:http';
import {Socket} from 'node:net';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {randomBytes,randomUUID,timingSafeEqual} from 'node:crypto';
import {parseArgs} from 'node:util';
import {createCore} from './core.mjs';
import {acquireInstance,publicAsset} from './storage/instance.mjs';
import {temporaryStore} from './storage/temporary.mjs';

const assets=new Map([
  ['/', ['index.html','text/html']],
  ['/app.js',['app.js','text/javascript']],
  ['/features.js',['features.js','text/javascript']],
  ['/styles.css',['styles.css','text/css']],
  ['/mark.svg',['mark.svg','image/svg+xml']],
]);
const mountedAssets=new Map(Array.from(assets.values(),asset=>['/life/'+asset[0],asset]));
const routes=new Map([
  ['/life/v1/status','GET'], ['/life/v1/pair','POST'],
  ['/life/v1/profile','POST'], ['/life/v1/memory','POST'], ['/life/v1/backup','POST'],
  ['/life/v1/review','POST'], ['/life/v1/dialogue','POST'], ['/life/v1/library','POST'], ['/life/v1/session','POST'], ['/life/v1/logout','POST'],
]);
const mountedRoutes=new Map([...routes,
  ['/life/v1/request-code','POST'], ['/life/v1/leave','POST'],
]);
const secret=()=>randomBytes(32).toString('hex');
const maxBytes=64*1024;
const policy="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";
const safeHeaders={
  'Cache-Control':'no-store',
  'Referrer-Policy':'no-referrer',
  'Content-Security-Policy':policy,
  'Cross-Origin-Resource-Policy':'same-origin',
  'Cross-Origin-Opener-Policy':'same-origin',
  'X-Content-Type-Options':'nosniff',
  'X-Frame-Options':'DENY',
};

export function denyOutbound() { throw Error('NETWORK_DISABLED'); }
function equal(a,b) {
  return typeof a==='string' && typeof b==='string' && Buffer.byteLength(a)===Buffer.byteLength(b) &&
    timingSafeEqual(Buffer.from(a),Buffer.from(b));
}
class Refusal extends Error {
  constructor(status,message) {super(message); this.status=status;}
}
function ensure(ok,status,reason) { if(!ok) throw new Refusal(status,reason); }
function send(res,status,data) {
  res.writeHead(status,{...safeHeaders,'Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify(data));
}
// JSON.parse validates the grammar first. Check member names separately because
// duplicate keys would silently replace earlier owner decisions.
function uniqueMembers(raw) {
  const stack=[];
  for (const token of raw.matchAll(/"(?:[^"\\]|\\.)*"|[{}\[\]]/g)) {
    const value=token[0];
    if (value==='{' || value==='[') {
      ensure(stack.length<16,400,'INVALID_JSON');
      stack.push(new Set());
    } else if (value==='}' || value===']') stack.pop();
    else {
      const decoded=JSON.parse(value);
      ensure(decoded.isWellFormed(),400,'INVALID_JSON');
      if (!/^\s*:/.test(raw.slice(token.index+value.length))) continue;
      const keys=stack.at(-1);
      ensure(!keys.has(decoded),400,'DUPLICATE_KEY');
      keys.add(decoded);
    }
  }
}
async function readBody(req) {
  ensure(/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type']||'') &&
    !req.headers['content-encoding'],415,'JSON_REQUIRED');
  ensure(!(Number(req.headers['content-length'])>maxBytes),413,'TOO_LARGE');
  const chunks=[];
  let bytes=0;
  for await (const chunk of req.iterator({destroyOnReturn:false})) {
    bytes+=chunk.length;
    ensure(bytes<=maxBytes,413,'TOO_LARGE');
    chunks.push(chunk);
  }
  try {
    const raw=new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks));
    const body=JSON.parse(raw);
    ensure(body && typeof body==='object' && !Array.isArray(body),400,'INVALID_JSON');
    uniqueMembers(raw);
    return body;
  } catch (e) {
    if (e instanceof Refusal) throw e;
    throw new Refusal(400,'INVALID_JSON');
  }
}
function exact(body,keys) {
  ensure(Object.keys(body).length===keys.length && keys.every(k=>Object.hasOwn(body,k)),400,'INVALID_FIELDS');
}

// The standalone console and the embedded page share the same pairing,
// authorization, body validation, fixed routes, and synchronous cancellation.
// Only the standalone service acquires its one writer at startup.
function lifeService({origin,standalone=false,dataset='demo',temporary=false,demoOnly=false,
  onCode,scratchId,now=()=>performance.now(),wallNow=Date.now,demoCode}) {
  const files=standalone?assets:mountedAssets;
  const endpoints=standalone?routes:mountedRoutes;
  const ephemeral=new Map();
  const requested=[];
  let active=null,pairing=null,auth=null,closing=false,issuing=false,expiry;
  let lockEpoch=0;
  function open(name) {
    let owner;
    if (temporary) {
      if (!ephemeral.has(name)) ephemeral.set(name,temporaryStore());
      owner=ephemeral.get(name);
    } else owner=acquireInstance({dataset:name,scratchId});
    const instance={owner,dataset:name,stopEpoch:0};
    try {
      instance.core=createCore({storage:owner,dataset:name,now,wallNow,
        authorized:()=>active===instance && !!auth && !closing && now()<auth.deadline});
      return instance;
    } catch (error) {
      owner.release();
      throw error;
    }
  }
  if (standalone) active=open(dataset);

  function stop(reason) {
    if (!active) return;
    active.stopEpoch++;
    active.core.stop(reason);
  }
  function revoke(reason) {
    clearTimeout(expiry);
    auth=null;
    stop(reason);
  }
  function release() {
    const previous=active;
    active=null;
    if (!previous) return;
    try { previous.core.close(); } finally { previous.owner.release(); }
  }
  function disconnect(reason) {
    try { revoke(reason); } finally { if (!standalone) release(); }
  }
  function challenge(dataset) {
    return {dataset,code:demoCode ?? randomBytes(16).toString('hex'),deadline:now()+120_000,attempts:0};
  }
  function issueCode() {
    if (closing) throw Error('CLOSED');
    pairing=challenge(dataset);
    return pairing.code;
  }
  async function requestCode(body,epoch) {
    exact(body,['dataset']);
    ensure(['demo','personal'].includes(body.dataset),400,'INVALID_FIELDS');
    ensure(!demoOnly || body.dataset==='demo',403,'DEMO_ONLY');
    ensure(typeof onCode==='function',503,'PAIR_UNAVAILABLE');
    ensure(epoch===lockEpoch,409,'PAIR_CANCELLED');
    const at=now();
    while (requested.length && at-requested[0]>=60_000) requested.shift();
    ensure(!issuing && requested.length<5,429,'PAIR_RATE_LIMIT');
    const next=challenge(body.dataset);
    issuing=true;
    try {
      if (await onCode({dataset:next.dataset,code:next.code})===false) throw Error();
    } catch {
      throw new Refusal(503,'PAIR_UNAVAILABLE');
    } finally { issuing=false; }
    ensure(!closing,503,'CLOSING');
    requested.push(at);
    ensure(epoch===lockEpoch,409,'PAIR_CANCELLED');
    pairing=next;
    return {ok:true};
  }
  function exchange(body) {
    const selected=!standalone && Object.hasOwn(body,'dataset');
    exact(body,selected?['code','dataset']:['code']);
    ensure(pairing && now()<pairing.deadline,401,'PAIR_EXPIRED');
    ensure(pairing.attempts<5,429,'PAIR_LOCKED');
    if (!equal(body.code,pairing.code)) {
      pairing.attempts++;
      ensure(pairing.attempts<5,429,'PAIR_LOCKED');
      throw new Refusal(401,'PAIR_INVALID');
    }
    const name=pairing.dataset;
    // A code requested in a different tab may belong to another data set.
    ensure(!selected || body.dataset===name,409,'DATASET_MISMATCH');
    pairing=null;
    const nextAuth={session:secret(),csrf:secret(),deadline:now()+1_800_000};
    // Acquire a different writer before revoking a current tab. A busy
    // standalone instance or damaged layout must not interrupt another dataset.
    if (active?.dataset!==name) {
      let next;
      try { next=open(name); }
      catch (error) {
        if (error?.message==='WRITER_BUSY') throw new Refusal(409,'WRITER_BUSY');
        throw new Refusal(503,'STORAGE_UNAVAILABLE');
      }
      try {
        disconnect('repaired');
      } catch {
        try { next.core.close(); } finally { next.owner.release(); }
        throw new Refusal(503,'STORAGE_UNAVAILABLE');
      }
      active=next;
    } else if (auth) revoke('repaired');
    auth=nextAuth;
    // A browser can vanish without pagehide. Release the mounted writer
    // at expiry even if only Chat and Workspace remain open.
    if (!standalone) {
      expiry=setTimeout(()=>{
        if (auth!==nextAuth) return;
        try { disconnect('expired'); }
        catch { console.error('Life could not release its instance. See the recovery guide.'); }
      },Math.max(0,nextAuth.deadline-now()));
      expiry.unref();
    }
    return {session:auth.session,csrf:auth.csrf};
  }
  function authenticate(req) {
    if (auth && now()>=auth.deadline) disconnect('expired');
    ensure(auth && equal(req.headers.authorization,'Bearer '+auth.session),401,'SESSION_EXPIRED');
    if (req.method==='POST') ensure(equal(req.headers['x-life-csrf'],auth.csrf),403,'CSRF');
  }
  function status(snapshot=active.core.status()) {
    return {dataset:active.dataset,temporary,provider:'offline',platform:'disabled',autonomy:'off',revision:0,
      stopEpoch:active.stopEpoch,pending:0,remaining:0,capabilities:['stop'],...snapshot};
  }
  async function route(req,res) {
    ensure(!closing,503,'CLOSING');
    const {url,method,headers,headersDistinct}=req;
    for (const name of ['host','origin','authorization','x-life-csrf','x-life-visible','content-type'])
      ensure(!(headersDistinct[name]?.length>1),400,'DUPLICATE_HEADER');
    const local=origin();
    ensure('http://'+headers.host===local && (!Object.hasOwn(headers,'origin') || headers.origin===local) &&
      !['cross-site','same-site'].includes(headers['sec-fetch-site']),403,'ORIGIN');
    if (method==='GET' && files.has(url)) {
      const [name,type]=files.get(url);
      const data=publicAsset(name);
      res.writeHead(200,{...safeHeaders,'Content-Type':type+'; charset=utf-8'});
      return res.end(data);
    }
    ensure(endpoints.has(url),404,'UNKNOWN_ROUTE');
    ensure(method===endpoints.get(url),405,'METHOD');
    if (method==='POST') ensure(headers.origin===local,403,'ORIGIN');
    if (url!=='/life/v1/pair' && url!=='/life/v1/request-code') authenticate(req);
    if (method==='GET') {
      if (headers['x-life-visible']==='1') active.core.heartbeat();
      return send(res,200,status());
    }
    const epoch=lockEpoch;
    const body=await readBody(req);
    ensure(!closing,503,'CLOSING');
    if (url==='/life/v1/request-code') return send(res,200,await requestCode(body,epoch));
    if (url==='/life/v1/pair') return send(res,200,exchange(body));
    authenticate(req); // A session can expire or change while receiving the body.
    if (url==='/life/v1/logout' || url==='/life/v1/leave') {
      exact(body,[]);
      if (url==='/life/v1/logout') {
        // Locking the view also cancels a code being printed by the host.
        lockEpoch++;
        pairing=null;
        disconnect('logout');
      } else stop('left-page');
      return send(res,200,{ok:true});
    }
    if (url==='/life/v1/session') {
      if (body.action==='stop') {
        const keys=Object.hasOwn(body,'revision') ? ['action','revision'] : ['action'];
        exact(body,keys);
        ensure(keys.length===1 || Number.isSafeInteger(body.revision),400,'INVALID_FIELDS');
        stop('owner'); // Do not require a fresh revision for emergency shutdown.
        return send(res,200,status());
      }
      ensure(['step','start','pause','resume'].includes(body.action),400,'UNKNOWN_ACTION');
      exact(body,['action','revision']);
      ensure(Number.isSafeInteger(body.revision) && body.revision>=0,400,'INVALID_FIELDS');
    }
    return send(res,200,status(active.core.command(url.slice('/life/v1/'.length),body)));
  }
  async function handle(req,res) {
    try { await route(req,res); }
    catch (error) {
      req.resume();
      if (res.headersSent || res.destroyed) return;
      const known=error instanceof Refusal || ([400,403,404,409,422,503].includes(error?.status) &&
        typeof error?.message==='string' && /^[A-Z][A-Z_0-9]{1,60}$/.test(error.message));
      send(res,known?error.status:500,{error:known?error.message:'UNAVAILABLE',requestId:randomUUID()});
    }
  }
  function close() {
    if (closing) return;
    closing=true;
    clearTimeout(expiry);
    pairing=auth=null;
    try { release(); } finally { ephemeral.clear(); }
  }
  return {handle,issueCode,close};
}

// No listener, process hooks or global network changes in the shared host.
// The host calls close() directly on shutdown, including process exit.
export function createLifeMount({origin,temporary=false,demoOnly=false,onCode,scratchId,now,wallNow}={}) {
  const {handle,close}=lifeService({origin,temporary,demoOnly,onCode,scratchId,now,wallNow});
  return {handle,close};
}

export async function startLife({dataset='demo',port=0,scratchId,now,wallNow,demoCode}={}) {
  if (port!==0) throw Error('USE_PORT_ZERO');
  if (demoCode!==undefined && !(scratchId && dataset==='demo' && typeof demoCode==='string' && /^[a-f0-9]{32}$/.test(demoCode)))
    throw Error('INVALID_FIXTURE');
  let origin;
  const service=lifeService({origin:()=>origin,standalone:true,dataset,scratchId,now,wallNow,demoCode});
  const server=createServer({maxHeaderSize:8192,requestTimeout:10_000,headersTimeout:8000},service.handle);
  server.setTimeout(12_000,socket=>socket.destroy());
  server.keepAliveTimeout=2000;
  server.maxConnections=32;
  let closed;
  function close() {
    if (closed) return closed;
    closed=(async()=>{
      try {
        service.close();
      } finally {
        if (server.listening) {
          await new Promise(resolve=>{
            server.close(resolve);
            server.closeAllConnections();
          });
        }
      }
    })();
    return closed;
  }
  try {
    server.listen({host:'127.0.0.1',port:0,exclusive:true});
    await once(server,'listening');
    const address=server.address();
    if (address.port===4317) throw Error('PROTECTED_PORT');
    origin='http://127.0.0.1:'+address.port;
    return {origin,issueCode:service.issueCode,close};
  } catch (e) { await close(); throw e; }
}

async function main() {
  const {values}=parseArgs({options:{demo:{type:'boolean'},personal:{type:'boolean'},port:{type:'string',default:'0'}}});
  if ((values.demo && values.personal) || values.port!=='0') throw Error('FLAGS');
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw Error('CONSOLE');
  // Dedicated CLI process only. No outbound transport is installed. Block
  // accidental fetch and TCP client use as defense in depth, not an OS sandbox.
  globalThis.fetch=denyOutbound;
  Socket.prototype.connect=denyOutbound;
  const service=await startLife({dataset:values.personal?'personal':'demo'});
  const input=createInterface({input:process.stdin,output:process.stdout,terminal:true});
  const show=()=>console.log('Life pairing code (2 min)  '+service.issueCode());
  let stopping=false;
  function quit() {
    if (stopping) return;
    stopping=true;
    input.close();
    service.close().catch(()=>{process.exitCode=1;console.error('Life could not safely release its lock. Check the recovery guide.');});
  }
  input.on('line',line=>{if (!line.trim() && !stopping) show();});
  input.once('close',quit);
  input.once('SIGINT',quit);
  process.once('SIGINT',quit);
  process.once('SIGTERM',quit);
  console.log('Nexus Life | OFFLINE | Autonomy OFF');
  console.log('Open  '+service.origin);
  show();
  console.log('Press Enter for a new pairing code. Ctrl+C to stop.');
}
if (import.meta.main) main().catch(e=>{
  const messages={
    FLAGS:'Use --demo or --personal with --port 0.',
    CONSOLE:'Start from an interactive terminal. Pairing codes must stay local.',
    WRITER_BUSY:'This data set has a writer lock. Close its existing Life console first.',
    UNSAFE_INSTANCE:'Life refused an unsafe storage layout. See the recovery guide.',
  };
  console.error('Life did not start. '+(Object.hasOwn(messages,e.message)?messages[e.message]:'Check launch options, storage and loopback availability.'));
  process.exitCode=1;
});
