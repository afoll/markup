import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { degrees, PDFDocument, PDFHexString, PDFName, PDFString } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { prepareAnnotations } from '../src/lib/annotationGeometry.ts'
import { createPdfCopy } from '../src/lib/pdfCopy.ts'

const fonts = 'node_modules/pdfjs-dist/standard_fonts/'
const timestamp = Date.UTC(2026, 0, 15)
const bookmark = {
  pageNum: 1, order: 1, title: 'Review – 確認', note: 'Private reminder', timestamp,
  color: '#1d4ed8', bold: true, italic: true, fraction: 0.25,
}
const comment = { pageNum: 1, x: 214, y: 202, text: 'How about Café?\n第二行', timestamp }
const highlight = {
  pageNum: 1, text: 'Two lines', color: 'pink', style: 'highlight', timestamp,
  rects: [{ x: 30, y: 180, width: 134, height: 16 }, { x: 30, y: 156, width: 63, height: 16 }],
}
const empty = { highlights: [], comments: [], bookmarks: [], includeBookmarkNotes: false }

async function open(t, bytes) {
  const task = getDocument({ data: bytes.slice(), standardFontDataUrl: fonts })
  t.after(() => task.destroy())
  return task.promise
}

async function copy(t, source, marks, ocr) {
  const original = source.slice()
  const pdf = await open(t, source)
  const annotations = await prepareAnnotations(pdf, { ...empty, ...marks }, new AbortController().signal)
  const bytes = await createPdfCopy(source, { annotations, ocr })
  assert.deepEqual(source, original)
  return open(t, bytes)
}

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 0.001, actual + ' should be near ' + expected)
}

test('rotated and cropped pages preserve multi-line highlights, comment anchors and bookmark positions', async t => {
  const doc = await PDFDocument.create()
  const marks = { highlights: [], comments: [], bookmarks: [] }
  for (const [index, rotation] of [0, 90, 180, 270].entries()) {
    const page = doc.addPage([320, 430])
    page.setCropBox(20, 30, 260, 360)
    page.setRotation(degrees(rotation))
    page.node.set(PDFName.of('UserUnit'), doc.context.obj(1.5))
    const pageNum = index + 1
    marks.highlights.push({ ...highlight, pageNum })
    marks.comments.push({ ...comment, pageNum })
    marks.bookmarks.unshift({ ...bookmark, pageNum, order: index })
  }
  const pdf = await copy(t, await doc.save(), marks)
  const outline = await pdf.getOutline()
  assert.equal(outline.length, 4)
  for (const [index, item] of outline.entries()) {
    const page = await pdf.getPage(index + 1)
    const view = page.getViewport({ scale: 1 })
    assert.equal(view.rotation, index * 90)
    assert.equal(view.userUnit, 1.5)
    assert.equal(await pdf.getPageIndex(item.dest[0]), index)
    assert.equal(item.dest[1].name, 'XYZ')
    const [left, top] = view.convertToViewportPoint(item.dest[2], item.dest[3])
    near(left, 0)
    near(top, view.height * bookmark.fraction)
    assert.equal(item.title, bookmark.title)
    assert.ok(item.bold && item.italic)
    assert.deepEqual([...item.color], [29, 78, 216])

    const annotations = await page.getAnnotations()
    assert.deepEqual(annotations.map(a => a.subtype), ['Highlight', 'Text'])
    const [ink, pin] = annotations
    assert.ok(ink.hasAppearance && pin.hasAppearance)
    assert.equal(ink.contentsObj.str, highlight.text)
    assert.deepEqual([...ink.color], [255, 120, 174])
    assert.equal(ink.quadPoints.length, 16)
    assert.equal(pin.contentsObj.str, comment.text)
    const [x1, y1, x2, y2] = pin.rect
    const [x, y] = view.convertToViewportPoint((x1 + x2) / 2, (y1 + y2) / 2)
    near(x, comment.x)
    near(view.height - y, comment.y)

    // Check the appearance in displayed pixels, including the gap between
    // lines and the blank region to the right of the shorter second line.
    const surface = pdf.canvasFactory.create(view.width, view.height)
    try {
      await page.render({ canvas: surface.canvas, viewport: view }).promise
      const green = (x, y) => surface.context.getImageData(x, view.height - y, 1, 1).data[1]
      assert.ok(green(140, 187) < 220 && green(40, 165) < 220)
      assert.equal(green(140, 165), 255)
      assert.equal(green(40, 175), 255)
    } finally {
      pdf.canvasFactory.destroy(surface)
    }
  }
})

