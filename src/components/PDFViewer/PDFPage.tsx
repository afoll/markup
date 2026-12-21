import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { TextLayer, type PDFPageProxy, type RenderTask } from 'pdfjs-dist'
import { useDocumentStore } from '../../stores/documentStore'
import SearchHighlight from './SearchHighlight'
import HighlightOverlay from './HighlightOverlay'
import '../../styles/textLayer.css'

interface PDFPageProps {
  pageNumber: number
  scale: number
  pixelRatio: number
}

// Render into a fresh canvas. Keep the last frame scaled by CSS while
// resizing and never hand PDF.js a canvas still owned by a cancelled task.
function usePageCanvas(page: PDFPageProxy | null, scale: number, pixelRatio: number) {
  const host = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const container = host.current
    if (!page || !container) return
    let disposed = false
    let task: RenderTask | undefined

    const paint = async () => {
      const canvas = document.createElement('canvas')
      try {
        const viewport = page.getViewport({ scale })
        // Bound backing-store memory on high-DPI monitors and large scans.
        const { width, height } = viewport
        const ratio = Math.min(pixelRatio, Math.sqrt(12_000_000 / (width * height)), 8192 / Math.max(width, height))
        canvas.width = Math.max(1, Math.ceil(width * ratio))
        canvas.height = Math.max(1, Math.ceil(height * ratio))
        canvas.className = 'block w-full h-full'
        const transform = [canvas.width / width, 0, 0, canvas.height / height, 0, 0]
        task = page.render({ canvas, viewport, transform })
        await task.promise
        if (disposed) return
        const previous = container.firstElementChild
        container.replaceChildren(canvas)
        if (previous instanceof HTMLCanvasElement) previous.width = 0
        setFailed(false)
      } catch (error) {
        if (disposed) return
        console.error('Could not render page', page.pageNumber, error)
        setFailed(true)
      }
    }

    // During continuous wheel zoom or panel resizing, rasterize at rest.
    const timer = window.setTimeout(paint, container.firstElementChild ? 80 : 0)
    return () => {
      disposed = true
      window.clearTimeout(timer)
      task?.cancel()
    }
  }, [page, scale, pixelRatio])
  return { host, failed }
}

function PDFPage({ pageNumber, scale, pixelRatio }: PDFPageProps) {
  const [page, setPage] = useState<PDFPageProxy | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const { host, failed } = usePageCanvas(page, scale, pixelRatio)
  const textLayerRef = useRef<HTMLDivElement>(null)
  const [layer, setLayer] = useState<TextLayer | null>(null)
  const recognized = useDocumentStore(s => s.recognized.has(pageNumber))

  useEffect(() => {
    const { pdfDocument, getPageDimensions } = useDocumentStore.getState()
    if (!pdfDocument) return
    let disposed = false
    let loaded: PDFPageProxy | undefined
    Promise.all([pdfDocument.getPage(pageNumber), getPageDimensions(pageNumber)])
      .then(([proxy]) => {
        if (disposed) return
        loaded = proxy
        setPage(proxy)
      })
      .catch(error => {
        if (disposed) return
        console.error('Could not load page', pageNumber, error)
        setLoadFailed(true)
      })
    return () => {
      disposed = true
      loaded?.cleanup()
    }
  }, [pageNumber])

  // Keep the text nodes alive across zooms so native selections and Find
  // ranges stay attached. PDF.js recalculates glyph scaling via update().
  useEffect(() => {
    const container = textLayerRef.current
    if (!page || !container) return
    setLayer(null)
    let disposed = false
    let textLayer: TextLayer | undefined
    useDocumentStore.getState().getPageText(pageNumber)
      .then(async textContentSource => {
        if (disposed) return
        textLayer = new TextLayer({ container, textContentSource, viewport: page.getViewport({ scale: 1 }) })
        await textLayer.render()
        if (!disposed) setLayer(textLayer)
      })
      .catch(error => {
        if (!disposed) console.warn('Could not extract text for page', pageNumber, error)
      })
    return () => {
      disposed = true
      textLayer?.cancel()
      container.replaceChildren()
    }
  }, [page, pageNumber, recognized])

  useLayoutEffect(() => {
    if (layer && page) layer.update({ viewport: page.getViewport({ scale }) })
  }, [page, layer, scale, pixelRatio])

  return (
    <>
      <div ref={host} className="absolute inset-0 select-none" aria-hidden="true" />
      <div ref={textLayerRef} className="textLayer" data-recognized={recognized}
        style={{ '--total-scale-factor': scale * (page?.userUnit ?? 1) } as CSSProperties}
      />
      <HighlightOverlay pageNumber={pageNumber} scale={scale} />
      {layer && textLayerRef.current && (
        <SearchHighlight pageNumber={pageNumber} scale={scale} textLayer={textLayerRef.current} />
      )}
      {(loadFailed || failed) && (
        <div className="absolute inset-0 grid place-items-center bg-white text-sm text-gray-500" role="alert">
          Couldn’t display page {pageNumber}
        </div>
      )}
    </>
  )
}

export default memo(PDFPage)
