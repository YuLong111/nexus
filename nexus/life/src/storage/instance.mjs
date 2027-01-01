// All storage paths are derived from a fixed project anchor, never a request.
import { randomUUID, createHash } from 'node:crypto';
import { closeSync, fstatSync, fsyncSync, renameSync, lstatSync, mkdirSync, openSync, readFileSync,
  readdirSync, realpathSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, parse, sep } from 'node:path';

const root = dirname(dirname(import.meta.dirname));
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
function requireSafe(ok) {
  if (!ok) throw Error('UNSAFE_INSTANCE');
}
function inspect(path) {
  return lstatSync(path, { bigint:true, throwIfNoEntry:false });
}
function directory(path, create=false) {
  if (!inspect(path) && create) mkdirSync(path,{mode:0o700});
  const stats=inspect(path);
  requireSafe(stats?.isDirectory() && !stats.isSymbolicLink() && realpathSync.native(path)===path);
  return stats;
}
function ancestors(path) {
  const base=parse(path).root;
  requireSafe(!base.startsWith('\\\\'));
  let part=base;
  for (const name of path.slice(base.length).split(sep)) {
    requireSafe(name && !/[.: ]$/.test(name) && !name.includes(':'));
    part=join(part,name);
    directory(part);
  }
}
function verifyFile(path) {
  const file=inspect(path);
  requireSafe(file?.isFile() && !file.isSymbolicLink() && file.nlink===1n && realpathSync.native(path)===path);
  return file;
}
function sameFile(a,b) { return a.dev===b.dev && a.ino===b.ino; }

export function publicAsset(name) {
  requireSafe(['index.html','app.js','features.js','styles.css','mark.svg'].includes(name));
  const folder=join(root,'public');
  ancestors(folder);
  const file=join(folder,name);
  verifyFile(file);
  return readFileSync(file);
}

