import { useEffect, useRef } from 'react'
import { Copy, Pencil, Trash2 } from 'lucide-react'
import { showError, useUIStore } from '../stores/uiStore'
import { useHighlightStore } from '../stores/highlightStore'
import { useBookmarkStore } from '../stores/bookmarkStore'
import { Swatches } from './FloatingColorPicker/FloatingColorPicker'

function close() {
  useUIStore.setState({ menu: null })
}

export default function AnnotationMenu() {
  const menu = useUIStore(s => s.menu)
  const { highlights, updateHighlightColor, removeHighlight } = useHighlightStore()
  const { bookmarks, removeBookmark } = useBookmarkStore()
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
  return (
    <div ref={panel} className="popover !fixed z-50 w-[188px]" style={{
      left: Math.min(x, innerWidth - 196), top: Math.min(y, innerHeight - (highlight ? 146 : 96)),
    }}>
      {highlight && <>
        <Swatches selectedColor={highlight.color} onColorSelect={color => { updateHighlightColor(id, color); close() }} />
        <hr />
        <button className="menu-item" onClick={() => {
          navigator.clipboard.writeText(highlight.text).catch(showError)
          close()
        }}><Copy />Copy text</button>
      </>}
      {bookmark && (
        <button className="menu-item" onClick={() => useUIStore.setState({ editor: bookmark, menu: null })}>
          <Pencil />Edit bookmark
        </button>
      )}
      <button className="menu-item text-red-600" onClick={() => {
        if (bookmark) removeBookmark(id)
        if (highlight) removeHighlight(id)
        close()
      }}><Trash2 />Delete {type}</button>
    </div>
  )
}
