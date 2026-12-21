import assert from 'node:assert/strict'
import test from 'node:test'
import { collectNotices } from '../scripts/notices.mjs'

test('packaging finds license text for the bundled code, fonts and OCR model', async () => {
  const notices = await collectNotices()
  for (const name of [
    'pdfjs-dist', 'PDF.js standard_fonts/LICENSE_LIBERATION', 'pdf-lib',
    '@pdf-lib/fontkit', 'tesseract.js-core', 'English OCR model (Apache-2.0)',
  ]) {
    assert.ok(notices.includes(name), 'Missing notice for ' + name)
  }
  assert.ok(!notices.includes(process.cwd()))
})
