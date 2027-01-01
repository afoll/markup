import assert from 'node:assert/strict'
import { copyFile, mkdtemp, readFile, writeFile, mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import path from 'node:path'
import { _electron as electron } from 'playwright-core'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { makePDF } from './long-document.mjs'
import { checkOcrOverrides } from './ocr-override-smoke.mjs'
import { checkNavigation } from './navigation-smoke.mjs'
import { makeFieldGuide, makeHandout, makeScan } from './reader-documents.mjs'

const profile = await mkdtemp(path.join(tmpdir(), 'markup-smoke-'))
const sample = path.join(profile, 'Growing plan.pdf')
const scan = path.join(profile, 'Garden notes.pdf')
const handout = path.join(profile, 'Orchard map.pdf')
// A blank, one-page fixture generated using PdfWriter.add_blank_page() and
// PdfWriter.encrypt('reading'). Running these tests needs no Python setup.
const protectedPDF = path.resolve('tests/protected.pdf')
const long = path.join(profile, 'Long document.pdf')
const bad = path.join(profile, 'Invalid.pdf')
const errors = []
let app, page
const mod = process.platform === 'darwin' ? 'Meta' : 'Control'
const key = combo => page.keyboard.press(combo.replace('Mod', mod))
const byName = name => page.getByRole('button', { name, exact: true })
const navigation = () => page.getByRole('complementary', { name: 'Document navigation' })
const annotations = () => page.getByRole('complementary', { name: 'Annotations' })
const click = name => byName(name).click()
const jump = () => page.getByLabel('Page number', { exact: true })
const activeTab = file => page.getByRole('tab', { name: path.basename(file), exact: true, selected: true })
const windowCount = () => app.evaluate(({ BaseWindow }) => BaseWindow.getAllWindows().length)
const shot = name => page.screenshot({ path: 'dist/screens/' + name + '.png', scale: 'css', animations: 'disabled' })
const waitPage = async n => {
  await page.waitForFunction(n => document.querySelector('[aria-label="Page number"]')?.value === String(n), n)
  await page.locator('.pdf-page-container[data-page="' + n + '"] canvas').waitFor()
}

async function launch(file) {
  const executablePath = process.env.MARKUP_EXE
  const args = ['--user-data-dir=' + profile]
  if (!executablePath) args.unshift('.')
  if (file) args.push(file)
  app = await electron.launch({ executablePath, args, timeout: 20000 })
  app.process().on('exit', (code, signal) => {
    if (code || signal) console.error('Electron exited', code, signal)
  })
  await app.context().setOffline(true)
  await attach(await app.firstWindow())
}

async function checkLayouts() {
  const viewer = page.locator('.pdf-viewer')
  const sheets = page.locator('.pdf-page-container')
  const scrolling = page.getByRole('switch', { name: 'Continuous scrolling' })
  await click('Page layout')
  assert.ok(await scrolling.isChecked())
  await click('Two pages')
  await page.locator('[data-page="4"] canvas').waitFor()
  const [left, right, below] = await sheets.evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().toJSON()))
  assert.equal(left.top, right.top)
  assert.ok(right.left > left.right && below.top > left.bottom)
  const bounds = await viewer.boundingBox()
  assert.ok(left.x >= bounds.x && right.right <= bounds.x + bounds.width && left.top >= bounds.y)
  await shot('continuous-spreads')
  await viewer.evaluate(el => el.scrollTo(0, el.scrollHeight))
  await waitPage(3)
  await page.locator('[data-page="4"]').click({ position: { x: 10, y: 12 } })
  await waitPage(4)
  await click('Page layout')
  assert.ok(await scrolling.isChecked())
  await shot('layout-menu')
  await scrolling.click()
  assert.ok(!await scrolling.isChecked())
  await click('Page layout')
  await waitPage(4)
  assert.equal(await sheets.count(), 2)
  assert.equal(await sheets.first().getAttribute('data-page'), '3')
  await shot('spread')
  await key('ArrowLeft')
  await waitPage(1)
  await viewer.hover()
  await page.mouse.wheel(0, 100)
  await waitPage(3)
  await click('Page layout')
  await click('Single page')
  await waitPage(3)
  assert.equal(await sheets.count(), 1)
  await viewer.hover()
  await page.mouse.wheel(0, -100)
  await waitPage(2)
  await click('Page layout')
  assert.ok(!await scrolling.isChecked())
  await scrolling.click()
  await click('Page layout')
  await waitPage(2)
  await key('Home')
  await waitPage(1)
  console.log('Single pages and spreads with continuous scrolling on and off OK')
}

async function checkUpdates() {
  // Exercise the real IPC paths without contacting GitHub or launching a browser.
  const stub = await app.evaluateHandle(({ net, shell, app }) => {
    const { fetch } = net
    const { openExternal } = shell
    const calls = { checks: 0, opened: [] }
    net.fetch = async () => {
      calls.checks++
      if (calls.checks === 1) throw Error('Offline')
      const tag_name = calls.checks === 2 ? 'v99.0.0' : 'v' + app.getVersion()
      return Response.json({ tag_name, draft: false, prerelease: false, html_url: 'https://example.org/' })
    }
    shell.openExternal = async url => { calls.opened.push(url) }
    return { calls, restore() { net.fetch = fetch; shell.openExternal = openExternal } }
  })
  try {
    await click('More options')
    await click('About Markup')
    await page.getByRole('dialog', { name: 'About Markup' }).waitFor()
    assert.equal(await stub.evaluate(s => s.calls.checks), 0)
    await click('Check for updates')
    await page.getByText(/Couldn’t check for updates/).waitFor()
    await shot('update-offline')
    await click('Try again')
    await page.getByText(/Markup 99\.0\.0 is available/).waitFor()
    assert.deepEqual(await stub.evaluate(s => s.calls), { checks: 2, opened: [] })
    await shot('update-available')
    await click('View release on GitHub')
    assert.deepEqual(await stub.evaluate(s => s.calls.opened), ['https://github.com/afoll/markup/releases/latest'])
    await key('Escape')
    await click('More options')
    await click('Check for updates')
    await page.getByText('You’re up to date.').waitFor()
    assert.equal(await stub.evaluate(s => s.calls.checks), 3)
    await click('Done')
  } finally {
    await stub.evaluate(s => s.restore())
    await stub.dispose()
  }
  console.log('Manual update checks, retry and opening the fixed release page OK')
}

