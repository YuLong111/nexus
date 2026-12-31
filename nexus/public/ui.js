'use strict';
window.NX = (() => {
  function node(tag, text, className) {
    const el = document.createElement(tag);
    if (text != null) el.textContent = text;
    if (className) el.className = className;
    return el;
  }
  function button(label, fn, className) {
    const b = node('button',label,className);
    b.type = 'button';
    b.onclick = async e => {
      try { await fn(e,b); }
      catch (error) { if (error.name !== 'AbortError') notify(error.message); }
    };
    return b;
  }
  const row = (...children) => {
    const box = node('div',null,'nx-row');
    box.append(...children);
    return box;
  };
  function input(label,value='',type='text') {
    const el = node(type === 'textarea' ? 'textarea' : 'input');
    if (type !== 'textarea') el.type = type;
    if (type === 'checkbox') el.checked = value;
    else el.value = value;
    el.setAttribute('aria-label',label);
    el.placeholder = label;
    return el;
  }
  function select(label, values, initial) {
    const el = node('select');
    el.setAttribute('aria-label',label);
    for (const [value,text] of values) el.add(new Option(text,value));
    if (initial != null) el.value = initial;
    return el;
  }
  function field(label,control) {
    const box = node('label',label,'nx-field');
    if (control.type === 'checkbox') { box.className = 'nx-check'; box.prepend(control); }
    else box.append(control);
    return box;
  }
  function panel(label, className='') {
    const dlg = node('dialog',null,'nx-dialog '+className);
    dlg.setAttribute('aria-label',label);
    const head = row(node('h2',label),button('Close',()=>dlg.close()));
    head.classList.add('nx-head');
    const body = node('div',null,'nx-body');
    const note = node('div',null,'nx-feedback');
    note.setAttribute('role','alert');
    dlg.append(head,body,note);
    document.body.append(dlg);
    return {dlg,body,note,head,open(){
      if (!dlg.open) dlg.showModal();
      note.textContent = '';
    }};
  }
  const toast = node('div',null,'nx-toast');
  toast.setAttribute('role','status');
  document.body.append(toast);
  let timer;
  function notify(message) {
    const active = [...document.querySelectorAll('.nx-dialog[open]')].at(-1);
    if (active) { active.querySelector('.nx-feedback').textContent = message; return; }
    toast.textContent = message;
    clearTimeout(timer);
    timer = setTimeout(()=>{toast.textContent='';},5000);
  }
  function draft(value,replace=false) {
    const {api,entry} = NX.context;
    const box = document.getElementById(api.space === 'chat' ? 'room-text' : entry?.agent === 'gemini' ? 'request':'prompt');
    if (box.disabled || !box.getClientRects().length) throw Error('Open an editable conversation first.');
    if (replace && box.value && !confirm('Replace your current draft?')) return false;
    const next = !replace && box.value ? box.value+'\n\n'+value : value;
    if (next.length>16000) throw Error('Draft exceeds 16,000 characters. Select a shorter excerpt.');
    box.value = next;
    box.dispatchEvent(new Event('input',{bubbles:true}));
    if (matchMedia('(max-width:1119px)').matches) api.showRail(false);
    requestAnimationFrame(()=>box.focus());
    return true;
  }
  function download(name,blob) {
    const a = node('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  function pref(key,value) {
    try {
      if (value !== undefined) localStorage.setItem('nx.'+key,value);
      return localStorage.getItem('nx.'+key);
    } catch { return value; }
  }
  return {node,button,row,input,select,field,panel,notify,draft,download,pref};
})();
