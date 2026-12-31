import { randomUUID } from 'node:crypto';
import { redact } from './redact.mjs';

function check(ok, message='Invalid customization.') {
  if (!ok) throw Error(message);
}
export function fields(data, allowed) {
  check(data && typeof data === 'object' && !Array.isArray(data) &&
    Object.keys(data).every(k=>allowed.split(' ').includes(k)));
}
function str(value='', max=2000) {
  check(typeof value === 'string' && value.length <= max, 'Check the text length.');
  return redact(value.trim());
}
function number(n, min, max) {
  check(Number.isInteger(n) && n >= min && n <= max, 'Check the group limits.');
  return n;
}
function ids(list, max=100) {
  check(Array.isArray(list) && list.length <= max && new Set(list).size === list.length &&
    list.every(id=>typeof id === 'string' && /^[\w-]{1,80}$/.test(id)));
  return list.slice();
}
function date(t) {
  check(typeof t === 'string' && Number.isFinite(Date.parse(t)), 'Invalid date.');
  return new Date(t).toISOString();
}
export function groupSettings(data={}) {
  fields(data,'members muted instructions rounds concurrent seconds followups responses pause');
  const members = ids(data.members ?? ['gpt','gemini'],8);
  const muted = ids(data.muted ?? [],8);
  check(members.length && muted.every(id=>members.includes(id)), 'Choose at least one member.');
  return {members, muted, instructions:str(data.instructions), pause:data.pause === true,
    rounds:number(data.rounds ?? 2,1,2), concurrent:number(data.concurrent ?? 2,1,4),
    seconds:number(data.seconds ?? 900,15,3600), followups:number(data.followups ?? 8,0,8),
    responses:number(data.responses ?? 16,1,16)};
}

const common = 'id name enabled archived created updated ';
const schema = {
  agents:'handle provider role style instructions persona color avatar observer model account',
  memories:'notes scope owner access expires pinned',
  styles:'instructions',
};
function record(kind, data) {
  check(Object.hasOwn(schema,kind));
  fields(data, common + schema[kind]);
  const item = {id:ids([data.id])[0], name:str(data.name,60), enabled:data.enabled !== false,
    archived:data.archived === true, created:date(data.created), updated:date(data.updated)};
  check(item.name, 'Enter a name.');
  if (kind === 'memories') {
    const {scope='private', owner=null} = data;
    check(['private','shared','chat','project','temporary','user'].includes(scope));
    if (['chat','project'].includes(scope)) ids([owner]);
    const access = ids(data.access ?? []);
    check(scope !== 'private' || access.length <= 1, 'Private notes allow one agent. Select Shared to grant more access.');
    return {...item, notes:str(data.notes,6000), scope, owner:['chat','project'].includes(scope) ? owner : null,
      access, expires:data.expires ? date(data.expires) : '', pinned:data.pinned === true};
  }
  item.instructions = str(data.instructions,3000);
  if (kind === 'styles') return item;
  const handle = str(data.handle,32).toLowerCase();
  check(/^[a-z][\w-]*$/.test(handle) && !['all','everyone','chatgpt','debate'].includes(handle), 'Use a unique @handle starting with a letter.');
  check(['gpt','gemini'].includes(data.provider));
  if (['gpt','gemini'].includes(item.id)) check(handle === item.id && data.provider === item.id, 'Built-in handles and providers are fixed.');
  const color = data.color ?? '#318377';
  check(typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color));
  return {...item, handle, provider:data.provider, role:str(data.role,80), style:str(data.style,200), color,
    avatar:str(data.avatar,8), persona:str(data.persona,80), observer:data.observer === true,
    model:str(data.model,120), account:data.account == null ? null : number(data.account,0,999)};
}
export function studio(data) {
  if (!data) {
    const now = new Date().toISOString();
    data = {agents:['gpt','gemini'].map((id,i)=>({id,handle:id,provider:id,created:now,updated:now,
      name:i?'Gemini':'GPT',avatar:i?'✦':'G',color:i?'#6764c9':'#197768'})), memories:[],
      styles:[['Analyst','Explain evidence and uncertainties clearly.'],['Tutor','Use friendly explanations and short examples.'],
        ['Reviewer','Test assumptions and suggest concrete improvements.']].map(([name,instructions])=>
        ({id:randomUUID(),name,instructions,created:now,updated:now}))};
  }
  fields(data,'agents memories styles');
  const result = {};
  for (const key of Object.keys(schema)) {
    check(Array.isArray(data[key]));
    result[key] = data[key].map(row=>record(key,row));
    ids(result[key].map(row=>row.id),key === 'memories' ? 300 : 100);
  }
  const handles = result.agents.map(a=>a.handle);
  check(new Set(handles).size === handles.length, 'This @handle is already taken.');
  return result;
}
export function updateStudio(current, data, chats, projects) {
  fields(data,'kind op item');
  const {kind,op,item} = data;
  check(Object.hasOwn(schema,kind) && ['save','delete'].includes(op));
  fields(item,common+schema[kind]);
  const next = structuredClone(current);
  const rows = next[kind];
  const old = rows.find(row=>row.id === item.id);
  check(!item.id || old, 'This entry no longer exists.');
  if (op === 'delete') {
    check(old && !['gpt','gemini'].includes(old.id), 'Built-in agents can be disabled.');
    rows.splice(rows.indexOf(old),1);
    if (kind === 'agents') for (const m of next.memories) m.access = m.access.filter(id=>id!==old.id);
    if (kind === 'styles') for (const a of next.agents) if (a.persona === old.id) a.persona = '';
  } else {
    const now = new Date().toISOString();
    const entry = record(kind,{...item,id:old?.id ?? randomUUID(),created:old?.created ?? now,updated:now});
    if (kind === 'memories') {
      check(entry.access.every(id=>next.agents.some(a=>a.id === id)), 'Choose valid agents.');
      if (entry.scope === 'chat') check(chats.get(entry.owner)?.snapshot().space === 'chat','Choose a Chat conversation.');
      if (entry.scope === 'project') check(projects.some(p=>p.id === entry.owner),'Choose a project.');
    }
    if (old) rows[rows.indexOf(old)] = entry;
    else rows.push(entry);
  }
  return studio(next);
}
