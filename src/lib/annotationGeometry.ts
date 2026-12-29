import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import type { Annotations } from '../../electron/api'
import type { BookmarkStyle, PDFRect, TextMarkStyle } from '../types'
import { colors, lineColors } from './highlightColors.ts'

export type AnnotationSelection = Omit<Annotations, 'revision'> & { includeBookmarkNotes: boolean }
type Viewport = ReturnType<PDFPageProxy['getViewport']>
type Mark = { pageNum: number, text: string, timestamp: number }
type PdfBookmark = BookmarkStyle & { title: string, parentId?: string } & (
  { kind: 'heading', id: string, collapsed?: boolean } |
  { kind?: undefined, pageNum: number, point: number[] }
)
export type Box = [number, number, number, number]
export interface PdfAnnotations {
  highlights: (Mark & { style: TextMarkStyle, color: string, quads: number[][] })[]
  comments: (Mark & { box: Box, rotation: number })[]
  bookmarks: PdfBookmark[]
}

// Markup stores positions on a displayed page at scale 1 with the origin
// at bottom left. Use the reader's exact crop, rotation and user-unit scale.
function quad(view: Viewport, rect: PDFRect) {
  const left = Math.max(0, rect.x)
  const right = Math.min(view.width, rect.x + rect.width)
  const bottom = Math.min(view.height, view.height - rect.y)
  const top = Math.max(0, view.height - rect.y - rect.height)
  // Text selection can include spans hidden beyond the crop box.
  if (!(left < right && top < bottom)) return null
  // Acrobat and PDF.js use top-left, top-right, bottom-left, bottom-right.
  return [
    ...view.convertToPdfPoint(left, top), ...view.convertToPdfPoint(right, top),
    ...view.convertToPdfPoint(left, bottom), ...view.convertToPdfPoint(right, bottom),
  ]
}

function noteBox(view: Viewport, x: number, y: number): Box {
  const size = Math.min(22, view.width, view.height)
  const left = Math.max(0, Math.min(view.width - size, x - size / 2))
  const top = Math.max(0, Math.min(view.height - size, view.height - y - size / 2))
  const [x1, y1] = view.convertToPdfPoint(left, top)
  const [x2, y2] = view.convertToPdfPoint(left + size, top + size)
  return [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)]
}

// Only measure pages that have annotations, including pages that have
// never been scrolled into view. Send plain data to the export worker.
export async function prepareAnnotations(pdf: PDFDocumentProxy, selection: AnnotationSelection,
  signal: AbortSignal): Promise<PdfAnnotations> {
  const { highlights, comments, bookmarks, includeBookmarkNotes } = selection
  const destinations = bookmarks.filter(mark => mark.kind !== 'heading')
  const numbers = new Set([...highlights, ...comments, ...destinations].map(mark => mark.pageNum))
  if (!numbers.size && !bookmarks.length) throw Error('Choose at least one annotation to share.')
  const views = new Map<number, Viewport>()
  for (const pageNum of numbers) {
    signal.throwIfAborted()
    if (!Number.isInteger(pageNum) || pageNum < 1 || pageNum > pdf.numPages) {
      throw Error(`There is no page ${pageNum} for this annotation.`)
    }
    const page = await pdf.getPage(pageNum)
    views.set(pageNum, page.getViewport({ scale: 1 }))
  }
  signal.throwIfAborted()
  const notes: PdfAnnotations['comments'] = comments.map(({ pageNum, text, timestamp, x, y }) => {
    const view = views.get(pageNum)!
    return { pageNum, text, timestamp, box: noteBox(view, x, y), rotation: view.rotation }
  })
  const outline = [...bookmarks].sort((a, b) => a.order - b.order).map((mark): PdfBookmark => {
    const { pageNum, title, color, bold, italic, timestamp, note, parentId } = mark
    const common = { title, color, bold, italic, parentId }
    if (mark.kind === 'heading') return { ...common, kind: 'heading', id: mark.id, collapsed: mark.collapsed }
    const view = views.get(pageNum)!
    const top = (mark.fraction ?? 0) * view.height
    if (includeBookmarkNotes && note?.trim()) {
      notes.push({
        pageNum, text: title + '\n' + note, timestamp, rotation: view.rotation,
        box: noteBox(view, view.width - 18, view.height - top - 12),
      })
    }
    return { ...common, pageNum, point: view.convertToPdfPoint(0, top) }
  })
  return {
    bookmarks: outline,
    comments: notes,
    highlights: highlights.map(({ pageNum, text, timestamp, color, rects, style }) => {
      const view = views.get(pageNum)!
      const quads = rects.map(rect => quad(view, rect)).filter(points => points !== null)
      if (!quads.length) throw Error(`A text mark falls outside page ${pageNum}. Check it before sharing.`)
      const ink = style === 'highlight' ? colors[color] : lineColors[color]
      return { pageNum, text, timestamp, color: ink, quads, style }
    }),
  }
}
