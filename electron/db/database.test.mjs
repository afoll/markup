import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmdirSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, toNamespacedPath } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import test from 'node:test'
import { Library, readAppearance } from './database.ts'
import { openLibrary, saveAnnotations } from '../main/annotations.ts'
import { writeMarkdown, writePdfCopy } from '../main/exportFile.ts'
import { makePDF } from '../../tests/long-document.mjs'

const pdf = join('Journal', 'Volume II .. 2026.pdf')
const original = createHash('sha256').update('original document').digest('hex')
const replacement = createHash('sha256').update('unrelated document').digest('hex')
const bookmark = { id: 'a', title: 'Preface', pageNum: 2, order: 1, timestamp: 123 }
const chapter = { ...bookmark, id: 'chapter', kind: 'heading', title: 'Chapter 1', collapsed: false }
const section = { ...chapter, id: 'section', title: 'Introduction', parentId: chapter.id, collapsed: true }
const child = { ...bookmark, parentId: section.id, note: 'See page 11', fraction: 0.34, bold: true }
const appendix = { ...chapter, id: 'appendix', title: 'Appendix' }
const inOrder = (...items) => items.map((row, order) => ({ ...row, order }))
const comment = { id: 'c', text: 'Check the figures.\nPage 12?', pageNum: 2, x: 73.2, y: 480, timestamp: 123 }
const highlight = {
  id: 'h', text: 'Café', pageNum: 2, color: 'green', style: 'highlight', timestamp: 456,
  rects: [{ x: 1.5, y: 2.5, width: 32, height: 12 }],
}

function tempDatabase(t) {
  const dir = mkdtempSync(join(tmpdir(), 'markup-test-'))
  const database = join(dir, 'markup.db')
  t.after(() => {
    unlinkSync(database)
    rmdirSync(dir)
  })
  return database
}

test('reads the original SQLite schema and saves edits across restarts', t => {
  const database = tempDatabase(t)
  // Simulate an existing database written by the original better-sqlite3 app.
  const old = new DatabaseSync(database)
  old.exec(`
    CREATE TABLE files (id INTEGER PRIMARY KEY AUTOINCREMENT, file_url TEXT UNIQUE NOT NULL,
      file_name TEXT NOT NULL, last_opened INTEGER NOT NULL, last_page INTEGER DEFAULT 1,
      last_zoom REAL DEFAULT 100.0);
    CREATE TABLE bookmarks (id TEXT PRIMARY KEY, file_id INTEGER NOT NULL, page_num INTEGER NOT NULL,
      title TEXT NOT NULL, note TEXT, order_index INTEGER NOT NULL, timestamp INTEGER NOT NULL,
      FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE);
    CREATE TABLE highlights (id TEXT PRIMARY KEY, file_id INTEGER NOT NULL, page_num INTEGER NOT NULL,
      text TEXT NOT NULL, color TEXT NOT NULL, rects TEXT NOT NULL, timestamp INTEGER NOT NULL,
      FOREIGN KEY (file_id) REFERENCES files(id) ON DELETE CASCADE);
  `)
  old.prepare('INSERT INTO files (file_url, file_name, last_opened) VALUES (?, ?, 1)')
    .run(pdf, 'Volume II .. 2026.pdf')
  old.exec("INSERT INTO bookmarks VALUES ('a', 1, 2, 'Preface', NULL, 1, 123)")
  old.prepare("INSERT INTO highlights VALUES ('h', 1, 2, 'Café', 'green', ?, 456)").run(JSON.stringify(highlight.rects))
  old.close()

  const library = new Library(database)
  const marks = [highlight, { ...highlight, id: 'u', style: 'underline', timestamp: 457 },
    { ...highlight, id: 's', style: 'strikethrough', timestamp: 458 }]
  const second = { ...bookmark, id: 'b', note: 'Note\nDraft', order: 0, fraction: 0.35,
    color: '#1d4ed8', bold: true, italic: true }
  try {
    library.identify(pdf, original)
    assert.deepEqual(library.loadBookmarks(pdf), [bookmark])
    assert.deepEqual(library.getSavedPosition(pdf), { page: 1, fraction: 0 })
    library.saveBookmarks(pdf, [bookmark, second])
    assert.deepEqual(library.loadHighlights(pdf), [highlight])
    library.saveHighlights(pdf, marks)
    saveAnnotations(library, original, { base: library.readAnnotations(original), comments: [comment] })
    library.savePage(pdf, 38, 0.58)
    library.savePreferences({ sidebarOpen: true, color: 'blue' })
    library.savePreferences({ sidebarOpen: false })
  } finally {
    library.close()
  }

  const reopened = new Library(database)
  try {
    assert.deepEqual(reopened.getPreferences(), { sidebarOpen: false, color: 'blue' })
    assert.equal(reopened.getRecentFiles()[0].page, 38)
    reopened.clearRecentFiles()
    assert.deepEqual(reopened.getRecentFiles(), [])
    assert.deepEqual(reopened.getSavedPosition(pdf), { page: 38, fraction: 0.58 })
    assert.deepEqual(reopened.loadHighlights(pdf), marks)
    assert.deepEqual(reopened.loadBookmarks(pdf), [second, bookmark])
    assert.deepEqual(openLibrary(reopened, 'moved.pdf', original).annotations.comments, [comment])
  } finally {
    reopened.close()
  }
})

