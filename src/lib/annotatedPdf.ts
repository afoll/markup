import {
  PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFRef, PDFString,
} from 'pdf-lib'
import type { Box, PdfAnnotations } from './annotationGeometry'
import { highlightOpacity, lineOffset, lineWeight } from './highlightColors.ts'

const name = PDFName.of
const unicode = PDFHexString.fromText

function rgb(hex: string) {
  if (!/^#[\da-f]{6}$/i.test(hex)) throw Error('Invalid annotation color.')
  return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
}

function bounds(points: number[]): Box {
  const rect: Box = [Infinity, Infinity, -Infinity, -Infinity]
  for (let i = 0; i < points.length; i += 2) {
    rect[0] = Math.min(rect[0], points[i])
    rect[1] = Math.min(rect[1], points[i + 1])
    rect[2] = Math.max(rect[2], points[i])
    rect[3] = Math.max(rect[3], points[i + 1])
  }
  if (!rect.every(Number.isFinite) || rect[2] <= rect[0] || rect[3] <= rect[1]) {
    throw Error('Invalid annotation position.')
  }
  return rect
}

const subtypes = { highlight: 'Highlight', underline: 'Underline', strikethrough: 'StrikeOut' }

// Keep a multi-line passage editable as one annotation. Supply an appearance
// stream for readers that don't synthesize their own from the quad points.
function markAppearance(pdf: PDFDocument, rect: Box, mark: PdfAnnotations['highlights'][number], color: number[]) {
  const { context } = pdf
  const [left, bottom, right, top] = rect
  const { style, quads } = mark
  const ink = color.map(n => n.toFixed(6)).join(' ')
  const commands = ['q']
  if (style === 'highlight') {
    commands.push('/Ink gs', ink + ' rg')
    for (const quad of quads) {
      const [x, y, x2, y2] = bounds(quad)
      commands.push([x - left, y - bottom, x2 - x, y2 - y].map(n => n.toFixed(5)).join(' ') + ' re')
    }
    commands.push('f') // Fill once so adjacent rectangles don't darken where they overlap.
  } else {
    commands.push(ink + ' RG')
    const offset = lineOffset[style]
    const point = (x: number, y: number, bx: number, by: number) =>
      (x + (bx - x) * offset - left).toFixed(5) + ' ' + (y + (by - y) * offset - bottom).toFixed(5)
    for (const [x1, y1, x2, y2, x3, y3, x4, y4] of quads) {
      // Follow both edges from displayed top to bottom. The page's rotation
      // can make these edges horizontal in the original PDF coordinates.
      const width = Math.hypot(x3 - x1, y3 - y1) * lineWeight
      commands.push(width.toFixed(5) + ' w', point(x1, y1, x3, y3) + ' m', point(x2, y2, x4, y4) + ' l S')
    }
  }
  commands.push('Q')
  return context.register(context.flateStream(commands.join('\n'), {
    Type: 'XObject', Subtype: 'Form', BBox: [0, 0, right - left, top - bottom],
    Resources: style === 'highlight' ? { ExtGState: { Ink: { Type: 'ExtGState', BM: 'Multiply', ca: highlightOpacity } } } : {},
  }))
}

// The icon is vector artwork, independent of system fonts. Its matrix
// compensates for page rotation in the PDF's unrotated coordinate space.
function commentAppearance(pdf: PDFDocument, rotation: number) {
  const matrix = rotation === 90 ? [0, 1, -1, 0, 22, 0]
    : rotation === 180 ? [-1, 0, 0, -1, 22, 22]
    : rotation === 270 ? [0, -1, 1, 0, 0, 22] : [1, 0, 0, 1, 0, 0]
  return pdf.context.register(pdf.context.stream([
    'q 1 J 1 j 1 w 0.60 0.31 0.02 RG 1 0.88 0.43 rg',
    '4 20 m 18 20 l 20 20 21 19 21 17 c 21 8 l 21 6 20 5 18 5 c',
    '10 5 l 5 1 l 5 5 l 4 5 l 2 5 1 6 1 8 c 1 17 l 1 19 2 20 4 20 c B',
    '0.31 0.16 0.02 RG 1.5 w 5.5 15 m 16.5 15 l 5.5 11 m 13 11 l S Q',
  ].join('\n'), {
    Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 22, 22], Matrix: matrix, Resources: {},
  }))
}

