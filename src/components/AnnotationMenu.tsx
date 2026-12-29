import { useEffect, useRef } from 'react'
import { ArrowDown, ArrowUp, BookmarkPlus, Copy, FolderPlus, Pencil, Trash2 } from 'lucide-react'
import { editComment, newBookmark, newHeading, notify, showError, useUIStore } from '../stores/uiStore'
import { useCommentStore } from '../stores/commentStore'
import BookmarkFormat from './BookmarkFormat'
import { useHighlightStore } from '../stores/highlightStore'
import { useBookmarkStore } from '../stores/bookmarkStore'
import { Swatches } from './FloatingColorPicker/FloatingColorPicker'
import { markStyles, textMarkTools } from './textMarkTools'

function close() {
  useUIStore.setState({ menu: null })
}

export default function AnnotationMenu() {
  const menu = useUIStore(s => s.menu)
  const { highlights, updateHighlight, removeHighlight } = useHighlightStore()
  const { bookmarks, moveBookmarks, removeBookmark, updateBookmark } = useBookmarkStore()
  const { comments, removeComment } = useCommentStore()
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menu) return
    const outside = (event: Event) => {
      if (!panel.current?.contains(event.target as Node)) close()
    }
    panel.current?.querySelector('button')?.focus()
    document.addEventListener('pointerdown', outside)
    document.addEventListener('scroll', outside, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('scroll', outside, true)
      window.removeEventListener('resize', close)
    }
  }, [menu])
  if (!menu) return null
  const { type, id, x, y } = menu
  const highlight = type === 'highlight' ? highlights.get(id) : undefined
  const bookmark = type === 'bookmark' ? bookmarks.get(id) : undefined
  const comment = type === 'comment' ? comments.get(id) : undefined
  const heading = bookmark?.kind === 'heading'
  const siblings = heading ? [...bookmarks.values()].filter(b => b.parentId === bookmark.parentId) : []
  const index = siblings.findIndex(b => b.id === id)
  const width = bookmark ? 272 : 188
  return (
    <div ref={panel} className="popover !fixed z-50" style={{
      width, left: Math.min(x, innerWidth - width - 8), top: Math.min(y, innerHeight - (highlight ? 186 : heading ? 315 : bookmark ? 150 : 96)),
    }}>
      {highlight && <>
        <div className="flex gap-1 mb-1" role="group" aria-label="Text mark style">
          {markStyles.map(style => {
            const { label, Icon } = textMarkTools[style]
            return <button key={style} className="tool flex-1" title={label} aria-label={label}
              aria-pressed={highlight.style === style} onClick={() => { updateHighlight(id, { style }); close() }}><Icon /></button>
          })}
        </div>
        <Swatches selectedColor={highlight.color} markStyle={highlight.style}
          onColorSelect={color => { updateHighlight(id, { color }); close() }} />
        <hr />
        <button className="menu-item" onClick={() => {
          navigator.clipboard.writeText(highlight.text).catch(showError)
          close()
        }}><Copy />Copy text</button>
      </>}
      {bookmark && <>
        <BookmarkFormat value={bookmark} change={patch => updateBookmark(id, patch)} />
        <hr />
        <button className="menu-item" onClick={() => useUIStore.setState({ editor: bookmark, menu: null })}>
          <Pencil />Edit {heading ? 'heading' : 'bookmark'}
        </button>
        {heading && <>
          <button className="menu-item" onClick={() => newBookmark(id)}><BookmarkPlus />Add bookmark here</button>
          <button className="menu-item" onClick={() => newHeading(id)}><FolderPlus />New subheading</button>
          {siblings.length > 1 && <>
            <button className="menu-item" disabled={!index} onClick={() => {
              moveBookmarks([id], bookmark.parentId, siblings[index - 1]?.id)
              close()
            }}><ArrowUp />Move up</button>
            <button className="menu-item" disabled={index === siblings.length - 1} onClick={() => {
              moveBookmarks([id], bookmark.parentId, siblings[index + 2]?.id)
              close()
            }}><ArrowDown />Move down</button>
          </>}
        </>}
      </>}
      {comment && <button className="menu-item" onClick={() => editComment(comment)}><Pencil />Edit comment</button>}
      <button className="menu-item text-danger" onClick={() => {
        if (bookmark) removeBookmark(id)
        if (heading) notify('Heading removed. Its contents were kept.')
        if (highlight) removeHighlight(id)
        if (comment) removeComment(id)
        close()
      }}><Trash2 />{heading ? 'Remove heading only' : 'Delete ' + (highlight?.style ?? type)}</button>
    </div>
  )
}
