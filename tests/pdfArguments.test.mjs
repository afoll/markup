import assert from 'node:assert/strict'
import path from 'node:path'
import test from 'node:test'
import { pdfArguments } from '../electron/main/pdfArguments.ts'

test('command line distinguishes hyphenated PDFs from Electron switches', () => {
  const files = pdfArguments(['--user-data-dir=folder.pdf', '-flag=file.pdf', 'one.PDF', '-notes.pdf',
    'notes.txt', '--option.pdf', '--', '--draft.pdf', 'file.pdf.tmp'])
  assert.deepEqual(files, ['one.PDF', '-notes.pdf', '--draft.pdf'].map(name => path.resolve(name)))
  assert.deepEqual(pdfArguments(['--flag=file.pdf', '--flag.pdf', '-notes.pdf']), [path.resolve('-notes.pdf')])
})