export function acquireInstance({dataset='demo',scratchId,beforeReplace}={}) {
  requireSafe(beforeReplace===undefined || (scratchId!==undefined && typeof beforeReplace==='function'));
  requireSafe(['demo','personal'].includes(dataset));
  requireSafe(scratchId===undefined || (typeof scratchId==='string' && scratchId.length===36 && uuid.test(scratchId)));
  ancestors(root);
  let dir=root;
  const segments=scratchId===undefined ? [] : ['scratch',scratchId];
  for (const part of [...segments,'var',dataset]) {
    dir=join(dir,part);
    directory(dir,true);
  }
  const identity=directory(dir);
  const lock=join(dir,'writer.lock');
  function verifyDirectory() {
    ancestors(dir);
    requireSafe(sameFile(identity,directory(dir)));
  }
  const slots=['instance.id','state.json','backup.json','forgotten.json'];
  const initial=readdirSync(dir);
  if (initial.includes('writer.lock')) {
    verifyFile(lock);
    throw Error('WRITER_BUSY');
  }
  for (const name of initial) {
    requireSafe(slots.includes(name));
    verifyFile(join(dir,name));
  }
  if (initial.length) requireSafe(initial.includes('instance.id'));
  verifyDirectory();
  let fd;
  try { fd=openSync(lock,'wx',0o600); }
  catch(e) { if (e.code==='EEXIST') throw Error('WRITER_BUSY'); throw e; }
  const ownership=fstatSync(fd,{bigint:true});
  const marker='life-writer-v1 '+randomUUID();
  try {
    requireSafe(sameFile(ownership,verifyFile(lock)));
    writeFileSync(fd,marker);
  } finally { closeSync(fd); }
  let released=false;
  function check() {
    requireSafe(!released);
    verifyDirectory();
    requireSafe(sameFile(ownership,verifyFile(lock)) && readFileSync(lock,'utf8')===marker);
  }
  function release() {
    if (released) return;
    check();
    unlinkSync(lock);
    released=true;
  }
  // Each envelope belongs to this installation, data set and named slot. The
  // digest catches damage, not an attacker with the same OS privileges.
  const manifest=join(dir,'instance.id');
  let identityText;
  const versions=new Map();
  function hash(bytes) { return createHash('sha256').update(bytes).digest('hex'); }
  function valid(ok) { if (!ok) throw Error('DAMAGED_STORE'); }
  function unchanged(ok) { if (!ok) throw Error('EXTERNAL_CHANGE'); }
  function encode(slot,content) {
    const record={format:'life-snapshot-1',instance:identityText,slot,content};
    return JSON.stringify({...record,checksum:hash(JSON.stringify(record))});
  }
  function exclusive(path,body) {
    check();
    const out=openSync(path,'wx',0o600);
    try {
      const id=fstatSync(out,{bigint:true});
      requireSafe(sameFile(id,verifyFile(path)));
      writeFileSync(out,body,'utf8');
      fsyncSync(out);
      return id;
    } finally {closeSync(out);}
  }
  try {
    check();
    if (initial.length===0) {
      identityText='life-1 '+dataset+' '+randomUUID();
      exclusive(join(dir,'state.json'),encode('state.json',null));
      exclusive(join(dir,'forgotten.json'),encode('forgotten.json',[]));
      exclusive(manifest,identityText);
    } else {
      requireSafe(verifyFile(manifest).size<100n);
      identityText=readFileSync(manifest,'utf8');
      const prefix='life-1 '+dataset+' ';
      requireSafe(identityText.startsWith(prefix) && uuid.test(identityText.slice(prefix.length)));
    }
  } catch(e) {release();throw e;}
  function verifyOwner() {
    check();
    unchanged(verifyFile(manifest).size<100n && readFileSync(manifest,'utf8')===identityText);
  }
  function read(slot) {
    verifyOwner();
    const path=join(dir,slot);
    if (!inspect(path)) {
      valid(slot==='backup.json');
      unchanged(!versions.has(slot) || versions.get(slot)===null);
      versions.set(slot,null);
      return null;
    }
    const stat=verifyFile(path);
    valid(stat.size<=64n*1024n*1024n);
    const bytes=readFileSync(path);
    const version=hash(bytes);
    const previous=versions.get(slot);
    unchanged(!versions.has(slot) || (previous && previous.hash===version && sameFile(previous.stat,stat)));
    let object;
    try {object=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}
    catch {throw Error('DAMAGED_STORE');}
    valid(object && Object.hasOwn(object,'content') && encode(slot,object.content)===bytes.toString('utf8'));
    versions.set(slot,{hash:version,stat});
    return object.content;
  }
  function replace(slot,value) {
    read(slot);
    const bytes=encode(slot,value);
    if (Buffer.byteLength(bytes)>64*1024*1024) throw Error('STORAGE_LIMIT');
    const tmp=join(dir,'write-'+randomUUID()+'.tmp');
    const owned=exclusive(tmp,bytes);
    try {
      beforeReplace?.();
      verifyOwner();
      requireSafe(sameFile(owned,verifyFile(tmp)) && readFileSync(tmp,'utf8')===bytes);
      read(slot);
      renameSync(tmp,join(dir,slot));
      versions.set(slot,{hash:hash(bytes),stat:owned});
    } catch (e) {
      // Never remove a replacement link or a temporary file whose ownership
      // cannot still be proved. Unexpected layout changes require inspection.
      try {
        verifyOwner();
        if (sameFile(owned,verifyFile(tmp))) unlinkSync(tmp);
      } catch { /* Preserve evidence. */ }
      throw e;
    }
  }
  const markerId=id=>typeof id==='string' && /^[a-zA-Z0-9_.:-]{1,160}$/.test(id);
  function forgotten() {
    const ids=read('forgotten.json');
    valid(Array.isArray(ids) && ids.every(markerId) && new Set(ids).size===ids.length);
    return ids;
  }
  function load() {
    forgotten();
    return read('state.json');
  }
  function save(state) {
    valid(state && typeof state==='object' && !Array.isArray(state));
    forgotten();
    replace('state.json',state);
  }
  function backup() {
    const state=load();
    valid(state);
    replace('backup.json',state);
  }
  function readBackup() {
    forgotten();
    return read('backup.json');
  }
  function forget(ids) {
    requireSafe(Array.isArray(ids) && ids.every(markerId));
    const keep=forgotten();
    read('state.json');
    const combined=[...new Set([...keep,...ids])];
    if (combined.length!==keep.length) replace('forgotten.json',combined);
  }
  return {load,save,backup,readBackup,forget,forgotten,release};
}
