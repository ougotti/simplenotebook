'use client'

import { useRef, type KeyboardEvent } from 'react'

const formats = [
  { label: '見出し', symbol: 'H₂', prefix: '## ', sample: '見出し' },
  { label: '太字', symbol: 'B', marker: '**', sample: '太字' },
  { label: '斜体', symbol: '𝑖', marker: '*', sample: '斜体' },
  { label: '箇条書き', symbol: '• ≡', prefix: '- ', sample: '項目' },
  { label: '引用', symbol: '❝', prefix: '> ', sample: '引用' },
] as const

type Format = typeof formats[number]

export default function MarkdownEditor({ value, onChange }: {
  value: string
  onChange: (value: string) => void
}) {
  const input = useRef<HTMLTextAreaElement>(null)

  function apply(format: Format) {
    const field = input.current
    if (!field) return
    field.focus()
    let start = field.selectionStart
    let end = field.selectionEnd
    let selected = value.slice(start, end)
    let replacement: string
    let offset: number

    if ('prefix' in format) {
      // A selection ending at the start of a line excludes that line.
      if (end > start && value[end - 1] === '\n') end -= 1
      start = value.slice(0, start).lastIndexOf('\n') + 1
      selected = value.slice(start, end)
      const lineHasText = value.slice(end).split('\n', 1)[0].length > 0
      const lines = selected || (lineHasText ? '' : format.sample)
      replacement = lines.replace(/^/gm, format.prefix)
      offset = format.prefix.length
    } else {
      replacement = format.marker + (selected || format.sample) + format.marker
      offset = format.marker.length
    }

    field.setSelectionRange(start, end)
    // Native insertion keeps the edit in the browser's textarea undo history.
    if (!document.execCommand('insertText', false, replacement)) {
      field.setRangeText(replacement, start, end)
      onChange(field.value)
    }
    const selectionEnd = 'marker' in format ? replacement.length - offset : replacement.length
    field.setSelectionRange(start + offset, start + selectionEnd)
  }

  function shortcut(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.nativeEvent.isComposing) return
    const key = event.key.toLowerCase()
    if (key !== 'b' && key !== 'i') return
    event.preventDefault()
    apply(key === 'b' ? formats[1] : formats[2])
  }

  return (
    <div className="overflow-hidden rounded-lg border border-gray-300 bg-white focus-within:ring-2 focus-within:ring-blue-500 dark:border-gray-600 dark:bg-gray-800">
      <div role="group" aria-label="Markdown書式" className="flex items-center gap-1 border-b bg-gray-50 px-2 py-1 dark:border-gray-600 dark:bg-gray-900">
        {formats.map(format => (
          <button key={format.label} type="button" title={format.label} aria-label={format.label}
            onMouseDown={event => event.preventDefault()} onClick={() => apply(format)}
            className="min-w-9 rounded px-2 py-1 font-semibold hover:bg-gray-200 focus-visible:ring-2 dark:hover:bg-gray-700">
            {format.symbol}
          </button>
        ))}
      </div>
      <textarea ref={input} aria-label="ノートの本文" placeholder="Markdownを書いてください..."
        value={value} onChange={event => onChange(event.target.value)} onKeyDown={shortcut}
        className="block h-64 w-full resize-y bg-transparent px-4 py-3 font-mono text-base leading-7 outline-none sm:text-sm sm:leading-7" />
    </div>
  )
}
