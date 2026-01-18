import { useEffect, useRef, useState, useCallback } from 'react'
import { useDocumentStore } from '../../stores/documentStore'
import { useViewStore } from '../../stores/viewStore'
import { useHighlightStore } from '../../stores/highlightStore'
import SearchHighlight from './SearchHighlight'
import HighlightOverlay from './HighlightOverlay'
import FloatingColorPicker from '../FloatingColorPicker/FloatingColorPicker'
import type { PDFPageProxy } from 'pdfjs-dist'
import { renderTextLayer } from 'pdfjs-dist'
import { useTextSelection } from '../../hooks/useTextSelection'
import type { SelectionData } from '../../hooks/useTextSelection'
import '../../styles/textLayer.css'

interface PDFPageProps {
  pageNumber: number
}

function PDFPage({ pageNumber }: PDFPageProps) {
  const { pdfDocument } = useDocumentStore()
  const { zoom, zoomMode } = useViewStore()
  const { addHighlight, currentColor } = useHighlightStore()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const textLayerRef = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState<PDFPageProxy | null>(null)
  const [scale, setScale] = useState(1)
  const [isLoading, setIsLoading] = useState(true)
  const [textLayerReady, setTextLayerReady] = useState(false)
  const [showColorPicker, setShowColorPicker] = useState(false)
  const [pickerPosition, setPickerPosition] = useState({ x: 0, y: 0 })
  const [pendingSelection, setPendingSelection] = useState<SelectionData | null>(null)

  // Load page
  useEffect(() => {
    if (!pdfDocument) return

    let isMounted = true

    const loadPage = async () => {
      try {
        const pdfPage = await pdfDocument.getPage(pageNumber)
        if (isMounted) {
          setPage(pdfPage)
          setIsLoading(false)
        }
      } catch (error) {
        console.error(`Error loading page ${pageNumber}:`, error)
        if (isMounted) {
          setIsLoading(false)
        }
      }
    }

    loadPage()

    return () => {
      isMounted = false
    }
  }, [pdfDocument, pageNumber])

  // Calculate scale based on zoom mode
  useEffect(() => {
    if (!page || !containerRef.current) return

    const container = containerRef.current.parentElement
    if (!container) return

    const viewport = page.getViewport({ scale: 1 })
    let newScale = 1

    if (zoomMode === 'fit-width') {
      const containerWidth = container.clientWidth - 64 // padding
      newScale = containerWidth / viewport.width
    } else if (zoomMode === 'fit-height') {
      const containerHeight = container.clientHeight - 64
      newScale = containerHeight / viewport.height
    } else if (zoomMode === 'fit-page') {
      const containerWidth = container.clientWidth - 64
      const containerHeight = container.clientHeight - 64
      const widthScale = containerWidth / viewport.width
      const heightScale = containerHeight / viewport.height
      newScale = Math.min(widthScale, heightScale)
    } else {
      newScale = zoom / 100
    }

    setScale(newScale)
  }, [page, zoom, zoomMode])

  // Render page to canvas
  useEffect(() => {
    if (!page || !canvasRef.current) return

    const canvas = canvasRef.current
    const context = canvas.getContext('2d')
    if (!context) return

    const viewport = page.getViewport({ scale })

    // Set canvas dimensions
    canvas.width = viewport.width
    canvas.height = viewport.height

    // Render PDF page
    const renderTask = page.render({
      canvasContext: context,
      viewport: viewport,
    })

    renderTask.promise.catch((error) => {
      if (error.name !== 'RenderingCancelledException') {
        console.error(`Error rendering page ${pageNumber}:`, error)
      }
    })

    return () => {
      renderTask.cancel()
    }
  }, [page, scale, pageNumber])

  // Render text layer for selection
  useEffect(() => {
    if (!page || !textLayerRef.current || scale === 0) return

    const textLayerDiv = textLayerRef.current
    // Clear previous text layer safely (avoid innerHTML for security)
    while (textLayerDiv.firstChild) {
      textLayerDiv.removeChild(textLayerDiv.firstChild)
    }
    setTextLayerReady(false)

    const viewport = page.getViewport({ scale })

    page.getTextContent().then((textContent) => {
      renderTextLayer({
        textContentSource: textContent,
        container: textLayerDiv,
        viewport: viewport,
        textDivs: []
      }).promise.then(() => {
        setTextLayerReady(true)
      }).catch((error) => {
        console.error(`Error rendering text layer for page ${pageNumber}:`, error)
      })
    }).catch((error) => {
      console.error(`Error getting text content for page ${pageNumber}:`, error)
    })
  }, [page, scale, pageNumber])

  // Handle text selection for highlighting
  const handleTextSelection = useCallback((selection: SelectionData) => {
    if (selection.clientRects.length === 0) return

    // Get center point of first rect for picker position
    const firstRect = selection.clientRects[0]
    setPickerPosition({
      x: firstRect.left + firstRect.width / 2,
      y: firstRect.top
    })
    setPendingSelection(selection)
    setShowColorPicker(true)
  }, [])

  useTextSelection(pageNumber, scale, containerRef, handleTextSelection)

  if (isLoading) {
    return (
      <div className="pdf-page-container flex items-center justify-center bg-white rounded shadow-soft w-[600px] h-[800px]">
        <div className="text-gray-400">Loading page {pageNumber}...</div>
      </div>
    )
  }

  if (!page) {
    return (
      <div className="pdf-page-container flex items-center justify-center bg-white rounded shadow-soft w-[600px] h-[800px]">
        <div className="text-red-400">Failed to load page {pageNumber}</div>
      </div>
    )
  }

  return (
    <>
      <div
        ref={containerRef}
        className="pdf-page-container relative bg-white rounded shadow-soft"
      >
        <canvas ref={canvasRef} className="block" />

        {/* Text layer for selection */}
        <div
          ref={textLayerRef}
          className="textLayer absolute inset-0"
          style={{ opacity: 0 }}
        />

        {/* Highlight overlay */}
        <HighlightOverlay pageNumber={pageNumber} scale={scale} />

        {/* Search highlight layer */}
        <SearchHighlight pageNumber={pageNumber} scale={scale} />
      </div>

      {/* Floating color picker for creating highlights */}
      {showColorPicker && pendingSelection && (
        <FloatingColorPicker
          position={pickerPosition}
          selectedColor={currentColor}
          onColorSelect={(color) => {
            addHighlight({
              pageNum: pendingSelection.pageNum,
              text: pendingSelection.text,
              rects: pendingSelection.rects,
              color
            })
            setShowColorPicker(false)
            setPendingSelection(null)
            // Clear browser selection
            window.getSelection()?.removeAllRanges()
          }}
          onClose={() => {
            setShowColorPicker(false)
            setPendingSelection(null)
          }}
        />
      )}
    </>
  )
}

export default PDFPage
