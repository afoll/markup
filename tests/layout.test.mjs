import assert from 'node:assert/strict'
import test from 'node:test'
import { pageIndexAt, pageInView, pageLayout, positionAt, restorePosition, visiblePages } from '../src/components/PDFViewer/pageLayout.ts'

const portrait = { width: 600, height: 800 }
const landscape = { width: 800, height: 600 }
const settings = {
  viewport: { width: 1040, height: 840 },
  dimensions: new Map([[1, portrait]]),
  first: 1,
  count: 500,
  mode: 'continuous',
  zoomMode: 'custom',
  zoom: 100,
}

test('a 500-page document only mounts visible pages and one neighboring page per side', () => {
  const layout = pageLayout(settings)
  const pageNumbers = top => visiblePages(layout, top).map(box => box.pageNumber)
  assert.deepEqual(pageNumbers(0), [1, 2])
  assert.deepEqual(pageNumbers(layout.pages[249].top + 100), [249, 250, 251, 252])
  assert.deepEqual(pageNumbers(layout.height - layout.viewport.height), [499, 500])
  assert.equal(pageIndexAt(layout.pages, -100), 0)
  assert.equal(pageIndexAt(layout.pages, layout.height + 100), 499)
})

test('fit modes use actual viewport dimensions, including mixed page sizes and orientation', () => {
  const dimensions = new Map([[1, portrait], [2, landscape]])
  const fit = zoomMode => pageLayout({ ...settings, dimensions, zoomMode }).pages
  const width = fit('fit-width')
  assert.equal(width[0].width, 1000)
  assert.equal(width[1].width, 1000)
  assert.ok(width[1].top > width[0].top + width[0].height)
  assert.ok(width[0].height > settings.viewport.height)
  const height = fit('fit-height')
  assert.equal(height[0].height, 800)
  assert.equal(height[1].height, 800)
  assert.ok(height[1].width > settings.viewport.width)
  const page = fit('fit-page')
  assert.equal(page[0].height, 800)
  assert.equal(page[1].width, 1000)
})

test('a spread fits both pages together and keeps the last odd page on the left', () => {
  const spread = { ...settings, mode: 'two-page', zoomMode: 'fit-page', first: 9 }
  const layout = pageLayout({ ...spread, count: 2 })
  const [left, right] = visiblePages(layout, 0)
  assert.equal(left.pageNumber, 9)
  assert.equal(right.pageNumber, 10)
  assert.ok(left.left + left.width < right.left)
  assert.equal(right.left + right.width, layout.viewport.width - layout.margin)
  assert.equal(left.scale, right.scale)
  const last = pageLayout({ ...spread, count: 1 })
  assert.deepEqual(last.pages, [left])
})

test('continuous spreads render whole buffered pairs, including at a long jump and an odd last page', () => {
  const layout = pageLayout({ ...settings, mode: 'two-page-continuous', count: 501 })
  const pageNumbers = top => visiblePages(layout, top).map(box => box.pageNumber)
  assert.deepEqual(pageNumbers(0), [1, 2, 3, 4])
  assert.deepEqual(pageNumbers(layout.pages[250].top + 100), [249, 250, 251, 252, 253, 254, 255, 256])
  assert.deepEqual(pageNumbers(layout.height - layout.viewport.height), [499, 500, 501])
  assert.equal(layout.pages[500].left, layout.pages[0].left)
  assert.equal(pageInView(layout, layout.height - layout.viewport.height, 200, 500), 501)
})

test('continuous spreads share a scale, align top edges and clear the taller page in each row', () => {
  const dimensions = new Map([[1, landscape], [2, portrait], [3, portrait], [4, landscape]])
  const layout = pageLayout({ ...settings, mode: 'two-page-continuous', zoomMode: 'fit-width', dimensions })
  const [a, b, c, d] = layout.pages
  assert.equal(a.scale, b.scale)
  assert.equal(a.top, b.top)
  assert.equal(c.top, d.top)
  assert.ok(c.top > b.top + b.height)
  assert.ok(Math.abs(a.left - layout.margin) < 0.001)
  assert.ok(Math.abs(b.left + b.width + layout.margin - layout.width) < 0.001)
  assert.equal(pageInView(layout, 0, 0, 2), 2)
  assert.equal(pageInView(layout, c.top, 0, 2), 3)
  assert.equal(pageInView(layout, c.top, 0, 4), 4)
})

test('panning, resizing, zooming and toggling continuous scrolling preserve the right-hand reading line', () => {
  const spread = { ...settings, mode: 'two-page-continuous' }
  const layout = pageLayout(spread)
  const pair = pageLayout({ ...settings, mode: 'two-page', first: 17, count: 2 })
  const zoomed = pageLayout({ ...spread, zoom: 150 })
  const page = layout.pages[17]
  const top = page.top + 200
  const left = layout.width - layout.viewport.width
  assert.equal(pageInView(layout, top, left, 17), 18)
  assert.equal(pageInView(layout, top, 0, 18), 17)
  const position = positionAt(layout, top, 18)
  assert.deepEqual(position, { page: 18, fraction: 0.25 })
  const previous = { layout, navigation: position, position, left, top }
  const pointer = { x: 750, y: 150 }
  const pinch = restorePosition(previous, zoomed, position, 18, pointer)
  assert.equal(pinch.left + pointer.x - zoomed.pages[17].left, (left + pointer.x - page.left) * 1.5)
  assert.equal(pinch.top + pointer.y - zoomed.pages[17].top, 350 * 1.5)
  const fixed = restorePosition(previous, pair, position, 18, null)
  assert.equal(fixed.top, pair.pages[1].top + 200)
  assert.deepEqual(positionAt(pair, fixed.top, 18), position)
  const resumed = restorePosition({ ...previous, ...fixed, layout: pair }, layout, position, 18, null)
  assert.equal(resumed.top, top)
})