test('nested headings, collapse state and 150 bookmarks survive reopening the same PDF at a new path', t => {
  const database = tempDatabase(t)
  const leaves = Array.from({ length: 150 }, (_, i) => ({ ...child, id: 'leaf-' + i, pageNum: i + 1 }))
  const bookmarks = inOrder(chapter, section, ...leaves, appendix)
  const db = new Library(database)
  try {
    const { annotations: base } = openLibrary(db, pdf, original)
    saveAnnotations(db, original, { base, bookmarks })
    db.savePreferences({ sidebarTab: 'outline' })
  } finally {
    db.close()
  }
  const reopened = new Library(database)
  try {
    assert.deepEqual(openLibrary(reopened, 'moved.pdf', original).annotations.bookmarks, bookmarks)
    assert.equal(reopened.getPreferences().sidebarTab, 'outline')
  } finally {
    reopened.close()
  }
})

test('page colors preserve old dark mode choices and can be set independently of the theme', t => {
  const db = new Library(':memory:')
  t.after(() => db.close())
  for (const theme of ['light', 'dark', 'system']) {
    assert.deepEqual(readAppearance({ theme, darkPages: true }), { theme, pageColor: 'auto' })
    assert.deepEqual(readAppearance({ theme, darkPages: false }), { theme, pageColor: 'original' })
    for (const pageColor of ['auto', 'original', 'sepia']) {
      db.saveAppearance({ theme, pageColor })
      assert.deepEqual(readAppearance(db.getPreferences().appearance), { theme, pageColor })
    }
  }
})

test('preferences reject unknown keys and invalid values without writing partial changes', t => {
  const db = new Library(':memory:')
  t.after(() => db.close())
  const appearance = { theme: 'system', pageColor: 'sepia' }
  db.saveAppearance(appearance)
  db.savePreferences({ sidebarWidth: 225, annotationsWidth: 440, zoomMode: 'custom', zoom: 125, viewMode: 'two-page-continuous' })
  const before = db.getPreferences()
  assert.deepEqual(before.appearance, appearance)
  assert.equal(before.viewMode, 'two-page-continuous')
  for (const bad of [
    null, [], { appearance }, { surprise: 2 }, { sidebarOpen: undefined },
    { toolbarVisible: 1 }, { sidebarWidth: 224 }, { annotationsWidth: 441 }, { annotationsTab: 'bookmarks' }, { sidebarTab: 'comments' },
    { activePanel: 'hidden' }, { zoom: Infinity }, { zoomMode: 'fit' }, { viewMode: 'spread' }, { color: 'lime' },
  ]) {
    assert.throws(() => db.savePreferences(bad && !Array.isArray(bad) ? { zoom: 250, ...bad } : bad), /Invalid reading/)
  }
  for (const bad of [
    null, {}, { theme: 'sepia', darkPages: true }, { theme: 'dark', darkPages: 'yes' },
    { theme: 'light', pageColor: 'unknown' }, { theme: 'dark', pageColor: false, darkPages: true },
  ]) {
    assert.throws(() => db.saveAppearance(bad), /Invalid appearance/)
  }
  assert.deepEqual(db.getPreferences(), before)
})

