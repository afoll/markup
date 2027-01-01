import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import {
  PDFDocument, TextRenderingMode, beginText, endText, setFontAndSize, setTextMatrix,
  setTextRenderingMode, showText, StandardFonts,
} from 'pdf-lib'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { _electron as electron } from 'playwright-core'
import { makeScan } from './reader-documents.mjs'

async function makeMixedScan() {
  const pdf = await PDFDocument.load(await makeScan(), { updateMetadata: false })
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const inaccurate = (page, text) => {
    const name = page.node.newFontDictionary('OriginalOCR', font.ref)
    page.pushOperators(beginText(), setFontAndSize(name, 22), setTextRenderingMode(TextRenderingMode.Invisible),
      setTextMatrix(1, 0, 0, 1, 50, 460), showText(font.encodeText(text)), endText())
  }
  inaccurate(pdf.getPage(0), 'Broken garden text')
  inaccurate(pdf.getPage(1), 'Old journal text')
  // Page 3 has no text. Page 4 has no pixels to recognize.
  inaccurate(pdf.addPage([420, 550]), 'Original blank page description')
  return pdf.save()
}

async function inspectCopy(file, annotated) {
  const task = getDocument({ data: new Uint8Array(await readFile(file)), standardFontDataUrl: 'node_modules/pdfjs-dist/standard_fonts/' })
  try {
    const doc = await task.promise
    assert.equal(doc.numPages, 4)
    const text = []
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n)
      text.push((await page.getTextContent()).items.map(item => item.str).join('').replace(/\s+/g, ' '))
    }
    assert.match(text[0], /planting a garden/i)
    assert.doesNotMatch(text[0], /broken/i)
    assert.equal(text[0].match(/garden/gi).length, 1)
    assert.equal(text[1], 'Old journal text')
    assert.match(text[2], /saving seeds/i)
    assert.equal(text[3], 'Original blank page description')
    const marks = await (await doc.getPage(1)).getAnnotations()
    assert.equal(marks.length, annotated ? 1 : 0)
    if (annotated) {
      assert.equal(marks[0].subtype, 'Highlight')
      assert.match(marks[0].contentsObj.str, /planting a garden/i)
    }
  } finally {
    await task.destroy()
  }
}

