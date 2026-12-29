import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PDFPageProxy, RenderTask } from 'pdfjs-dist'
import { Bookmark } from 'lucide-react'
import { useBookmarkStore } from '../../stores/bookmarkStore'
import { useDocumentStore } from '../../stores/documentStore'
import { useViewStore } from '../../stores/viewStore'

const Preview = memo(function Preview({ number, size }: { number: number, size: number }) {
  const pdf = useDocumentStore(s => s.pdfDocument)
  const host = useRef<HTMLDivElement>(null)
  const bookmarked = useBookmarkStore(s => !!s.bookmarksByPage.get(number)?.length)

  useEffect(() => {
    if (!pdf) return
    let task: RenderTask | undefined
    let loaded: PDFPageProxy | undefined
    let disposed = false
    const timer = setTimeout(async () => {
      try {
        const page = await pdf.getPage(number)
        if (disposed) return
        loaded = page
        const { width, height } = page.getViewport({ scale: 1 })
        const viewport = page.getViewport({ scale: 2 * Math.min(size / width, size / height) })
        const canvas = document.createElement('canvas')
        canvas.width = Math.ceil(viewport.width)
        canvas.height = Math.ceil(viewport.height)
        canvas.className = 'shadow-md border border-edge'
        canvas.style.width = viewport.width / 2 + 'px'
        task = page.render({ viewport, canvas })
        await task.promise
        if (!disposed) host.current?.replaceChildren(canvas)
      } catch {
        if (!disposed && host.current) host.current.textContent = 'Preview unavailable'
      }
    }, 70)
    return () => {
      clearTimeout(timer)
      disposed = true
      task?.cancel()
      loaded?.cleanup()
    }
  }, [pdf, number, size])
  return (
    <div className="relative grid place-items-center" style={{ height: size }}>
      <div ref={host} className="thumbnail-paper" />
      {bookmarked && <Bookmark size={18} className="absolute top-0 right-2 fill-current text-marker" aria-label="Bookmarked" />}
    </div>
  )
})

export default function ThumbnailsView() {
  const numPages = useDocumentStore(s => s.numPages)
  const current = useViewStore(s => s.currentPage)
  const host = useRef<HTMLDivElement>(null)
  const [top, setTop] = useState(0)
  const [viewport, setViewport] = useState({ width: 240, height: 700 })
  const size = Math.floor(Math.min(245, viewport.width * 0.78))
  const row = size + 52
  useLayoutEffect(() => {
    const container = host.current!
    const observer = new ResizeObserver(() => setViewport({ width: container.clientWidth, height: container.clientHeight }))
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    const container = host.current!
    const y = (current - 1) * row
    if (y < container.scrollTop) container.scrollTop = y
    if (y + row > container.scrollTop + container.clientHeight) container.scrollTop = y + row - container.clientHeight
    setTop(container.scrollTop)
  }, [current, row, viewport.height])

  const start = Math.max(0, Math.floor(top / row) - 1)
  const end = Math.min(numPages, Math.ceil((top + viewport.height) / row) + 1)
  return (
    <div ref={host} className="flex-1 overflow-y-auto" onScroll={e => setTop(e.currentTarget.scrollTop)}>
      <div className="relative" style={{ height: row * numPages }}>
        {Array.from({ length: end - start }, (_, i) => start + i + 1).map(number => (
          <button key={number} aria-label={`Go to page ${number}`} aria-current={number === current ? 'page' : undefined}
            className="absolute left-3 right-3 rounded-xl py-2 hover:bg-hover aria-[current]:bg-active aria-[current]:text-action text-xs text-gray-500 font-medium"
            style={{ top: (number - 1) * row, height: row - 6 }}
            onClick={() => useViewStore.getState().setPage(number)}>
            <Preview number={number} size={size} />
            <div className="mt-2">{number}</div>
          </button>
        ))}
      </div>
    </div>
  )
}