test('native underlines and strikeouts follow the displayed text on cropped, rotated pages', async t => {
  const doc = await PDFDocument.create()
  const highlights = []
  for (const [index, rotation] of [0, 90, 180, 270].entries()) {
    const page = doc.addPage([320, 430])
    page.setCropBox(20, 30, 260, 360)
    page.setRotation(degrees(rotation))
    page.node.set(PDFName.of('UserUnit'), doc.context.obj(1.5))
    const pageNum = index + 1
    highlights.push({ ...highlight, pageNum, style: 'underline', color: 'blue' })
    highlights.push({ ...highlight, pageNum, style: 'strikethrough',
      rects: highlight.rects.map(rect => ({ ...rect, x: rect.x + 160 })) })
  }
  const pdf = await copy(t, await doc.save(), { highlights })
  for (let number = 1; number <= pdf.numPages; number++) {
    const page = await pdf.getPage(number)
    const marks = await page.getAnnotations()
    assert.deepEqual(marks.map(m => m.subtype), ['Underline', 'StrikeOut'])
    for (const mark of marks) {
      assert.ok(mark.hasAppearance)
      assert.equal(mark.contentsObj.str, highlight.text)
      assert.equal(mark.quadPoints.length, 16)
    }
    const view = page.getViewport({ scale: 3 })
    const surface = pdf.canvasFactory.create(view.width, view.height)
    try {
      await page.render({ canvas: surface.canvas, viewport: view }).promise
      const pixel = (x, y) => [...surface.context.getImageData(3 * x, view.height - 3 * y, 1, 1).data].slice(0, 3)
      for (const y of [180, 156]) {
        assert.deepEqual(pixel(40, y + 1.5), [...marks[0].color])
        assert.deepEqual(pixel(40, y + 7.5), [255, 255, 255])
        assert.deepEqual(pixel(200, y + 7.5), [...marks[1].color])
        assert.deepEqual(pixel(200, y + 1.5), [255, 255, 255])
      }
      assert.deepEqual(pixel(140, 157.5), [255, 255, 255])
      assert.deepEqual(pixel(300, 163.5), [255, 255, 255])
    } finally {
      pdf.canvasFactory.destroy(surface)
    }
  }
})

test('page edges clip highlights and keep pins visible even when a selected span falls beyond the crop', async t => {
  const doc = await PDFDocument.create()
  const page = doc.addPage([320, 430])
  page.setCropBox(20, 30, 260, 360)
  const outside = { x: -20, y: 32, width: 10, height: 18 }
  const rects = [outside, { x: -2, y: 32, width: 44, height: 18 }]
  const source = await doc.save()
  const pdf = await copy(t, source, {
    highlights: [{ ...highlight, rects }], comments: [{ ...comment, x: 0, y: 359 }],
  })
  const [ink, pin] = await (await pdf.getPage(1)).getAnnotations()
  assert.deepEqual(ink.rect, [20, 62, 62, 80])
  assert.deepEqual(pin.rect, [20, 368, 42, 390])
  await assert.rejects(copy(t, source, { highlights: [{ ...highlight, rects: [outside] }] }), /outside page 1/)
})

test('existing nested outlines, shared link arrays, form fields and native text survive export', async t => {
  const doc = await PDFDocument.create()
  const { context } = doc
  const first = doc.addPage()
  const second = doc.addPage()
  first.drawText('Existing text', { x: 30, y: 180, size: 14 })
  const link = context.register(context.obj({
    Type: 'Annot', Subtype: 'Link', Rect: [0, 0, 50, 50], Dest: [second.ref, 'Fit'],
  }))
  const shared = context.register(context.obj([link]))
  for (const page of [first, second]) page.node.set(PDFName.Annots, shared)
  const field = doc.getForm().createTextField('review')
  field.setText('In progress')
  field.addToPage(doc.addPage(), { x: 30, y: 80, width: 150, height: 24 })
  const root = context.obj({ Type: 'Outlines', Count: 1 })
  const parent = context.register(root)
  doc.catalog.set(PDFName.of('Outlines'), parent)
  const chapter = context.obj({ Title: PDFString.of('Chapter'), Parent: parent, Count: -1, Dest: [first.ref, 'Fit'] })
  const ref = context.register(chapter)
  const child = context.register(context.obj({ Title: PDFString.of('Section'), Parent: ref, Dest: [second.ref, 'Fit'] }))
  for (const key of ['First', 'Last']) {
    root.set(PDFName.of(key), ref)
    chapter.set(PDFName.of(key), child)
  }
  const pdf = await copy(t, await doc.save(), { bookmarks: [bookmark], highlights: [highlight] })
  const outline = await pdf.getOutline()
  assert.deepEqual(outline.map(item => item.title), ['Chapter', bookmark.title])
  assert.equal(outline[0].items[0].title, 'Section')
  assert.equal(outline[0].count, -1)
  const widget = (await pdf.getFieldObjects()).review.find(field => field.type === 'text')
  assert.equal(widget.value, 'In progress')
  const page = await pdf.getPage(1)
  assert.equal((await page.getTextContent()).items.map(item => item.str).join(''), 'Existing text')
  assert.deepEqual((await page.getAnnotations()).map(item => item.subtype), ['Link', 'Highlight'])
  const links = await (await pdf.getPage(2)).getAnnotations()
  assert.equal(links.length, 1)
  assert.equal(links[0].subtype, 'Link')
  assert.equal(await pdf.getPageIndex(links[0].dest[0]), 1)
})

