import { useEffect, useRef } from 'react'
import { useDocumentStore } from '../../stores/documentStore'
import { useViewStore } from '../../stores/viewStore'
import PDFPage from './PDFPage'

function PDFViewer() {
  const { pdfDocument, numPages } = useDocumentStore()
  const { currentPage, viewMode, setPage } = useViewStore()
  const containerRef = useRef<HTMLDivElement>(null)

  // Calculate current page based on scroll position
  useEffect(() => {
    const container = containerRef.current
    if (!container || viewMode !== 'continuous') return

    const handleScroll = () => {
      const scrollTop = container.scrollTop
      const viewportHeight = container.clientHeight

      // Simple calculation: find which page is most visible
      const pages = container.querySelectorAll('.pdf-page-container')
      let maxVisiblePage = 1
      let maxVisibleArea = 0

      pages.forEach((pageEl, index) => {
        const rect = pageEl.getBoundingClientRect()
        const containerRect = container.getBoundingClientRect()

        // Calculate visible area
        const visibleTop = Math.max(rect.top, containerRect.top)
        const visibleBottom = Math.min(rect.bottom, containerRect.bottom)
        const visibleArea = Math.max(0, visibleBottom - visibleTop)

        if (visibleArea > maxVisibleArea) {
          maxVisibleArea = visibleArea
          maxVisiblePage = index + 1
        }
      })

      if (maxVisiblePage !== currentPage) {
        setPage(maxVisiblePage)
      }
    }

    container.addEventListener('scroll', handleScroll)
    return () => container.removeEventListener('scroll', handleScroll)
  }, [viewMode, currentPage, setPage])

  if (!pdfDocument) {
    return (
      <div className="flex flex-col items-center justify-center flex-1 bg-gray-50">
        <img
          src="/icon.png"
          alt="Markup icon"
          className="w-32 h-32 mb-4 opacity-60"
        />
        <p className="text-gray-500 text-lg mb-2">No PDF loaded</p>
        <p className="text-gray-400 text-sm">
          Press <kbd className="px-2 py-1 bg-gray-200 rounded">Ctrl+O</kbd> to open a file
        </p>
      </div>
    )
  }

  return (
    <div
      ref={containerRef}
      className="flex-1 overflow-auto bg-gray-100 smooth-scroll"
    >
      <div className="flex flex-col items-center py-8 gap-4">
        {viewMode === 'continuous' && (
          // Render all pages in continuous mode
          Array.from({ length: numPages }, (_, i) => (
            <div
              key={i + 1}
              className="pdf-page-container animate-fade-in"
              data-page={i + 1}
            >
              <PDFPage pageNumber={i + 1} />
            </div>
          ))
        )}

        {viewMode === 'single' && (
          // Render only current page in single mode
          <div className="animate-fade-in">
            <PDFPage pageNumber={currentPage} />
          </div>
        )}

        {viewMode === 'two-page' && (
          // Render two pages side by side
          <div className="flex gap-4 animate-fade-in">
            <PDFPage pageNumber={currentPage} />
            {currentPage < numPages && (
              <PDFPage pageNumber={currentPage + 1} />
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export default PDFViewer
