import { useState, useEffect, useRef } from 'react'
import { useDocumentStore } from '../../stores/documentStore'
import { useViewStore } from '../../stores/viewStore'

function ThumbnailsView() {
  const { pdfDocument, numPages } = useDocumentStore()
  const { currentPage, setPage } = useViewStore()
  const [thumbnails, setThumbnails] = useState<Map<number, string>>(new Map())
  const [loadingPages, setLoadingPages] = useState<Set<number>>(new Set())
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!pdfDocument) return

    // Generate thumbnails for all pages
    const generateThumbnails = async () => {
      for (let pageNum = 1; pageNum <= numPages; pageNum++) {
        if (thumbnails.has(pageNum)) continue

        setLoadingPages((prev) => new Set(prev).add(pageNum))

        try {
          const page = await pdfDocument.getPage(pageNum)
          const viewport = page.getViewport({ scale: 0.2 }) // Small scale for thumbnails

          const canvas = document.createElement('canvas')
          const context = canvas.getContext('2d')

          if (!context) continue

          canvas.width = viewport.width
          canvas.height = viewport.height

          await page.render({
            canvasContext: context,
            viewport: viewport
          }).promise

          const dataUrl = canvas.toDataURL()

          setThumbnails((prev) => new Map(prev).set(pageNum, dataUrl))
          setLoadingPages((prev) => {
            const newSet = new Set(prev)
            newSet.delete(pageNum)
            return newSet
          })
        } catch (error) {
          console.error(`Failed to generate thumbnail for page ${pageNum}:`, error)
          setLoadingPages((prev) => {
            const newSet = new Set(prev)
            newSet.delete(pageNum)
            return newSet
          })
        }
      }
    }

    generateThumbnails()
  }, [pdfDocument, numPages])

  // Scroll to current page thumbnail
  useEffect(() => {
    if (!containerRef.current) return

    const currentThumbnail = containerRef.current.querySelector(`[data-page="${currentPage}"]`)
    if (currentThumbnail) {
      currentThumbnail.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }, [currentPage])

  if (!pdfDocument) {
    return (
      <div className="flex items-center justify-center h-full text-gray-400 text-sm">
        No document loaded
      </div>
    )
  }

  return (
    <div ref={containerRef} className="flex flex-col gap-3 py-2">
      {Array.from({ length: numPages }, (_, i) => i + 1).map((pageNum) => {
        const isLoading = loadingPages.has(pageNum)
        const thumbnail = thumbnails.get(pageNum)
        const isCurrent = pageNum === currentPage

        return (
          <div
            key={pageNum}
            data-page={pageNum}
            onClick={() => setPage(pageNum)}
            className={`
              flex flex-col items-center gap-2 p-2 rounded-lg cursor-pointer
              transition-all duration-200 hover:bg-gray-50
              ${isCurrent ? 'bg-blue-50 ring-2 ring-blue-500' : 'bg-white'}
            `}
          >
            {/* Thumbnail */}
            <div className="relative w-full aspect-[8.5/11] bg-gray-100 rounded overflow-hidden shadow-sm">
              {isLoading ? (
                <div className="absolute inset-0 flex items-center justify-center">
                  <svg
                    className="w-6 h-6 text-gray-400 animate-spin"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                    />
                  </svg>
                </div>
              ) : thumbnail ? (
                <img
                  src={thumbnail}
                  alt={`Page ${pageNum}`}
                  className="w-full h-full object-contain animate-fade-in"
                />
              ) : (
                <div className="absolute inset-0 flex items-center justify-center text-gray-400 text-xs">
                  Page {pageNum}
                </div>
              )}
            </div>

            {/* Page number */}
            <span
              className={`
                text-xs font-medium
                ${isCurrent ? 'text-blue-600' : 'text-gray-600'}
              `}
            >
              {pageNum}
            </span>
          </div>
        )
      })}
    </div>
  )
}

export default ThumbnailsView
