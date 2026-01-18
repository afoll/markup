import { useDocumentStore } from '../../stores/documentStore'
import { useViewStore } from '../../stores/viewStore'
import { useBookmarkStore } from '../../stores/bookmarkStore'
import { useUIStore } from '../../stores/uiStore'

function AddBookmarkButton() {
  const { fileName } = useDocumentStore()
  const { currentPage } = useViewStore()
  const { addBookmark } = useBookmarkStore()

  const handleClick = () => {
    if (!fileName) return

    addBookmark(currentPage, `Page ${currentPage}`, '')

    // Open sidebar to bookmarks tab
    useUIStore.setState({ sidebarTab: 'bookmarks', sidebarOpen: true })
  }

  return (
    <button
      onClick={handleClick}
      disabled={!fileName}
      className="toolbar-button disabled:opacity-30 disabled:cursor-not-allowed"
      title="Add Bookmark (Ctrl+B)"
    >
      <svg
        className="w-4 h-4 mr-1"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z"
        />
      </svg>
      Bookmark
    </button>
  )
}

export default AddBookmarkButton
