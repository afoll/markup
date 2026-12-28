import { randomUUID } from 'node:crypto'
import type { AnnotationChanges, BookmarkRecord, CommentRecord, HighlightRecord } from '../api'
import type { Library } from '../db/database'

export function openLibrary(db: Library, path: string, fingerprint: string) {
  db.identify(path, fingerprint)
  return { annotations: db.readAnnotations(fingerprint), position: db.getSavedPosition(path) }
}

function byId<T extends { id: string }>(items: T[]) {
  return new Map(items.map(item => [item.id, item]))
}

// A stale view may have missed additions, recolors or removals. Replay only
// the edits made in that view, never an entire outdated collection.
function mergeHighlights(current: HighlightRecord[], base: HighlightRecord[], edited: HighlightRecord[]) {
  const result = byId(current)
  const before = byId(base)
  const after = byId(edited)
  for (const id of before.keys()) {
    if (!after.has(id)) result.delete(id)
  }
  for (const mark of edited) {
    const original = before.get(mark.id)
    const saved = result.get(mark.id)
    if (!original) result.set(mark.id, mark)
    else if (saved) result.set(mark.id, {
      ...saved,
      color: original.color === mark.color ? saved.color : mark.color,
      style: original.style === mark.style ? saved.style : mark.style,
    })
  }
  return [...result.values()]
}

function mergeComments(current: CommentRecord[], base: CommentRecord[], edited: CommentRecord[]) {
  const result = byId(current)
  const before = byId(base)
  const after = byId(edited)
  for (const mark of base) {
    if (!after.has(mark.id) && result.get(mark.id)?.text === mark.text) result.delete(mark.id)
  }
  for (const mark of edited) {
    const original = before.get(mark.id)
    const saved = result.get(mark.id)
    if (!original) result.set(mark.id, mark)
    else if (mark.text !== original.text && mark.text !== saved?.text) {
      // Keep both drafts if the same comment was changed in two windows.
      if (saved && saved.text === original.text) result.set(mark.id, { ...saved, text: mark.text })
      else {
        const id = randomUUID()
        result.set(id, { ...mark, id })
      }
    }
  }
  return [...result.values()]
}

function sameText(a: BookmarkRecord, b: BookmarkRecord) {
  return a.title === b.title && a.note === b.note
}

function mergeBookmarks(current: BookmarkRecord[], base: BookmarkRecord[], edited: BookmarkRecord[]) {
  const result = byId(current)
  const before = byId(base)
  const after = byId(edited)
  for (const previous of base) {
    const saved = result.get(previous.id)
    // Do not discard a note that was edited while another window deleted it.
    if (!after.has(previous.id) && saved && sameText(previous, saved)) result.delete(previous.id)
  }
  for (const mark of edited) {
    const original = before.get(mark.id)
    const saved = result.get(mark.id)
    if (!original) {
      result.set(mark.id, mark)
      continue
    }
    if (!saved && sameText(original, mark)) continue
    // A title edit and a note edit are independent. If two windows edited
    // the same field differently, keep both versions for the reader.
    const conflict = (key: 'title' | 'note') => saved && mark[key] !== saved[key]
      && mark[key] !== original[key] && saved[key] !== original[key]
    if (!saved || conflict('title') || conflict('note')) {
      const id = randomUUID()
      result.set(id, { ...mark, id })
    } else {
      result.set(mark.id, {
        ...saved,
        title: original.title === mark.title ? saved.title : mark.title,
        note: original.note === mark.note ? saved.note : mark.note,
        color: original.color === mark.color ? saved.color : mark.color,
        bold: original.bold === mark.bold ? saved.bold : mark.bold,
        italic: original.italic === mark.italic ? saved.italic : mark.italic,
      })
    }
  }

  // Ignore automatic renumbering after deletions. Only an explicit move
  // should override a reorder made in another view.
  const retained = base.filter(b => after.has(b.id))
  const moved = edited.filter(b => before.has(b.id)).some((b, i) => retained[i]?.id !== b.id)
  const ordered: BookmarkRecord[] = []
  if (moved) {
    for (const mark of edited) {
      const saved = result.get(mark.id)
      if (saved) ordered.push(saved)
      result.delete(mark.id)
    }
  }
  for (const mark of result.values()) ordered.push(mark)
  return ordered.map((bookmark, order) => ({ ...bookmark, order }))
}

export function saveAnnotations(db: Library, fingerprint: string, changes: AnnotationChanges) {
  const { base, highlights, bookmarks, comments } = changes
  return db.updateAnnotations(fingerprint, changes, current => ({
    highlights: highlights && mergeHighlights(current.highlights, base.highlights, highlights),
    bookmarks: bookmarks && mergeBookmarks(current.bookmarks, base.bookmarks, bookmarks),
    comments: comments && mergeComments(current.comments, base.comments, comments),
  }))
}
