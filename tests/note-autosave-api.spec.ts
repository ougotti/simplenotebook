import { expect, test } from '@playwright/test'
import { apiClient } from '../lib/api'
import { NoteEditConflict } from '../lib/noteEdits'

test('API保存時はETagを照合し、競合後に最新の本文を再判定する', async () => {
  const originalFetch = globalThis.fetch
  const base = { title: '最初', content: '本文', tags: [] }
  let stored = { ...base }
  let version = 1
  const writes: RequestInit[] = []

  globalThis.fetch = async (url, options = {}) => {
    if (String(url).endsWith('/config/config.json')) {
      return Response.json({ apiBaseUrl: 'https://notes.test', cognitoDomain: 'notes.test', clientId: 'test' })
    }
    expect(String(url)).toBe('https://notes.test/notes/one')
    if (options.method === 'PUT') {
      writes.push(options)
      expect(new Headers(options.headers).get('If-Match')).toBe(`"v${version}"`)
      version++
      if (writes.length === 1) {
        // A concurrent body edit landed between the GET and the title-only PUT.
        stored = { ...stored, content: '別タブの本文' }
        return Response.json({ code: 'CONFLICT' }, { status: 409 })
      }
      stored = { ...stored, ...JSON.parse(String(options.body)) }
    }
    return Response.json({ note: stored }, { headers: { ETag: `"v${version}"` } })
  }
  try {
    const saved = await apiClient.updateNote('one', { title: '変更' }, base)
    expect(saved.note).toMatchObject({ title: '変更', content: '別タブの本文' })
    expect(writes.map(write => JSON.parse(String(write.body)))).toEqual([{ title: '変更' }, { title: '変更' }])
    await expect(apiClient.updateNote('one', { content: '未保存の本文' }, base)).rejects.toBeInstanceOf(NoteEditConflict)
    expect(writes).toHaveLength(2)
  } finally {
    globalThis.fetch = originalFetch
  }
})