test('bookmark headings retain order, destinations and expansion state in a PDF outline', async t => {
  const doc = await PDFDocument.create()
  doc.addPage()
  doc.addPage()
  const heading = { kind: 'heading', pageNum: 99, bold: true }
  const bookmarks = [
    { ...heading, id: 'a', title: 'Part A' },
    { ...bookmark, parentId: 'a', title: 'Start' },
    { ...heading, id: 'b', parentId: 'a', title: 'Notes', collapsed: true },
    { ...heading, id: 'c', parentId: 'b', title: 'Section' },
    { ...bookmark, parentId: 'c', pageNum: 2 },
    { ...heading, id: 'd', parentId: 'a', title: 'Empty' },
    { ...bookmark, title: 'End' },
  ].map((mark, order) => ({ ...mark, order })).reverse()
  const pdf = await copy(t, await doc.save(), { bookmarks })
  const outline = await pdf.getOutline()
  assert.deepEqual(outline.map(item => item.title), ['Part A', 'End'])
  const [part] = outline
  assert.ok(!part.dest)
  assert.ok(part.bold)
  assert.equal(part.count, 3)
  assert.deepEqual(part.items.map(item => item.title), ['Start', 'Notes', 'Empty'])
  const [start, notes, emptyHeading] = part.items
  assert.equal(await pdf.getPageIndex(start.dest[0]), 0)
  assert.equal(notes.count, -2)
  const [section] = notes.items
  assert.equal(section.count, 1)
  assert.equal(section.items[0].title, bookmark.title)
  assert.equal(await pdf.getPageIndex(section.items[0].dest[0]), 1)
  assert.ok(!emptyHeading.dest)
  assert.deepEqual(emptyHeading.items, [])
  const saved = await PDFDocument.load(await pdf.getData())
  const root = saved.catalog.lookup(PDFName.of('Outlines'))
  assert.equal(root.lookup(PDFName.of('Count')).asNumber(), 5)
})

test('bookmark notes stay private by default and can be shared as margin comments alongside OCR', async t => {
  const doc = await PDFDocument.create()
  doc.addPage([300, 400])
  const source = await doc.save()
  const plain = await copy(t, source, { bookmarks: [bookmark] })
  assert.deepEqual(await (await plain.getPage(1)).getAnnotations(), [])
  assert.equal((await plain.getOutline())[0].title, bookmark.title)
  const items = [{ str: 'Orchard', transform: [12, 0, 0, 12, 40, 72], width: 51, height: 12 }]
  const pdf = await copy(t, source, { bookmarks: [bookmark], includeBookmarkNotes: true }, {
    layers: new Map([[1, items]]), fontBytes: await readFile(fonts + 'LiberationSans-Regular.ttf'),
  })
  const page = await pdf.getPage(1)
  const [note] = await page.getAnnotations()
  assert.equal(note.subtype, 'Text')
  assert.equal(note.contentsObj.str, bookmark.title + '\n' + bookmark.note)
  assert.ok(note.rect[0] > 260 && note.rect[2] <= 300)
  assert.equal((await page.getTextContent()).items[0].str, 'Orchard')
})

test('empty or invalid selections, cancellation, encryption and signatures cannot produce a shared copy', async t => {
  const doc = await PDFDocument.create()
  doc.addPage()
  const pdf = await open(t, await doc.save())
  const controller = new AbortController()
  const prepare = marks => prepareAnnotations(pdf, { ...empty, ...marks }, controller.signal)
  await assert.rejects(prepare({}), /choose/i)
  await assert.rejects(prepare({ comments: [{ ...comment, pageNum: 22 }] }), /page 22/)
  const annotations = await prepare({ comments: [comment] })
  controller.abort()
  await assert.rejects(prepare({ bookmarks: [bookmark] }), { name: 'AbortError' })
  await assert.rejects(createPdfCopy(await readFile('tests/protected.pdf'), { annotations }), /encrypted/i)
  doc.context.register(doc.context.obj({ FT: 'Sig', V: {
    Type: 'Sig', ByteRange: [0, 1, 3, 4], Contents: PDFHexString.of('00'),
  } }))
  await assert.rejects(createPdfCopy(await doc.save(), { annotations }), /signature/i)
})
