'use client'
import { useState, FormEvent, useEffect, Suspense } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import { useAuth } from '../../../hooks/useAuth'
import { useNoteDraft } from '../../../hooks/useNoteDraft'
import { useNotes } from '../../../hooks/useNotes'
import { useNoteSearch } from '../../../hooks/useNoteSearch'
import { getUserDisplayName } from '../../../utils/userDisplay'
import UserDisplay from '../../../components/UserDisplay'
import ThemeToggle from '../../../components/ThemeToggle'
import SearchBox from '../../../components/SearchBox'
import MarkdownEditor from '../../../components/MarkdownEditor'
import TagInput from '../../../components/TagInput'
import MarkdownPreview from '../../../components/MarkdownPreview'
import { NoteSortKey, NOTE_SORT_OPTIONS, DEFAULT_NOTE_SORT, isNoteSortKey, sortNotes } from '../../../lib/noteSort'

const editorViews = [
  { value: 'edit', label: '編集' },
  { value: 'preview', label: 'プレビュー' },
  { value: 'live', label: 'ライブプレビュー' },
] as const

const SORT_STORAGE_KEY = 'note-sort'

function NewNotePageContent() {
  const [selectedTag, setSelectedTag] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [switching, setSwitching] = useState(false)
  const [isProcessingCallback, setIsProcessingCallback] = useState(false)
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [view, setView] = useState<typeof editorViews[number]['value']>('edit')
  const [pendingDeleteNoteId, setPendingDeleteNoteId] = useState<string | null>(null)
  const [sortKey, setSortKey] = useState<NoteSortKey>(DEFAULT_NOTE_SORT)
  // 別々のノートのピン更新は並行して走り得るため、更新中の ID をすべて保持する
  const [pinningNoteIds, setPinningNoteIds] = useState<ReadonlySet<string>>(new Set())

  const searchParams = useSearchParams()
  const router = useRouter()
  const { user, signOut, isLocal } = useAuth()
  const { notes, loading, error, createNote, updateNote, deleteNote, getNote, fetchNotes } = useNotes()
  const { draft, change, save, saveCopy, open, ready, saving, failed, conflict } = useNoteDraft(user!.userId, { createNote, updateNote })
  const { id: editingNote, title, content, tags } = draft
  const isSaving = !ready || saving || switching
  function editFields(fields: Partial<Pick<typeof draft, 'title' | 'content' | 'tags'>>) {
    setMessage('')
    change(fields)
  }
  const setContent = (content: string) => editFields({ content })
  const setTitle = (title: string) => editFields({ title })
  const setTags = (tags: string[]) => editFields({ tags })
  const { query, setQuery, filteredNotes, isSearching } = useNoteSearch(notes, getNote)
  // キーワード検索の結果にタグ絞り込みを重ねる (両方指定時は AND 条件)
  const visibleNotes = sortNotes(
    selectedTag
      ? filteredNotes.filter(note => (note.tags ?? []).includes(selectedTag))
      : filteredNotes,
    sortKey
  )

  // 並び順はこの端末の表示設定として localStorage に保持する
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SORT_STORAGE_KEY)
      if (isNoteSortKey(saved)) {
        setSortKey(saved)
      }
    } catch {
      // ストレージが使えない環境では既定の並び順のまま
    }
  }, [])

  function handleSortChange(value: string) {
    if (!isNoteSortKey(value)) return
    setSortKey(value)
    try {
      window.localStorage.setItem(SORT_STORAGE_KEY, value)
    } catch {
      // 保存できなくても今回の表示には反映済み
    }
  }

  // Handle OAuth callback
  useEffect(() => {
    if (!searchParams) return
    
    const code = searchParams.get('code')
    const state = searchParams.get('state')
    
    if (code && state) {
      setIsProcessingCallback(true)
      setMessage('Processing OAuth callback...')
      
      // AWS Amplify handles the OAuth callback automatically
      // We just need to clean up the URL after processing
      const OAUTH_CALLBACK_TIMEOUT_MS =
        typeof process !== 'undefined' && process.env.NEXT_PUBLIC_OAUTH_CALLBACK_TIMEOUT
          ? parseInt(process.env.NEXT_PUBLIC_OAUTH_CALLBACK_TIMEOUT, 10)
          : 3000;
      
      const timer = setTimeout(() => {
        // Clean up URL parameters
        window.history.replaceState({}, '', window.location.pathname)
        setIsProcessingCallback(false)
        setMessage('')
      }, OAUTH_CALLBACK_TIMEOUT_MS)
      
      return () => clearTimeout(timer)
    }
  }, [searchParams])

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setSwitching(true)
    try {
      if (!await save(true)) return
      open()
      setView('edit')
      setMessage(editingNote ? 'ノートを更新しました！' : isLocal ? 'ノートを保存しました（ローカル保存）' : 'ノートを保存しました！')
    } finally {
      setSwitching(false)
    }
  }

  async function handleEditNote(noteId: string) {
    setSwitching(true)
    try {
      if (!await save()) return
      const note = await getNote(noteId)
      if (note) {
        open(note)
        setMessage('')
      } else {
        setMessage('ノートの読み込みに失敗しました。')
      }
    } finally {
      setSwitching(false)
    }
  }

  async function handleTogglePin(noteId: string, pinned: boolean) {
    if (pinningNoteIds.has(noteId)) return
    setPinningNoteIds(prev => new Set(prev).add(noteId))
    try {
      await updateNote(noteId, { pinned: !pinned })
    } catch (err) {
      setMessage('ピン留めの変更に失敗しました。もう一度お試しください。')
    } finally {
      setPinningNoteIds(prev => {
        const next = new Set(prev)
        next.delete(noteId)
        return next
      })
    }
  }

  function handleDeleteNote(noteId: string) {
    setPendingDeleteNoteId(noteId)
    setShowDeleteModal(true)
  }

  async function confirmDeleteNote() {
    if (!pendingDeleteNoteId) return
    setShowDeleteModal(false)
    setSwitching(true)
    try {
      if (!await save()) return
      await deleteNote(pendingDeleteNoteId)
      setMessage('ノートを削除しました。')
      // Optionally clear edit state if the deleted note was being edited
      if (editingNote === pendingDeleteNoteId) {
        open()
      }
    } catch (err) {
      setMessage('削除に失敗しました。もう一度お試しください。')
    } finally {
      setSwitching(false)
      setPendingDeleteNoteId(null)
    }
  }

  function cancelDeleteNote() {
    setShowDeleteModal(false)
    setPendingDeleteNoteId(null)
  }

  async function afterSave(action: () => void | Promise<void>, allowLeaveOnFailure = false) {
    setSwitching(true)
    try {
      const saved = await save()
      if (saved || (allowLeaveOnFailure && window.confirm('ノートを保存できませんでした。未保存の内容が失われる可能性があります。続行しますか？'))) {
        await action()
      }
    } finally {
      setSwitching(false)
    }
  }

  function handleNewNote() {
    void afterSave(() => {
      open()
      setView('edit')
      setMessage('')
    })
  }

  return (
    <div className={view === 'live' ? 'max-w-6xl mx-auto' : 'max-w-4xl mx-auto'}>
      {/* OAuth Callback Processing Message */}
      {isProcessingCallback && (
        <div className="mb-6 p-4 bg-blue-50 border-l-4 border-blue-400 text-blue-700">
          <p className="flex items-center">
            <span className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-400 mr-2"></span>
            Processing OAuth authentication...
          </p>
        </div>
      )}

      {/* Header */}
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold">SimpleNotebook</h1>
          {isLocal && (
            <p className="text-sm text-orange-600 dark:text-orange-400">
              開発モード - ローカルストレージ使用中
            </p>
          )}
        </div>
        <div className="flex items-center space-x-4">
          <div className="text-right">
            <UserDisplay />
            {user?.signInDetails?.loginId && (
              <div className="text-xs text-gray-500">
                {user.signInDetails.loginId}
              </div>
            )}
          </div>
          <div className="flex items-center space-x-2">
            <ThemeToggle />
            <button
              onClick={() => afterSave(() => router.push('/settings'), true)}
              disabled={isSaving}
              className="text-sm text-gray-600 hover:text-gray-800 dark:text-gray-300 dark:hover:text-gray-100 underline"
            >
              設定
            </button>
            <button
              onClick={() => afterSave(signOut, true)}
              disabled={isSaving}
              className="text-sm text-blue-500 hover:text-blue-700 dark:hover:text-blue-400"
            >
              サインアウト
            </button>
          </div>
        </div>
      </div>

      {/* Notes List */}
      <div className={view === 'live' ? 'grid grid-cols-1 gap-6' : 'grid grid-cols-1 lg:grid-cols-2 gap-6'}>
        {/* New Note Form */}
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="text-xl font-semibold">
              {editingNote ? 'ノートを編集' : '新規ノート'}
            </h2>
            {editingNote && (
              <button
                onClick={handleNewNote}
                disabled={isSaving}
                className="text-sm text-gray-500 hover:text-gray-700"
              >
                新しいノート
              </button>
            )}
          </div>
          <form onSubmit={handleSubmit}>
            <fieldset disabled={!ready || switching} className="min-w-0 space-y-4">
              <input
                type="text"
                className="w-full border dark:border-gray-600 rounded p-2 bg-white dark:bg-gray-800"
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="ノートのタイトル"
                // API の上限(200 文字。超えると 413)に合わせる
                maxLength={200}
              />
              <TagInput tags={tags} onChange={setTags} />
              <div className={view === 'live' ? 'grid gap-2 md:grid-cols-2' : ''}>
                <div className="flex flex-wrap gap-1 mb-1 md:col-span-2" role="group" aria-label="エディタ表示切り替え">
                  {editorViews.map(option => (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={view === option.value}
                      onClick={() => setView(option.value)}
                      className={`text-xs px-3 py-1 rounded border dark:border-gray-600 ${
                        view === option.value
                          ? 'bg-white dark:bg-gray-800 font-medium'
                          : 'bg-gray-100 dark:bg-gray-700 text-gray-500 dark:text-gray-400'
                      }`}
                      data-testid={`tab-${option.value}`}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
                {view !== 'preview' && (
                  <MarkdownEditor value={content} onChange={setContent} />
                )}
                {view !== 'edit' && <MarkdownPreview content={content} />}
              </div>
              <button
                type="submit"
                disabled={isSaving || isProcessingCallback}
                className="bg-blue-500 text-white px-4 py-2 rounded disabled:bg-gray-400"
              >
                {failed ? '保存を再試行' : isSaving ? '保存中...' : editingNote ? '更新' : '保存'}
              </button>
              {conflict && (
                <button type="button" onClick={saveCopy} disabled={isSaving}
                  className="ml-3 text-sm text-blue-600 underline dark:text-blue-400">
                  この内容を別のノートに保存
                </button>
              )}
              <span role="status" className="ml-3 text-sm text-gray-600 dark:text-gray-300">
                {conflict ? '同じ項目に別の変更があります。入力内容は下書きに残っています。'
                  : failed ? '保存に失敗しました。'
                  : saving ? '保存中…' : draft.dirty ? '未保存の変更' : editingNote ? '保存済み' : ''}
              </span>
              {message && (
                <p className={`text-sm ${message.includes('失敗') ? 'text-red-600' : 'text-green-600'}`}>
                  {message}
                </p>
              )}
            </fieldset>
          </form>
        </div>

        {/* Notes List */}
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <h2 className="text-xl font-semibold">保存されたノート</h2>
            <button
              onClick={fetchNotes}
              className="text-sm text-blue-500 hover:text-blue-700 dark:hover:text-blue-400"
            >
              更新
            </button>
          </div>

          <SearchBox value={query} onChange={setQuery} />

          <div className="flex justify-end">
            <label className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
              並び順
              <select
                value={sortKey}
                onChange={e => handleSortChange(e.target.value)}
                className="border dark:border-gray-600 rounded px-2 py-1 bg-white dark:bg-gray-800"
                data-testid="note-sort"
              >
                {NOTE_SORT_OPTIONS.map(option => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {selectedTag && (
            <div className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-300">
              <span>タグで絞り込み:</span>
              <button
                type="button"
                onClick={() => setSelectedTag(null)}
                aria-label={`タグ「${selectedTag}」の絞り込みを解除`}
                className="inline-flex items-center gap-1 text-xs bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200 rounded-full px-2 py-0.5 hover:bg-blue-200 dark:hover:bg-blue-800"
                data-testid="active-tag-filter"
              >
                {selectedTag} ✕
              </button>
            </div>
          )}

          {loading && (
            <div className="text-center text-gray-500 dark:text-gray-400">
              ノートを読み込み中...
            </div>
          )}

          {error && (
            <div className="text-red-600 dark:text-red-400 text-sm">
              エラー: {error}
            </div>
          )}

          {notes.length === 0 && !loading && (
            <div className="text-gray-500 dark:text-gray-400 text-center">
              まだノートがありません
            </div>
          )}

          {notes.length > 0 && filteredNotes.length === 0 && isSearching && (
            <div className="text-gray-500 dark:text-gray-400 text-center" data-testid="search-no-results">
              「{query}」に一致するノートはありません
            </div>
          )}

          {notes.length > 0 && filteredNotes.length > 0 && visibleNotes.length === 0 && selectedTag && (
            <div className="text-gray-500 dark:text-gray-400 text-center" data-testid="tag-no-results">
              タグ「{selectedTag}」のノートはありません
            </div>
          )}

          <div className="space-y-2 max-h-96 overflow-y-auto">
            {visibleNotes.map((note) => (
              <div
                key={note.id}
                className={`border rounded p-3 hover:bg-gray-50 dark:hover:bg-gray-800 ${
                  note.pinned
                    ? 'border-amber-300 bg-amber-50/50 dark:border-amber-700 dark:bg-amber-900/10'
                    : 'dark:border-gray-700'
                }`}
                data-testid="note-card"
                data-pinned={note.pinned}
              >
                <div className="flex justify-between items-start">
                  <button
                    type="button"
                    onClick={() => handleTogglePin(note.id, note.pinned)}
                    disabled={isSaving || pinningNoteIds.has(note.id)}
                    aria-pressed={note.pinned}
                    aria-label={note.pinned ? 'ピン留めを解除' : 'ピン留め'}
                    title={note.pinned ? 'ピン留めを解除' : 'ピン留め'}
                    className={`mr-2 text-sm leading-none ${note.pinned ? '' : 'opacity-30 grayscale hover:opacity-70'}`}
                    data-testid="pin-toggle"
                  >
                    📌
                  </button>
                  <div className="flex-1">
                    <h3 className="font-medium text-sm">{note.title}</h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      作成: {new Date(note.createdAt).toLocaleDateString('ja-JP')}
                      {note.updatedAt !== note.createdAt && (
                        <span className="ml-2">
                          更新: {new Date(note.updatedAt).toLocaleDateString('ja-JP')}
                        </span>
                      )}
                    </p>
                    {(note.tags ?? []).length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {(note.tags ?? []).map(tag => (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => setSelectedTag(tag)}
                            aria-label={`タグ「${tag}」で絞り込み`}
                            className="text-xs bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200 rounded-full px-2 py-0.5 hover:bg-blue-200 dark:hover:bg-blue-800"
                            data-testid="note-tag"
                          >
                            {tag}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex space-x-2 ml-2">
                    <button
                      onClick={() => handleEditNote(note.id)}
                      className="text-xs text-blue-500 hover:text-blue-700 px-2 py-1 rounded border border-blue-200 hover:border-blue-300"
                      disabled={isSaving}
                    >
                      編集
                    </button>
                    <button
                      onClick={() => handleDeleteNote(note.id)}
                      className="text-xs text-red-500 hover:text-red-700 px-2 py-1 rounded border border-red-200 hover:border-red-300"
                      disabled={isSaving}
                    >
                      削除
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white dark:bg-gray-800 rounded-lg p-6 max-w-sm mx-4">
            <h3 className="text-lg font-semibold mb-4">ノートを削除</h3>
            <p className="text-gray-600 dark:text-gray-300 mb-6">このノートを削除しますか？この操作は元に戻せません。</p>
            <div className="flex justify-end space-x-3">
              <button
                onClick={cancelDeleteNote}
                className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800 dark:text-gray-300 dark:hover:text-gray-100"
              >
                キャンセル
              </button>
              <button
                onClick={confirmDeleteNote}
                className="px-4 py-2 text-sm bg-red-500 text-white rounded hover:bg-red-600"
              >
                削除
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default function NewNotePage() {
  return (
    <Suspense fallback={
      <div className="max-w-4xl mx-auto">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500 mx-auto"></div>
          <p className="mt-2 text-gray-600">Loading...</p>
        </div>
      </div>
    }>
      <NewNotePageContent />
    </Suspense>
  )
}