test('invalid edits cannot clear a list or advance the revision, including edits from a stale window', t => {
  const db = new Library(':memory:')
  t.after(() => db.close())
  const { annotations: empty } = openLibrary(db, pdf, original)
  const first = saveAnnotations(db, original, { base: empty, bookmarks: [bookmark], highlights: [highlight] })
  const second = saveAnnotations(db, original, { base: first, comments: [comment] })
  for (const base of [first, second]) {
    for (const fields of [{ id: '' }, { id: 'a\0b' }, { pageNum: 0 }, { pageNum: 1.5 },
      { timestamp: NaN }, { timestamp: -1 }, { timestamp: Number.MAX_SAFE_INTEGER }]) {
      for (const [key, mark] of [['bookmarks', bookmark], ['highlights', highlight], ['comments', comment]]) {
        assert.throws(() => saveAnnotations(db, original, { base, [key]: [{ ...mark, ...fields }] }), /Invalid/)
      }
    }
    for (const bad of [{ text: 9 }, { text: ' ' }, { rects: Array(1) }]) {
      assert.throws(() => saveAnnotations(db, original, {
        base, bookmarks: [], highlights: [{ ...highlight, ...bad }],
      }), /Invalid highlight/)
    }
    for (const bad of [{ title: ' ' }, { note: 9 }, { order: 0.5 }, { order: -1 }]) {
      assert.throws(() => saveAnnotations(db, original, {
        base, highlights: [], bookmarks: [{ ...bookmark, ...bad }],
      }), /Invalid bookmark/)
    }
    assert.throws(() => saveAnnotations(db, original, { base, comments: null }), /Invalid annotation list/)
    assert.throws(() => saveAnnotations(db, original, { base, comments: [comment, comment] }), /Duplicate/)
  }
  for (const base of [null, { ...first, bookmarks: {} }, { ...first, highlights: [null] },
    { ...first, revision: -1 }, { ...second, revision: second.revision + 1 }]) {
    assert.throws(() => saveAnnotations(db, original, { base, highlights: [] }), /Invalid/)
  }
  assert.deepEqual(db.readAnnotations(original), second)
})

test('bad parents, cycles and noncontiguous subtrees never replace a valid library', t => {
  const db = new Library(':memory:')
  t.after(() => db.close())
  const { annotations } = openLibrary(db, pdf, original)
  const first = saveAnnotations(db, original, { base: annotations, bookmarks: inOrder(chapter, section, child) })
  const second = saveAnnotations(db, original, { base: first, highlights: [highlight] })
  for (const base of [first, second]) {
    for (const bookmarks of [
      [{ ...bookmark, kind: 'chapter' }], [{ ...chapter, collapsed: 'yes' }], [{ ...bookmark, collapsed: false }],
      [{ ...bookmark, parentId: '' }], [child], [{ ...chapter, parentId: chapter.id }],
      inOrder(bookmark, { ...section, parentId: bookmark.id }), inOrder({ ...chapter, parentId: section.id }, section),
      inOrder(chapter, section, appendix, child),
    ]) {
      assert.throws(() => saveAnnotations(db, original, { base, bookmarks, highlights: [] }), /Invalid bookmark/)
    }
  }
  assert.throws(() => saveAnnotations(db, original, { base: { ...first, bookmarks: [child] }, bookmarks: [] }), /Invalid bookmark/)
  assert.deepEqual(db.readAnnotations(original), second)
})