async function checkWelcome() {
  // A reload on the empty tab exposes the policy on the actual file response.
  const response = await page.reload({ waitUntil: 'domcontentloaded' })
  assert.equal(new URL(page.url()).protocol, 'file:')
  const directives = (await response.headerValue('content-security-policy')).split(';').map(s => s.trim())
  for (const directive of ["script-src 'self' 'wasm-unsafe-eval'", "object-src 'none'", "frame-src 'none'"]) {
    assert.ok(directives.includes(directive), 'Missing CSP directive ' + directive)
  }
  await page.getByText(path.basename(sample)).waitFor()
  await assert.rejects(page.evaluate(() => window.electronAPI.savePreferences({
    appearance: { theme: 'light', pageColor: 'original' },
  })), /Invalid reading preferences/)
  assert.equal((await page.evaluate(() => window.electronAPI.getPreferences())).appearance.theme, 'dark')
  const { version } = JSON.parse(await readFile('package.json', 'utf8'))
  await page.locator('main img').evaluate(image => image.decode())
  await click('About Markup')
  const about = page.getByRole('dialog', { name: 'About Markup' })
  await about.getByText('Version ' + version).waitFor()
  await about.locator('img').evaluate(image => image.decode())
  await shot('about')
  await click('Markup license (MIT)')
  assert.match(await page.getByLabel('License text').innerText(), /Markup contributors/)
  await page.getByRole('dialog', { name: 'Markup license' }).getByRole('button', { name: 'About Markup' }).click()
  await click('Third-party licenses')
  await page.getByLabel('Component', { exact: true }).selectOption({ label: 'OCR · leptonica' })
  assert.match(await page.getByLabel('License text').innerText(), /Leptonica/)
  await shot('licenses')
  await click('Done')
  console.log('File response policy, reading preferences and offline licenses OK')
}

async function attach(view) {
  page = view
  page.on('crash', () => errors.push('Reader tab crashed'))
  page.setDefaultTimeout(8000)
  // Let Electron drive prefers-color-scheme, including changes during a test.
  // Playwright otherwise forces every window to light.
  await page.emulateMedia({ colorScheme: null })
  page.on('pageerror', err => { console.error(err); errors.push(err.message) })
  page.on('console', m => { if (['warning', 'error'].includes(m.type())) console.log(m.type(), m.text().slice(0, 300)) })
  await page.waitForLoadState('domcontentloaded')
}

// Playwright reports each WebContentsView as a page, including tabs in
// the same native window. Attach before interacting with the new reader.
async function newView(action) {
  const previous = page
  const [view] = await Promise.all([app.waitForEvent('window', { timeout: 12000 }), action()])
  await attach(view)
  // A password dialog can make the rest of the page temporarily inert.
  await page.locator('[role="tab"][aria-selected="true"]').waitFor({ state: 'attached' })
  return previous
}

async function closeCurrentTab() {
  const current = page
  const closed = current.waitForEvent('close')
  // The WebContents may close between keydown and keyup.
  await key('Mod+w').catch(error => { if (!current.isClosed()) throw error })
  await closed
}

async function closeAndReturn(previous, file) {
  await closeCurrentTab()
  page = previous
  await activeTab(file).waitFor()
}

async function closeBackgroundTab(previous, file) {
  await Promise.all([previous.waitForEvent('close'), click('Close ' + path.basename(file))])
}

// Drive the native picker without changing the production preload or renderer.
async function openPicker(...files) {
  await app.evaluate(({ dialog }, filePaths) => {
    dialog.showOpenDialog = async (_window, options) => {
      if (filePaths.length > 1 && !options.properties.includes('multiSelections')) {
        throw Error('Native picker does not allow multiple documents')
      }
      return { canceled: false, filePaths }
    }
  }, files)
  await key('Mod+o')
}

async function dropFile(file) {
  // Preserve Chromium's disk-backed File so the preload must resolve the path.
  const input = await page.evaluateHandle(() => {
    const input = document.createElement('input')
    input.type = 'file'
    return input
  })
  await input.setInputFiles(file)
  await input.evaluate(input => {
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(input.files[0])
    document.querySelector('main').dispatchEvent(new DragEvent('drop', { dataTransfer, bubbles: true }))
  })
}

async function dragLine(locator, text) {
  await locator.first().waitFor({ state: 'attached' })
  const rect = await locator.evaluateAll((nodes, text) => {
    const line = nodes.find(el => text ? el.textContent.includes(text) : el.textContent.trim().length >= 12 && el.getBoundingClientRect().width > 60)
    return line.getBoundingClientRect().toJSON()
  }, text)
  await page.mouse.move(rect.x + 1, rect.y + rect.height / 2)
  await page.mouse.down()
  await page.mouse.move(rect.x + rect.width - 1, rect.y + rect.height / 2, { steps: 12 })
  // Let Chromium process the last coalesced drag before releasing the button.
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)))
  await page.mouse.up()
}

async function closeWindow() {
  const closed = app.waitForEvent('close', { timeout: 10000 })
  await app.evaluate(({ BaseWindow }) => BaseWindow.getAllWindows()[0].close())
  await closed
  app = null
}

async function closeSecondWindow(primaryId) {
  const closed = page.waitForEvent('close')
  await app.evaluate(({ BaseWindow }, id) => BaseWindow.getAllWindows().find(win => win.id !== id).close(), primaryId)
  await closed
}

// The long fixture is a letter-sized PDF with pure black type. At 135%
// its edges land on fractional pixels, even on a 100% scale display.
async function checkPageResolution() {
  await click('Zoom')
  const zoom = page.getByLabel('Custom zoom percentage')
  await zoom.fill('135')
  await zoom.press('Enter')
  const sheet = page.locator('[data-page="1"][data-scale="1.35"]')
  const [width, height] = await sheet.evaluate(element => new Promise(resolve => {
    const observer = new ResizeObserver(([entry]) => {
      observer.disconnect()
      const size = entry.devicePixelContentBoxSize[0]
      resolve([size.inlineSize, size.blockSize])
    })
    observer.observe(element, { box: 'device-pixel-content-box' })
  }))
  if (width * height > 12_000_000) return
  // The old bitmap remains visible until the new render completes.
  await page.waitForFunction(([w, h]) => {
    const canvas = document.querySelector('[data-page="1"] canvas')
    return canvas?.width === w && canvas.height === h
  }, [width, height])
  const result = await sheet.locator('canvas').evaluate(canvas => {
    const { data } = canvas.getContext('2d').getImageData(0, 0, canvas.width, Math.ceil(canvas.height / 6))
    let ink = 0
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]]
      if (Math.max(r, g, b) - Math.min(r, g, b) > 5) return 'color fringe'
      if (r < 200) ink++
    }
    return ink > 20 ? 'black text' : 'blank'
  })
  assert.equal(result, 'black text')
  console.log('Fractional zoom matches physical pixels and black type has no colored edges')
}

async function checkTabs(paper) {
  const book = page
  assert.equal(await windowCount(), 1)
  await key('Mod+Shift+Tab')
  page = paper
  await activeTab(handout).waitFor()
  assert.equal(await page.getByRole('textbox', { name: 'Find in document' }).inputValue(), 'morning sunlight')
  assert.equal(await byName('Zoom').innerText(), '100%')
  await key('Mod+Tab')
  page = book
  await activeTab(long).waitFor()
  await waitPage(125)

  // Opening an existing tab via the picker should select it without reloading.
  await openPicker(handout)
  page = paper
  await activeTab(handout).waitFor()
  assert.equal(await page.getByRole('tab').count(), 2)
  await page.getByRole('tab', { name: path.basename(long) }).click()
  page = book
  await activeTab(long).waitFor()
  await waitPage(125)
  await shot('tabs')
  await closeBackgroundTab(paper, handout)
  await newView(() => key('Mod+t'))
  await byName('Open PDF').waitFor()
  assert.equal(await windowCount(), 1)
  await closeAndReturn(book, long)
  await newView(() => key('Mod+n'))
  await byName('Open PDF').waitFor()
  assert.equal(await windowCount(), 2)
  await closeAndReturn(book, long)
  await waitPage(125)
  console.log('Tabs keep their position, zoom and search. New tab and new window shortcuts OK')
}

