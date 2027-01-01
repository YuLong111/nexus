import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createServer} from 'node:http';
import {join} from 'node:path';
import {mkdirSync,linkSync,unlinkSync,writeFileSync,readFileSync,symlinkSync} from 'node:fs';
import {fixture,call,pair,send} from './harness.mjs';
import {denyOutbound} from '../src/server.mjs';
import {acquireInstance} from '../src/storage/instance.mjs';

const stop={action:'stop'};
async function assertDenied(app,path,opts) {
  const r=await send(app,path,opts);
  assert.ok(r.status>=400 && r.status<500);
  assert.doesNotMatch(r.text,/stopEpoch|capabilities|session"|stack|<\/script>|ReferenceError/i);
}
function unsupportedLink(error) {
  if (!['EPERM','EACCES','ENOSYS','ENOTSUP'].includes(error.code)) throw error;
  throw Object.assign(new Error('Unsupported fixture'),{code:'FIXTURE_UNAVAILABLE'});
}

export async function run(test) {
  await test('ISO-02 · Three isolated starts, listener cleanup and protected neighbor sentinels',()=>fixture(async f=>{
    for(let i=0;i<3;i++){
      const app=await f.start();
      const auth=await pair(app);
      const status=await call(app,'status',auth);
      assert.equal(status.dataset,'demo');
      assert.equal(status.provider,'offline');
      assert.equal(status.platform,'disabled');
      assert.equal(status.autonomy,'off');
      assert.ok(status.capabilities.includes('stop'));
      assert.ok(!JSON.stringify(status).includes(f.sentinel));
      await f.close(app);
      await assert.rejects(send(app,'/'),e=>e.code==='ECONNREFUSED');
      f.verify();
    }
  }));
  await test('ISO-03 · Occupied port survives, port 4317 refused, no contact with dummy listener',()=>fixture(async f=>{
    let contacts=0;
    const dummy=createServer((req,res)=>{contacts++;res.end('dummy');});
    dummy.listen(0,'127.0.0.1');
    await once(dummy,'listening');
    try {
      const port=dummy.address().port;
      await assert.rejects(f.start({port}));
      await assert.rejects(f.start({port:4317}));
      const app=await f.start();
      assert.notEqual(Number(new URL(app.origin).port),port);
      assert.equal(dummy.listening,true);
      assert.equal(contacts,0);
    } finally {
      await new Promise(resolve=>dummy.close(resolve));
    }
  }));
  await test('ISO-03 · No writer takeover and independent dataset ownership',()=>fixture(async f=>{
    const demo=await f.start();
    const personal=await f.start({dataset:'personal'});
    const demoAuth=await pair(demo),personalAuth=await pair(personal);
    await assert.rejects(f.start(),/WRITER_BUSY/);
    assert.equal((await call(demo,'status',demoAuth)).dataset,'demo');
    assert.equal((await call(personal,'status',personalAuth)).dataset,'personal');
    await call(personal,'status',demoAuth,undefined,401);
    await f.close(demo);
    await assert.rejects(f.start({dataset:'personal'}),/WRITER_BUSY/);
    await f.start();
  }));
  await test('ISO-04 · Reject all external, relative, device, encoded, unowned and ambiguous paths',()=>fixture(async f=>{
    const bad=['','../','..\\','demo/../personal','demo.','demo ','demo:alt','NUL','CON.txt','a:relative','C:\\Windows',
      '\\\\server\\share','..%2f','%252e%252e','demo-bad',f.dir+'side',null,4,{},['demo']];
    for(const path of bad) {
      assert.throws(()=>acquireInstance({scratchId:f.scratchId,dataset:path}));
      assert.throws(()=>acquireInstance({scratchId:path,dataset:'demo'}));
    }
    const dir=join(f.dir,'var','demo');
    mkdirSync(dir,{recursive:true});
    writeFileSync(join(dir,'unowned'),'owner file',{flag:'wx'});
    await assert.rejects(f.start());
    assert.equal(readFileSync(join(dir,'unowned'),'utf8'),'owner file');
  }));
  await test('ISO-04 · Linked ancestor refused before writing to a neighboring directory',()=>fixture(async f=>{
    const link=join(f.dir,'var');
    try {symlinkSync(f.neighbor,link,'junction');}catch(e){unsupportedLink(e);}
    try {
      await assert.rejects(f.start());
      assert.throws(()=>readFileSync(join(f.neighbor,'demo','writer.lock')),e=>e.code==='ENOENT');
    } finally {unlinkSync(link);}
  }));
  await test('ISO-04 · Multiply linked lock never truncated or taken over',()=>fixture(async f=>{
    const target=join(f.dir,'var','demo','writer.lock');
    mkdirSync(join(f.dir,'var','demo'),{recursive:true});
    try {linkSync(f.files[2],target);} catch(e){unsupportedLink(e);}
    try {
      await assert.rejects(f.start());
      assert.ok(readFileSync(target,'utf8')===f.sentinel);
    } finally {unlinkSync(target);}
  }));
  await test('ISO-04 · A changed lock remains untouched on release',()=>fixture(async f=>{
    const writer=acquireInstance({scratchId:f.scratchId});
    const lock=join(f.dir,'var','demo','writer.lock');
    writeFileSync(lock,'replacement owned by someone else');
    assert.throws(()=>writer.release());
    assert.equal(readFileSync(lock,'utf8'),'replacement owned by someone else');
  }));
  await test('UI-01 · Static allowlist, local-only assets and protective browser headers',()=>fixture(async f=>{
    const app=await f.start();
    for (const path of ['/','/app.js','/features.js','/styles.css','/mark.svg']) {
      const r=await send(app,path,{origin:false});
      assert.equal(r.status,200);
      assert.equal(r.headers['x-content-type-options'],'nosniff');
      assert.equal(r.headers['referrer-policy'],'no-referrer');
      assert.equal(r.headers['access-control-allow-origin'],undefined);
      if (path==='/') {
        const csp=r.headers['content-security-policy'];
        for(const directive of ["connect-src 'self'","object-src 'none'","base-uri 'none'","frame-ancestors 'none'"])
          assert.ok(csp.includes(directive));
        assert.doesNotMatch(csp,/unsafe-inline|unsafe-eval/);
      }
      if(path!=='/mark.svg') assert.doesNotMatch(r.text,/\b(?:https?|wss?):\/\/|localStorage|sessionStorage|document\.cookie|\.(?:innerHTML|outerHTML|insertAdjacentHTML)|document\.write|navigator\.serviceWorker/);
    }
    for (const path of ['/app.js.map','/app.js?debug=1','/api/state','/src/server.mjs','/var/demo/writer.lock','/test/run.mjs',
      '/%2e%2e/','/..%5Cvar','//anything','/README.md','/life/v1/events'])
      await assertDenied(app,path);
  }));
  await test('SEC-01 · Host, Origin, authentication, media type, size and UTF-8 checks',()=>fixture(async f=>{
    const app=await f.start();
    const auth=await pair(app);
    await call(app,'status',null,undefined,401);
    await call(app,'status',auth,undefined,403,{headers:{host:'localhost'}});
    const status=await call(app,'status',auth,undefined,200,{origin:false});
    for (const origin of [false,'null','https://example.invalid',app.origin+'/','http://localhost:4317'])
      await call(app,'session',auth,stop,403,{origin});
    await call(app,'session',auth,stop,403,{headers:{'x-life-csrf':'stale'}});
    await call(app,'session',auth,stop,415,{headers:{'content-type':'text/plain'}});
    await call(app,'session',auth,{...stop,unexpected:true},400);
    for (const raw of ['{"action":"start","action":"stop"}','{"action":"start","\\u0061ction":"stop"}',
      '{"action":"\\ud800"}','{"action":"stop","x":{"id":1,"id":2}}','[]','null','['.repeat(30)+']'.repeat(30)]) {
      await call(app,'session',auth,stop,400,{raw});
    }
    await call(app,'session',auth,{action:'x'.repeat(65536)},413);
    await call(app,'session',auth,stop,400,{raw:Buffer.from([0xc3,0x28])});
    await assertDenied(app,'/life/v1/session',{method:'DELETE',auth});
    const before=await call(app,'status',auth);
    assert.equal(before.stopEpoch,status.stopEpoch);
    const after=await call(app,'session',auth,stop);
    assert.ok(after.stopEpoch>before.stopEpoch);
    assert.equal(after.autonomy,'off');
  }));
  await test('SEC-01 · One-time pairing, throttling, expiry, re-pairing, stale tab and logout',()=>fixture(async f=>{
    const app=await f.start();
    const expired=app.issueCode();
    f.advance(121_000);
    await call(app,'pair',null,{code:expired},401);
    const code=app.issueCode();
    const bad=code.replace(/^./,c=>c==='0'?'1':'0');
    for (let i=0;i<5;i++) await call(app,'pair',null,{code:bad},i===4?429:401);
    await call(app,'pair',null,{code},429);
    const fresh=app.issueCode();
    const attempt=()=>send(app,'/life/v1/pair',{method:'POST',body:{code:fresh}});
    const results=await Promise.all([attempt(),attempt()]);
    assert.equal(results.filter(r=>r.status===200).length,1);
    const previous=results.find(r=>r.status===200).json;
    const auth=await pair(app);
    await call(app,'status',previous,undefined,401);
    await call(app,'session',auth,stop,403,{headers:{'x-life-csrf':previous.csrf}});
    f.advance(31*60_000);
    await call(app,'status',auth,undefined,401);
    const last=await pair(app);
    await call(app,'logout',last,{});
    await call(app,'status',last,undefined,401);
  }));
  await test('SEC-03 · Private status and pairing secrets absent from public errors',()=>fixture(async f=>{
    const app=await f.start(),auth=await pair(app);
    const markers=[f.sentinel,auth.session,auth.csrf];
    const containsMarker=text=>markers.some(m=>text.includes(m));
    assert.ok(containsMarker('positive '+f.sentinel));
    const status=await send(app,'/life/v1/status',{auth});
    assert.match(status.headers['cache-control'],/no-store/);
    const invalid=await send(app,'/life/v1/session',{method:'POST',auth,body:{action:f.sentinel}});
    assert.ok(invalid.status>=400 && invalid.status<500);
    assert.ok(!containsMarker(status.text+invalid.text+JSON.stringify(invalid.headers)));
    assert.equal(status.headers['set-cookie'],undefined);
  }));
  await test('Offline outbound capability always denied without issuing a request',async()=>{
    for(const destination of ['https://example.invalid','http://127.0.0.1:4317','file:///test',null])
      assert.throws(()=>denyOutbound(destination),/NETWORK_DISABLED/);
  });
}
