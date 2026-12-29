import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import { webLink } from '../../electron/main/webLink.ts'
import type { ViewStore } from '../types'

export interface PdfLink {
  dest?: string | unknown[] | null
  url?: string | null
  action?: string | null
  newWindow?: boolean
}

const pageActions = {
  FirstPage: 'First page', LastPage: 'Last page', NextPage: 'Next page',
  PrevPage: 'Previous page', GoBack: 'Go back', GoForward: 'Go forward',
}

type PdfTarget = { dest: string | unknown[] } | { url: string } | { action: keyof typeof pageActions }

export function pdfLinkTarget({ dest, url, action, newWindow }: PdfLink): PdfTarget | null {
  if ((typeof dest === 'string' && dest) || (Array.isArray(dest) && dest.length >= 2)) return { dest }
  if (typeof action === 'string' && Object.hasOwn(pageActions, action)) {
    return { action: action as keyof typeof pageActions }
  }
  // Only use the URL parsed by PDF.js. Never interpret unsafeUrl, launch
  // attachments or run scripts. Script-derived URLs include a newWindow flag.
  const parsed = newWindow === undefined && webLink(url)
  return parsed ? { url: parsed.href } : null
}

type Viewport = ReturnType<PDFPageProxy['getViewport']>

function viewportBox(viewport: Viewport, rect: number[]) {
  if (rect.length !== 4 || !rect.every(Number.isFinite)) return null
  const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(rect)
  const left = Math.max(0, Math.min(x1, x2))
  const top = Math.max(0, Math.min(y1, y2))
  const width = Math.min(viewport.width, Math.max(x1, x2)) - left
  const height = Math.min(viewport.height, Math.max(y1, y2)) - top
  return width > 0 && height > 0 ? { left, top, width, height } : null
}

// Both outline items and on-page links can contain named destinations,
// zero-based page indices or indirect references. Keep the reader's zoom.
export async function resolvePdfDestination(
  pdf: PDFDocumentProxy, dest: string | unknown[],
): Promise<ViewStore['navigation'] | null> {
  const value = typeof dest === 'string' ? await pdf.getDestination(dest) : dest
  if (!Array.isArray(value)) return null
  const [ref, fit, ...args] = value
  if (!fit || args.some(v => v !== null && !Number.isFinite(v))) return null
  const index = Number.isInteger(ref) ? ref
    : Number.isInteger(ref?.num) && Number.isInteger(ref.gen) ? await pdf.getPageIndex(ref) : -1
  if (!Number.isInteger(index) || index < 0 || index >= pdf.numPages) return null
  const page = index + 1

  if (fit.name === 'Fit' || fit.name === 'FitB') return args.length ? null : { page, fraction: 0 }
  const viewport = (await pdf.getPage(page)).getViewport({ scale: 1 })
  if (fit.name === 'FitR') {
    const box = viewportBox(viewport, args)
    if (!box) return null
    const { left: x, top, width, height } = box
    return { page, rect: { x, y: viewport.height - top - height, width, height } }
  }

  // A missing coordinate should land at the visible page edge, even on
  // cropped, rotated pages where the PDF origin isn't the displayed corner.
  const [x, y] = viewport.convertToPdfPoint(0, 0)
  let left = x
  let top = y
  switch (fit.name) {
    case 'XYZ':
      if (args.length < 2 || args.length > 3) return null
      left = args[0] ?? x
      top = args[1] ?? y
      break
    case 'FitH': case 'FitBH':
      if (args.length > 1) return null
      top = args[0] ?? y
      break
    case 'FitV': case 'FitBV':
      if (args.length > 1) return null
      left = args[0] ?? x
      break
    default: return null
  }
  const [screenX, screenY] = viewport.convertToViewportPoint(left, top)
  const fraction = Math.max(0, Math.min(1, screenY / viewport.height))
  if (screenX > viewport.width / 2) {
    // A narrow or zoomed viewport could otherwise hide the second column.
    const x = Math.min(viewport.width, screenX)
    return { page, rect: { x, y: (1 - fraction) * viewport.height, width: 0, height: 0 } }
  }
  return { page, fraction }
}

function linkLabel(target: PdfTarget, description: unknown) {
  if ('url' in target) return `Open ${target.url} in your browser`
  if ('action' in target) return pageActions[target.action]
  if (typeof description === 'string' && description.trim()) return description.trim()
  if (typeof target.dest === 'string') return `Go to ${target.dest}`
  if (typeof target.dest[0] === 'number') return `Go to page ${target.dest[0] + 1}`
  return 'Go to linked location'
}

export async function pageLinks(page: PDFPageProxy) {
  const annotations = await page.getAnnotations({ intent: 'display' })
  const viewport = page.getViewport({ scale: 1 })
  return annotations.flatMap(annotation => {
    // PDF.js filters invisible and no-view annotations for display, but
    // hidden annotations may still be returned for interactive forms.
    if (annotation?.subtype !== 'Link' || (annotation.annotationFlags & 2) || !Array.isArray(annotation.rect)) return []
    const target = pdfLinkTarget(annotation)
    if (!target) return []
    const quads = annotation.quadPoints
    const boxes = []
    if (quads?.length && quads.length % 8 === 0) {
      // PDF.js orders each quad TL, TR, BL, BR. Keep gaps between lines
      // selectable instead of making the enclosing rectangle clickable.
      for (let i = 0; i < quads.length; i += 8) {
        const box = viewportBox(viewport, [quads[i], quads[i + 1], quads[i + 6], quads[i + 7]])
        if (box) boxes.push(box)
      }
    } else {
      const box = viewportBox(viewport, annotation.rect)
      if (box) boxes.push(box)
    }
    return boxes.length ? [{ target, label: linkLabel(target, annotation.contentsObj?.str), boxes }] : []
  })
}
