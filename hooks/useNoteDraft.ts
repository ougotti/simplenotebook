'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ownDraftStorage } from '../lib/draftStorage'
import type { Note } from '../lib/api'
import { changedFields, noteFields, NoteEditConflict, type NoteFields } from '../lib/noteEdits'

type Draft = NoteFields & {
  id: string | null
  dirty: boolean
  base?: NoteFields
  creationKey?: string
  // The first POST can succeed without a response. Replay that exact request before later edits.
  submitted?: NoteFields
}
const emptyDraft: Draft = { id: null, title: '', content: '', tags: [], dirty: false }

type SaveActions = {
  createNote: (data: Partial<Note>, creationKey?: string) => Promise<Note>
  updateNote: (id: string, data: Partial<Note>, base?: NoteFields) => Promise<Note>
}

function readDraft(key: string): Draft {
  const raw = localStorage.getItem(key)
  if (raw) {
    const draft = JSON.parse(raw)
    if (draft && (draft.id === null || typeof draft.id === 'string')
      && typeof draft.title === 'string' && typeof draft.content === 'string'
      && Array.isArray(draft.tags) && draft.tags.every((tag: unknown) => typeof tag === 'string')) {
      return { ...draft, dirty: true }
    }
  }
  return { ...emptyDraft, title: localStorage.getItem('new-note-title') || '',
    content: localStorage.getItem('new-note-content') || '' }
}

export function useNoteDraft(userId: string, { createNote, updateNote }: SaveActions) {
  const storageKey = useRef('')
  const [ready, setReady] = useState(false)
  const [draft, setDraft] = useState(emptyDraft)
  const current = useRef(draft)
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState<'save' | 'conflict' | null>(null)
  const inFlight = useRef<Promise<boolean> | null>(null)

  const replace = useCallback((next: Draft) => {
    current.current = next
    setDraft(next)
    try {
      if (next.dirty) localStorage.setItem(storageKey.current, JSON.stringify(next))
      else localStorage.removeItem(storageKey.current)
    } catch {
      // The API can still save when browser storage is unavailable.
    }
  }, [])

  useEffect(() => {
    return ownDraftStorage(userId, key => {
      storageKey.current = key
      let restored = emptyDraft
      try { restored = readDraft(key) } catch { /* Storage is optional. */ }
      current.current = restored
      setDraft(restored)
      setReady(true)
    }, () => inFlight.current)
  }, [userId])

  function clearLegacyDraft() {
    try {
      localStorage.removeItem('new-note-title')
      localStorage.removeItem('new-note-content')
    } catch {}
  }

  function change(fields: Partial<NoteFields>) {
    const next = { ...current.current, ...fields }
    next.dirty = !!(next.id || next.title.trim() || next.content.trim() || next.tags.length || inFlight.current)
    if (next.dirty && !next.id && !next.creationKey) next.creationKey = crypto.randomUUID()
    replace(next)
    clearLegacyDraft()
    setFailure(null)
  }

  const save = useCallback((manual = false): Promise<boolean> => {
    if (inFlight.current) return inFlight.current
    if (!current.current.dirty && !(manual && !current.current.id)) return Promise.resolve(true)

    async function write() {
      setSaving(true)
      setFailure(null)
      try {
        do {
          if (!current.current.id && !current.current.submitted) {
            replace({ ...current.current, creationKey: current.current.creationKey ?? crypto.randomUUID(),
              submitted: noteFields(current.current), dirty: true })
          }
          const snapshot = current.current
          const sent = snapshot.submitted ?? noteFields(snapshot)
          let saved: Note
          if (snapshot.id) {
            // An older unsaved draft without a base cannot safely overwrite an existing note.
            if (!snapshot.base) throw new NoteEditConflict()
            const changes = changedFields(snapshot.base, sent)
            if (!Object.keys(changes).length) {
              replace({ ...snapshot, dirty: false })
              break
            }
            saved = await updateNote(snapshot.id, changes, snapshot.base)
          } else {
            saved = await createNote(sent, snapshot.creationKey)
          }

          // Adopt remote fields except where the user continued typing during the write.
          const stored = noteFields(saved)
          const pending = changedFields(sent, noteFields(current.current))
          const base = { ...stored }
          if (pending.title !== undefined) base.title = sent.title
          if (pending.content !== undefined) base.content = sent.content
          if (pending.tags !== undefined) base.tags = sent.tags
          replace({ ...stored, ...pending, base, id: saved.id, dirty: Object.keys(pending).length > 0 })
        } while (current.current.dirty)
        clearLegacyDraft()
        return true
      } catch (error) {
        setFailure(error instanceof NoteEditConflict ? 'conflict' : 'save')
        return false
      } finally {
        inFlight.current = null
        setSaving(false)
      }
    }
    // Register the operation before write(), including no-op and synchronous failure paths.
    inFlight.current = Promise.resolve().then(write)
    return inFlight.current
  }, [createNote, updateNote, replace])

  useEffect(() => {
    if (!ready || !draft.dirty || failure || saving) return
    const timer = window.setTimeout(() => { void save() }, 1000)
    return () => window.clearTimeout(timer)
  }, [ready, draft, failure, saving, save])

  function open(note?: Note) {
    replace(note ? { ...noteFields(note), base: noteFields(note), id: note.id, dirty: false } : emptyDraft)
    clearLegacyDraft()
    setFailure(null)
  }

  function saveCopy() {
    replace({ ...noteFields(current.current), id: null, creationKey: crypto.randomUUID(), dirty: true })
    return save()
  }

  return { draft, change, open, save, saveCopy, ready, saving, failed: !!failure, conflict: failure === 'conflict' }
}
