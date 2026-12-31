'use strict';
// The composer preview and server use the same recipient selection rules.
globalThis.NexusRouting = (() => {
  const modes = ['parallel','sequential','discussion','debate','consensus','manual','review','supervisor','gpt','gemini'];
  function route(text, mode, room, studio) {
    if (!modes.includes(mode)) throw Error('Unknown conversation mode.');
    const active = room.members.map(id => studio.agents.find(a=>a.id === id))
      .filter(a => a && !a.archived && a.enabled && !room.muted.includes(a.id));
    const team = active.filter(a => !a.observer);
    let task = text.trim(), targets = [], mentioned = false;
    while (task.startsWith('@')) {
      const match = /^@([\w-]+)(?=$|[\s,:])[\s,:]*/.exec(task);
      if (!match) throw Error('Start with an @handle followed by a space.');
      const tag = match[1].toLowerCase();
      task = task.slice(match[0].length);
      mentioned = true;
      if (['everyone','all','debate'].includes(tag)) {
        if (targets.length || task.startsWith('@')) throw Error('Use the group mention on its own.');
        targets = team;
        mode = tag === 'debate' ? 'debate' : 'parallel';
        break;
      }
      const agent = active.find(a=>a.handle === (tag === 'chatgpt' ? 'gpt' : tag));
      if (!agent) throw Error('@'+tag+' is unavailable in this group.');
      if (!targets.includes(agent)) targets.push(agent);
      mode = targets.length === 1 && ['gpt','gemini'].includes(agent.id) ? agent.id : 'manual';
    }
    if (!mentioned) {
      if (mode === 'manual') throw Error('Choose one or more @handles first.');
      targets = ['gpt','gemini'].includes(mode) ? active.filter(a=>a.id === mode) : team;
    }
    if (!targets.length) throw Error('No available participants. Check Group settings.');
    const rounds = ['discussion','debate','consensus','supervisor'].includes(mode) && targets.length > 1 ? room.rounds : 1;
    const extra = ['consensus','supervisor'].includes(mode) ? 1 : targets.length;
    const count = targets.length + (rounds === 2 ? Math.min(extra,room.followups) : 0);
    if (count > room.responses) throw Error('Increase the group response limit or select fewer participants.');
    return {task, targets, mode, count, mentioned};
  }
  function memories(studio, room, id, projectId, agentId) {
    return room.pause ? [] : studio.memories.filter(m => m.enabled && !m.archived &&
      (!m.expires || Date.parse(m.expires) > Date.now()) && m.access.includes(agentId) &&
      (m.scope !== 'chat' || m.owner === id) && (m.scope !== 'project' || m.owner === projectId));
  }
  return {modes,route,memories};
})();
