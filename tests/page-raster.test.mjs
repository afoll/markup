import assert from 'node:assert/strict'
import test from 'node:test'
import { pageRaster } from '../src/components/PDFViewer/pageRaster.ts'

test('fractional zoom preserves the measured display pixels and supersamples at low DPI', () => {
  // A letter page at 135% occupies 826.2 x 1069.2 CSS pixels. Its
  // physical width can differ by a pixel as the page is centered.
  assert.deepEqual(pageRaster(827, 1069, 1), { width: 827, height: 1069, factor: 2 })
  assert.deepEqual(pageRaster(826, 1070, 1), { width: 826, height: 1070, factor: 2 })
  assert.deepEqual(pageRaster(1033, 1336, 1.25), { width: 1033, height: 1336, factor: 2 })
})

test('dense displays keep their native detail without a second magnification', () => {
  assert.deepEqual(pageRaster(1652, 2138, 2), { width: 1652, height: 2138, factor: 1 })
  assert.deepEqual(pageRaster(2065, 2673, 2.5), { width: 2065, height: 2673, factor: 1 })
})

test('extra sampling and extreme zoom stay within the page allocation limits', () => {
  assert.equal(pageRaster(1500, 2000, 1).factor, 2)
  assert.deepEqual(pageRaster(1501, 2000, 1), { width: 1501, height: 2000, factor: 1 })
  for (const [w, h] of [[612, 792], [4000, 6000], [30000, 500], [200, 4097], [1, 15000]]) {
    const { width, height, factor } = pageRaster(w, h, 1)
    assert.ok(width >= 1 && height >= 1)
    assert.ok(width * height * factor ** 2 <= 12_000_000)
    assert.ok(Math.max(width, height) * factor <= 8192)
  }
})