test('failed annotation writes roll back without changing either document', t => {
  const library = new Library(':memory:')
  t.after(() => library.close())
  library.saveHighlights(pdf, [highlight])
  library.saveBookmarks(pdf, [bookmark])
  const other = { ...highlight, id: 'other' }
  library.saveHighlights('second.pdf', [other])

  assert.throws(() => library.saveHighlights(pdf, [other]))
  assert.throws(() => library.saveHighlights(pdf, [{ ...highlight, rects: [null] }]), /Invalid highlight/)
  assert.throws(() => library.saveHighlights(pdf, [{ ...highlight, style: 'unknown' }]), /Invalid highlight/)
  assert.throws(() => library.saveBookmarks(pdf, [bookmark, bookmark]))
  assert.throws(() => library.saveBookmarks(pdf, [{ ...bookmark, fraction: -0.1 }]))
  assert.throws(() => library.savePage(pdf, 2, NaN))
  assert.deepEqual(library.loadHighlights(pdf), [highlight])
  assert.deepEqual(library.loadBookmarks(pdf), [bookmark])
  assert.deepEqual(library.loadHighlights('second.pdf'), [other])
  assert.deepEqual(library.loadBookmarks('second.pdf'), [])
  library.saveHighlights(pdf, [])
  assert.deepEqual(library.loadHighlights(pdf), [])
  assert.deepEqual(library.loadHighlights('second.pdf'), [other])
})

test('history includes at most eight recent files and excludes failed opens', t => {
  const library = new Library(':memory:')
  t.after(() => library.close())
  assert.deepEqual(library.getSavedPosition('unknown.pdf'), { page: 1, fraction: 0 })
  assert.throws(() => library.savePage(pdf, 0))
  assert.deepEqual(library.getRecentFiles(), [])
  for (let i = 1; i <= 12; i++) library.savePage(`${i}.pdf`, i)
  assert.deepEqual(library.getRecentFiles().map(file => file.page), [12, 11, 10, 9, 8, 7, 6, 5])
})

test('Windows picker and command-line paths share the original library entry',
  { skip: process.platform !== 'win32' }, t => {
    const library = new Library(':memory:')
    t.after(() => library.close())
    library.saveBookmarks('c:/Docs/Paper.pdf', [bookmark])
    library.savePage('C:\\Docs\\Paper.pdf', 12)
    assert.deepEqual(library.loadBookmarks('C:\\Docs\\Paper.pdf'), [bookmark])
    assert.equal(library.getSavedPosition('c:/Docs/Paper.pdf').page, 12)
  })

test('replacement at the same path leaves the old document recoverable after restart', t => {
  const database = tempDatabase(t)
  const library = new Library(database)
  try {
    library.identify(pdf, original)
    library.saveBookmarks(pdf, [bookmark])
    library.saveHighlights(pdf, [highlight])
    library.savePage(pdf, 14, 0.5)
    library.identify(pdf, replacement)
    assert.deepEqual(library.loadBookmarks(pdf), [])
    assert.deepEqual(library.loadHighlights(pdf), [])
    assert.deepEqual(library.getSavedPosition(pdf), { page: 1, fraction: 0 })
    assert.deepEqual(library.getRecentFiles(), [])
    library.savePage(pdf, 6)
  } finally {
    library.close()
  }

  const reopened = new Library(database)
  try {
    reopened.identify('renamed.pdf', original)
    assert.deepEqual(reopened.loadBookmarks('renamed.pdf'), [bookmark])
    assert.deepEqual(reopened.loadHighlights('renamed.pdf'), [highlight])
    assert.deepEqual(reopened.getSavedPosition('renamed.pdf'), { page: 14, fraction: 0.5 })
    reopened.savePage('renamed.pdf', 15)
    reopened.identify('copy.pdf', original)
    assert.deepEqual(reopened.getSavedPosition('copy.pdf'), { page: 15, fraction: 0 })
    assert.deepEqual(reopened.getRecentFiles().map(r => r.path), ['copy.pdf', pdf])
    assert.deepEqual(reopened.getSavedPosition(pdf), { page: 6, fraction: 0 })
  } finally {
    reopened.close()
  }
})

