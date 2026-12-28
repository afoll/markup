import { Bookmark, GalleryVertical, Highlighter, MessageSquareText } from 'lucide-react'
import { useUIStore } from '../../stores/uiStore'
import type { Panel } from '../../types'
import Annotations from './Annotations'
import ThumbnailsView from './ThumbnailsView'

const navigation = [
  ['thumbnails', 'Pages', GalleryVertical],
  ['bookmarks', 'Bookmarks', Bookmark],
] as const

const annotations = [
  ['highlights', 'Highlights', Highlighter],
  ['comments', 'Comments', MessageSquareText],
] as const

export default function Sidebar({ side, maxWidth }: { side: Panel, maxWidth: number }) {
  const ui = useUIStore()
  const left = side === 'navigation'
  const tabs = left ? navigation : annotations
  const selected = left ? ui.sidebarTab : ui.annotationsTab
  const width = Math.min(left ? ui.sidebarWidth : ui.annotationsWidth, maxWidth)
  const resize = (value: number) => ui.setPanelWidth(side, Math.min(value, maxWidth))
  return (
    <aside aria-label={left ? 'Document navigation' : 'Annotations'}
      className={`relative h-full shrink-0 flex flex-col bg-[#f8f9fa] border-black/10 ${left ? 'border-r' : 'border-l'} animate-fade-in`}
      style={{ width }} onPointerDown={() => {
        if (ui.activePanel !== side) useUIStore.setState({ activePanel: side })
      }}>
      <div className="flex items-center m-3 mb-2 p-0.5 rounded-lg bg-black/[0.055]">
        {tabs.map(([id, label, Icon]) => (
          <button key={id} onClick={() => ui.setSidebarTab(id)} aria-pressed={selected === id}
            className="flex-1 flex items-center justify-center gap-1.5 h-8 rounded-md text-gray-600 hover:text-black aria-pressed:bg-white aria-pressed:shadow-sm aria-pressed:text-blue-700"
            title={label} aria-label={label}>
            <Icon size={16} />
            <span className="text-xs">{label}</span>
          </button>
        ))}
      </div>
      {selected === 'thumbnails' ? <ThumbnailsView /> : <Annotations key={selected} type={selected} />}
      <div className={`absolute ${left ? '-right-1' : '-left-1'} h-full w-2 cursor-col-resize hover:bg-blue-500/20 z-30`}
        role="separator" tabIndex={0} aria-orientation="vertical" aria-label={`Resize ${side}`}
        aria-valuenow={width} aria-valuemin={225} aria-valuemax={maxWidth}
        onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={e => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) resize(left ? e.clientX : innerWidth - e.clientX)
        }}
        onKeyDown={e => {
          if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return
          e.stopPropagation()
          resize(width + (e.key === 'ArrowLeft' ? -10 : 10) * (left ? 1 : -1))
        }} />
    </aside>
  )
}
