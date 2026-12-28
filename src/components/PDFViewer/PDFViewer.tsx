import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTextSelection } from '../../hooks/useTextSelection'
import { useDocumentStore } from '../../stores/documentStore'
import { useHighlightStore } from '../../stores/highlightStore'
import { useUIStore } from '../../stores/uiStore'
import { useViewStore } from '../../stores/viewStore'
import FloatingColorPicker from '../FloatingColorPicker/FloatingColorPicker'
import { pageIndexAt, pageLayout, positionAt, restorePosition, visiblePages, type ScrollState, type Point } from './pageLayout'
import PDFPage from './PDFPage'

function Reader({ numPages }: { numPages: number }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const scroll = useRef<ScrollState | null>(null)
  const pointer = useRef<Point | null>(null)
  const [top, setTop] = useState(0)
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 })
  const dimensions = useDocumentStore(state => state.pageDimensions)
  const currentPage = useViewStore(state => state.currentPage)
  const mode = useViewStore(state => state.viewMode)
  const zoomMode = useViewStore(state => state.zoomMode)
  const zoom = useViewStore(state => state.zoom)
  const navigation = useViewStore(state => state.navigation)
  const currentColor = useHighlightStore(state => state.currentColor)
  const tool = useUIStore(state => state.tool)
  const { picker, onColorSelect, onComment, onClose } = useTextSelection(containerRef)

  useLayoutEffect(() => {
    const element = containerRef.current!
    // One observer covers window, toolbar, panel and scrollbar changes.
    // Do not enqueue a second measurement for the same window resize.
    const measure = () => setSize({ width: element.clientWidth, height: element.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const element = containerRef.current!
    const wheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return
      event.preventDefault()
      const { zoom, setZoom } = useViewStore.getState()
      const delta = event.deltaY * (event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1)
      const next = Math.min(500, Math.max(25, zoom * Math.exp(-delta * 0.003)))
      if (next === zoom) return
      const bounds = element.getBoundingClientRect()
      pointer.current = { x: event.clientX - bounds.left, y: event.clientY - bounds.top }
      setZoom(next)
    }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => element.removeEventListener('wheel', wheel)
  }, [])

  const first = mode === 'continuous' ? 1 : mode === 'single' ? currentPage : Math.ceil(currentPage / 2) * 2 - 1
  const count = mode === 'continuous' ? numPages : mode === 'single' ? 1 : Math.min(2, numPages - first + 1)
  const customZoom = zoomMode === 'custom' ? zoom : 100
  // Restoring scroll and reporting fitted zoom can trigger another render
  // before paint. Equal viewport dimensions must reuse the same layout,
  // even when React replays an update during a native window drag.
  const layout = useMemo(() => pageLayout({
    viewport: { width, height }, dimensions, mode, first, count, zoomMode, zoom: customZoom,
  }), [width, height, dimensions, mode, first, count, zoomMode, customZoom])

  useLayoutEffect(() => {
    const element = containerRef.current
    if (!element || !width || !height) return
    const previous = scroll.current
    if (previous?.layout === layout && previous.navigation === navigation) return
    const view = useViewStore.getState()
    if (view.navigation !== navigation) return
    const jump = !previous || previous.pending || previous.navigation !== navigation
    const pinch = pointer.current
    pointer.current = null
    element.scrollTo(restorePosition(previous, layout, navigation, currentPage, pinch))
    const { scrollTop, scrollLeft } = element
    let position = view.position
    if (pinch || (jump && navigation.rect)) {
      position = positionAt(layout, scrollTop, currentPage, !!navigation.rect && jump)
    } else if (!layout.pages[position.page - first]) {
      // Switching to a single sheet can remove the preceding line's page.
      position = { page: currentPage, fraction: 0 }
    }
    const measured = layout.mode === 'two-page'
      ? layout.pages.every(page => dimensions.has(page.pageNumber))
      : dimensions.has(currentPage)
    scroll.current = {
      layout, navigation, position, top: scrollTop, left: scrollLeft, pending: jump && !measured,
    }
    if (position !== view.position) useViewStore.setState({ position })
    if (top !== scrollTop) setTop(scrollTop)
  }, [layout, navigation, currentPage, dimensions, width, height, first, top])

  // Fit modes report their real zoom so the next +/- step starts there.
  useLayoutEffect(() => {
    if (zoomMode === 'custom' || !width || !height) return
    const page = layout.pages[currentPage - first]
    if (!page) return
    const effective = Math.round(page.scale * 100)
    if (effective !== zoom) useViewStore.setState({ zoom: effective })
  }, [zoomMode, layout, first, currentPage, zoom, width, height])

  const track = (state: ScrollState, page: number) => {
    state.pending = false
    state.position = positionAt(state.layout, state.top, page)
    useViewStore.setState({ currentPage: page, position: state.position })
  }

  const onScroll = () => {
    const element = containerRef.current
    const state = scroll.current
    if (!state || !element) return
    const { scrollTop, scrollLeft, clientHeight, clientWidth, scrollHeight } = element
    // Chromium can clamp the scroll offset before ResizeObserver runs. That
    // event is not a reading gesture. Keep the saved anchor through reflow.
    if (state.layout.viewport.height !== clientHeight || state.layout.viewport.width !== clientWidth) return
    if (state.top === scrollTop && state.left === scrollLeft) return
    const vertical = state.top !== scrollTop
    const horizontal = state.left !== scrollLeft
    state.left = scrollLeft
    state.top = scrollTop
    let page = currentPage
    if (mode === 'continuous' && vertical) {
      setTop(scrollTop)
      const center = scrollTop + clientHeight / 2
      page = scrollTop <= 0 ? 1 : scrollTop + clientHeight >= scrollHeight - 1
        ? numPages : pageIndexAt(layout.pages, center) + 1
    } else if (mode === 'two-page' && horizontal) {
      const center = scrollLeft + element.clientWidth / 2
      page = layout.pages.find(p => center >= p.left && center <= p.left + p.width)?.pageNumber ?? currentPage
    }
    if (vertical || page !== currentPage) track(state, page)
  }

  return (
    <>
      <div
        className="pdf-viewer h-full min-w-0 flex-1 overflow-auto bg-workspace focus-visible:outline-offset-[-2px]"
        style={{ overflowAnchor: 'none' }}
        ref={containerRef}
        onScroll={onScroll}
        role="region"
        aria-label="PDF document"
        tabIndex={0}
        data-highlighting={tool === 'highlight'}
      >
        <div className="relative" style={{ width: layout.width, height: layout.height }}>
          {width > 0 && height > 0 && visiblePages(layout, top).map(({ pageNumber, scale, ...box }) => (
            <div
              key={pageNumber}
              data-page={pageNumber}
              data-scale={scale}
              onPointerDown={() => {
                if (mode === 'two-page' && scroll.current && currentPage !== pageNumber) {
                  track(scroll.current, pageNumber)
                }
              }}
              className="pdf-page-container absolute overflow-hidden bg-white"
              style={{ ...box, boxShadow: '0 1px 3px #202b391a, 0 4px 14px #202b3910' }}
              role="group"
              aria-label={`Page ${pageNumber} of ${numPages}`}
            >
              <PDFPage pageNumber={pageNumber} scale={scale} />
            </div>
          ))}
        </div>
      </div>
      {tool === 'comment' && (
        <div className="absolute bottom-5 inset-x-0 z-30 flex justify-center pointer-events-none" role="status">
          <div className="flex items-center gap-3 px-4 py-2 bg-gray-800 text-white text-[13px] rounded-lg shadow-soft-lg">
            Click anywhere on a page to add a comment
            <kbd className="bg-white/15">Esc</kbd>
          </div>
        </div>
      )}
      {picker && (
        <FloatingColorPicker
          position={picker.position}
          selectedColor={currentColor}
          onColorSelect={onColorSelect}
          onComment={onComment}
          onClose={onClose}
        />
      )}
    </>
  )
}

export default function PDFViewer() {
  const pdf = useDocumentStore(state => state.pdfDocument)
  return pdf ? <Reader key={pdf.loadingTask.docId} numPages={pdf.numPages} /> : null
}