test('identical legacy copies share both sets of annotations', t => {
  const library = new Library(':memory:')
  t.after(() => library.close())
  library.saveBookmarks(pdf, [{ ...bookmark, order: 0 }])
  library.saveBookmarks('copy.pdf', [{ ...bookmark, id: 'b', order: 0 }])
  library.saveHighlights('copy.pdf', [highlight])
  library.identify(pdf, original)
  library.identify('copy.pdf', original)
  library.identify(pdf, original)
  assert.deepEqual(library.loadBookmarks(pdf).map(b => [b.id, b.order]), [['a', 0], ['b', 1]])
  assert.deepEqual(library.loadHighlights(pdf), [highlight])
})

test('invalid stored rectangles roll back a path change', t => {
  const database = tempDatabase(t)
  const library = new Library(database)
  try {
    library.identify(pdf, original)
    library.saveHighlights(pdf, [highlight])
    library.identify('other.pdf', replacement)
    library.saveBookmarks('other.pdf', [bookmark])
    const other = new DatabaseSync(database)
    other.exec("UPDATE highlights SET rects = '[null]'")
    other.close()
    assert.throws(() => library.identify('other.pdf', original), /Invalid highlight/)
    assert.deepEqual(library.loadBookmarks('other.pdf'), [bookmark])
    assert.throws(() => library.loadHighlights(pdf), /Invalid highlight/)
  } finally {
    library.close()
  }
})

test('edits in two windows merge additions and preserve a concurrent deletion', t => {
  const library = new Library(':memory:')
  t.after(() => library.close())
  const { annotations: base } = openLibrary(library, pdf, original)
  const first = saveAnnotations(library, original, { base, highlights: [highlight], bookmarks: [bookmark] })
  const second = saveAnnotations(library, original, {
    base, highlights: [{ ...highlight, id: 'h2' }], bookmarks: [{ ...bookmark, id: 'b' }],
  })
  assert.equal(second.revision, first.revision + 1)
  assert.deepEqual(second.highlights.map(h => h.id), ['h', 'h2'])
  assert.deepEqual(second.bookmarks.map(b => [b.id, b.order]), [['a', 0], ['b', 1]])

  saveAnnotations(library, original, { base: second, highlights: [], bookmarks: [] })
  const after = saveAnnotations(library, original, {
    base: second,
    highlights: [{ ...highlight, color: 'pink' }, { ...highlight, id: 'h3' }],
    bookmarks: [...second.bookmarks, { ...bookmark, id: 'c' }],
  })
  assert.deepEqual(after.highlights.map(h => h.id), ['h3'])
  assert.deepEqual(after.bookmarks.map(b => b.id), ['c'])
  assert.deepEqual(openLibrary(library, pdf, original).annotations, after)
})

test('concurrent heading deletion lifts new children in place without undoing moves', t => {
  for (const deletionFirst of [true, false]) {
    const db = new Library(':memory:')
    t.after(() => db.close())
    const { annotations } = openLibrary(db, pdf, original)
    const tail = { ...child, id: 'tail', parentId: chapter.id }
    const extra = { ...child, id: 'new' }
    const lifted = { ...child, parentId: chapter.id }
    const moved = { ...child, parentId: appendix.id }
    const base = saveAnnotations(db, original, { base: annotations, bookmarks: inOrder(chapter, section, child, tail, appendix) })
    const deletion = inOrder(chapter, lifted, tail, appendix)
    const additions = inOrder(chapter, section, extra, tail, appendix, moved)
    saveAnnotations(db, original, { base, bookmarks: deletionFirst ? deletion : additions })
    const merged = saveAnnotations(db, original, { base, bookmarks: deletionFirst ? additions : deletion })
    assert.deepEqual(merged.bookmarks, inOrder(chapter, { ...extra, parentId: chapter.id }, tail, appendix, moved))
  }
})

