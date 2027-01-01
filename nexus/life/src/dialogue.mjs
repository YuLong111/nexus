export {promptVersion} from './chooser.mjs';
export const P3=`Reply to the owner's local message using only the private-context excerpts
provided for this turn. Separate past observations from present speculation.
Cite the supplied memory IDs supporting any personal recollection. If no record
exists, say so. A request to approve, post, change settings, access a file or
forget a record should point to the corresponding local control. Never claim
that a command in this conversation has already changed system state.
Return {"reply":string,"memoryIds":string[],"suggestedControl":
"none"|"memory"|"settings"|"review"|"stop"}. Use [] when no memories apply.`;

const controls=new Set(['none','memory','settings','review','stop']);
const valid=(s,n)=>typeof s==='string' && !!s.trim() && s.isWellFormed() &&
  s.length<=n && !/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(s);
const available=m=>valid(m?.id,160) && (m.status===undefined || m.status==='active');
const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/gu,' ').trim();
const excerpt=s=>s.replace(/\s+/gu,' ').trim().slice(0,500).toWellFormed();
const notExpired=(s,at)=>s.expiresAt==null || Date.parse(s.expiresAt)>at;

// The local controller attaches activity references outside the P3 protocol.
// No planner output can supply an activity identifier or alter an approval.
export function validateP3(result,memories=[]) {
  if (!result || typeof result!=='object' || Array.isArray(result) ||
      Object.keys(result).length!==3 ||
      !['reply','memoryIds','suggestedControl'].every(key=>Object.hasOwn(result,key)) ||
      !valid(result.reply,1200) || !controls.has(result.suggestedControl) ||
      !Array.isArray(result.memoryIds) || result.memoryIds.length>5 ||
      new Set(result.memoryIds).size!==result.memoryIds.length ||
      !result.memoryIds.every(id=>valid(id,160) && memories.some(m=>available(m) && m.id===id)))
    throw Error('INVALID_P3');
  return result;
}

function findNote(q,notes) {
  // notes arrive in the controller's retrieval order. For a specific query
  // require a topic match rather than repeating a random unrelated detail.
  const words=q.match(/[\p{L}\p{N}]+/gu)||[];
  const ignored=new Set('where who what how which why when what did you do is the your our remember about tell was were that this does and please can could have has recall from memories memory notes know any'.split(' '));
  const terms=words.filter(w=>w.length>2 && !ignored.has(w));
  const hit=notes.find(m=>terms.some(t=>{
    const claim=normalize(m.claim);
    if (!/\p{Script=Han}/u.test(t)) return claim.includes(t);
    const chars=[...t];
    return chars.some((c,i)=>i>0 && claim.includes(chars[i-1]+c));
  }));
  if (hit) return hit;
  if (/\b(?:prefer|preferences?|favourites?|favorites?)\b|偏好|喜好|喜欢/u.test(q))
    return notes.find(m=>m.kind==='preference');
  if ((!terms.length && /\b(?:recall|remember|memory|memories|notes)\b/.test(q)) ||
      /记得什么|有哪些记忆|还记得吗|记住了什么/u.test(q)) return notes[0];
}

// Local calendar boundaries handle midnight, month/year changes and DST.
function previousDay(at) {
  const end=new Date(at);
  end.setHours(0,0,0,0);
  const start=new Date(end);
  start.setDate(start.getDate()-1);
  return [+start,+end];
}

export function reply({message,memories=[],experiences=[],library=[],at=Date.now(),languages='中文'}) {
  if (!valid(message,8000) || !Number.isFinite(at)) throw Error('INVALID_DIALOGUE');
  const q=normalize(message);
  const zh=/chinese|中文|汉语|國語|(^|\W)zh\b/i.test(languages);
  const say=(en,cn)=>zh?cn:en;
  const notes=memories.filter(m=>available(m) && notExpired(m,at) && valid(m.claim,8000)).slice(0,5);
  const answer=(text,suggestedControl='none',memoryIds=[])=>validateP3({reply:text,memoryIds,suggestedControl},notes);
  const unknown=()=>answer(say('I have no matching local record.','我没有找到相符的本地记录。'));

  if (/\b(?:stop|pause|halt|cancel)\b|停止|暂停|中止|停下/u.test(q))
    return answer(say('Use Stop above to end a session. This message cannot stop it.','请用上方的停止按钮结束会话。对话无法执行这个操作。'),'stop');
  if (/\b(?:approve|authori[sz]e|grant|publish|post|send|share|upload|reject)\b|批准|授权|通过全部|全部通过|发布|发送|分享|上传/u.test(q))
    return answer(say('Open Reviews to inspect each decision. A message cannot approve or send anything.','请在审核页逐项检查。对话无法批准或发送内容。'),'review');
  if (/\b(?:forget|delete|erase|correct|remove|memorize|pin)\b|^remember (?:this|that|my)\b|遗忘|忘记|删除|更正|记住这|固定/u.test(q))
    return answer(say('Use Memory to inspect and edit a note. I have left it unchanged.','请在记忆页查看和编辑。对话不会更改笔记。'),'memory');
  if (/\b(?:settings?|files?|folders?|permissions?|accounts?|autonomy|rename|enable|disable|configure|sign in)\b|设置|文件|权限|账号|登录|开启|关闭|改名/u.test(q))
    return answer(say('Check Settings for local controls. This chat cannot change settings or open files.','请查看设置页。对话无法更改设置或打开文件。'),'settings');

  const yesterday=/\byesterday\b|昨天|昨日|昨晚/u.test(q);
  if (yesterday || /\b(?:explore[ds]?|discover(?:ed)?|activities|activity|diary)\b|探索|发现|日记|活动/u.test(q)) {
    const [from,to]=yesterday?previousDay(at):[-Infinity,at+1];
    for (const event of experiences) {
      if (!valid(event?.id,160) || event.decision!=='select' ||
          !Number.isFinite(event.at) || event.at<from || event.at>=to) continue;
      const source=library.find(s=>s.id===event.sourceId);
      if (!source || source.blocked || source.permitted===false ||
          !valid(source.title,500) || !notExpired(source,at)) continue;
      const title=excerpt(source.title),summary=source.evidence==='owner_summary';
      const text=say((yesterday?'Yesterday':'In my latest record')+
        (summary?' I explored the supplied summary of “':' I only had a title for “')+title+'”.',
        (yesterday?'昨天':'最近的记录里')+(summary?'我读过关于“':'我只看到了标题“')+title+(summary?'”的摘要。':'”。'));
      const note=notes.find(m=>m.id===event.noteId && m.evidenceIds?.includes(event.id));
      return {...answer(text,'none',note?[note.id]:[]),eventId:event.id};
    }
    return yesterday ? answer(say('I have no local record of exploring anything yesterday.','昨天没有可查的本地探索记录。')) : unknown();
  }
  const note=findNote(q,notes);
  if (note) return answer(say('I found this in a local note: “'+excerpt(note.claim)+'”',
    '我找到一条本地笔记：“'+excerpt(note.claim)+'”'),'none',[note.id]);
  return unknown();
}