const commentText = 'Compare the two planting dates.'

async function checkComments() {
  await click('Add a comment')
  await key('Escape')
  assert.equal(await byName('Add a comment').getAttribute('aria-pressed'), 'false')
  await key('Mod+m')
  const sheet = byName('Place comment on page 1')
  const box = await sheet.boundingBox()
  const location = { x: Math.round(box.width * 0.78), y: Math.round(box.height * 0.45) }
  await sheet.click({ position: location })
  const field = page.getByRole('textbox', { name: 'Comment', exact: true })
  assert.ok(await byName('Save comment').isDisabled())
  await field.fill('First draft')
  await click('Save comment')
  const pin = page.locator('button.comment-pin')
  await pin.click()
  await field.fill(commentText)
  await shot('edit-comment')
  await key('Mod+Enter')
  await page.getByTitle(commentText, { exact: true }).waitFor()
  await key('Mod+0')
  await page.locator('[data-page="1"][data-scale="1"]').waitFor()
  const anchor = await pin.evaluate(element => {
    const rect = element.getBoundingClientRect()
    const parent = element.closest('[data-page]').getBoundingClientRect()
    return [(rect.x + rect.width / 2 - parent.x) / parent.width, (rect.y + rect.height / 2 - parent.y) / parent.height]
  })
  assert.ok(Math.abs(anchor[0] - 0.78) < 0.01 && Math.abs(anchor[1] - 0.45) < 0.01)
  await key('Mod+2')
  await key('Mod+Shift+m')
  await annotations().getByText(commentText).waitFor()
  await shot('comments')
  const filter = page.getByLabel('Search comments')
  await filter.fill('not in this note')
  await page.getByText('No matches').waitFor()
  await filter.fill('dates')
  await annotations().getByText(commentText).click()
  await pin.click({ button: 'right' })
  await click('Delete comment')
  await pin.waitFor({ state: 'detached' })
  await key('Mod+z')
  await pin.waitFor()
  await key('Mod+Shift+z')
  await pin.waitFor({ state: 'detached' })
  await key('Mod+z')
  await pin.waitFor()
  await dragLine(page.locator('[data-page="1"] .textLayer span'))
  await click('Comment on selection')
  await field.fill('Unfinished')
  await key('Escape')
  await field.waitFor({ state: 'detached' })
  assert.equal(await pin.count(), 1)
  console.log('Place, edit, zoom, find, remove and undo a comment. Cancel on selected text OK')
}

async function checkTextMarks() {
  const spans = page.locator('[data-page="1"] .textLayer span')
  const underline = page.locator('[data-mark-style="underline"]')
  const strike = page.locator('[data-mark-style="strikethrough"]')
  await dragLine(spans, 'Clear the seedbed')
  await click('Underline selection')
  await underline.click()
  await click('Underline in blue')
  await click('Underline options')
  assert.equal(await byName('Underline').getAttribute('aria-pressed'), 'true')
  await shot('mark-menu')
  await click('Strikethrough')
  await strike.waitFor()
  await key('Mod+z')
  await underline.waitFor()
  assert.equal(await underline.getAttribute('color'), '#4ba6ff')
  await dragLine(spans, 'Spinach')
  await click('Strikethrough selection')
  await strike.waitFor()
  await click('Strikethrough options')
  await click('Delete strikethrough')
  await strike.waitFor({ state: 'detached' })
  await key('Mod+Shift+x')
  await dragLine(spans, 'Spinach')
  await strike.waitFor()
  await key('Escape')
  assert.equal(await page.locator('.pdf-viewer').getAttribute('data-highlighting'), 'false')
  const filter = page.getByLabel('Filter by style')
  await filter.selectOption('underline')
  assert.match(await annotations().locator('article p').innerText(), /Clear the seedbed/)
  await filter.selectOption('strikethrough')
  assert.match(await annotations().locator('article p').innerText(), /Spinach/)
  await filter.selectOption('')
  assert.equal(await annotations().locator('article').count(), 3)
  await shot('text-marks')
  console.log('Selection tools, repeated strikethrough, style changes, undo, color and filtering OK')
}

async function checkBookmarkFormat() {
  const title = navigation().getByText('Review on Monday', { exact: true })
  const style = () => title.evaluate(element => {
    const css = getComputedStyle(element)
    return [css.color, css.fontWeight, css.fontStyle]
  })
  assert.deepEqual(await style(), ['rgb(29, 78, 216)', '700', 'italic'])
  await click('Bookmark options')
  await click('Red title color')
  await click('Italic')
  assert.deepEqual(await style(), ['rgb(185, 28, 28)', '700', 'normal'])
  await shot('bookmark-style')
  await click('Edit bookmark')
  const custom = page.getByLabel('Custom title color')
  await custom.fill('#316875')
  assert.equal(await page.getByLabel('Title', {exact: true}).evaluate(el => getComputedStyle(el).color), 'rgb(49, 104, 117)')
  await click('Default title color')
  await key('Escape')
  assert.deepEqual(await style(), ['rgb(185, 28, 28)', '700', 'normal'])
  await key('Mod+z')
  await key('Mod+z')
  assert.deepEqual(await style(), ['rgb(29, 78, 216)', '700', 'italic'])
}

