import assert from 'node:assert/strict'
import test from 'node:test'
import { formatNotes } from '../src/lib/markdown.ts'

test('exports bookmarks in user order and highlights by page, escaping embedded markup', () => {
  const highlight = { color: 'blue', timestamp: 0, rects: [{y: 120}] }
  const output = formatNotes('My PDF', [
    { title: 'Later', pageNum: 7, note: 'First line\nSecond line' },
    { title: 'Earlier', pageNum: 1 },
  ], [
    { ...highlight, pageNum: 10, text: 'End' },
    { ...highlight, pageNum: 2, text: '![image](https://example.org)\n<script>' },
  ])
  assert.ok(output.indexOf('Later') < output.indexOf('Earlier'))
  assert.ok(output.indexOf('### Page 2') < output.indexOf('### Page 10'))
  assert.ok(output.includes('First line  \nSecond line'))
  assert.ok(output.includes('**Blue** · 1970-01-01'))
  assert.ok(output.includes('\n> &lt;script&gt;'))
  assert.ok(!output.includes('![image]'))
  assert.equal(formatNotes('A', [], []), '# A\n')
})
