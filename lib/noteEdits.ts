import type { Note } from './api'

export type NoteFields = { title: string; content: string; tags: string[] }

export function noteFields(note: Pick<Note, 'title' | 'content' | 'tags'>): NoteFields {
  return { title: note.title || 'Untitled', content: note.content, tags: note.tags ?? [] }
}

export function changedFields(base: NoteFields, next: NoteFields): Partial<NoteFields> {
  const changes: Partial<NoteFields> = {}
  if (base.title !== next.title) changes.title = next.title
  if (base.content !== next.content) changes.content = next.content
  if (JSON.stringify(base.tags) !== JSON.stringify(next.tags)) changes.tags = next.tags
  return changes
}

export class NoteEditConflict extends Error {
  constructor() {
    super('ほかの編集と競合しています。')
    Object.setPrototypeOf(this, new.target.prototype)
  }
}

// Replaying an acknowledged write is safe. A third value is a concurrent edit.
export function checkNoteChanges(base: NoteFields, patch: Partial<Note>, stored: Note) {
  const latest = noteFields(stored)
  for (const key of ['title', 'content', 'tags'] as const) {
    if (patch[key] !== undefined && JSON.stringify(base[key]) !== JSON.stringify(latest[key])
      && JSON.stringify(patch[key]) !== JSON.stringify(latest[key])) throw new NoteEditConflict()
  }
}
