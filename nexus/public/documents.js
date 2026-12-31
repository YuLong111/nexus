'use strict';
// File capabilities stay inside this tab. These helpers accept browser handles
// or isolated doubles in tests. No path is resolved by the Nexus server.
globalThis.NexusDocuments = {
  filename(value) {
    if (!value.trim() || /[<>:"/\\|?*\x00-\x1f]|[. ]$/.test(value) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(value))
      throw Error('Enter a valid local file name without a path.');
    return value;
  },
  async decode(file) {
    if (file.size>2_000_000) return null;
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.includes(0)) return null;
    try {
      const content=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
      return {content, bom:bytes[0]===239 && bytes[1]===187 && bytes[2]===191, crlf:content.includes('\r\n')};
    } catch { return null; }
  },
  encode(content, bom, crlf) {
    return new Blob([bom?'\uFEFF':'',crlf?content.replace(/\r?\n/g,'\r\n'):content],{type:'text/plain;charset=utf-8'});
  },
  async write({target,directory,name,original,handle,blob,confirm,picker=false}) {
    let created=false;
    if (!target) {
      try { target=await directory.getFileHandle(name); }
      catch (e) {
        if (e.name!=='NotFoundError') throw e;
        if (!confirm('Create '+name+' in '+directory.name+'?')) return;
        target=await directory.getFileHandle(name,{create:true});
        created=true;
      }
    }
    const same=handle && await target.isSameEntry(handle);
    const latest=await target.getFile();
    if (created && latest.size) throw Error('The file appeared during creation. Open it first.');
    if (same && (latest.lastModified!==original.lastModified || latest.size!==original.size))
      throw Error('This file changed outside Nexus. Use Save as with another name.');
    if (!picker && !created && !confirm('Replace '+(same?'the original file ':'the file in '+directory.name+' · ')+target.name+'?')) return;
    const stream=await target.createWritable({mode:'exclusive'});
    try {
      const before=await target.getFile();
      if (before.lastModified!==latest.lastModified || before.size!==latest.size)
        throw Error('The destination changed. Review it before saving.');
      await stream.write(blob);
      await stream.close();
    } catch (e) {
      await stream.abort().catch(()=>{});
      throw e;
    }
    return {target,file:await target.getFile()};
  },
};
