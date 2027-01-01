import {
  PDFArray, PDFDict, PDFDocument, PDFName, PDFObject, PDFRef, PDFStream,
  concatTransformationMatrix, drawObject, popGraphicsState, pushGraphicsState,
} from 'pdf-lib'
import type { PageImage } from './pageImage'

export interface Rebuild {
  pages: number[]
  render: (page: number) => Promise<PageImage>
}

// Discard replaced streams, never a resource used on another page. pdf-lib
// otherwise writes even unreachable objects. Walk by reference so cycles in
// the page tree, outlines and annotations cannot cause recursion.
function discardUnusedObjects(pdf: PDFDocument) {
  const { context } = pdf
  const pending: PDFObject[] = Object.values(context.trailerInfo)
  const live = new Set<PDFRef>()
  while (pending.length) {
    const object = pending.pop()
    if (object instanceof PDFRef) {
      if (live.has(object)) continue
      live.add(object)
      const value = context.lookup(object)
      if (value) pending.push(value)
    } else if (object instanceof PDFStream) pending.push(object.dict)
    else if (object instanceof PDFDict) {
      for (const child of object.values()) pending.push(child)
    } else if (object instanceof PDFArray) {
      for (let i = 0; i < object.size(); i++) pending.push(object.get(i))
    }
  }
  for (const [ref] of context.enumerateIndirectObjects()) {
    if (!live.has(ref)) context.delete(ref)
  }
}

// Keep each page reference (bookmarks, links, widgets and annotations can
// target it), but replace its entire artwork, including every old text run.
// A white image painted over old content would still allow duplicate search.
export async function rebuildPages(pdf: PDFDocument, rebuild: Rebuild) {
  const { context } = pdf
  const pages = pdf.getPages()
  let bytes = 0
  for (const number of rebuild.pages) {
    const page = pages[number - 1]
    if (!page) throw Error('Invalid page to rebuild.')
    const image = await rebuild.render(number)
    const [left, bottom, right, top] = image.box
    if (!(left < right && bottom < top && image.width > 0 && image.height > 0 && image.bytes.length)) {
      throw Error('Could not rebuild page ' + number + '.')
    }
    bytes += image.bytes.length
    if (bytes > 500 * 1024 * 1024) throw Error('Rebuilt pages exceed 500 MB. Try fewer pages.')
    const stream = context.stream(image.bytes, {
      Type: 'XObject', Subtype: 'Image', Filter: image.filter, ColorSpace: image.colorSpace,
      Width: image.width, Height: image.height, BitsPerComponent: 8,
    })
    // Never mutate shared or inherited resources and content arrays.
    page.node.set(PDFName.Resources, context.obj({}))
    page.node.delete(PDFName.Contents)
    for (const key of ['Group', 'Thumb', 'StructParents']) page.node.delete(PDFName.of(key))
    const name = page.node.newXObject('MarkupPage', context.register(stream))
    page.pushOperators(pushGraphicsState(),
      concatTransformationMatrix(right - left, 0, 0, top - bottom, left, bottom),
      drawObject(name), popGraphicsState())
  }
  if (rebuild.pages.length) discardUnusedObjects(pdf)
}