test('concurrent subtree moves, collapse, edits and separate sibling reorders merge independently', t => {
  const db = new Library(':memory:')
  t.after(() => db.close())
  const { annotations } = openLibrary(db, pdf, original)
  const a = { ...child, id: 'second' }
  const b = { ...child, id: 'third', parentId: appendix.id }
  const c = { ...child, id: 'fourth', parentId: appendix.id }
  const base = saveAnnotations(db, original, { base: annotations, bookmarks: inOrder(chapter, section, child, a, appendix, b, c) })
  const moved = { ...section, parentId: appendix.id }
  const renamed = { ...child, title: 'Updated preface' }
  saveAnnotations(db, original, { base, bookmarks: inOrder(chapter, appendix, c, moved, renamed, a, b) })
  const merged = saveAnnotations(db, original, {
    base, bookmarks: inOrder(chapter, { ...section, collapsed: false }, a, child, appendix, b, c),
  })
  assert.deepEqual(merged.bookmarks, inOrder(chapter, appendix, c, { ...moved, collapsed: false }, a, renamed, b))
})

test('opposite heading moves in two windows cannot hide a cyclic subtree', t => {
  const db = new Library(':memory:')
  t.after(() => db.close())
  const { annotations } = openLibrary(db, pdf, original)
  const base = saveAnnotations(db, original, { base: annotations, bookmarks: inOrder(chapter, section, child, appendix) })
  saveAnnotations(db, original, { base, bookmarks: inOrder(appendix, { ...chapter, parentId: appendix.id }, section, child) })
  const nested = { ...appendix, parentId: chapter.id }
  const merged = saveAnnotations(db, original, { base, bookmarks: inOrder(chapter, section, child, nested) })
  assert.deepEqual(merged.bookmarks, inOrder(chapter, section, child, nested))
})

test('concurrent title, note and order changes keep their independent edits', t => {
  const library = new Library(':memory:')
  t.after(() => library.close())
  const { annotations } = openLibrary(library, pdf, original)
  const a = { ...bookmark, order: 0 }
  const b = { ...bookmark, id: 'b', order: 1 }
  const base = saveAnnotations(library, original, { base: annotations, bookmarks: [a, b] })
  saveAnnotations(library, original, { base, bookmarks: [{ ...a, title: 'Introduction' }, b] })
  const revised = saveAnnotations(library, original, {
    base, bookmarks: [{ ...b, order: 0 }, { ...a, note: 'First sentence', order: 1 }],
  })
  assert.deepEqual(revised.bookmarks, [
    { ...b, order: 0 }, { ...a, order: 1, title: 'Introduction', note: 'First sentence' },
  ])
  const third = saveAnnotations(library, original, { base, bookmarks: [{ ...a, note: 'Different note' }, b] })
  assert.deepEqual(third.bookmarks.slice(0, 2), revised.bookmarks)
  assert.equal(third.bookmarks[2].note, 'Different note')
  assert.notEqual(third.bookmarks[2].id, a.id)
})

