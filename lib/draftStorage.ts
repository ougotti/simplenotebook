// The previous editor can still be releasing its lock when React remounts it.
const documentOwners = new Map<string, Promise<void>>()

export function ownDraftStorage(userId: string, restore: (key: string) => void, pendingWrite: () => Promise<unknown> | null) {
  const prefix = 'note-draft:' + encodeURIComponent(userId)
  let cancelled = false
  let release: () => void
  const lifetime = new Promise<void>(resolve => { release = resolve })

  async function acquire() {
    if (cancelled) return
    const fresh = prefix + ':' + crypto.randomUUID()
    let keys: string[] = []
    try {
      keys = Object.keys(localStorage).filter(key => key === prefix || key.startsWith(prefix + ':'))
      const previous = sessionStorage.getItem(prefix)
      if (previous && keys.includes(previous)) keys = [previous, ...keys.filter(key => key !== previous)]
    } catch { /* The editor can also work in memory. */ }

    // Reopen an abandoned draft on reload or after a tab closed. A live editor keeps its lock.
    for (const key of [...keys, fresh]) {
      if (cancelled) return
      const claimed = await navigator.locks.request(key, { ifAvailable: true }, async lock => {
        if (!lock || cancelled) return false
        try { sessionStorage.setItem(prefix, key) } catch { /* The lock still isolates the tab. */ }
        restore(key)
        await lifetime
        await pendingWrite()
        return true
      })
      if (claimed) return
    }
  }

  const previous = documentOwners.get(prefix) ?? Promise.resolve()
  const owner = previous.then(acquire).catch(() => {
    if (cancelled) return
    // Without Web Locks, recover only this history entry's draft.
    let key = prefix + ':' + Math.random().toString(36).slice(2)
    try {
      const state = window.history.state
      if (typeof state?.draftKey === 'string' && state.draftKey.startsWith(prefix + ':')) key = state.draftKey
      else window.history.replaceState({ ...state, draftKey: key }, '')
    } catch { /* Use a fresh document key. */ }
    restore(key)
  })
  documentOwners.set(prefix, owner)
  void owner.then(() => {
    if (documentOwners.get(prefix) === owner) documentOwners.delete(prefix)
  })
  return () => { cancelled = true; release() }
}
