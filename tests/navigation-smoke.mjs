import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { PDFDocument, PDFName, PDFString, rgb } from 'pdf-lib'
import { _electron as electron } from 'playwright-core'
import { Library } from '../electron/db/database.ts'
import { checkBookmarkGroups } from './bookmark-groups.mjs'

const url = 'https://example.org/garden/archive?season=summer#seeds'

async function navigationPDF() {
  const pdf = await PDFDocument.create({ updateMetadata: false })
  const { context, catalog } = pdf
  const pages = ['Orchard guide', 'Summer care', 'Watering schedule', 'Further reading'].map(title => {
    const page = pdf.addPage([510, 720])
    page.drawText(title, { x: 48, y: 650, size: 25 })
    return page
  })

  // The chapter points directly to a page. Its child uses a PDF name tree.
  const root = context.obj({ Type: 'Outlines', Count: 2 })
  const parent = context.register(root)
  catalog.set(PDFName.of('Outlines'), parent)
  const chapter = context.obj({
    Parent: parent, Title: PDFString.of('Summer care'), Count: 1, Dest: [pages[1].ref, 'Fit'],
  })
  const chapterRef = context.register(chapter)
  root.set(PDFName.of('First'), chapterRef)
  root.set(PDFName.of('Last'), chapterRef)
  const dest = PDFString.of('watering')
  catalog.set(PDFName.of('Names'), context.obj({ Dests: { Names: [dest, [pages[2].ref, 'XYZ', 0, 720, null]] } }))
  const section = context.register(context.obj({
    Parent: chapterRef, Title: PDFString.of('Watering schedule'), A: { S: 'GoTo', D: dest },
  }))
  chapter.set(PDFName.of('First'), section)
  chapter.set(PDFName.of('Last'), section)

  function link(page, label, action) {
    page.drawText(label, { x: 48, y: 590, size: 16, color: rgb(0.1, 0.3, 0.8) })
    page.node.addAnnot(context.register(context.obj({
      Type: 'Annot', Subtype: 'Link', Rect: [48, 586, 260, 606], Border: [0, 0, 0], A: action,
    })))
  }
  link(pages[2], 'See further reading', { S: 'GoTo', D: [pages[3].ref, 'Fit'] })
  link(pages[3], 'Open the garden archive', { S: 'URI', URI: PDFString.of(url) })
  return pdf.save()
}

