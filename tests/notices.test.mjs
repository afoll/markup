import assert from 'node:assert/strict'
import test from 'node:test'
import path from 'node:path'
import { assertBundleCoverage, collectNotices, collectNoticeEntries } from '../scripts/notices.mjs'

test('packaging finds license text for the bundled code, fonts and OCR model', async () => {
  const notices = await collectNotices()
  for (const name of [
    'pdfjs-dist', 'PDF.js standard_fonts/LICENSE_LIBERATION', 'PDF.js iccs/LICENSE', 'pdf-lib',
    '@pdf-lib/fontkit', 'tesseract.js-core', 'English OCR model (Apache-2.0)',
    'Tailwind Labs', 'modern-normalize', 'Glyph & Cog', '2012 Mozilla Foundation', '2014 Devon Govett',
    'Leptonica', 'based in part on the work of the Independent JPEG Group', 'OCR · libpng', 'OCR · giflib',
    'OCR · libtiff', 'OCR · libwebp', 'OCR · openlibm', 'OCR · zlib',
  ]) {
    assert.ok(notices.includes(name), 'Missing notice for ' + name)
  }
  assert.ok(!notices.includes(process.cwd()))
  for (const [title, text] of await collectNoticeEntries()) assert.ok(notices.includes(title + '\n\n' + text))
})

test('bundle review covers scoped imports and rejects unknown or unreviewed nested copies', () => {
  const id = file => path.resolve('node_modules', file)
  assertBundleCoverage([id('react/index.js'), id('@pdf-lib/fontkit/dist/fontkit.es.js'), 'src/App.tsx'])
  assert.throws(() => assertBundleCoverage([id('unreviewed/index.js')]), /Unattributed/)
  assert.throws(() => assertBundleCoverage([id('react/node_modules/react/index.js')]), /Unattributed/)
})
