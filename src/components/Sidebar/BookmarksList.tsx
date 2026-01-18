import { useState } from 'react'
import { useBookmarkStore } from '../../stores/bookmarkStore'
import BookmarkItem from './BookmarkItem'

function BookmarksList() {
  const { bookmarks, reorderBookmarks } = useBookmarkStore()
  const [draggedId, setDraggedId] = useState<string | null>(null)
  const [dragOverId, setDragOverId] = useState<string | null>(null)

  // Convert bookmarks Map to sorted array
  const sortedBookmarks = Array.from(bookmarks.values()).sort((a, b) => a.order - b.order)

  const handleDrop = (draggedId: string | null, targetId: string) => {
    if (!draggedId || draggedId === targetId) return

    // Get current order
    const currentOrder = sortedBookmarks.map(b => b.id)

    // Remove dragged item
    const newOrder = currentOrder.filter(id => id !== draggedId)

    // Find target index and insert
    const targetIndex = newOrder.indexOf(targetId)
    newOrder.splice(targetIndex, 0, draggedId)

    // Update order in store
    reorderBookmarks(newOrder)

    // Reset drag state
    setDraggedId(null)
    setDragOverId(null)
  }

  if (sortedBookmarks.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-gray-400 text-sm px-4">
        <svg
          className="w-12 h-12 mb-2"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.5}
            d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z"
          />
        </svg>
        <p className="text-center">No bookmarks yet</p>
        <p className="text-center mt-1 text-xs">Press Ctrl+B to add one</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-1">
      {sortedBookmarks.map((bookmark) => (
        <BookmarkItem
          key={bookmark.id}
          bookmark={bookmark}
          isDragging={draggedId === bookmark.id}
          isDragOver={dragOverId === bookmark.id}
          onDragStart={() => setDraggedId(bookmark.id)}
          onDragOver={() => setDragOverId(bookmark.id)}
          onDrop={() => handleDrop(draggedId, bookmark.id)}
          onDragEnd={() => {
            setDraggedId(null)
            setDragOverId(null)
          }}
        />
      ))}
    </div>
  )
}

export default BookmarksList
