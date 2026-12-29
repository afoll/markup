import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Bookmark, ChevronDown, ChevronRight, Ellipsis, FolderPlus, ListChecks, Plus, X } from 'lucide-react'
import { bookmarkTitleStyle, useBookmarkStore } from '../../stores/bookmarkStore'
import { newBookmark, newHeading, openMenu, notify } from '../../stores/uiStore'
import { useViewStore } from '../../stores/viewStore'
import { modifier } from '../../hooks/useKeyboardShortcuts'
import { headingChoices, visibleTree } from '../../lib/bookmarkTree'
import { FoldAll, TreeSearch } from './TreeTools'
import type { Bookmark as Entry } from '../../types'

function reveal(list: HTMLDivElement | null, id: string) {
  requestAnimationFrame(() => {
    list?.querySelector(`[data-bookmark-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'nearest' })
  })
}

function indexTree(items: Entry[]) {
  const children = new Map<string | undefined, string[]>()
  const counts = new Map<string | undefined, number>()
  for (const { parentId, id } of items) {
    const siblings = children.get(parentId) ?? []
    siblings.push(id)
    children.set(parentId, siblings)
  }
  for (let i = items.length - 1; i >= 0; i--) {
    const { parentId, id, kind } = items[i]
    const total = kind === 'heading' ? counts.get(id) ?? 0 : 1
    counts.set(parentId, (counts.get(parentId) ?? 0) + total)
  }
  return { children, counts }
}

export default function BookmarksView() {
  const { bookmarks, moveBookmarks, updateBookmark, collapseAll } = useBookmarkStore()
  const [query, setQuery] = useState('')
  const [source, setSource] = useState('')
  const [over, setOver] = useState('')
  const [selection, setSelection] = useState<Set<string> | null>(null)
  const [anchor, setAnchor] = useState('')
  const list = useRef<HTMLDivElement>(null)

  // A new heading can land hundreds of rows away. Reveal it after the
  // dialog closes. Cancelling the dialog keeps a bulk selection intact.
  useEffect(() => useBookmarkStore.subscribe((state, previous) => {
    if (!state.isDirty || state.bookmarks.size <= previous.bookmarks.size) return
    const added = [...state.bookmarks.keys()].find(id => !previous.bookmarks.has(id))
    if (!added) return
    setQuery('')
    setSelection(null)
    setAnchor('')
    reveal(list.current, added)
  }), [])

  const items = [...bookmarks.values()]
  const { children, counts } = indexTree(items)
  const rows = visibleTree(items, query)
  const filtering = !!query.trim()
  const headings = items.filter(item => item.kind === 'heading')
  const visible = rows.filter(row => !row.item.kind).map(row => row.item.id)
  const selected = selection ? [...selection].filter(id => bookmarks.has(id)) : []
  const all = visible.length > 0 && visible.every(id => selection?.has(id))

  function select(ids: string[], checked: boolean) {
    const next = new Set(selection)
    for (const id of ids) {
      if (checked) next.add(id)
      else next.delete(id)
    }
    setSelection(next)
  }
  function toggle(id: string, range: boolean) {
    const start = visible.indexOf(anchor)
    const end = visible.indexOf(id)
    const ids = range && start >= 0 ? visible.slice(Math.min(start, end), Math.max(start, end) + 1) : [id]
    select(ids, !selection?.has(id))
    setAnchor(id)
  }
  function finish() {
    setSelection(null)
    setAnchor('')
  }

  return (
    <section className="min-h-0 flex flex-col flex-1 animate-fade-in">
      <div className="flex items-center mx-3 mt-1 mb-2 h-8 shrink-0">
        <h2 className="ml-1 mr-auto text-[13px] truncate font-semibold">
          {selection ? `${selected.length} selected` : <>Bookmarks <span className="text-gray-500 font-normal">{counts.get(undefined) ?? 0}</span></>}
        </h2>
        {!filtering && headings.length > 0 &&
          <FoldAll folded={headings.every(h => h.collapsed)} onChange={collapseAll} />}
        {selection ? (
          <button className="tool !w-7" title="Cancel selection" aria-label="Cancel selection" onClick={finish}><X /></button>
        ) : <>
          {!!counts.get(undefined) && <button className="tool !w-7" title="Select bookmarks" aria-label="Select bookmarks"
            onClick={() => setSelection(new Set())}><ListChecks /></button>}
          <button className="tool !w-7" title="New heading" aria-label="New heading" onClick={() => newHeading()}><FolderPlus /></button>
          <button className="tool !w-7" title="New bookmark" aria-label="New bookmark" onClick={() => newBookmark()}><Plus /></button>
        </>}
      </div>
      <TreeSearch name="bookmarks" query={query} setQuery={setQuery} />
      {selection && (
        <div className="mx-3 mb-2 text-xs space-y-2">
          <div className="flex items-center justify-between">
            <label className="flex gap-1.5 items-center">
              <input type="checkbox" checked={all} disabled={!visible.length} onChange={() => select(visible, !all)} />
              Select visible
            </label>
            <button className="flex gap-1 items-center text-action" disabled={!selected.length} onClick={() => newHeading(undefined, selected)}>
              <FolderPlus size={14} />New heading
            </button>
          </div>
          {headings.length > 0 &&
            <select className="field !text-xs !py-1.5" aria-label="Move selected bookmarks" value=""
              disabled={!selected.length} onChange={e => {
                moveBookmarks(selected, e.target.value === 'root' ? undefined : e.target.value)
                notify(`Moved ${selected.length} bookmark${selected.length === 1 ? '' : 's'}`)
                finish()
              }}>
              <option value="" disabled>Move to…</option>
              <option value="root">Top level</option>
              {headingChoices(items).map(({ id, path }) => <option key={id} value={id}>{path}</option>)}
            </select>}
        </div>
      )}
      <div ref={list} className="overflow-y-auto px-2 pb-4">
        {!rows.length && (
          <div className="text-sm text-gray-500 text-center mx-4 mt-20">
            <Bookmark size={27} className="mx-auto mb-3" />
            {filtering ? 'No matches' : <>
              <p className="font-medium text-gray-700">No bookmarks yet</p>
              <p className="mt-1 text-xs leading-relaxed">Press {modifier}+B to bookmark a page.</p>
              <button className="text-xs text-action mt-2" onClick={() => newHeading()}>Create a heading</button>
            </>}
          </div>
        )}
        {rows.map(({ item, depth }) => {
          const { id, parentId, pageNum, title } = item
          const heading = item.kind === 'heading'
          const siblings = children.get(parentId)!
          const index = siblings.indexOf(id)
          const movable = !filtering && !selection
          const open = filtering || !item.collapsed
          const date = new Date(item.timestamp)
          const menu = (e: React.MouseEvent) => openMenu('bookmark', id, e)
          const chosen = selection?.has(id)
          const activate = (e: React.MouseEvent) => {
            if (heading) updateBookmark(id, { collapsed: open })
            else if (selection) toggle(id, e.shiftKey)
            else useViewStore.getState().goToPosition(pageNum, item.fraction ?? 0)
          }
          return (
            <article key={id} data-bookmark-id={id} draggable={movable} onContextMenu={menu}
              onDragStart={e => { setSource(id); e.dataTransfer.setData('text/plain', id) }}
              onDragOver={e => { if (source && source !== id) { e.preventDefault(); setOver(id) } }}
              onDragEnd={() => { setSource(''); setOver('') }}
              onDrop={e => {
                if (!source || source === id) return
                e.preventDefault()
                e.stopPropagation()
                if (heading) moveBookmarks([source], id)
                else moveBookmarks([source], parentId, siblings.indexOf(source) >= 0 && siblings.indexOf(source) < index ? siblings[index + 1] : id)
              }}
              style={{ marginLeft: Math.min(depth, 6) * 12 }}
              className={`group flex items-start rounded-lg border border-transparent hover:bg-surface focus-within:bg-surface
                ${over === id ? '!border-blue-400' : ''} ${chosen ? 'bg-active' : heading ? 'bg-hover my-1' : ''}`}>
              {selection && !heading && <input type="checkbox" className="mt-3 ml-2" aria-label={`Select ${title}`}
                checked={chosen} onChange={e => toggle(id, (e.nativeEvent as MouseEvent).shiftKey)} />}
              {heading ? (
                <button className="flex items-center text-left text-[13px] min-w-0 flex-1 gap-1.5 py-2.5 pl-1.5"
                  aria-expanded={open} aria-label={title} title={filtering ? 'Show this heading' : title}
                  onClick={filtering ? () => {
                    setQuery('')
                    updateBookmark(id, { collapsed: false })
                    reveal(list.current, id)
                  } : activate}>
                  {open ? <ChevronDown className="shrink-0" size={15} /> : <ChevronRight className="shrink-0" size={15} />}
                  <span className="break-words min-w-0" style={bookmarkTitleStyle(item)}>{title}</span>
                  <span className="text-xs text-gray-500 ml-auto">{counts.get(id) ?? 0}</span>
                </button>
              ) : (
                <button className="flex-1 text-left min-w-0 py-2.5 px-2 text-[13px] break-words" onClick={activate} title={title}>
                  <div className="flex gap-1.5 items-center text-xs text-gray-500 mb-1" title={date.toLocaleString()}>
                    <Bookmark size={12} className="fill-current text-marker shrink-0" />
                    Page {pageNum} · {date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
                  </div>
                  <p style={bookmarkTitleStyle(item)} className="line-clamp-2">{title}</p>
                  {item.note && <p className="text-xs text-gray-500 mt-1 line-clamp-3 whitespace-pre-wrap">{item.note}</p>}
                </button>
              )}
              {!selection && <div className="flex flex-col py-1">
                <button className="tool" aria-label={heading ? 'Heading options' : 'Bookmark options'} onClick={menu}><Ellipsis /></button>
                {!heading && movable && siblings.length > 1 && <div className="flex opacity-0 group-hover:opacity-100 group-focus-within:opacity-100">
                  <button className="tool !w-4 !h-5" aria-label="Move up" disabled={!index} onClick={() => moveBookmarks([id], parentId, siblings[index - 1])}><ArrowUp /></button>
                  <button className="tool !w-4 !h-5" aria-label="Move down" disabled={index === siblings.length - 1} onClick={() => moveBookmarks([id], parentId, siblings[index + 2])}><ArrowDown /></button>
                </div>}
              </div>}
            </article>
          )
        })}
      </div>
    </section>
  )
}
