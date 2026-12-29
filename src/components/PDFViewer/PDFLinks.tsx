import { useEffect, useState } from 'react'
import type { PDFPageProxy } from 'pdfjs-dist'
import { pageLinks } from '../../lib/pdfDestinations'
import { followPdfLink } from '../../lib/pdfNavigation'
import { useDocumentStore } from '../../stores/documentStore'
import { useUIStore } from '../../stores/uiStore'

export default function PDFLinks({ page, scale }: { page: PDFPageProxy, scale: number }) {
  const [links, setLinks] = useState<Awaited<ReturnType<typeof pageLinks>>>([])
  const pdf = useDocumentStore(state => state.pdfDocument)
  const annotating = useUIStore(state => !!state.tool)

  useEffect(() => {
    let disposed = false
    pageLinks(page).then(result => {
      if (!disposed) setLinks(result)
    }).catch(error => {
      if (!disposed) console.warn('Could not read links on page', page.pageNumber, error)
    })
    return () => { disposed = true }
  }, [page])

  // Give selection tools and comment placement full access to linked text.
  if (annotating || !pdf) return null
  return links.map(({ target, label, boxes: [first, ...others] }, index) => (
    <button type="button" role="link" data-pdf-link key={index} title={label} aria-label={label}
      className="group absolute rounded-sm cursor-pointer hover:bg-blue-500/20 focus-visible:bg-blue-500/20"
      style={{ left: first.left * scale, top: first.top * scale, width: first.width * scale, height: first.height * scale }}
      onClick={() => void followPdfLink(pdf, target)}>
      {others.map(({ left, top, width, height }, line) => (
        <span key={line} className="absolute rounded-sm group-hover:bg-blue-500/20 group-focus-visible:bg-blue-500/20"
          style={{
            left: (left - first.left) * scale, top: (top - first.top) * scale,
            width: width * scale, height: height * scale,
          }} />
      ))}
    </button>
  ))
}
