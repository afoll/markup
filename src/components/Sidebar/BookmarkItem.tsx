import { useState, useRef, useEffect } from 'react'
import type { Bookmark } from '../../types'
import { useBookmarkStore } from '../../stores/bookmarkStore'
import { useViewStore } from '../../stores/viewStore'
import BookmarkContextMenu from './BookmarkContextMenu'

interface BookmarkItemProps {
  bookmark: Bookmark
  isDragging: boolean
  isDragOver: boolean
  onDragStart: () => void
  onDragOver: () => void
  onDrop: () => void
  onDragEnd: () => void
}

function BookmarkItem({
  bookmark,
  isDragging,
  isDragOver,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd
}: BookmarkItemProps) {
  const { updateBookmark } = useBookmarkStore()
  const { setPage } = useViewStore()

  const [isEditingTitle, setIsEditingTitle] = useState(false)
  const [isEditingNote, setIsEditingNote] = useState(false)
  const [isNoteExpanded, setIsNoteExpanded] = useState(false)
  const [editTitle, setEditTitle] = useState(bookmark.title)
  const [editNote, setEditNote] = useState(bookmark.note || '')

  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null)

  const titleInputRef = useRef<HTMLInputElement>(null)
  const noteInputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (isEditingTitle && titleInputRef.current) {
      titleInputRef.current.focus()
      titleInputRef.current.select()
    }
  }, [isEditingTitle])

  useEffect(() => {
    if (isEditingNote && noteInputRef.current) {
      noteInputRef.current.focus()
    }
  }, [isEditingNote])

  const handleTitleSave = () => {
    const trimmed = editTitle.trim()
    if (trimmed && trimmed !== bookmark.title) {
      updateBookmark(bookmark.id, { title: trimmed })
    } else {
      setEditTitle(bookmark.title)
    }
    setIsEditingTitle(false)
  }

  const handleNoteSave = () => {
    const trimmed = editNote.trim()
    if (trimmed !== (bookmark.note || '')) {
      updateBookmark(bookmark.id, { note: trimmed || undefined })
    }
    setIsEditingNote(false)
  }

  const handlePageClick = () => {
    setPage(bookmark.pageNum)
  }

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault()
    setContextMenu({ x: e.clientX, y: e.clientY })
  }

  const handleCloseContextMenu = () => {
    setContextMenu(null)
  }

  return (
    <>
      <div
        draggable
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'move'
          onDragStart()
        }}
        onDragOver={(e) => {
          e.preventDefault()
          e.dataTransfer.dropEffect = 'move'
          onDragOver()
        }}
        onDrop={(e) => {
          e.preventDefault()
          onDrop()
        }}
        onDragEnd={onDragEnd}
        onContextMenu={handleContextMenu}
        className={`
          flex flex-col gap-2 p-3 rounded-lg border border-gray-200 bg-white
          hover:shadow-md hover:scale-[1.02] transition-all duration-200 cursor-pointer
          ${isDragging ? 'opacity-50 scale-95' : ''}
          ${isDragOver ? 'border-blue-500 border-t-2 bg-blue-50' : ''}
        `}
      >
        {/* Header: Drag handle, page number, title */}
        <div className="flex items-start gap-2">
          {/* Drag handle */}
          <div className="text-gray-400 cursor-move flex-shrink-0 mt-0.5">
            <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 16 16">
              <circle cx="4" cy="4" r="1.5" />
              <circle cx="12" cy="4" r="1.5" />
              <circle cx="4" cy="8" r="1.5" />
              <circle cx="12" cy="8" r="1.5" />
              <circle cx="4" cy="12" r="1.5" />
              <circle cx="12" cy="12" r="1.5" />
            </svg>
          </div>

          {/* Page number badge */}
          <button
            onClick={handlePageClick}
            className="flex-shrink-0 px-2 py-1 text-xs font-medium text-blue-600 bg-blue-50 rounded hover:bg-blue-100 transition-colors"
            title={`Go to page ${bookmark.pageNum}`}
          >
            {bookmark.pageNum}
          </button>

          {/* Title (editable) */}
          <div className="flex-1 min-w-0">
            {isEditingTitle ? (
              <input
                ref={titleInputRef}
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                onBlur={handleTitleSave}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    handleTitleSave()
                  } else if (e.key === 'Escape') {
                    setEditTitle(bookmark.title)
                    setIsEditingTitle(false)
                  }
                }}
                className="w-full px-2 py-1 text-sm border border-blue-500 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            ) : (
              <div
                onClick={() => setIsEditingTitle(true)}
                className="text-sm font-medium text-gray-900 truncate hover:text-blue-600 cursor-text"
              >
                {bookmark.title}
              </div>
            )}
          </div>
        </div>

        {/* Note section */}
        {(bookmark.note || isNoteExpanded) && (
          <div className="ml-6 flex flex-col gap-1">
            {isEditingNote ? (
              <textarea
                ref={noteInputRef}
                value={editNote}
                onChange={(e) => setEditNote(e.target.value)}
                onBlur={handleNoteSave}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setEditNote(bookmark.note || '')
                    setIsEditingNote(false)
                  }
                }}
                placeholder="Add a note..."
                className="w-full px-2 py-1 text-xs border border-blue-500 rounded focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
                rows={3}
              />
            ) : bookmark.note ? (
              <div
                onClick={() => {
                  setIsEditingNote(true)
                  setIsNoteExpanded(true)
                }}
                className="text-xs text-gray-600 whitespace-pre-wrap cursor-text hover:text-gray-900"
              >
                {bookmark.note}
              </div>
            ) : (
              <div
                onClick={() => {
                  setIsEditingNote(true)
                  setIsNoteExpanded(true)
                }}
                className="text-xs text-gray-400 italic cursor-text hover:text-gray-600"
              >
                Add a note...
              </div>
            )}
          </div>
        )}

        {/* Toggle note button */}
        {!isNoteExpanded && !bookmark.note && (
          <button
            onClick={() => setIsNoteExpanded(true)}
            className="ml-6 text-xs text-gray-400 hover:text-gray-600 self-start"
          >
            + Add note
          </button>
        )}
      </div>

      {/* Context menu */}
      {contextMenu && (
        <BookmarkContextMenu
          bookmark={bookmark}
          position={contextMenu}
          onClose={handleCloseContextMenu}
        />
      )}
    </>
  )
}

export default BookmarkItem
