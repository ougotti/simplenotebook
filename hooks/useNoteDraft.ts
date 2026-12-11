'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Note } from '../lib/api'

type Fields = { title: string; content: string; tags: string[] }
type Draft = Fields & { id: string | null; dirty: boolean; creationKey?: string }
const emptyDraft: Draft = { id: null, title: '', content: '', tags: [], dirty: false }

type SaveActions = {
  createNote: (data: Partial<Note>, creationKey?: string) => Promise<Note>
  updateNote: (id: string, data: Partial<Note>) => Promise<Note>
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
  return emptyDraft
}

export function useNoteDraft(userId: string, { createNote, updateNote }: SaveActions) {
  const key = 'note-draft:' + userId
  const [draft, setDraft] = useState(emptyDraft)
  const current = useRef(draft)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const inFlight = useRef<Promise<boolean> | null>(null)

  const replace = useCallback((next: Draft) => {
    current.current = next
    setDraft(next)
    try {
      if (next.dirty) localStorage.setItem(key, JSON.stringify(next))
      else localStorage.removeItem(key)
    } catch {
      // A storage quota error must not prevent saving to the notes API.
    }
  }, [key])

  useEffect(() => {
    try {
      const restored = readDraft(key)
      if (restored !== emptyDraft) {
        replace(restored)
      } else {
        // Older drafts have no owner or note ID. Restore for review before saving.
        const title = localStorage.getItem('new-note-title') || ''
        const content = localStorage.getItem('new-note-content') || ''
        if (title || content) {
          const legacy = { ...emptyDraft, title, content }
          current.current = legacy
          setDraft(legacy)
        }
      }
    } catch {
      // Storage can be unavailable; the editor still works in memory.
    }
  }, [key, replace])

  function clearLegacyDraft() {
    try {
      localStorage.removeItem('new-note-title')
      localStorage.removeItem('new-note-content')
    } catch {}
  }

  function change(fields: Partial<Fields>) {
    const next = { ...current.current, ...fields }
    next.dirty = !!(next.id || next.title.trim() || next.content.trim() || next.tags.length || inFlight.current)
    replace(next)
    clearLegacyDraft()
    setFailed(false)
  }

  const save = useCallback((manual = false): Promise<boolean> => {
    if (inFlight.current) return inFlight.current
    if (!current.current.dirty && !(manual && !current.current.id)) return Promise.resolve(true)

    async function write() {
      setSaving(true)
      setFailed(false)
      try {
        do {
          if (!current.current.id && !current.current.creationKey) {
            replace({ ...current.current, creationKey: crypto.randomUUID(), dirty: true })
          }
          const snapshot = current.current
          const fields = { title: snapshot.title || 'Untitled', content: snapshot.content, tags: snapshot.tags }
          const saved = snapshot.id ? await updateNote(snapshot.id, fields) : await createNote(fields, snapshot.creationKey)
          // Edits made while awaiting the API share the returned ID and are saved next.
          replace({ ...current.current, id: saved.id, dirty: current.current !== snapshot })
        } while (current.current.dirty)
        clearLegacyDraft()
        return true
      } catch {
        setFailed(true)
        return false
      } finally {
        inFlight.current = null
        setSaving(false)
      }
    }
    inFlight.current = write()
    return inFlight.current
  }, [createNote, updateNote, replace])

  useEffect(() => {
    if (!draft.dirty || failed || saving) return
    const timer = window.setTimeout(() => { void save() }, 1000)
    return () => window.clearTimeout(timer)
  }, [draft, failed, saving, save])

  function open(note?: Note) {
    replace(note ? { id: note.id, title: note.title, content: note.content, tags: note.tags ?? [], dirty: false } : emptyDraft)
    clearLegacyDraft()
    setFailed(false)
  }

  return { draft, change, open, save, saving, failed }
}
