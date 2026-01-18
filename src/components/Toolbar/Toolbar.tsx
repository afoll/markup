import { useDocumentStore } from '../../stores/documentStore'
import { useViewStore } from '../../stores/viewStore'
import { useUIStore } from '../../stores/uiStore'
import { useHighlightStore } from '../../stores/highlightStore'
import { useBookmarkStore } from '../../stores/bookmarkStore'
import AddBookmarkButton from './AddBookmarkButton'

function Toolbar() {
  const { fileName, numPages } = useDocumentStore()
  const { currentPage, zoom, setZoom, zoomMode, setPage } = useViewStore()
  const { toggleSidebar } = useUIStore()
  const { isDirty: highlightsDirty } = useHighlightStore()
  const { isDirty: bookmarksDirty } = useBookmarkStore()

  const isDirty = highlightsDirty || bookmarksDirty

  const handleOpenFile = async () => {
    if (!window.electronAPI) return
    const filePath = await window.electronAPI.openFileDialog()
    if (filePath) {
      await useDocumentStore.getState().loadDocument(filePath)
      setPage(1)
    }
  }

  const handleZoomChange = (newZoom: number) => {
    setZoom(newZoom, 'custom')
  }

  const handlePageJump = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const formData = new FormData(e.currentTarget)
    const pageNum = parseInt(formData.get('page') as string, 10)
    if (!isNaN(pageNum)) {
      setPage(pageNum)
    }
  }

  return (
    <div className="flex items-center justify-between h-12 px-4 bg-white border-b border-gray-200 shadow-toolbar">
      {/* Left: File controls */}
      <div className="flex items-center gap-2">
        <button
          onClick={toggleSidebar}
          className="icon-button"
          title="Toggle Sidebar (Ctrl+\)"
          aria-label="Toggle sidebar"
          aria-expanded={fileName ? undefined : false}
        >
          <svg
            className="w-5 h-5"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M4 6h16M4 12h16M4 18h16"
            />
          </svg>
        </button>

        <button
          onClick={handleOpenFile}
          className="toolbar-button"
          aria-label="Open PDF file"
        >
          Open PDF
        </button>

        {fileName && <AddBookmarkButton />}

        {fileName && (
          <span className="ml-4 text-sm font-medium text-gray-700 flex items-center gap-1">
            {fileName}
            {isDirty && (
              <span
                className="text-orange-500"
                title="Unsaved changes (Ctrl+S to save)"
              >
                ●
              </span>
            )}
          </span>
        )}
      </div>

      {/* Center: Page navigation */}
      {numPages > 0 && (
        <div className="flex items-center gap-3">
          <button
            onClick={() => useViewStore.getState().previousPage()}
            disabled={currentPage <= 1}
            className="icon-button disabled:opacity-30 disabled:cursor-not-allowed"
            title="Previous Page (←)"
            aria-label="Previous page"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M15 19l-7-7 7-7"
              />
            </svg>
          </button>

          <form onSubmit={handlePageJump} className="flex items-center gap-1">
            <input
              type="number"
              name="page"
              min={1}
              max={numPages}
              defaultValue={currentPage}
              key={currentPage}
              className="w-16 px-2 py-1 text-sm text-center border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <span className="text-sm text-gray-600">/ {numPages}</span>
          </form>

          <button
            onClick={() => useViewStore.getState().nextPage()}
            disabled={currentPage >= numPages}
            className="icon-button disabled:opacity-30 disabled:cursor-not-allowed"
            title="Next Page (→)"
            aria-label="Next page"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M9 5l7 7-7 7"
              />
            </svg>
          </button>
        </div>
      )}

      {/* Right: Zoom controls */}
      {numPages > 0 && (
        <div className="flex items-center gap-2">
          <button
            onClick={() => handleZoomChange(zoom - 10)}
            disabled={zoom <= 50}
            className="icon-button disabled:opacity-30 disabled:cursor-not-allowed"
            title="Zoom Out (Ctrl+-)"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM13 10H7"
              />
            </svg>
          </button>

          <select
            value={zoomMode === 'custom' ? zoom : zoomMode}
            onChange={(e) => {
              const value = e.target.value
              if (value === 'fit-width' || value === 'fit-height' || value === 'fit-page') {
                setZoom(100, value)
              } else {
                handleZoomChange(parseInt(value, 10))
              }
            }}
            className="px-3 py-1 text-sm border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="fit-width">Fit Width</option>
            <option value="fit-height">Fit Height</option>
            <option value="fit-page">Fit Page</option>
            <option value="50">50%</option>
            <option value="75">75%</option>
            <option value="100">100%</option>
            <option value="125">125%</option>
            <option value="150">150%</option>
            <option value="200">200%</option>
          </select>

          <button
            onClick={() => handleZoomChange(zoom + 10)}
            disabled={zoom >= 300}
            className="icon-button disabled:opacity-30 disabled:cursor-not-allowed"
            title="Zoom In (Ctrl++)"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0zM10 7v6m3-3H7"
              />
            </svg>
          </button>
        </div>
      )}
    </div>
  )
}

export default Toolbar
