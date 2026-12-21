import assert from 'node:assert/strict'
import test from 'node:test'
import { compileQuery, indexPage, matchPage } from '../src/lib/search.ts'
import { recognizePage, recognizedText } from '../src/lib/ocr.ts'

function search(items, term, { matchCase = false, wholeWord = false } = {}) {
  const index = indexPage({ items })
  const text = items.map(item => item.str).join('')
  return matchPage(index, compileQuery(term, matchCase, wholeWord), 1, 0)
    .map(result => text.slice(result.start, result.end))
}

test('find returns original text offsets across fonts, whitespace and line breaks', () => {
  const items = [
    { str: 'One pre' }, { str: 'cedent', hasEOL: true },
    { str: '   in  the ' }, { str: 'Court' }, { str: '', hasEOL: true },
    { str: 'Following' },
  ]
  assert.deepEqual(search(items, 'precedent in the court'), ['precedent   in  the Court'])
  assert.deepEqual(search(items, 'CourtFollowing'), [])
  assert.deepEqual(search(items, 'court following'), ['CourtFollowing'])
  assert.deepEqual(search(items, 'following'), ['Following'])
})

test('rejoins words split by line-end and soft hyphens without losing source positions', () => {
  const items = [{ str: 'The wit-', hasEOL: true }, { str: 'nesses spoke of test\u00adimony.' }]
  assert.deepEqual(search(items, 'witnesses'), ['wit-nesses'])
  assert.deepEqual(search(items, 'testimony'), ['test\u00adimony'])
})

test('whole words support punctuation, accented characters and combining marks', () => {
  const items = [{ str: '(Act) act, enact ACT. acté ACT_2 Act3 Act\u0301' }]
  assert.deepEqual(search(items, 'Act', { wholeWord: true }), ['Act', 'act', 'ACT'])
  assert.deepEqual(search(items, 'Act', { wholeWord: true, matchCase: true }), ['Act'])
})

test('queries are literal and UTF-16 ranges survive case folding and surrogate pairs', () => {
  const items = [{ str: 'İ “A.*” [a-z]+ 📘 A.A' }]
  assert.deepEqual(search(items, '"a.*"'), ['“A.*”'])
  assert.deepEqual(search(items, '[a-z]+'), ['[a-z]+'])
  assert.deepEqual(search(items, '📘 A.A'), ['📘 A.A'])
})

test('a reused query yields stable global match indices over a large document', () => {
  const page = indexPage({ items: [{ str: 'trade theory and trade policy. '.repeat(100) }] })
  const pattern = compileQuery('trade', false, true)
  let count = 0
  for (let number = 1; number <= 500; number++) {
    const matches = matchPage(page, pattern, number, count)
    assert.equal(matches[0].pageNum, number)
    assert.equal(matches[0].matchIndex, count)
    assert.equal(matches.length, 200)
    count += matches.length
  }
  assert.equal(count, 100_000)
})

test('OCR retains line breaks and maps words to a rotated, cropped PDF text layer', () => {
  const viewport = {
    scale: 2, userUnit: 1,
    convertToPdfPoint: (x, y) => [10 + y / 2, 20 + x / 2],
  }
  const { items } = recognizedText([
    { bbox: { y0: 20, y1: 40 }, words: [
      { text: 'The', bbox: { x0: 40, x1: 70 } },
      { text: 'theory', bbox: { x0: 74, x1: 130 } },
    ] },
    { bbox: { y0: 60, y1: 80 }, words: [
      { text: 'of', bbox: { x0: 40, x1: 60 } },
      { text: 'production', bbox: { x0: 70, x1: 150 } },
    ] },
  ], viewport)
  assert.equal(items.length, 4)
  assert.equal(items[0].str, 'The ')
  assert.deepEqual(items[0].transform, [0, 10, -10, 0, 28, 40])
  assert.equal(items[0].width, 17)
  assert.equal(items[1].hasEOL, true)
  assert.deepEqual(search(items, 'Theory of production'), ['theoryof production'])
  assert.deepEqual(recognizedText([], viewport).items, [])
})

test('cancelling an OCR page stops the PDF render and frees its canvas', async () => {
  const canvas = {}
  const abort = new AbortController()
  let stopped = false
  let cleaned = false
  globalThis.document = { createElement: () => canvas }
  try {
    const page = {
      getViewport: () => ({ width: 610, height: 792 }),
      render: () => ({ promise: new Promise(() => {}), cancel: () => { stopped = true } }),
      cleanup: () => { cleaned = true },
    }
    const result = recognizePage(page, abort.signal)
    abort.abort()
    await assert.rejects(result, { name: 'AbortError' })
    assert.ok(stopped)
    assert.ok(cleaned)
    assert.equal(canvas.width, 0)
    await assert.rejects(recognizePage(page, abort.signal), { name: 'AbortError' })
  } finally {
    delete globalThis.document
  }
})
