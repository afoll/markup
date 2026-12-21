import { Bookmark, GalleryVertical, Highlighter } from 'lucide-react'
import { useUIStore } from '../../stores/uiStore'
import Annotations from './Annotations'
import ThumbnailsView from './ThumbnailsView'

const tabs = [
  ['thumbnails', 'Pages', GalleryVertical],
  ['bookmarks', 'Bookmarks', Bookmark],
  ['highlights', 'Highlights', Highlighter],
] as const

export default function Sidebar() {
  const { sidebarTab, setSidebarTab, sidebarWidth, setSidebarWidth } = useUIStore()
  return (
    <aside aria-label="Document sidebar" className="relative h-full shrink-0 flex flex-col bg-[#f8f9fa] border-r border-black/10 animate-slide-in"
      style={{ width: sidebarWidth, maxWidth: '50vw' }}>
      <div className="flex items-center m-3 mb-2 p-0.5 rounded-lg bg-black/[0.055]">
        {tabs.map(([id, label, Icon]) => (
          <button key={id} onClick={() => setSidebarTab(id)} aria-pressed={sidebarTab === id}
            className="flex-1 flex items-center justify-center gap-1.5 h-8 rounded-md text-gray-600 hover:text-black aria-pressed:bg-white aria-pressed:shadow-sm aria-pressed:text-blue-700"
            title={label} aria-label={label}>
            <Icon size={16} />
            {sidebarWidth >= 319 && <span className="text-xs">{label}</span>}
          </button>
        ))}
      </div>
      {sidebarTab === 'thumbnails' ? <ThumbnailsView /> : <Annotations key={sidebarTab} type={sidebarTab} />}
      <div className="absolute -right-1 h-full w-2 cursor-col-resize hover:bg-blue-500/20 z-10"
        role="separator" tabIndex={0} aria-orientation="vertical" aria-label="Resize sidebar"
        aria-valuenow={sidebarWidth} aria-valuemin={225} aria-valuemax={440}
        onPointerDown={e => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={e => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) setSidebarWidth(Math.min(e.clientX, innerWidth / 2))
        }}
        onKeyDown={e => {
          if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return
          e.stopPropagation()
          setSidebarWidth(sidebarWidth + (e.key === 'ArrowLeft' ? -10 : 10))
        }} />
    </aside>
  )
}
