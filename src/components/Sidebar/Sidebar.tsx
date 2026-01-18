import { useUIStore } from '../../stores/uiStore'
import type { SidebarTab } from '../../types'
import BookmarksList from './BookmarksList'
import ThumbnailsView from './ThumbnailsView'

function Sidebar() {
  const { sidebarTab, setSidebarTab, sidebarWidth } = useUIStore()

  const tabs: { id: SidebarTab; label: string }[] = [
    { id: 'thumbnails', label: 'Thumbnails' },
    { id: 'bookmarks', label: 'Bookmarks' },
    { id: 'highlights', label: 'Highlights' },
  ]

  return (
    <div
      className="flex flex-col bg-white border-r border-gray-200 shadow-soft"
      style={{ width: sidebarWidth }}
    >
      {/* Tab Bar */}
      <div className="flex border-b border-gray-200">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setSidebarTab(tab.id)}
            className={`sidebar-tab flex-1 ${
              sidebarTab === tab.id ? 'sidebar-tab-active' : ''
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-auto p-4 animate-fade-in">
        {sidebarTab === 'thumbnails' && <ThumbnailsView />}

        {sidebarTab === 'bookmarks' && <BookmarksList />}

        {sidebarTab === 'highlights' && (
          <div className="text-gray-500 text-sm">
            No highlights yet (Phase 3)
          </div>
        )}
      </div>
    </div>
  )
}

export default Sidebar