async function checkPanels() {
  const reader = page.locator('.pdf-viewer')
  await click('Comments')
  await annotations().getByText(commentText).waitFor()
  await navigation().getByText('Review on Monday').waitFor()
  const left = await navigation().boundingBox()
  const right = await annotations().boundingBox()
  const center = await reader.boundingBox()
  assert.ok(left.x + left.width <= center.x && right.x >= center.x + center.width)
  assert.equal(await navigation().getByRole('button', { name: 'Text marks' }).count(), 0)
  assert.equal(await annotations().getByRole('button', { name: 'Bookmarks' }).count(), 0)
  await page.getByLabel('Resize navigation').press('ArrowRight')
  await page.getByLabel('Resize annotations').press('ArrowLeft')
  assert.equal((await navigation().boundingBox()).width, left.width + 10)
  assert.equal((await annotations().boundingBox()).width, right.width + 10)
  await click('Toggle navigation')
  await navigation().waitFor({ state: 'detached' })
  await annotations().getByText(commentText).waitFor()
  await click('Toggle navigation')
  await click('Toggle annotations')
  await annotations().waitFor({ state: 'detached' })
  await navigation().getByText('Review on Monday').waitFor()
  await click('Toggle annotations')
  await page.getByText('Change undone').waitFor({ state: 'hidden' })
  await page.waitForFunction(() => {
    const viewer = document.querySelector('.pdf-viewer')
    const sheet = document.querySelector('[data-page="1"]')
    const canvas = sheet.querySelector('canvas')
    return viewer.scrollWidth === viewer.clientWidth &&
      Math.abs(canvas.width - sheet.getBoundingClientRect().width * devicePixelRatio) <= 1
  })
  await shot('both-panels')

  const before = await app.evaluate(({ BaseWindow }) => {
    const win = BaseWindow.getAllWindows()[0]
    const bounds = win.getBounds()
    win.setBounds({ ...bounds, width: 500, height: 580 })
    return bounds
  })
  try {
    await navigation().waitFor({ state: 'detached' })
    await annotations().getByText(commentText).waitFor()
    await click('Toggle navigation')
    await navigation().getByText('Review on Monday').waitFor()
    await annotations().waitFor({ state: 'detached' })
    await page.waitForFunction(() => innerWidth <= 500)
    assert.ok((await reader.boundingBox()).width >= 225)
    assert.ok(await page.locator('header').evaluate(el => el.scrollWidth <= el.clientWidth))
    await shot('narrow-navigation')
    await click('Text tools and color')
    await shot('narrow-text-tools')
    await page.locator('header').getByRole('button', { name: /^Underline/ }).click()
    assert.equal(await byName('Underline mode').getAttribute('aria-pressed'), 'true')
    await key('Escape')
  } finally {
    await app.evaluate(({ BaseWindow }, bounds) => BaseWindow.getAllWindows()[0].setBounds(bounds), before)
  }
  await annotations().getByText(commentText).waitFor()
  await navigation().getByText('Review on Monday').waitFor()
  assert.equal((await annotations().boundingBox()).width, right.width + 10)
  await page.waitForFunction(() => {
    const sheet = document.querySelector('[data-page="1"]')
    return Math.abs(sheet.querySelector('canvas').width - sheet.getBoundingClientRect().width * devicePixelRatio) <= 1
  })
  console.log('Navigation and annotations have independent controls and fit narrow windows')
}

async function readAnnotatedCopy(filename) {
  const output = path.join(profile, filename)
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async (_window, options) => {
      if (!options.defaultPath.endsWith(' - annotated.pdf')) throw Error('Unexpected PDF output suggestion')
      return { canceled: false, filePath }
    }
  }, output)
  await click('Save a copy…')
  await page.getByText('Annotated PDF saved.').waitFor()
  const task = getDocument({
    data: new Uint8Array(await readFile(output)), standardFontDataUrl: 'node_modules/pdfjs-dist/standard_fonts/',
  })
  try {
    const pdf = await task.promise
    const first = await pdf.getPage(1)
    return {
      marks: await first.getAnnotations(), outline: await pdf.getOutline(),
      text: (await first.getTextContent()).items.map(item => item.str).join(''),
    }
  } finally {
    await task.destroy()
  }
}