test('two views retain competing comment edits, merge additions and respect deletions', t => {
  const db = new Library(':memory:')
  t.after(() => db.close())
  const { annotations } = openLibrary(db, pdf, original)
  const base = saveAnnotations(db, original, { base: annotations, comments: [comment] })
  const one = { ...comment, text: 'First edit' }
  const two = { ...comment, text: 'Second edit' }
  saveAnnotations(db, original, { base, comments: [one] })
  const retained = saveAnnotations(db, original, { base, comments: [] })
  assert.deepEqual(retained.comments, [one])
  const both = saveAnnotations(db, original, { base, comments: [two] })
  assert.deepEqual(both.comments.map(c => c.text), ['First edit', 'Second edit'])
  assert.notEqual(both.comments[1].id, comment.id)
  const added = { ...comment, id: 'more', pageNum: 4 }
  saveAnnotations(db, original, { base: both, comments: [] })
  assert.deepEqual(saveAnnotations(db, original, { base: both, comments: [...both.comments, added] }).comments, [added])
})

test('color and text mark style merge independently across windows', t => {
  const db = new Library(':memory:')
  t.after(() => db.close())
  const { annotations } = openLibrary(db, pdf, original)
  const base = saveAnnotations(db, original, { base: annotations, highlights: [highlight] })
  const underline = { ...highlight, style: 'underline' }
  saveAnnotations(db, original, { base, highlights: [underline] })
  const next = saveAnnotations(db, original, { base, highlights: [{ ...highlight, color: 'blue' }] })
  assert.deepEqual(next.highlights, [{ ...underline, color: 'blue' }])
  const strike = saveAnnotations(db, original, { base, highlights: [{ ...highlight, style: 'strikethrough' }] })
  assert.deepEqual(strike.highlights, [{ ...highlight, color: 'blue', style: 'strikethrough' }])
})

test('bookmark title, color and emphasis merge independently and can be cleared', t => {
  const db = new Library(':memory:')
  t.after(() => db.close())
  const { annotations } = openLibrary(db, pdf, original)
  const plain = { ...bookmark, order: 0 }
  const base = saveAnnotations(db, original, { base: annotations, bookmarks: [plain] })
  const first = { ...plain, title: 'Start here', bold: true }
  saveAnnotations(db, original, { base, bookmarks: [first] })
  const style = { color: '#b91c1c', italic: true }
  const next = saveAnnotations(db, original, { base, bookmarks: [{ ...plain, ...style }] })
  assert.deepEqual(next.bookmarks, [{ ...first, ...style }])
  assert.deepEqual(saveAnnotations(db, original, { base: next, bookmarks: [plain] }).bookmarks, [plain])
})

test('invalid comment coordinates, empty text and invalid styles roll back the whole save', t => {
  const db = new Library(':memory:')
  t.after(() => db.close())
  const { annotations: base } = openLibrary(db, pdf, original)
  for (const bad of [{ x: -1 }, { y: Infinity }, { text: ' ' }, { pageNum: 1.5 }]) {
    assert.throws(() => saveAnnotations(db, original, { base, bookmarks: [bookmark], comments: [{ ...comment, ...bad }] }), /Invalid page comment/)
  }
  for (const bad of [{ color: 'url(example)' }, { bold: 'yes' }]) {
    assert.throws(() => saveAnnotations(db, original, { base, bookmarks: [{ ...bookmark, ...bad }] }), /Invalid bookmark/)
  }
  assert.deepEqual(db.readAnnotations(original), base)
})

test('a failed combined save rolls back the revision and both types of annotation', t => {
  const library = new Library(':memory:')
  t.after(() => library.close())
  const { annotations: base } = openLibrary(library, pdf, original)
  const saved = saveAnnotations(library, original, { base, highlights: [highlight], bookmarks: [bookmark] })
  assert.throws(() => saveAnnotations(library, original, {
    base: saved, highlights: [], bookmarks: [{ ...bookmark, fraction: 2 }],
  }), /Invalid page position/)
  assert.deepEqual(library.readAnnotations(original), saved)
  assert.throws(() => saveAnnotations(library, replacement, { base: saved, bookmarks: [] }), /not been opened/)
})

