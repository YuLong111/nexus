'use strict';
(() => {
  const {node,button,row,input,panel,notify,draft,download} = NX;
  const {dlg,body,note,open} = panel('Local files','nx-files');
  const name = input('File name','untitled.md'), editor = input('File contents','','textarea');
  const info = node('p'), path = node('strong'), listing = node('div',null,'nx-list');
  const preview = node('img'), area = node('div',null,'nx-editor'), layout = node('div',null,'nx-split');
  const browser = node('div'), up = button('Up',async()=>{stack.pop();await list();});
  editor.spellcheck = false;
  preview.alt = 'Selected file';
  let stack = [], picked = [], handle, original, url, dirty=false, busy=false, bom=false, crlf=false;
  const dir = () => stack.at(-1);
  const consent = () => !dirty || confirm('Discard the unsaved edits in this editor?');
  function changed() { dirty=true; info.textContent='Unsaved edits · UTF-8'; }
  name.oninput = ()=>{changed();save.textContent=handle?.name===name.value?'Save original':'Save';};
  editor.oninput = changed;
  window.addEventListener('beforeunload',e=>{ if (dirty) { e.preventDefault(); e.returnValue=''; } });
  function show(filename,content,file=null,target=null,binary=false) {
    if (url) URL.revokeObjectURL(url);
    handle=target;
    original=file;
    name.value=filename;
    editor.value=content;
    editor.hidden=insert.hidden=save.hidden=saveAs.hidden=binary;
    preview.hidden=true;
    if (binary && /^image\/(png|jpeg|gif|webp|avif)$/.test(file.type) && file.size<12_000_000) {
      preview.src=url=URL.createObjectURL(file);
      preview.hidden=false;
    }
    dirty=!file && !!content;
    bom=false;
    crlf=false;
    info.textContent=file ? file.size.toLocaleString()+' bytes · '+new Date(file.lastModified).toLocaleString()+
      (binary?' · Preview or download only':' · UTF-8') : dirty?'Unsaved document':'New UTF-8 document';
    save.textContent=handle?'Save original':'Save';
    note.textContent='';
  }
  async function read(file,target) {
    if (!consent()) return;
    const decoded=await NexusDocuments.decode(file);
    show(file.name,decoded?.content ?? '',file,target,!decoded);
    if (decoded) {bom=decoded.bom;crlf=decoded.crlf;}
  }
  async function lock(fn) {
    if (busy) return;
    busy=true;
    body.inert=true;
    try { await fn(); }
    finally { body.inert=false;busy=false; }
  }
  async function list() {
    path.textContent=stack.map(d=>d.name).join(' / ') || 'Selected files';
    listing.replaceChildren();
    up.disabled=stack.length<2;
    folder.disabled=!dir();
    const entries = [];
    if (dir()) {
      for await (const h of dir().values()) {
        entries.push(h);
        if (entries.length===1000) { notify('Showing the first 1,000 items.'); break; }
      }
    } else entries.push(...picked);
    entries.sort((a,b)=>Number(b.kind==='directory')-Number(a.kind==='directory') || a.name.localeCompare(b.name));
    for (const h of entries) {
      const sub=h.kind==='directory';
      listing.append(button((sub?'▸ ':'')+(h.webkitRelativePath || h.name),()=>lock(async()=>{
        if (sub) { stack.push(h); note.textContent = ''; await list(); }
        else await read(h.getFile ? await h.getFile() : h,h.getFile?h:null);
      }),sub?'nx-dir':''));
    }
    if (!entries.length) listing.append(node('p',dir()?'Empty folder':'Open a folder or drop files here.'));
  }
  function filename() { return NexusDocuments.filename(name.value); }
  function blob() {
    return editor.hidden ? original : NexusDocuments.encode(editor.value,bom,crlf);
  }
  async function write(as) {
    const fileName = filename();
    let target = !as && handle?.name===fileName ? handle : null;
    const picker=!target && (as || !dir());
    if (picker) {
      if (!window.showSaveFilePicker) { download(fileName,blob()); notify('Download requested. Check your browser downloads.'); return; }
      target=await window.showSaveFilePicker({suggestedName:fileName,...(dir()?{startIn:dir()}:{})});
    }
    const result=await NexusDocuments.write({target,directory:dir(),name:fileName,original,handle,blob:blob(),confirm:message=>confirm(message),picker});
    if (!result) return;
    original=result.file;
    target=result.target;
    name.value=target.name;
    handle=target;
    save.textContent='Save original';
    dirty=false;
    info.textContent='Saved · '+target.name+' · '+original.size.toLocaleString()+' bytes';
    if (dir()) await list();
  }
  const folder=button('New folder',()=>lock(async()=>{
    const label=prompt('New folder name');
    if (!label || !dir()) return;
    if (/[\\/:]|\.\./.test(label)) throw Error('Use a folder name without a path.');
    await dir().getDirectoryHandle(NexusDocuments.filename(label),{create:true});
    await list();
  }));
  const save=button('Save',()=>lock(()=>write(false)),'primary');
  const saveAs=button('Save as…',()=>lock(()=>write(true)));
  const insert=button('Add to draft',()=>{
    const value=editor.value.slice(editor.selectionStart,editor.selectionEnd) || editor.value;
    if (!value) throw Error('Write or open some text first.');
    if (draft('File · '+filename()+'\n'+value)) dlg.close();
  });
  async function choose(files) {
    picked=Array.from(files).slice(0,1000);
    stack=[];
    open();
    await list();
    if (picked.length===1) await read(picked[0]);
  }
  function fallback(directory) {
    const picker=input('Choose files','','file');
    picker.multiple=true;
    if (directory) picker.webkitdirectory=true;
    picker.onchange=()=>lock(()=>choose(picker.files)).catch(e=>notify(e.message));
    picker.click();
  }
  function generate() {
    if (NX.context.api.space!=='chat') throw Error('Switch to Chat to draft a file request.');
    const request=prompt('Describe the file you want the selected agents to generate. You can review the request before sending.');
    if (!request?.trim()) return;
    if (draft('Write the complete contents of a file for the following request. Return one fenced code block so I can open it in Files.\n'+request.trim())) dlg.close();
  }
  const toolbar=row(button('New file',()=>{if (consent()) show('untitled.md','');}),
    button('Open files…',()=>lock(async()=>{
      if (!window.showOpenFilePicker) return fallback(false);
      const files=await window.showOpenFilePicker({multiple:true});
      stack=[];picked=files;
      await list();
      if (files.length===1) await read(await files[0].getFile(),files[0]);
    })),
    button('Open folder…',()=>lock(async()=>{
      if (!window.showDirectoryPicker) return fallback(true);
      const root=await window.showDirectoryPicker();
      stack=[root];picked=[];
      await list();
    })),button('Generate via Chat',generate),button('Export conversation',()=>exportChat()));
  function exportChat() {
    const {entry,api} = NX.context;
    if (!entry?.task) throw Error('Open a conversation with messages first.');
    const lines=['# '+api.title(entry)];
    for (const t of [...entry.history,entry]) {
      lines.push('## You',t.task);
      for (const r of t.replies || [{name:t.provider,text:t.assistant,status:t.status}]) {
        lines.push('## '+(r.name||r.provider)+(r.source==='simulated'?' (simulated)':'')+' · '+r.status,r.text);
      }
      if (t.error) lines.push(t.error);
    }
    NX.document('conversation.md',lines.join('\n\n'));
  }
  browser.append(row(up,folder,button('Refresh',()=>lock(list))),path,listing);
  area.append(name,info,editor,preview,row(save,saveAs,button('Download',()=>download(filename(),blob())),insert));
  layout.append(browser,area);
  body.append(toolbar,layout,node('p','Edit UTF-8 text or code up to 2 MB. Use Open in Files on a generated code block. Adding text to a draft shares it only after Send. This tab keeps folder access until closed.'));
  show('untitled.md','');
  list();
  NX.document=(file,value)=>{
    if (!busy && consent()) { open();show(file,value);editor.focus(); }
  };
  document.getElementById('nx-files').onclick=open;
  NX.openFiles=open;
  window.addEventListener('dragover',e=>{ if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
  window.addEventListener('drop',e=>{
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    if (!document.querySelector('dialog[open]') || dlg.open)
      lock(()=>choose(e.dataTransfer.files)).catch(err=>notify(err.message));
  });
})();