// Append at the root so source chapters, nested outlines, named
// destinations and expansion states are left intact.
function appendBookmarks(pdf: PDFDocument, bookmarks: PdfAnnotations['bookmarks']) {
  if (!bookmarks.length) return
  const { catalog, context } = pdf
  const existing = catalog.lookupMaybe(name('Outlines'), PDFDict)
  const root = existing ?? context.obj({ Type: 'Outlines' })
  const parent = context.getObjectRef(root) ?? context.register(root)
  catalog.set(name('Outlines'), parent)
  const last = root.get(name('Last'))
  if (root.has(name('First')) !== !!last || (last && !(last instanceof PDFRef))) {
    throw Error('This PDF has an invalid bookmark list. Export without bookmarks or use a repaired copy.')
  }
  const pages = pdf.getPages()
  const count = root.lookupMaybe(name('Count'), PDFNumber)?.asNumber() ?? 0
  type Branch = { dict: PDFDict, ref: PDFRef, count: number }
  const top: Branch = { dict: root, ref: parent, count: Math.max(0, count) }
  const headings = new Map<string, Branch & { parent: Branch, collapsed?: boolean }>()
  for (const mark of bookmarks) {
    const branch = mark.parentId ? headings.get(mark.parentId) : top
    if (!branch) throw Error('A bookmark is missing its heading.')
    const item = context.obj({
      Title: unicode(mark.title), Parent: branch.ref,
      Dest: mark.kind === 'heading' ? undefined : [pages[mark.pageNum - 1].ref, 'XYZ', ...mark.point, null],
      F: (mark.italic ? 1 : 0) | (mark.bold ? 2 : 0),
      C: mark.color ? rgb(mark.color) : undefined,
    })
    const ref = context.register(item)
    const previous = branch.dict.get(name('Last'))
    if (previous) {
      context.lookup(previous, PDFDict).set(name('Next'), ref)
      item.set(name('Prev'), previous)
    } else branch.dict.set(name('First'), ref)
    branch.dict.set(name('Last'), ref)
    branch.count++
    if (mark.kind === 'heading') {
      if (headings.has(mark.id)) throw Error('Duplicate bookmark heading.')
      headings.set(mark.id, { dict: item, ref, count: 0, parent: branch, collapsed: mark.collapsed })
    }
  }
  // PDF Count is the number of visible descendants if opened, negated
  // for closed headings. Process children before their parents.
  for (const branch of [...headings.values()].reverse()) {
    if (!branch.count) continue
    branch.dict.set(name('Count'), PDFNumber.of(branch.collapsed ? -branch.count : branch.count))
    if (!branch.collapsed) branch.parent.count += branch.count
  }
  root.set(name('Count'), PDFNumber.of(top.count))
}

export function addAnnotations(pdf: PDFDocument, data: PdfAnnotations) {
  const { context } = pdf
  const pages = pdf.getPages()
  const arrays = new Map<number, PDFArray>()
  const icons = new Map<number, PDFRef>()
  const attach = (pageNum: number, entry: PDFDict) => {
    const page = pages[pageNum - 1]
    let annotations = arrays.get(pageNum)
    if (!annotations) {
      // A source PDF can share the same indirect Annots array across pages.
      annotations = page.node.Annots()?.clone() ?? context.obj([])
      page.node.set(PDFName.Annots, annotations)
      arrays.set(pageNum, annotations)
    }
    entry.set(name('P'), page.ref)
    entry.set(name('NM'), PDFString.of(crypto.randomUUID()))
    annotations.push(context.register(entry))
  }
  const common = (mark: { text: string, timestamp: number }) => ({
    Type: 'Annot', T: unicode('Markup'), Contents: unicode(mark.text),
    M: PDFString.fromDate(new Date(mark.timestamp)), F: 4,
  })
  for (const mark of data.highlights) {
    const points = mark.quads.flat()
    const rect = bounds(points)
    const color = rgb(mark.color)
    attach(mark.pageNum, context.obj({
      ...common(mark), Subtype: subtypes[mark.style], Rect: rect, QuadPoints: points, C: color,
      CA: mark.style === 'highlight' ? highlightOpacity : 1,
      AP: { N: markAppearance(pdf, rect, mark, color) },
    }))
  }
  for (const mark of data.comments) {
    let icon = icons.get(mark.rotation)
    if (!icon) {
      icon = commentAppearance(pdf, mark.rotation)
      icons.set(mark.rotation, icon)
    }
    attach(mark.pageNum, context.obj({
      ...common(mark), Subtype: 'Text', Name: 'Comment', Open: false, Rect: bounds(mark.box),
      C: [1, 0.88, 0.43], AP: { N: icon },
    }))
  }
  appendBookmarks(pdf, data.bookmarks)
}