test('writers stay attached to their PDF when another view opens a copy or replaces the path', t => {
  const library = new Library(':memory:')
  t.after(() => library.close())
  const { annotations: base } = openLibrary(library, pdf, original)
  openLibrary(library, 'copy.pdf', original)
  const first = saveAnnotations(library, original, { base, bookmarks: [bookmark] })
  assert.deepEqual(library.loadBookmarks('copy.pdf'), [bookmark])
  assert.deepEqual(library.loadBookmarks(pdf), [])
  const other = openLibrary(library, 'copy.pdf', replacement)
  library.savePageByHash(replacement, 4)
  library.savePageByHash(original, 19, 0.2)
  saveAnnotations(library, original, { base: first, highlights: [highlight] })
  assert.deepEqual(library.getRecentFiles().map(r => [r.path, r.page]), [['copy.pdf', 4]])
  assert.deepEqual(library.readAnnotations(replacement), other.annotations)
  const reopened = openLibrary(library, 'renamed.pdf', original)
  assert.deepEqual(reopened.position, { page: 19, fraction: 0.2 })
  assert.deepEqual(reopened.annotations.highlights, [highlight])
  assert.deepEqual(reopened.annotations.bookmarks, [bookmark])
})

test('Markdown export replaces an approved .md without modifying other files', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'markup-export-'))
  const source = join(dir, 'notes.pdf')
  const output = join(dir, 'notes.md')
  writeFileSync(source, 'original')
  t.after(() => {
    unlinkSync(source)
    unlinkSync(output)
    rmdirSync(dir)
  })
  await writeMarkdown(output, 'First')
  await writeMarkdown(output, '# Café')
  assert.equal(readFileSync(output, 'utf8'), '# Café')
  await assert.rejects(writeMarkdown(source, 'replacement'), /ending in .md/)
  assert.equal(readFileSync(source, 'utf8'), 'original')
})

test('PDF export writes a separate copy and rejects invalid output before replacing a file', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'markup-export-'))
  const source = join(dir, 'original.pdf')
  const output = join(dir, 'searchable.PDF')
  const originalBytes = makePDF(1)
  const searchable = makePDF(2)
  writeFileSync(source, originalBytes)
  t.after(() => {
    unlinkSync(source)
    unlinkSync(output)
    rmdirSync(dir)
  })
  // A view received over IPC may cover only part of its backing buffer.
  const padded = new Uint8Array(searchable.length + 12)
  padded.set(searchable, 4)
  await writePdfCopy(source, output, padded.subarray(4, -8))
  assert.deepEqual(readFileSync(output), searchable)
  await assert.rejects(writePdfCopy(source, output, searchable.subarray(0, -10)), /incomplete/)
  await assert.rejects(writePdfCopy(source, output, 'text'), /Invalid PDF/)
  await assert.rejects(writePdfCopy(source, output + '.txt', searchable), /ending in .pdf/)
  await assert.rejects(writePdfCopy(source, 'relative.pdf', searchable), /ending in .pdf/)
  assert.deepEqual(readFileSync(output), searchable)
  await writePdfCopy(source, output, originalBytes)
  assert.deepEqual(readFileSync(output), originalBytes)
  assert.deepEqual(readFileSync(source), originalBytes)
})

test('PDF export cannot overwrite the original by name or through a path alias', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'markup-export-'))
  const source = join(dir, 'original.pdf')
  const alias = process.platform === 'win32' ? toNamespacedPath(source) : join(dir, 'alias.pdf')
  const originalBytes = makePDF(1)
  writeFileSync(source, originalBytes)
  t.after(() => {
    if (process.platform !== 'win32') unlinkSync(alias)
    unlinkSync(source)
    rmdirSync(dir)
  })
  if (process.platform !== 'win32') symlinkSync(source, alias)
  for (const openedPath of [source, alias]) {
    await assert.rejects(writePdfCopy(openedPath, source, makePDF(2)), /keep the original PDF unchanged/)
  }
  assert.deepEqual(readFileSync(source), originalBytes)
})
