import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { TextLayer, type PDFPageProxy, type RenderTask } from 'pdfjs-dist'
import { useDocumentStore } from '../../stores/documentStore'
import { pageRaster } from './pageRaster'
import SearchHighlight from './SearchHighlight'
import PDFLinks from './PDFLinks'
import HighlightOverlay from './HighlightOverlay'
import CommentOverlay from './CommentOverlay'
import '../../styles/textLayer.css'

interface PDFPageProps {
  pageNumber: number
  scale: number
}

// A move between monitors can change physical pixels without resizing the
// window in CSS pixels. The actual page box also accounts for fractional
// offsets from zooming, centering, and stacking differently sized pages.
function usePagePixels() {
  const host = useRef<HTMLDivElement>(null)
  const [pixels, setPixels] = useState<ResizeObserverSize | null>(null)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const size = entry.devicePixelContentBoxSize[0]
      setPixels(size?.inlineSize && size.blockSize ? size : null)
    })
    observer.observe(host.current!, { box: 'device-pixel-content-box' })
    return () => observer.disconnect()
  }, [])
  return { host, pixels }
}

// Keep only a screen-sized bitmap in the tab once rendering finishes.
function downsample(source: HTMLCanvasElement, width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw Error('Could not create a PDF page canvas.')
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, width, height)
  return canvas
}

// Render into a fresh canvas. Keep the last frame scaled by CSS while
// resizing and never hand PDF.js a canvas still owned by a cancelled task.
function usePageCanvas(page: PDFPageProxy | null, scale: number) {
  const { host, pixels } = usePagePixels()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const container = host.current
    if (!page || !container || !pixels) return
    let disposed = false
    let task: RenderTask | undefined

    const paint = async () => {
      const canvas = document.createElement('canvas')
      try {
        const viewport = page.getViewport({ scale })
        const { width, height, factor } = pageRaster(pixels.inlineSize, pixels.blockSize, window.devicePixelRatio)
        canvas.width = width * factor
        canvas.height = height * factor
        // Acquire the context before PDF.js requests an opaque surface.
        // An alpha-capable surface prevents Windows LCD subpixel colors
        // from getting baked into the bitmap and resampled with the text.
        const context = canvas.getContext('2d', { alpha: true, willReadFrequently: true })
        if (!context) throw Error('Could not create a PDF page canvas.')
        const transform = [canvas.width / viewport.width, 0, 0, canvas.height / viewport.height, 0, 0]
        task = page.render({ canvas, viewport, transform })
        await task.promise
        if (disposed) return
        const output = factor === 1 ? canvas : downsample(canvas, width, height)
        output.className = 'block w-full h-full'
        const previous = container.firstElementChild
        container.replaceChildren(output)
        if (previous instanceof HTMLCanvasElement) previous.width = 0
        setFailed(false)
      } catch (error) {
        if (disposed) return
        console.error('Could not render page', page.pageNumber, error)
        setFailed(true)
      } finally {
        if (!canvas.parentElement) canvas.width = 0
      }
    }

    // During continuous wheel zoom or panel resizing, rasterize at rest.
    const timer = window.setTimeout(paint, container.firstElementChild ? 80 : 0)
    return () => {
      disposed = true
      window.clearTimeout(timer)
      task?.cancel()
    }
  }, [page, scale, pixels, host])
  return { host, failed, pixels }
}

function PDFPage({ pageNumber, scale }: PDFPageProps) {
  const [page, setPage] = useState<PDFPageProxy | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const { host, failed, pixels } = usePageCanvas(page, scale)
  const textLayerRef = useRef<HTMLDivElement>(null)
  const [layer, setLayer] = useState<TextLayer | null>(null)
  const recognition = useDocumentStore(s => s.recognition.get(pageNumber))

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
  }, [page, pageNumber, recognition])

  useLayoutEffect(() => {
    if (layer && page) layer.update({ viewport: page.getViewport({ scale }) })
  }, [page, layer, scale, pixels])

  return (
    <>
      <div ref={host} className="absolute inset-0 select-none" aria-hidden="true" />
      <div ref={textLayerRef} className="textLayer" data-recognized={!!recognition?.active}
        style={{ '--total-scale-factor': scale * (page?.userUnit ?? 1) } as CSSProperties}
      />
      {page && <PDFLinks page={page} scale={scale} />}
      <HighlightOverlay pageNumber={pageNumber} scale={scale} />
      <CommentOverlay pageNumber={pageNumber} scale={scale} />
      {layer && textLayerRef.current && (
        <SearchHighlight pageNumber={pageNumber} scale={scale} textLayer={textLayerRef.current} />
      )}
      {(loadFailed || failed) && (
        <div className="absolute inset-0 grid place-items-center bg-surface text-sm text-gray-500" role="alert">
          Couldn’t display page {pageNumber}
        </div>
      )}
    </>
  )
}

export default memo(PDFPage)
