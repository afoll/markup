import assert from 'node:assert/strict'
import test from 'node:test'
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { makeFieldGuide, makeHandout, makeScan } from './reader-documents.mjs'

async function open(t, make) {
  const data = await make()
  const task = getDocument({ data, standardFontDataUrl: 'node_modules/pdfjs-dist/standard_fonts/' })
  t.after(() => task.destroy())
  return task.promise
}

test('generated search fixtures contain whole words, partial matches and a true line break', async t => {
  const guide = await open(t, makeFieldGuide)
  assert.equal(guide.numPages, 4)
  for (let n = 1; n <= guide.numPages; n++) {
    const { items } = await (await guide.getPage(n)).getTextContent()
    const text = items.map(item => item.str).join(' ')
    assert.equal(text.match(/\bbed\b/gi).length, 8)
    assert.equal(text.match(/bed/gi).length, n === 4 ? 8 : 9)
  }
  const handout = await open(t, makeHandout)
  const { items } = await (await handout.getPage(1)).getTextContent()
  assert.match(items.map(item => item.str + (item.hasEOL ? '\n' : '')).join(''), /morn-\ning sunlight/)
})

test('the OCR fixture contains images on every page and no native text', async t => {
  const scan = await open(t, makeScan)
  assert.equal(scan.numPages, 3)
  for (let n = 1; n <= scan.numPages; n++) {
    const page = await scan.getPage(n)
    assert.equal((await page.getTextContent()).items.length, 0)
    assert.ok((await page.getOperatorList()).fnArray.includes(OPS.paintImageXObject))
    page.cleanup()
  }
})
