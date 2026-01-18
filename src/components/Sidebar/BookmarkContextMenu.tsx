import { useEffect, useRef } from 'react'
import type { Bookmark } from '../../types'
import { useBookmarkStore } from '../../stores/bookmarkStore'

interface BookmarkContextMenuProps {
  bookmark: Bookmark
  position: { x: number; y: number }
  onClose: () => void
}

function BookmarkContextMenu({ bookmark, position, onClose }: BookmarkContextMenuProps) {
  const { removeBookmark } = useBookmarkStore()
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose()
      }
    }

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('keydown', handleEscape)

    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('keydown', handleEscape)
    }
  }, [onClose])

  const handleDelete = () => {
    if (confirm(`Delete bookmark "${bookmark.title}"?`)) {
      removeBookmark(bookmark.id)
    }
    onClose()
  }

  const handleCopyPage = () => {
    navigator.clipboard.writeText(`Page ${bookmark.pageNum}`)
    onClose()
  }

  const handleCopyWithTitle = () => {
    navigator.clipboard.writeText(`Page ${bookmark.pageNum}: ${bookmark.title}`)
    onClose()
  }

  return (
    <div
      ref={menuRef}
      className="fixed bg-white border border-gray-200 rounded-lg shadow-lg py-1 z-50 min-w-[180px] animate-scale-in"
      style={{
        left: `${position.x}px`,
        top: `${position.y}px`
      }}
      role="menu"
      aria-label="Bookmark actions"
    >
      <button
        onClick={handleCopyPage}
        className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 flex items-center gap-2 transition-colors"
        role="menuitem"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
          />
        </svg>
        Copy Page
      </button>

      <button
        onClick={handleCopyWithTitle}
        className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-gray-100 flex items-center gap-2 transition-colors"
        role="menuitem"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z"
          />
        </svg>
        Copy with Title
      </button>

      <div className="border-t border-gray-200 my-1" />

      <button
        onClick={handleDelete}
        className="w-full px-4 py-2 text-left text-sm text-red-600 hover:bg-red-50 flex items-center gap-2 transition-colors"
        role="menuitem"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
          />
        </svg>
        Delete
      </button>
    </div>
  )
}

export default BookmarkContextMenu
