import {redact} from './redact.mjs';
import {fields} from './studio.mjs';

const label = (value, length=160) => typeof value === 'string' ? redact(value).slice(0,length) : '';
export function taskSummary(thread) {
  const {status={},gitInfo} = thread;
  const origin = {cli:'CLI',vscode:'IDE',exec:'Exec',appServer:'App server'}[thread.source] || 'Local Codex';
  const state = status.type === 'active' ? (status.activeFlags?.includes('waitingOnApproval') ? 'Approval requested' : 'Active') :
    status.type === 'idle' ? 'Idle' : status.type === 'systemError' ? 'System error' : 'Live status unknown';
  return {id:thread.id, name:label(thread.name || thread.preview) || 'Untitled thread', origin, state,
    project:label(thread.cwd?.split(/[\\/]/).pop()), branch:label(gitInfo?.branch),
    started:thread.createdAt*1000, updated:thread.updatedAt*1000};
}
export function turnSummary(turn) {
  if (!turn) return {status:'No recorded turn',events:[]};
  // Exclude raw shell output, arguments, user prompts, patches and reasoning.
  const events = [];
  for (const item of (turn.items || []).slice(-80)) {
    if (item.type === 'agentMessage') events.push('Assistant · '+label(item.text,360));
    if (item.type === 'commandExecution') events.push('Command · '+label(item.status)+
      (Number.isInteger(item.exitCode) ? ' · exit '+item.exitCode : ''));
    if (item.type === 'fileChange') for (const change of item.changes.slice(0,20)) {
      events.push('File · '+label(change.path));
    }
    if (['mcpToolCall','webSearch','dynamicToolCall'].includes(item.type)) events.push(item.type+' · '+label(item.status));
  }
  return {status:label(turn.status), duration:Number.isFinite(turn.durationMs)?turn.durationMs:null,
    started:turn.startedAt*1000, events:events.slice(-80)};
}
export function createMonitor({connect,available,fake}) {
  let seen = new Set();
  return async data=>{
    fields(data,'detail');
    if (fake) return {tasks:[],demo:true};
    if (Object.hasOwn(data,'detail') && (!seen.has(data.detail) || !available(data.detail))) throw Error('Refresh the task list first.');
    try {
      const rpc = await connect();
      if (data.detail) {
        const result = await rpc.call('thread/turns/list',{threadId:data.detail,limit:1,itemsView:'full',sortDirection:'desc'});
        return turnSummary(result.data[0]);
      }
      const result = await rpc.call('thread/list',{limit:50,sortKey:'updated_at',useStateDbOnly:true,
        sourceKinds:['cli','vscode','exec','appServer'],modelProviders:[]});
      const tasks = result.data.filter(t=>available(t.id) && /^[a-f0-9-]{32,40}$/i.test(t.id)).map(taskSummary);
      seen = new Set(tasks.map(t=>t.id));
      return {tasks};
    } catch {
      throw Error('Local Codex records unavailable. Check the CLI and retry.');
    }
  };
}
