import { useState } from 'react'
import { Ellipsis, Highlighter, MessageSquareText, Plus, Search } from 'lucide-react'
import { colors, useHighlightStore } from '../../stores/highlightStore'
import { lineColors } from '../../lib/highlightColors'
import { markStyles, textMarkTools } from '../textMarkTools'
import { useCommentStore } from '../../stores/commentStore'
import { useViewStore } from '../../stores/viewStore'
import { openMenu } from '../../stores/uiStore'
import { modifier } from '../../hooks/useKeyboardShortcuts'
import { startComment } from '../../hooks/useTextSelection'
import type { Highlight, PageComment } from '../../types'

function jump(item: Highlight | PageComment) {
  const { goToRect } = useViewStore.getState()
  if ('x' in item) {
    goToRect(item.pageNum, { x: item.x, y: item.y, width: 0, height: 0 })
    useCommentStore.setState({ selectedId: item.id })
    setTimeout(() => {
      if (useCommentStore.getState().selectedId === item.id) useCommentStore.setState({ selectedId: null })
    }, 2000)
  } else {
    useHighlightStore.getState().setSelectedHighlight(item.id)
    goToRect(item.pageNum, item.rects[0])
    setTimeout(() => {
      const store = useHighlightStore.getState()
      if (store.selectedHighlightId === item.id) store.setSelectedHighlight(null)
    }, 1600)
  }
}

export default function Annotations({ type }: { type: 'highlights' | 'comments' }) {
  const [query, setQuery] = useState('')
  const [color, setColor] = useState('')
  const [style, setStyle] = useState('')
  const highlights = useHighlightStore(s => s.highlights)
  const comments = useCommentStore(s => s.comments)
  const isComment = type === 'comments'
  const name = type === 'highlights' ? 'text marks' : type
  const term = query.trim().toLowerCase()
  const items = isComment ? [...comments.values()].filter(c => c.text.toLowerCase().includes(term))
      .sort((a, b) => a.pageNum - b.pageNum || b.y - a.y || a.x - b.x)
    : [...highlights.values()].filter(h =>
      (!style || h.style === style) && (!color || h.color === color) && h.text.toLowerCase().includes(term))
      .sort((a, b) => a.pageNum - b.pageNum || b.rects[0]?.y - a.rects[0]?.y)
  const Icon = isComment ? MessageSquareText : Highlighter
  const newLabel = 'New comment'

  return (
    <section className="min-h-0 flex flex-col flex-1 animate-fade-in">
      <div className="flex items-center justify-between mx-3 mt-1 mb-2 h-8">
        {type === 'highlights' ? (
          <select className="bg-transparent text-xs font-medium" aria-label="Filter by style" value={style} onChange={e => setStyle(e.target.value)}>
            <option value="">All marks ({highlights.size})</option>
            {markStyles.map(key => <option value={key} key={key}>{textMarkTools[key].label}</option>)}
          </select>
        ) : <h2 className="ml-1 font-semibold text-sm capitalize">{type} <span className="text-gray-500 ml-1 font-normal">{items.length}</span></h2>}
        {isComment ? <button className="tool" aria-label={newLabel} title={newLabel}
          onClick={() => startComment(null)}><Plus /></button> :
          <select className="bg-transparent text-xs" aria-label="Filter by color" value={color} onChange={e => setColor(e.target.value)}>
            <option value="">All colors</option>
            {Object.keys(colors).map(c => <option value={c} key={c}>{c[0].toUpperCase() + c.slice(1)}</option>)}
          </select>}
      </div>
      <label className="flex items-center mx-3 px-2 gap-2 h-8 shrink-0 rounded-lg mb-2 border border-edge bg-surface focus-within:ring-2 ring-blue-500">
        <Search size={14} className="text-gray-500 shrink-0" />
        <input type="search" placeholder={`Search ${name}`} aria-label={`Search ${name}`}
          value={query} className="min-w-0 flex-1 bg-transparent text-[13px] !outline-none" onChange={e => setQuery(e.target.value)} />
        {type === 'highlights' && (term || style || color) && <span className="text-xs text-gray-500">{items.length}</span>}
      </label>
      <div className="overflow-y-auto px-2 pb-4">
        {!items.length && (
          <div className="text-sm text-gray-500 text-center mx-4 mt-20">
            <Icon size={27} className="mx-auto mb-3" />
            {term || color || style ? 'No matches' : <>
              <p className="font-medium text-gray-700">No {name} yet</p>
              <p className="mt-1 text-xs leading-relaxed">{isComment ? `Press ${modifier}+M, then click a spot on the page.`
                : 'Select text to highlight, underline or strike it through.'}</p>
            </>}
          </div>
        )}
        {items.map(item => {
          const comment = 'x' in item
          const mark = 'rects' in item ? textMarkTools[item.style] : null
          const date = new Date(item.timestamp)
          const label = item.text
          const menu = (e: React.MouseEvent) => openMenu(comment ? 'comment' : 'highlight', item.id, e)
          return (
            <article key={item.id} onContextMenu={menu}
              className="group relative flex rounded-lg items-start hover:bg-surface focus-within:bg-surface border border-transparent">
              <button className="flex-1 text-left min-w-0 py-3 px-2 text-[13px] break-words" onClick={() => jump(item)} title={label}>
                <div className="flex gap-1.5 items-center text-xs text-gray-500 mb-1" title={date.toLocaleString()}>
                  {comment ? <MessageSquareText size={13} className="text-warning" /> :
                    mark && <mark.Icon size={14} strokeWidth={2.5} aria-label={mark.label}
                      color={`light-dark(${lineColors[item.color]}, ${colors[item.color]})`} />}
                  Page {item.pageNum} · {date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                </div>
                <p className="line-clamp-4 whitespace-pre-wrap group-focus-within:line-clamp-none">{label}</p>
              </button>
              <div className="flex flex-col py-1">
                <button className="tool" aria-label={comment ? 'Comment options' : mark?.label + ' options'} onClick={menu}><Ellipsis /></button>
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}