async function checkAnnotatedExport() {
  const original = await readFile(sample)
  await click('More options')
  await shot('more-options')
  await page.getByRole('button', { name: /^Save annotated PDF/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Save annotated PDF' })
  const notes = dialog.getByLabel(/Add bookmark notes/)
  assert.equal(await notes.isChecked(), false)
  await shot('annotated-export')
  const { marks, outline, text } = await readAnnotatedCopy('Shared.pdf')
  assert.deepEqual(marks.map(mark => mark.subtype), ['Highlight', 'Underline', 'StrikeOut', 'Text'])
  assert.deepEqual([...marks[0].color], [255, 120, 174])
  assert.match(marks[1].contentsObj.str, /Clear the seedbed/)
  assert.match(marks[2].contentsObj.str, /Spinach/)
  assert.equal(marks[3].contentsObj.str, commentText)
  assert.equal(outline[0].title, 'Review on Monday')
  assert.ok(outline[0].bold && outline[0].italic)
  assert.deepEqual([...outline[0].color], [29, 78, 216])
  assert.match(text, /Spring in the glasshouse/)
  await key('Mod+Shift+s')
  for (const name of [/Highlights/, /Underlines/, /Strikethroughs/, /Comments/, /Bookmarks/]) await dialog.getByLabel(name).uncheck()
  assert.ok(await byName('Save a copy…').isDisabled())
  await dialog.getByLabel(/Bookmarks/).check()
  await notes.check()
  await page.getByText('Annotated PDF saved.').waitFor({ state: 'hidden' })
  const selected = await readAnnotatedCopy('Bookmarks only.pdf')
  assert.equal(selected.marks.length, 1)
  assert.equal(selected.marks[0].contentsObj.str, 'Review on Monday\nCheck the planting schedule.')
  await key('Mod+Shift+s')
  for (const name of [/Highlights/, /Strikethroughs/, /Comments/, /Bookmarks/]) await dialog.getByLabel(name).uncheck()
  await page.getByText('Annotated PDF saved.').waitFor({ state: 'hidden' })
  const underlines = await readAnnotatedCopy('Underlines only.pdf')
  assert.deepEqual(underlines.marks.map(m => m.subtype), ['Underline'])
  assert.equal(underlines.outline, null)
  assert.deepEqual(await readFile(sample), original)
  console.log('Annotated copies preserve styled bookmarks, honor sharing choices and leave the original intact')
}

async function theme(name) {
  await page.getByRole('dialog', { name: 'Appearance' }).getByText(name, { exact: true }).click()
  await page.waitForFunction(value => document.querySelector('input[name=theme]:checked')?.value === value, name.toLowerCase())
  assert.equal(await app.evaluate(({ nativeTheme }) => nativeTheme.themeSource), name.toLowerCase())
}

async function choosePaper(name) {
  const dialog = page.getByRole('dialog', { name: 'Appearance' })
  await dialog.getByRole('radio', { name, exact: true }).press('Space')
  await page.waitForFunction(value => document.querySelector('input[name=page-color]:checked')?.value === value, name.toLowerCase())
}

async function waitForPageColors(view, color) {
  await view.waitForFunction(color => {
    const canvas = document.querySelector('.pdf-viewer canvas')
    if (!canvas) return false
    const style = getComputedStyle(canvas)
    return style.filter.includes('invert') === (color === 'dark') &&
      (style.mixBlendMode === 'multiply') === (color === 'sepia')
  }, color)
}

async function checkAppearance() {
  const canvas = page.locator('[data-page="1"] canvas')
  const pixels = await canvas.evaluate(el => el.toDataURL())
  await click('Pages')
  const thumbnail = navigation().locator('canvas').first()
  await thumbnail.waitFor()
  await click('More options')
  await click('Appearance…')
  await choosePaper('Sepia')
  await waitForPageColors(page, 'sepia')
  await shot('appearance-sepia')
  await theme('Dark')
  await waitForPageColors(page, 'sepia')
  assert.equal(await thumbnail.evaluate(el => getComputedStyle(el).mixBlendMode), 'multiply')
  await click('Done')
  await shot('sepia-reader')
  await click('Bookmarks')
  await click('More options')
  await click('Appearance…')
  await choosePaper('Original')
  await waitForPageColors(page, 'original')
  assert.equal(await page.locator('header').evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(39, 44, 53)')
  await choosePaper('Auto')
  await waitForPageColors(page, 'dark')
  await shot('appearance')
  await click('Done')
  await shot('dark-reader')
  await click('Text marks')
  await shot('dark-text-marks')
  const line = page.locator('[data-mark-style="underline"] .mark-line').first()
  assert.equal(await line.evaluate(el => getComputedStyle(el).stroke), 'rgb(75, 166, 255)')
  await click('Comments')
  assert.equal(await canvas.evaluate((el, original) => el.toDataURL() === original, pixels), true)
  assert.equal(await page.locator('.highlight-rect').first().evaluate(el => getComputedStyle(el.parentElement.parentElement).mixBlendMode), 'screen')
  await click('More options')
  await click('Appearance…')
  await choosePaper('Sepia')
  await click('Done')
  await waitForPageColors(page, 'sepia')
  assert.equal(await canvas.evaluate((el, original) => el.toDataURL() === original, pixels), true)
  console.log('Sepia, auto and original page colors use the same PDF pixels')
}

async function resizeSecondWindow(primaryId, expectedPage) {
  // A single resize misses overlapping updates from native sizing, fitting
  // the document and restoring the scroll offset partway through a book.
  await key('Mod+1')
  await waitPage(expectedPage)
  const viewer = await page.locator('.pdf-viewer').elementHandle()
  await app.evaluate(async ({ BaseWindow }, id) => {
    const win = BaseWindow.getAllWindows().find(w => w.id !== id)
    const original = win.getBounds()
    for (let i = 0; i < 72; i++) {
      const angle = i * Math.PI / 36
      win.setSize(Math.round(940 + 355 * Math.sin(angle)), Math.round(650 + 130 * Math.cos(2 * angle)))
      await new Promise(resolve => setTimeout(resolve, 15))
    }
    win.setBounds(original)
  }, primaryId)
  await waitPage(expectedPage)
  assert.ok(await viewer.evaluate(el => el.isConnected), 'Resizing must keep the same live viewer')
  assert.ok(await page.getByRole('tab', { selected: true }).isVisible())
  await page.waitForFunction(num => {
    const sheet = document.querySelector('[data-page="' + num + '"]')
    const bitmap = sheet?.querySelector('canvas')
    if (!bitmap) return false
    const box = sheet.getBoundingClientRect()
    const bounds = sheet.closest('.pdf-viewer').getBoundingClientRect()
    return box.bottom > bounds.top && box.top < bounds.bottom &&
      Math.abs(bitmap.width - box.width * devicePixelRatio) <= 1
  }, expectedPage)
  console.log('Repeated native resizes kept the window, toolbar, page and fitted canvas alive')
}

async function checkReferenceWindow() {
  await key('Mod+0')
  await key('Mod+Shift+b')
  const primaryId = await app.evaluate(({ BaseWindow }) => BaseWindow.getAllWindows()[0].id)
  const book = await newView(() => click('Open in new window'))
  await activeTab(long).waitFor()
  await waitPage(125)
  assert.equal(await windowCount(), 2)
  await click('More options')
  await click('Appearance…')
  await theme('Dark')
  await waitForPageColors(book, 'dark')
  await waitForPageColors(page, 'dark')
  await choosePaper('Sepia')
  await waitForPageColors(book, 'sepia')
  await waitForPageColors(page, 'sepia')
  await choosePaper('Auto')
  await waitForPageColors(book, 'dark')
  await waitForPageColors(page, 'dark')
  await click('Done')
  await resizeSecondWindow(primaryId, 125)
  await click('More options')
  await click('Appearance…')
  await theme('Light')
  await click('Done')
  await waitForPageColors(book, 'original')
  await waitForPageColors(page, 'original')
  await key('Mod+2')
  await key('End')
  await waitPage(550)
  await key('Mod+b')
  await page.getByLabel('Title', { exact: true }).fill('Endnotes')
  await key('Mod+b')
  await key('Enter')
  await book.getByText('Endnotes', { exact: true }).waitFor()
  assert.equal(await book.getByText('Endnotes', { exact: true }).evaluate(el => getComputedStyle(el).fontWeight), '700')
  await click('Add a comment')
  await byName('Place comment on page 550').click()
  await page.getByRole('textbox', { name: 'Comment' }).fill('Read after chapter two.')
  await click('Save comment')
  const toggle = book.getByRole('button', { name: 'Toggle annotations' })
  if (await toggle.getAttribute('aria-expanded') === 'false') await toggle.click()
  await book.getByRole('button', { name: 'Comments', exact: true }).click()
  await book.locator('aside').getByText('Read after chapter two.').waitFor()
  assert.equal(await book.getByLabel('Page number', { exact: true }).inputValue(), '125')
  await dragLine(page.locator('[data-page="550"] .textLayer span'))
  await key('Mod+h')
  await page.locator('[data-page="550"] .highlight-rect').first().waitFor()
  await book.getByRole('button', { name: 'Text marks', exact: true }).click()
  await book.getByRole('button', { name: 'Highlight options' }).click()
  await book.getByRole('button', { name: 'Underline', exact: true }).click()
  await page.locator('[data-page="550"] [data-mark-style="underline"]').first().waitFor()
  assert.equal(await book.getByLabel('Page number', { exact: true }).inputValue(), '125')

  // Native close must flush annotations without changing the book's resume page.
  await closeSecondWindow(primaryId)
  page = book
  await waitPage(125)
  assert.equal(await byName('Zoom').innerText(), '100%')
  await key('Mod+Shift+h')
  await click('Underline options')
  await click('Delete underline')
  await annotations().locator('article').waitFor({ state: 'detached' })
  await newView(closeCurrentTab)
  await byName('Open PDF').waitFor()
  await openPicker(long)
  await waitPage(125)
  await key('Mod+2')
  await key('Mod+Shift+b')
  await page.getByText('Endnotes', { exact: true }).waitFor()
  console.log('Independent windows share bookmarks, comments and text mark style changes and resume at page 125')
}

async function checkSideBySide() {
  const primary = await app.evaluate(({ BaseWindow, screen }) => {
    const win = BaseWindow.getAllWindows()[0]
    const bounds = win.getBounds()
    return { id: win.id, bounds, area: screen.getDisplayMatching(bounds).workArea }
  })
  await click('More options')
  const book = await newView(() => page.getByText('View side by side', { exact: true }).click())
  await waitPage(125)
  const { left, right } = await app.evaluate(({ BaseWindow }, id) => ({
    left: BaseWindow.fromId(id).getBounds(),
    right: BaseWindow.getAllWindows().find(win => win.id !== id).getBounds(),
  }), primary.id)
  if (primary.area.width >= 1000 && primary.area.height >= 450) {
    assert.ok(Math.abs(left.x + left.width - right.x) < 4, 'The two views should be adjacent')
  }
  await key('End')
  await waitPage(550)
  assert.equal(await book.getByLabel('Page number', { exact: true }).inputValue(), '125')
  await shot('endnotes')
  await closeSecondWindow(primary.id)
  page = book
  await app.evaluate(({ BaseWindow }, bounds) => BaseWindow.getAllWindows()[0].setBounds(bounds), primary.bounds)
  await waitPage(125)
  console.log('Side-by-side windows open at the same passage and scroll independently')
}

async function checkMultiOpenAndMove() {
  const primaryId = await app.evaluate(({ BaseWindow }) => BaseWindow.getAllWindows()[0].id)
  const book = await newView(() => key('Mod+t'))
  // Multi-select reuses the blank tab for the first file and opens a second tab.
  const paper = await newView(() => openPicker(handout, sample))
  await activeTab(sample).waitFor()
  await waitPage(1)
  assert.equal(await page.getByRole('tab').count(), 3)
  await key('Mod+0')
  await key('ArrowRight')
  await waitPage(2)
  await click('More options')
  await click('Move tab to new window')
  // Moving must retain the live page and its zoom, without opening a new renderer.
  await page.getByRole('tab', { name: path.basename(long) }).waitFor({ state: 'detached' })
  await activeTab(sample).waitFor()
  assert.equal(await page.getByRole('tab').count(), 1)
  assert.equal(await windowCount(), 2)
  await waitPage(2)
  assert.equal(await byName('Zoom').innerText(), '100%')
  await resizeSecondWindow(primaryId, 2)
  await closeSecondWindow(primaryId)
  page = paper
  await activeTab(handout).waitFor()
  await waitPage(1)
  assert.equal(await windowCount(), 1)
  assert.equal(await page.getByRole('tab').count(), 2)

  // Close the whole window before the background tab's debounced save is due.
  await key('Mod+Tab')
  page = book
  await activeTab(long).waitFor()
  await waitPage(550)
  await jump().fill('214')
  await key('Enter')
  await waitPage(214)
  await key('Mod+Tab')
  page = paper
  await activeTab(handout).waitFor()
  await closeWindow()
  const db = new DatabaseSync(path.join(profile, 'markup.db'), { readOnly: true })
  try {
    const position = db.prepare('SELECT last_page FROM files WHERE file_url = ?')
    assert.equal(position.get(sample).last_page, 2)
    assert.equal(position.get(long).last_page, 214)
  } finally {
    db.close()
  }
  console.log('Multi-select, moving a live tab, and native close with background documents OK')
}

try {
  await writeFile(sample, await makeFieldGuide())
  await writeFile(scan, await makeScan())
  await writeFile(handout, await makeHandout())
  await writeFile(long, makePDF(550))
  await writeFile(bad, 'This is not a PDF.')
  await mkdir('dist/screens', { recursive: true })
  await launch(sample)
  await waitPage(1)
  await page.locator('.textLayer span').first().waitFor({state: 'attached'})
  await shot('reader')
  await checkUpdates()
  console.log('Opened sample with bundled worker')
  await key('Mod+Shift+s')
  await page.getByText('Add a text mark, comment or bookmark to this document first.').waitFor()
  assert.ok(await byName('Save a copy…').isDisabled())
  await key('Escape')
  await key('Mod+f')
  const find = page.getByRole('textbox', { name: 'Find in document' })
  await find.fill('Bed')
  await page.waitForFunction(() => CSS.highlights.get('find-active')?.size === 1)
  assert.match(await page.evaluate(() => [...CSS.highlights.get('find-active')][0].toString()), /^bed$/i)
  await page.getByText('1 of 35').waitFor()
  await click('Whole word')
  await page.getByText('1 of 32').waitFor()
  await key('Enter')
  await page.getByText('2 of 32').waitFor()
  await shot('find')
  await key('Escape')
  await click('Toggle navigation')
  await page.locator('aside canvas').first().waitFor()
  await click('Zoom')
  await click('100%')
  await checkLayouts()
  await checkComments()

  // Drag the mouse over rendered PDF text and exercise the floating palette.
  await dragLine(page.locator('.pdf-page-container[data-page="1"] .textLayer span'))
  await byName('Highlight in green').waitFor()
  await shot('selection')
  await click('Highlight in green')
  await page.locator('.highlight-rect').first().waitFor()
  await key('Mod+Shift+h')
  await annotations().locator('article').first().waitFor()
  await click('Highlight options')
  await click('Highlight in pink')
  await key('Mod+z')
  assert.equal(await page.locator('.highlight-rect').first().getAttribute('fill'), '#4bd187')
  await key('Mod+Shift+z')
  assert.equal(await page.locator('.highlight-rect').first().getAttribute('fill'), '#ff78ae')
  await shot('highlight')
  await checkTextMarks()
  await key('Mod+b')
  await page.getByLabel('Title', {exact: true}).fill('Review on Monday')
  await key('Mod+b')
  await key('Mod+i')
  await click('Blue title color')
  await page.locator('textarea').fill('Check the planting schedule.')
  await shot('new-bookmark')
  await page.getByRole('dialog').getByRole('button', {name: 'Add bookmark'}).click()
  await key('Mod+Shift+b')
  await page.getByText('Review on Monday').waitFor()
  await checkBookmarkFormat()
  await checkPanels()
  await checkAppearance()
  await checkAnnotatedExport()
  const output = path.join(profile, 'Notes.md')
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath })
  }, output)
  await key('Mod+e')
  await page.getByText('Notes exported to Markdown').waitFor()
  const notes = await readFile(output, 'utf8')
  assert.ok(notes.includes('Check the planting schedule.') && notes.includes('**Pink highlight**'))
  assert.ok(notes.includes('**Blue underline**') && notes.includes('**Green strikethrough**'))
  assert.ok(notes.includes(commentText) && notes.includes('***Review on Monday***'))
  await shot('bookmarks')
  await key('Mod+1')
  await key('ArrowRight')
  await waitPage(2)
  const topOfPageTwo = () => page.locator('.pdf-page-container[data-page="2"]').evaluate(el =>
    el.getBoundingClientRect().top - el.closest('.pdf-viewer').getBoundingClientRect().top)
  await page.locator('.pdf-viewer').evaluate(async el => {
    el.scrollBy(0, 240)
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
  })
  const readingOffset = await topOfPageTwo()
  assert.ok(readingOffset < -150)
  await closeWindow()
  console.log('Highlight, bookmark and native close OK')

  await launch()
  await page.getByText(path.basename(sample)).waitFor()
  await checkWelcome()
  assert.equal(await app.evaluate(({ nativeTheme }) => nativeTheme.themeSource), 'dark')
  await shot('dark-welcome')
  await click('Appearance…')
  assert.ok(await page.getByRole('radio', { name: 'Sepia' }).isChecked())
  await choosePaper('Auto')
  await theme('System')
  await theme('Light')
  await click('Done')
  await shot('recent')
  await page.getByText(path.basename(sample)).click()
  await waitPage(2)
  assert.ok(Math.abs(await topOfPageTwo() - readingOffset) < 2, 'Reading line restored after restart')
  await page.getByText('Check the planting schedule.').click()
  await waitPage(1)
  assert.equal(await page.getByText('Review on Monday').evaluate(el => getComputedStyle(el).fontStyle), 'italic')
  await page.locator('button.comment-pin').waitFor()
  assert.equal(await page.locator('button.comment-pin').getAttribute('title'), commentText)
  await annotations().getByText(commentText).waitFor()
  assert.equal((await navigation().boundingBox()).width, 276)
  assert.equal((await annotations().boundingBox()).width, 298)
  await key('Mod+2')
  await click('Text marks')
  await annotations().locator('article').first().waitFor()
  assert.equal(await page.locator('.highlight-rect').first().getAttribute('fill'), '#ff78ae')
  assert.equal(await page.locator('[data-mark-style="underline"]').getAttribute('color'), '#4ba6ff')
  assert.equal(await page.locator('[data-mark-style="strikethrough"]').getAttribute('color'), '#4bd187')
  const guide = await newView(() => openPicker(bad))
  await page.getByRole('alert').waitFor()
  await click('Dismiss')
  await closeAndReturn(guide, sample)
  await waitPage(1)
  console.log('Restart, resume, annotations and corrupt-file recovery OK')

  await newView(() => openPicker(protectedPDF))
  await page.getByLabel('Document password').fill('wrong')
  await key('Enter')
  await page.getByText('Incorrect password. Try again.').waitFor()
  await key('Escape')
  await page.getByText('Opening PDF…').waitFor({ state: 'hidden' })
  assert.equal(await page.getByRole('alert').count(), 0)
  await closeAndReturn(guide, sample)
  await waitPage(1)
  await newView(() => openPicker(protectedPDF))
  await page.getByLabel('Document password').fill('reading')
  await key('Enter')
  await activeTab(protectedPDF).waitFor()
  await waitPage(1)
  await key('Mod+Shift+s')
  await page.getByText('PDF export is unavailable for password-protected files.').waitFor()
  assert.equal(await page.getByRole('dialog').count(), 0)
  await click('More options')
  await click('Recognize text…')
  await page.getByText(/For password-protected files/).waitFor()
  assert.equal(await page.getByRole('dialog').getByRole('checkbox').count(), 1)
  await page.getByLabel('Recognize pages that already have text').waitFor()
  assert.equal(await page.getByLabel('Save a searchable PDF when finished').count(), 0)
  await key('Escape')
  await closeAndReturn(guide, sample)
  console.log('Password retry, cancellation, unlock and temporary-only recognition OK')

  await newView(() => openPicker(scan))
  await activeTab(scan).waitFor()
  await waitPage(1)
  await closeBackgroundTab(guide, sample)
  await key('Mod+Shift+h')
  await key('Mod+f')
  await page.getByRole('textbox', {name: 'Find in document'}).fill('garden')
  await page.getByText('No searchable text').waitFor()
  await click('Recognize English text on this device')
  const searchable = path.join(profile, 'Searchable.pdf')
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async (_window, options) => {
      if (!options.defaultPath.endsWith(' - searchable.pdf')) throw Error('Unexpected PDF output suggestion')
      return { canceled: false, filePath }
    }
  }, searchable)
  await page.getByLabel('Save a searchable PDF when finished').check()
  await shot('recognition')
  await click('Recognize and save…')
  await page.locator('[data-recognized="true"] span').first().waitFor({ state: 'attached', timeout: 30000 })
  await page.getByText(/Searchable PDF saved/).waitFor({ timeout: 15000 })
  assert.ok((await readFile(searchable)).length > 1000)
  await page.waitForFunction(() => CSS.highlights.get('find-active')?.size === 1)
  assert.match(await page.evaluate(() => [...CSS.highlights.get('find-active')][0].toString()), /^garden$/i)
  await shot('ocr')
  console.log('English OCR with offline assets and searchable text OK')
  await key('Mod+f')
  await key('Mod+Enter')
  await page.getByRole('search').waitFor({ state: 'detached' })
  assert.match(await page.evaluate(() => window.getSelection().toString()), /^garden$/i)
  await key('Mod+u')
  await page.locator('[data-mark-style="underline"]').first().waitFor()
  await click('Underline options')
  await click('Highlight')
  await page.locator('.highlight-rect').first().waitFor()
  assert.match(await annotations().locator('article p').first().innerText(), /^garden$/i)
  await key('Mod+Shift+s')
  const includeOcr = page.getByLabel(/Include recognized text/)
  assert.equal(await includeOcr.isChecked(), false)
  await includeOcr.check()
  const sharedScan = await readAnnotatedCopy('Shared scan.pdf')
  assert.equal(sharedScan.marks[0].subtype, 'Highlight')
  assert.match(sharedScan.text, /garden/i)
  assert.equal(sharedScan.outline, null)
  await key('Mod+z')
  await page.locator('.highlight-rect').first().waitFor({ state: 'detached' })
  await key('Mod+z')
  await page.locator('[data-mark-style="underline"]').waitFor({ state: 'detached' })
  console.log('Keyboard selection, underline and highlighting on a scanned page OK')
  await key('Mod+Shift+b')
  for (const title of ['Opening', 'Methods']) {
    await key('Mod+b')
    await page.getByLabel('Title', {exact: true}).fill(title)
    await key('Enter')
    await page.getByText(title, {exact: true}).waitFor()
    await key('ArrowRight')
  }
  await byName('Move up').last().click()
  assert.equal(await navigation().locator('article p').first().textContent(), 'Methods')
  await byName('Bookmark options').first().click()
  await click('Edit bookmark')
  await page.getByLabel('Title', {exact: true}).fill('Methods and data')
  await click('Save changes')
  await navigation().getByRole('searchbox').fill('and data')
  assert.equal(await navigation().locator('article').count(), 1)
  await click('Bookmark options')
  await click('Delete bookmark')
  assert.equal(await navigation().locator('article').count(), 0)
  await newView(closeCurrentTab)
  await page.getByText('Recent documents').waitFor()
  const relocated = path.join(profile, 'New location.pdf')
  await copyFile(scan, relocated)
  await openPicker(relocated)
  await activeTab(relocated).waitFor()
  await page.locator('.pdf-viewer').waitFor()
  await key('Mod+Shift+b')
  await page.getByText('Opening', {exact:true}).click()
  await waitPage(1)
  await page.locator('[data-recognized="true"] span').first().waitFor({state:'attached'})
  console.log('Relocated scan recovered annotations and recognized text')
  const savedCopy = path.join(profile, 'Saved copy.pdf')
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath })
  }, savedCopy)
  await click('More options')
  await click('Save searchable PDF…')
  await shot('export')
  const full = process.env.MARKUP_FULL_OCR === '1'
  if (full) await page.getByLabel('Recognize remaining scans before saving').check()
  await click(full ? 'Recognize and save…' : 'Save a copy…')
  const saved = page.getByText(full ? /Searchable PDF saved.*3 pages/ : /Searchable PDF saved.*1 page/)
  await saved.waitFor({ timeout: full ? 60000 : 15000 })
  if (full) await copyFile(savedCopy, 'dist/screens/searchable.pdf')
  await click('More options')
  await click('Recognize text…')
  page.once('dialog', dialog => dialog.accept())
  await click('Clear recognized text')
  await page.getByText(/Recognized text cleared/).waitFor()
  assert.equal(await page.locator('[data-recognized="true"]').count(), 0)
  await page.getByText('Opening', {exact:true}).waitFor()
  console.log('Clearing recognized text keeps the bookmark')
  const source = await newView(() => openPicker(savedCopy))
  await activeTab(savedCopy).waitFor()
  await waitPage(1)
  await closeBackgroundTab(source, relocated)
  await page.locator('[data-recognized="false"] span').first().waitFor({ state: 'attached' })
  await key('Mod+f')
  await page.getByRole('textbox', {name: 'Find in document'}).fill('planting a garden')
  await page.waitForFunction(() => CSS.highlights.get('find-active')?.size === 1)
  assert.match(await page.evaluate(() => [...CSS.highlights.get('find-active')][0].toString()), /planting a garden/i)
  await shot('exported')
  if (full) {
    await page.getByRole('textbox', {name: 'Find in document'}).fill('saving seeds')
    await waitPage(3)
    await page.waitForFunction(() => CSS.highlights.get('find-active')?.size === 1)
    assert.match(await page.evaluate(() => [...CSS.highlights.get('find-active')][0].toString()), /saving seeds/i)
  }
  await key('Escape')
  console.log('Both searchable export paths work. The copy opens with native text after clearing the OCR cache')
  const exported = await newView(() => openPicker(handout))
  await activeTab(handout).waitFor()
  await waitPage(1)
  await closeBackgroundTab(exported, savedCopy)
  await key('Mod+0')
  await key('Mod+f')
  await page.getByRole('textbox', {name: 'Find in document'}).fill('morning sunlight')
  await page.waitForFunction(() => CSS.highlights.get('find-active')?.size === 1)
  assert.match(await page.evaluate(() => [...CSS.highlights.get('find-active')][0].toString()), /morn-\s*ing sunlight/i)
  await shot('paper')
  await key('Mod+Enter')
  await page.getByRole('search').waitFor({ state: 'detached' })
  await key('Mod+Shift+x')
  const lines = page.locator('[data-mark-style="strikethrough"] .mark-line')
  await lines.nth(1).waitFor({ state: 'attached' })
  assert.equal(await lines.count(), 2)
  await shot('multiline-strike')
  await key('Mod+z')
  await lines.first().waitFor({ state: 'detached' })
  await key('Mod+f')
  await page.getByRole('textbox', {name: 'Find in document'}).fill('morning sunlight')
  console.log('Scanned document, bookmark management and multi-line search OK')

  const paper = await newView(() => dropFile(long))
  await activeTab(long).waitFor()
  await waitPage(1)
  await checkPageResolution()
  await key('Mod+2')
  await key('Mod+Shift+b')
  assert.equal(await navigation().locator('article').count(), 0)
  await click('Pages')
  await key('End')
  await waitPage(550)
  await byName('Go to page 550').locator('canvas').waitFor()
  assert.ok(await page.locator('.pdf-page-container').count() < 10)
  assert.ok(await page.locator('aside canvas').count() < 10)
  await jump().fill('125')
  await key('Enter')
  await waitPage(125)
  await checkTabs(paper)
  await checkReferenceWindow()
  await checkSideBySide()
  await key('Mod+f')
  await page.getByRole('textbox', { name: 'Find in document' }).fill('Last passage')
  await waitPage(550)
  await page.waitForFunction(() => CSS.highlights.get('find-active')?.size === 1)
  await shot('long')
  await key('Escape')
  await dragLine(page.locator('[data-page="550"] .textLayer span'))
  await key('Mod+h')
  const mark = page.locator('[data-page="550"] .highlight-rect').first()
  await mark.waitFor()
  assert.equal(await mark.getAttribute('fill'), '#4bd187')
  await mark.click({button: 'right'})
  await click('Delete highlight')
  await mark.waitFor({state: 'detached'})
  await click('Highlight mode')
  await dragLine(page.locator('[data-page="550"] .textLayer span'))
  await mark.waitFor()
  await key('Escape')
  await key('Mod+Shift+t')
  await click('Show toolbar')
  await newView(closeCurrentTab)
  await page.getByText('Recent documents').waitFor()
  await click('Clear list')
  await page.getByText('Recent documents').waitFor({ state: 'detached' })
  await shot('welcome')
  console.log('File drop, 550-page navigation, search, highlight modes and close OK')
  await openPicker(long)
  await waitPage(550)
  const restoredMark = page.locator('[data-page="550"] .highlight-rect').first()
  await restoredMark.waitFor()
  const db = new DatabaseSync(path.join(profile, 'markup.db'))
  try {
    db.exec("CREATE TRIGGER fail_save BEFORE DELETE ON highlights BEGIN SELECT RAISE(ABORT, 'Simulated disk error'); END")
    const count = () => db.prepare('SELECT count(*) AS n FROM highlights').get().n
    const before = count()
    await restoredMark.click()
    await click('Delete highlight')
    await page.getByText(/Changes not saved.*Simulated disk error/).waitFor()
    const unsaved = await newView(() => openPicker(sample))
    await waitPage(1)
    // A veto from a background tab must keep the entire window intact.
    const other = page
    await unsaved.evaluate(() => { window.confirm = () => false })
    await app.evaluate(({ BaseWindow }) => BaseWindow.getAllWindows()[0].close())
    page = unsaved
    await activeTab(long).waitFor()
    await closeBackgroundTab(other, sample)
    await page.getByText(/Changes not saved.*Simulated disk error/).waitFor()
    await waitPage(550)
    assert.equal(count(), before)
    db.exec('DROP TRIGGER fail_save')
    await click('Retry')
    await page.getByRole('alert').waitFor({state: 'detached'})
    assert.equal(count(), before - 1)
  } finally {
    db.close()
  }
  console.log('History clearing preserves annotations. Save failure and retry OK')
  await checkMultiOpenAndMove()
  await checkNavigation()
  await checkOcrOverrides()
  assert.deepEqual(errors, [])
} catch (error) {
  if (page && !page.isClosed()) {
    console.error(await page.locator('body').innerText({timeout: 2000}).then(text => text.slice(0, 240) + ' ... ' + text.slice(-360)).catch(String))
    await shot('failure').catch(() => {})
  }
  throw error
} finally {
  await app?.close().catch(() => {})
  assert.equal(path.dirname(path.resolve(profile)), path.resolve(tmpdir()))
  assert.match(path.basename(profile), /^markup-smoke-[\w-]{6}$/)
  await rm(profile, {recursive: true, force: true, maxRetries: 5})
}
