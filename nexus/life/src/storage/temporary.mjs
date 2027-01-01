// Owned by a single embedded server. No paths, files, or process-wide state.
// Dataset switches and logout close a controller, but not this private store.
export function temporaryStore() {
  let live=null,copy=null;
  const removed=new Set();
  return {
    load:()=>structuredClone(live),
    save(state) { live=structuredClone(state); },
    backup() { copy=structuredClone(live); },
    readBackup:()=>structuredClone(copy),
    forget(ids) { for (const id of ids) removed.add(id); },
    forgotten:()=>Array.from(removed),
    release() {},
  };
}