async function checkOutlineAndLinks(app, page) {
  const button = name => page.getByRole('button', { name, exact: true })
  const sidebar = page.getByRole('complementary', { name: 'Document navigation' })
  const sheet = n => page.locator('.pdf-page-container[data-page="' + n + '"]')
  const waitPage = async n => {
    await page.waitForFunction(n => globalThis.document.querySelector('[aria-label="Page number"]')?.value === String(n), n)
    await sheet(n).locator('canvas').waitFor()
  }
  await waitPage(1)
  await button('Toggle navigation').click()
  await button('Outline').click()
  await sidebar.getByText('Summer care', { exact: true }).click()
  await waitPage(2)
  const nested = sidebar.getByText('Watering schedule', { exact: true })
  const search = sidebar.getByRole('searchbox', { name: 'Search outline' })
  await button('Collapse Summer care').click()
  await nested.waitFor({ state: 'hidden' })
  await search.fill('watering')
  await nested.waitFor()
  await search.clear()
  await nested.waitFor({ state: 'hidden' })
  await button('Expand Summer care').click()
  await nested.click()
  await waitPage(3)
  await page.screenshot({ path: 'dist/screens/outline.png', scale: 'css' })
  // A small desktop (including Windows CI) may already have the compact
  // toolbar. Exercise the overflow menu even on larger development screens.
  const checkHistory = async compact => {
    if (compact) await button('More options').click()
    await button('Go back').click()
    await waitPage(2)
    if (compact) await button('More options').click()
    await button('Go forward').click()
    await waitPage(3)
  }
  if (await page.evaluate(() => globalThis.innerWidth < 1024)) {
    await checkHistory(true)
  } else {
    await checkHistory(false)
    const before = await sheet(3).boundingBox()
    const original = await app.evaluate(({ BaseWindow }) => {
      const win = BaseWindow.getAllWindows()[0]
      const bounds = win.getBounds()
      win.setBounds({ ...bounds, width: 820 })
      return bounds
    })
    try {
      await page.waitForFunction(() => globalThis.innerWidth < 1024)
      assert.equal(await button('Go back').isVisible(), false)
      await checkHistory(true)
    } finally {
      await app.evaluate(({ BaseWindow }, bounds) => BaseWindow.getAllWindows()[0].setBounds(bounds), original)
    }
    // Let the fitted page settle before clicking the link after a resize.
    await page.waitForFunction(({ width, y }) => {
      const box = globalThis.document.querySelector('.pdf-page-container[data-page="3"]')?.getBoundingClientRect()
      return box && Math.abs(box.width - width) < 1 && Math.abs(box.y - y) < 1
    }, before)
  }

  // Stub the OS boundaries before following either link. Cancel the first
  // browser prompt and accept the second. No browser or network is used.
  const stub = await app.evaluateHandle(({ dialog, shell }) => {
    const { showMessageBox } = dialog
    const { openExternal } = shell
    const events = []
    dialog.showMessageBox = async (_owner, options) => {
      const response = events.length ? 1 : 0
      events.push(['prompt', options.detail, options.defaultId, options.cancelId])
      return { response }
    }
    shell.openExternal = async href => { events.push(['open', href]) }
    return { events, restore() { dialog.showMessageBox = showMessageBox; shell.openExternal = openExternal } }
  })
  try {
    await sheet(3).getByRole('link').click()
    await waitPage(4)
    await page.keyboard.press('Alt+ArrowLeft')
    await waitPage(3)
    await page.keyboard.press('Alt+ArrowRight')
    await waitPage(4)
    const web = sheet(4).getByRole('link', { name: /example\.org/ })
    await web.click()
    await web.focus()
    await web.press('Enter')
    const deadline = Date.now() + 5000
    while (Date.now() < deadline && await stub.evaluate(s => s.events.length) < 3) await delay(25)
    assert.deepEqual(await stub.evaluate(s => s.events), [
      ['prompt', url, 0, 0], ['prompt', url, 0, 0], ['open', url],
    ])
    await waitPage(4)
  } finally {
    await stub.evaluate(s => s.restore())
    await stub.dispose()
  }
  console.log('Nested PDF outline, named destinations, history, internal links and web link confirmation OK')
}

export async function checkNavigation() {
  const profile = await mkdtemp(path.join(tmpdir(), 'markup-navigation-'))
  const file = path.join(profile, 'Orchard guide.pdf')
  const executablePath = process.env.MARKUP_EXE
  const args = ['--user-data-dir=' + profile, file]
  if (!executablePath) args.unshift('.')
  const errors = []
  let app, page
  async function launch() {
    app = await electron.launch({ executablePath, args, timeout: 20000 })
    await app.context().setOffline(true)
    page = await app.firstWindow()
    page.setDefaultTimeout(8000)
    page.on('crash', () => errors.push('Reader tab crashed'))
    page.on('pageerror', error => errors.push(error.message))
    await page.locator('.pdf-page-container canvas').first().waitFor()
    return page
  }
  async function restart() {
    const closed = app.waitForEvent('close', { timeout: 10000 })
    await app.evaluate(({ BaseWindow }) => BaseWindow.getAllWindows()[0].close())
    await closed
    app = null
    return launch()
  }
  try {
    const bytes = await navigationPDF()
    await writeFile(file, bytes)
    const library = new Library(path.join(profile, 'markup.db'))
    try {
      library.identify(file, createHash('sha256').update(bytes).digest('hex'))
      library.saveBookmarks(file, Array.from({ length: 150 }, (_, order) => ({
        id: 'note-' + order, title: 'Reading note ' + String(order + 1).padStart(3, '0'),
        pageNum: order % 4 + 1, order, timestamp: Date.UTC(2026, 0, 1) + order,
      })))
    } finally {
      library.close()
    }
    await launch()
    await checkOutlineAndLinks(app, page)
    await checkBookmarkGroups(page, restart)
    assert.deepEqual(errors, [])
  } catch (error) {
    if (page && !page.isClosed()) await page.screenshot({ path: 'dist/screens/navigation-failure.png', scale: 'css' }).catch(() => {})
    throw error
  } finally {
    await app?.close().catch(() => {})
    assert.equal(path.dirname(path.resolve(profile)), path.resolve(tmpdir()))
    assert.match(path.basename(profile), /^markup-navigation-[\w-]{6}$/)
    await rm(profile, { recursive: true, force: true, maxRetries: 5 })
  }
}