export async function checkOcrOverrides() {
  const profile = await mkdtemp(path.join(tmpdir(), 'markup-override-'))
  const file = path.join(profile, 'Mixed scan.pdf')
  const copy = path.join(profile, 'Reader copy.pdf')
  const shared = path.join(profile, 'Annotated copy.pdf')
  const executablePath = process.env.MARKUP_EXE
  const args = ['--user-data-dir=' + profile, file]
  if (!executablePath) args.unshift('.')
  const key = process.platform === 'darwin' ? 'Meta' : 'Control'
  let source
  let app, page
  const errors = []
  const click = name => page.getByRole('button', { name, exact: true }).click()
  const layer = (target, n, recognized) => target.locator('[data-page="' + n + '"] .textLayer[data-recognized="' + recognized + '"] span').first()
  const visible = locator => locator.waitFor({ state: 'attached', timeout: 30000 })
  const more = async item => { await click('More options'); await click(item) }
  const open = () => more('Recognize text…')
  const redo = () => page.getByLabel('Recognize pages that already have text', { exact: true })
  const numbers = () => page.getByLabel('Page numbers', { exact: true })
  const screen = name => page.getByRole('dialog').screenshot({ path: 'dist/screens/' + name + '.png', scale: 'css' })
  const destination = filePath => app.evaluate(({ dialog }, target) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: target })
  }, filePath)
  const launch = async () => {
    app = await electron.launch({ executablePath, args, timeout: 20000 })
    await app.context().setOffline(true)
    page = await app.firstWindow()
    page.setDefaultTimeout(12000)
    page.on('pageerror', error => errors.push(error.message))
    page.on('crash', () => errors.push('OCR test reader crashed'))
    await page.locator('[data-page="1"] canvas').waitFor()
  }
  try {
    await mkdir('dist/screens', { recursive: true })
    source = await makeMixedScan()
    await writeFile(file, source)
    await launch()
    await visible(layer(page, 1, false))
    await open()
    assert.ok(!(await redo().isChecked()))
    await click('Recognize')
    await page.getByText(/These pages already/).waitFor()

    // Keep Find open: it must invalidate the negative result, and display
    // the new range on the new layer without another keystroke.
    await page.keyboard.press(key + '+f')
    await page.getByRole('textbox', { name: 'Find in document' }).fill('planting a garden')
    await page.getByText('No matches').waitFor()
    await more('Save searchable PDF…')
    await click('Choose pages or redo OCR…')
    await numbers().fill('1, 4-7')
    assert.equal(await numbers().getAttribute('aria-invalid'), 'true')
    assert.ok(await page.getByRole('button', { name: 'Recognize and save…', exact: true }).isDisabled())
    await numbers().fill('1, 3–4, 1')
    await redo().check()
    assert.ok(await page.getByLabel('Save a searchable PDF when finished').isChecked())
    await screen('override-range')
    await destination(copy)
    await click('Recognize and save…')
    await page.getByText(/Searchable PDF saved.*2 pages/).waitFor({ timeout: 60000 })
    await inspectCopy(copy, false)
    await page.waitForFunction(() => globalThis.CSS.highlights.get('find-active')?.size === 1)
    await page.keyboard.press(key + '+f')
    await page.keyboard.press(key + '+Enter')
    await page.getByRole('search').waitFor({ state: 'detached' })
    assert.match(await page.evaluate(() => globalThis.getSelection().toString()), /planting a garden/i)
    await page.keyboard.press(key + '+h')
    await page.locator('.highlight-rect').first().waitFor()
    await page.keyboard.press(key + '+Shift+s')
    await page.getByLabel(/Include recognized text/).check()
    await destination(shared)
    await click('Save rebuilt copy…')
    await page.getByText('Annotated PDF saved.').waitFor({ timeout: 30000 })
    await inspectCopy(shared, true)
    console.log('Ranged OCR, empty page fallback, Find, selection, highlight and both rebuilt PDF copies OK')

    const [other] = await Promise.all([app.waitForEvent('window'), click('Open in new window')])
    other.on('pageerror', error => errors.push(error.message))
    await visible(layer(other, 1, true))
    await open()
    await screen('override-switch')
    await click('Use original text')
    for (const view of [page, other]) {
      await visible(layer(view, 1, false))
      assert.match(await layer(view, 1, false).textContent(), /Broken garden/)
      await view.locator('.highlight-rect').first().waitFor()
    }
    await app.close()
    await launch()
    await visible(layer(page, 1, false))
    await open()
    await click('Use OCR text')
    await visible(layer(page, 1, true))
    await more('Save searchable PDF…')
    await screen('override-save')
    await destination(copy)
    await click('Save rebuilt copy…')
    await page.getByText(/Searchable PDF saved/).waitFor({ timeout: 30000 })
    await inspectCopy(copy, false)

    // Temporary OCR should disappear on reopen without clobbering saved OCR.
    await open()
    await numbers().fill('2')
    await redo().check()
    await page.getByLabel('Save recognized text on this computer').uncheck()
    await click('Recognize')
    await page.getByText(/Recognized text on 1 page/).waitFor({ timeout: 30000 })
    await open()
    await page.getByLabel(/All pages/).check()
    await page.getByText(/Using OCR on 3 of 3/).waitFor()
    await page.keyboard.press('Escape')
    await app.close()
    await launch()
    await visible(layer(page, 1, true))
    await open()
    await page.getByLabel(/All pages/).check()
    await page.getByText(/Using OCR on 2 of 2/).waitFor()
    await click('Use original text')
    await visible(layer(page, 1, false))
    await open()
    await page.getByLabel(/All pages/).check()
    await click('Use OCR text')
    await visible(layer(page, 1, true))
    assert.deepEqual(new Uint8Array(await readFile(file)), source)
    assert.deepEqual(errors, [])
    console.log('Reversible OCR, multi-window updates, saved preferences and temporary results OK')
  } catch (error) {
    if (page && !page.isClosed()) {
      console.error(await page.locator('body').innerText({ timeout: 2000 }).then(s => s.slice(-400)).catch(String))
      await page.screenshot({ path: 'dist/screens/override-failure.png', scale: 'css' }).catch(() => {})
    }
    throw error
  } finally {
    await app?.close().catch(() => {})
    assert.equal(path.dirname(path.resolve(profile)), path.resolve(tmpdir()))
    assert.match(path.basename(profile), /^markup-override-[\w-]{6}$/)
    await rm(profile, { recursive: true, force: true, maxRetries: 5 })
  }
}
