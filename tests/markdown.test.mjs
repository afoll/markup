import assert from 'node:assert/strict'
import test from 'node:test'
import { formatNotes } from '../src/lib/markdown.ts'

test('exports bookmarks in user order and highlights by page, escaping embedded markup', () => {
  const highlight = { style: 'highlight', color: 'blue', timestamp: 0, rects: [{y: 120}] }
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

test('exports all bookmark levels, even below collapsed headings and beyond Markdown heading depth', () => {
  const headings = ['Part *A*', 'Section', 'Notes', 'More', 'Subgroup'].map((title, order) => ({
    title, order, kind: 'heading', id: String(order), parentId: order ? String(order - 1) : undefined,
    pageNum: 99, collapsed: true, bold: order === 0,
  }))
  const output = formatNotes('Book', [
    { title: 'Last', order: 7, pageNum: 1 },
    ...headings,
    { title: 'Entry', order: 5, pageNum: 3, parentId: '4', note: 'One\nTwo' },
    { title: 'Back up', order: 6, pageNum: 5, parentId: '0' },
  ], [])
  assert.deepEqual(output.split('\n\n'), [
    '# Book', '## Bookmarks', '### **Part \\*A\\***', '#### Section', '##### Notes', '###### More',
    '- Subgroup', '  - Entry · Page 3', '    One  \n    Two', '#### Back up · Page 5', '### Last · Page 1\n',
  ])
})

test('mixed text marks keep their style, color and literal text in reading order', () => {
  const mark = { pageNum: 1, color: 'green', timestamp: 0, text: '~~literal~~' }
  const result = formatNotes('A', [], [
    { ...mark, style: 'strikethrough', rects: [{ y: 40 }] },
    { ...mark, style: 'underline', rects: [{ y: 80 }] },
    { ...mark, style: 'highlight', rects: [{ y: 60 }] },
  ])
  assert.ok(result.includes('## Text marks'))
  assert.deepEqual(result.match(/Green \w+/g), ['Green underline', 'Green highlight', 'Green strikethrough'])
  assert.ok(result.includes('> \\~\\~literal\\~\\~'))
})

test('exports styled titles and comments in reading order with literal text', () => {
  const result = formatNotes('A', [{ title: 'Section', pageNum: 4, bold: true, italic: true }], [], [
    { pageNum: 5, y: 90, text: 'At bottom' },
    { pageNum: 2, y: 50, text: '<Note>\n[link](example)' },
    { pageNum: 5, y: 600, text: 'At top' },
  ])
  assert.ok(result.includes('### ***Section*** · Page 4'))
  assert.ok(result.includes('## Comments\n\n### Page 2\n\n- &lt;Note&gt;  \n  \\[link\\](example)'))
  assert.ok(result.indexOf('At top') < result.indexOf('At bottom'))
})
