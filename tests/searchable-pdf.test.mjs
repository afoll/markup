import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { degrees, PDFDocument, PDFHexString, rgb } from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { recognizedText } from '../src/lib/ocr.ts'
import { createPdfCopy } from '../src/lib/pdfCopy.ts'

const fonts = 'node_modules/pdfjs-dist/standard_fonts/'
const font = await readFile(fonts + 'LiberationSans-Regular.ttf')

function createSearchablePdf(source, layers, fontBytes) {
  return createPdfCopy(source, { ocr: { layers, fontBytes } })
}

async function open(t, bytes) {
  // PDF.js may transfer the underlying buffer to its worker.
  const task = getDocument({ data: bytes.slice(), standardFontDataUrl: fonts })
  t.after(() => task.destroy())
  return task.promise
}

async function render(pdf, page) {
  const viewport = page.getViewport({ scale: 2 })
  const surface = pdf.canvasFactory.create(viewport.width, viewport.height)
  try {
    await page.render({ canvas: surface.canvas, viewport }).promise
    return Buffer.from(surface.context.getImageData(0, 0, viewport.width, viewport.height).data)
  } finally {
    pdf.canvasFactory.destroy(surface)
  }
}

test('searchable export preserves native text and pixels while aligning OCR on a rotated, cropped scan', async t => {
  const doc = await PDFDocument.create()
  doc.addPage([320, 430]).drawText('Existing text', { x: 40, y: 300, size: 14 })
  const scan = doc.addPage([320, 430])
  scan.setCropBox(20, 30, 260, 360)
  scan.setRotation(degrees(90))
  scan.drawRectangle({ x: 56, y: 54, width: 12, height: 75, color: rgb(0.7, 0.7, 0.7) })
  const source = await doc.save()
  const snapshot = source.slice()
  const before = await open(t, source)
  const original = await before.getPage(2)
  const viewport = original.getViewport({ scale: 2 })
  const { items } = recognizedText([{ bbox: { y0: 72, y1: 104 }, words: [
    { text: '“Café', bbox: { x0: 50, x1: 128 } },
    { text: 'déjà”', bbox: { x0: 136, x1: 200 } },
  ] }], viewport)

  const result = await createSearchablePdf(source, new Map([[2, items]]), font)
  assert.deepEqual(source, snapshot)
  const after = await open(t, result)
  assert.equal(after.numPages, 2)
  const native = await (await after.getPage(1)).getTextContent()
  assert.equal(native.items.map(item => item.str).join(''), 'Existing text')
  const page = await after.getPage(2)
  assert.deepEqual(page.view, original.view)
  assert.equal(page.rotate, original.rotate)
  assert.ok((await render(before, original)).equals(await render(after, page)), 'OCR must remain invisible')
  const text = await page.getTextContent()
  assert.equal(text.items.map(item => item.str).join(''), '“Café déjà”')
  const [a, b, , , x, y] = text.items[0].transform
  const [left, baseline] = viewport.convertToViewportPoint(x, y)
  assert.ok(Math.abs(a) < 0.01 && b > 0, 'words run horizontally on the displayed page')
  assert.ok(Math.abs(left - 50) < 1 && Math.abs(baseline - 97.6) < 1, 'word starts at the OCR baseline')
  const last = text.items.at(-1)
  const [start] = viewport.convertToViewportPoint(...last.transform.slice(4))
  assert.ok(Math.abs(start + last.width * viewport.scale - 200) < 1, 'selection ends at the last word edge')
})

test('searchable export rejects missing text, invalid pages, encrypted files and signatures', async () => {
  const doc = await PDFDocument.create()
  doc.addPage()
  const bytes = await doc.save()
  const items = [{ str: 'Text', transform: [10, 0, 0, 10, 42, 72], width: 20, height: 10 }]
  const layers = new Map([[1, items]])
  await assert.rejects(createSearchablePdf(bytes, new Map(), font), /recognize/i)
  await assert.rejects(createSearchablePdf(bytes, new Map([[2, items]]), font), /page 2/i)
  const protectedPdf = await readFile('tests/protected.pdf')
  await assert.rejects(createSearchablePdf(protectedPdf, layers, font), /encrypted/i)
  // A signature dictionary suffices to exercise the guard without a certificate.
  doc.context.register(doc.context.obj({ Type: 'Sig', ByteRange: [0, 1, 3, 4], Contents: PDFHexString.of('00') }))
  await assert.rejects(createSearchablePdf(await doc.save(), layers, font), /signature/i)
})
