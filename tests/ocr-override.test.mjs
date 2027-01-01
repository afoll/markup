import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { deflateSync } from 'node:zlib'
import { degrees, PDFDocument, PDFHexString, PDFName, PDFString, rgb } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { recognizedText } from '../src/lib/ocr.ts'
import { createPdfCopy } from '../src/lib/pdfCopy.ts'
import { activeRecognition, allPages, hasText, pageList, pageRange } from '../src/lib/recognition.ts'

const standardFontDataUrl = 'node_modules/pdfjs-dist/standard_fonts/'
const fontBytes = await readFile(standardFontDataUrl + 'LiberationSans-Regular.ttf')

test('page ranges are one-based, bounded, ordered and deduplicated', () => {
  assert.deepEqual(pageRange('1', 1), [1])
  assert.deepEqual(allPages(4), [1, 2, 3, 4])
  assert.equal(pageList([2, 6, 7, 10]), '2, 6–7, 10')
  assert.equal(pageList([1, 3, 5, 7, 9, 11, 13]), '1, 3, 5, 7, 9, 11, …')
  assert.deepEqual(pageRange('10, 4-6, 2 – 4, 10, 7—8', 10), [2, 3, 4, 5, 6, 7, 8, 10])
  for (const bad of ['', '-1', '1, 0', '4-', '10-2', '0-5', '2,,3', '1,2,', '3,9-11', '1.2', '2e2', '1-99999999999']) {
    assert.deepEqual(pageRange(bad, 10), [], bad)
  }
})

test('the ordinary OCR path skips existing text, and inactive results stay out of exports', () => {
  assert.equal(hasText({ items: [{ str: '   ' }, { type: 'endMarkedContent' }] }), false)
  assert.equal(hasText({ items: [{ str: '7' }] }), true)
  const results = new Map([
    [7, { active: true, replacesText: true }],
    [4, { active: false, replacesText: true }],
    [2, { active: true, replacesText: false }],
  ])
  assert.deepEqual(activeRecognition(results).map(([n]) => n), [2, 7])
  assert.equal(results.size, 3)
})

async function open(t, source) {
  const task = getDocument({ data: source.slice(), standardFontDataUrl })
  t.after(() => task.destroy())
  return task.promise
}

async function pixels(pdf, page, rotation) {
  const viewport = page.getViewport({ scale: 1, rotation })
  const { width, height } = viewport
  const surface = pdf.canvasFactory.create(width, height)
  try {
    await page.render({ canvas: surface.canvas, viewport, annotationMode: 0 }).promise
    return surface.context.getImageData(0, 0, width, height).data
  } finally {
    pdf.canvasFactory.destroy(surface)
  }
}

test('rebuilt pages replace old text, retain geometry, destinations and annotations, and leave other pages alone', async t => {
  const file = await PDFDocument.create()
  const cover = file.addPage([240, 300])
  cover.drawText('Original cover', { x: 18, y: 172, size: 15 })
  const rotations = [0, 90, 180, 270]
  for (const rotation of rotations) {
    const page = file.addPage([240, 300])
    page.setRotation(degrees(rotation))
    page.setCropBox(10, 14, 200, 250)
    page.node.set(PDFName.of('UserUnit'), file.context.obj(1.5))
    page.drawText('Obsolete', { x: 21, y: 87, size: 12 })
    page.drawRectangle({ x: 20, y: 147, width: 32, height: 44, color: rgb(.24, .48, .78) })
    page.node.addAnnot(file.context.register(file.context.obj({
      Type: 'Annot', Subtype: 'Link', Rect: [22, 57, 63, 99],
      A: { S: 'URI', URI: PDFString.of('https://example.org/') },
    })))
  }
  const source = await file.save()
  const original = source.slice()
  const before = await open(t, source)
  const layers = new Map()
  const pages = [2, 3, 4, 5]
  for (const n of pages) {
    const page = await before.getPage(n)
    const viewport = page.getViewport({ scale: 1 })
    layers.set(n, recognizedText([{ bbox: { y0: 45, y1: 60 }, words: [
      { text: 'Corrected', bbox: { x0: 26, x1: 95 } },
    ] }], viewport).items)
  }
  const render = async n => {
    const page = await before.getPage(n)
    const rgba = await pixels(before, page, 0)
    const { width, height } = page.getViewport({ scale: 1, rotation: 0 })
    const bytes = deflateSync(rgba.filter((_, i) => i % 4 !== 3))
    return { box: page.view, width, height, colorSpace: 'DeviceRGB', filter: 'FlateDecode', bytes }
  }
  const annotations = {
    highlights: [], comments: [{ pageNum: 3, box: [20, 35, 42, 57], rotation: 90, text: 'My note', timestamp: 10 }],
    bookmarks: [{ pageNum: 4, point: [20, 87], title: 'Study' }],
  }
  const out = await createPdfCopy(source, { annotations, ocr: { layers, fontBytes, rebuild: { pages, render } } })
  assert.deepEqual(source, original)
  const after = await open(t, out)
  assert.equal(after.numPages, 5)
  const outline = await after.getOutline()
  assert.equal(await after.getPageIndex(outline[0].dest[0]), 3)
  const first = await after.getPage(1)
  assert.equal((await first.getTextContent()).items[0].str, 'Original cover')
  for (const n of pages) {
    const page = await after.getPage(n)
    const old = await before.getPage(n)
    assert.deepEqual(page.view, old.view)
    assert.equal(page.userUnit, 1.5)
    assert.equal(page.rotate, old.rotate)
    assert.equal((await page.getTextContent()).items.map(item => item.str).join(''), 'Corrected')
    const [x, y] = page.getViewport({ scale: 1 }).convertToViewportPoint(...(await page.getTextContent()).items[0].transform.slice(4))
    assert.ok(Math.abs(x - 26) < .05 && Math.abs(y - 57) < .05)
    const marks = await page.getAnnotations()
    assert.equal(marks[0].url, 'https://example.org/')
    if (n === 3) assert.equal(marks[1].contentsObj.str, 'My note')
    const a = await pixels(before, old, old.rotate)
    const b = await pixels(after, page, page.rotate)
    const difference = a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length
    assert.ok(difference < 1, 'Artwork shifted on page ' + n + ': ' + difference)
  }
})

test('a rebuild cannot erase pages without OCR, touch signed files or silently lose a failed page', async () => {
  const doc = await PDFDocument.create()
  doc.addPage()
  const source = await doc.save()
  const layers = new Map()
  const rebuild = { pages: [1], render: () => { throw Error('Render failed') } }
  const options = { ocr: { layers, fontBytes, rebuild } }
  await assert.rejects(createPdfCopy(source, options), /Missing replacement text/)
  layers.set(1, [{ str: 'Text' }])
  await assert.rejects(createPdfCopy(source, options), /Render failed/)
  doc.context.register(doc.context.obj({ Type: 'Sig', ByteRange: [0, 1, 3, 4], Contents: PDFHexString.of('00') }))
  await assert.rejects(createPdfCopy(await doc.save(), options), /signature/)
  await assert.rejects(createPdfCopy(await readFile('tests/protected.pdf'), options), /encrypted/)
})