test('navigating within a page centers the requested PDF rect, including on a repeated jump', () => {
  const layout = pageLayout({ ...settings, zoom: 200 })
  const page = layout.pages[384]
  const navigation = { page: 385, rect: { x: 180, y: 380, width: 40, height: 40 } }
  const previous = { left: 10, top: page.top, layout, navigation }
  const position = restorePosition(previous, layout, { ...navigation }, 385, null)
  assert.equal(position.top + layout.viewport.height / 2, page.top + 800)
  assert.equal(position.left + layout.viewport.width / 2, page.left + 400)
})

test('learning dimensions above the viewport preserves the reading position', () => {
  const layout = pageLayout(settings)
  const measured = pageLayout({ ...settings, dimensions: new Map([[1, portrait], [8, landscape]]) })
  const navigation = { page: 9 }
  const top = layout.pages[8].top + 250
  const previous = { left: 0, top, layout, navigation, position: positionAt(layout, top, 9) }
  const position = restorePosition(previous, measured, navigation, 9, null)
  assert.equal(position.top - measured.pages[8].top, 250)
})

test('pinch zoom preserves the text under the pointer', () => {
  const layout = pageLayout(settings)
  const zoomed = pageLayout({ ...settings, zoom: 150 })
  const navigation = { page: 4 }
  const pointer = { x: 300, y: 200 }
  const previous = { left: 0, top: layout.pages[3].top + 50, layout, navigation }
  const position = restorePosition(previous, zoomed, navigation, 4, pointer)
  assert.equal(position.top + pointer.y - zoomed.pages[3].top, 250 * 1.5)
  assert.equal(position.left + pointer.x - zoomed.pages[3].left, (300 - layout.pages[3].left) * 1.5)
})

test('bookmarks preserve a line across zoom and reopen, even with the next page in the center', () => {
  const layout = pageLayout(settings)
  const top = layout.pages[4].top + 600
  const position = positionAt(layout, top, 6)
  assert.deepEqual(position, { page: 5, fraction: 0.75 })
  const zoomed = pageLayout({ ...settings, zoom: 200 })
  const navigation = { page: 4 }
  const previous = { layout, navigation, top, left: 0, position }
  const resized = restorePosition(previous, zoomed, navigation, 6, null)
  const reopened = restorePosition(null, zoomed, position, position.page, null)
  assert.equal(resized.top, zoomed.pages[4].top + 1200)
  assert.equal(reopened.top, resized.top)
  assert.deepEqual(positionAt(zoomed, reopened.top, 5), position)
})

test('a jump to a short last page survives the viewport clamping to the bottom', () => {
  const layout = pageLayout({ ...settings, zoom: 50 })
  const last = { page: 500, fraction: 0 }
  const jump = restorePosition(null, layout, last, last.page, null)
  const bottom = layout.height - layout.viewport.height
  assert.ok(jump.top > bottom)
  assert.deepEqual(positionAt(layout, bottom, last.page), last)
  assert.deepEqual(positionAt(layout, layout.pages[50].top - 15, 51), { page: 51, fraction: 0 })
})

test('a viewport with a sliver of the previous page resumes at the fully visible sheet', () => {
  const layout = pageLayout({ ...settings, zoom: 85 })
  assert.deepEqual(positionAt(layout, layout.pages[18].top - 64, 19), { page: 19, fraction: 0 })
})

test('a bookmark on the right sheet targets that sheet and preserves its position when zoomed', () => {
  const spread = { ...settings, mode: 'two-page', first: 9, count: 2 }
  const layout = pageLayout({ ...spread, zoomMode: 'fit-page' })
  const zoomed = pageLayout({ ...spread, zoom: 250 })
  const position = { page: 10, fraction: 0.375 }
  const previous = { layout, navigation: position, position, left: 0, top: 0 }
  for (const state of [null, previous]) {
    const restored = restorePosition(state, zoomed, position, 10, null)
    assert.ok(restored.left + zoomed.viewport.width / 2 > zoomed.pages[1].left)
    assert.deepEqual(positionAt(zoomed, restored.top, 10), position)
  }
})

test('single-page reading positions follow the current page instead of starting at one', () => {
  const layout = pageLayout({ ...settings, mode: 'single', first: 27, count: 1, zoom: 200 })
  const saved = positionAt(layout, 420, 27)
  assert.deepEqual(saved, { page: 27, fraction: 0.25 })
  assert.equal(restorePosition(null, layout, saved, 27, null).top, 420)
})
