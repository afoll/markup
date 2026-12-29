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

type Bookmarks = Map<string, BookmarkRecord>

// Removing a heading lifts its children one level. The other window might
// have removed several ancestors, or added children we haven't seen.
function survivingParent(id: string | undefined, saved: Bookmarks, before: Bookmarks) {
  while (id && saved.get(id)?.kind !== 'heading') id = before.get(id)?.parentId
  return id
}

function mergeSiblingOrder(rows: BookmarkRecord[], result: Bookmarks, before: Bookmarks, after: Bookmarks) {
  if (rows.length < 2) return rows
  const local = rows.filter(row => after.has(row.id)
    && survivingParent(after.get(row.id)?.parentId, result, before) === row.parentId)
    .sort((a, b) => after.get(a.id)!.order - after.get(b.id)!.order)
  // Only an explicit reorder of these siblings should override the other
  // window's order. Insert new or moved rows next to their existing siblings.
  const inserted = new Set<string>()
  let previous = -1
  let reordered = false
  for (const row of local) {
    const old = before.get(row.id)
    if (!old || survivingParent(old.parentId, result, before) !== row.parentId) inserted.add(row.id)
    else {
      if (old.order < previous) reordered = true
      previous = old.order
    }
  }
  const primary = reordered ? local : rows.filter(row => !inserted.has(row.id))
  const secondary = reordered ? rows : local
  const slots = new Map(primary.map(row => [row.id, [] as BookmarkRecord[]]))
  let pending: BookmarkRecord[] = []
  for (const row of secondary) {
    if (slots.has(row.id)) {
      slots.set(row.id, pending)
      pending = []
    } else pending.push(row)
  }
  return primary.flatMap(row => [...slots.get(row.id)!, row]).concat(pending)
}

function mergedTree(result: Bookmarks, before: Bookmarks, after: Bookmarks) {
  const children = new Map<string | undefined, BookmarkRecord[]>()
  const parents = new Map<string, string | undefined>()
  for (const mark of result.values()) {
    let parentId = survivingParent(mark.parentId, result, before)
    if (mark.kind === 'heading') {
      // Two valid moves can put A inside B and B inside A. Lift just the
      // heading that would close a loop, keeping both subtrees accessible.
      for (let id = parentId; id; id = parents.get(id)) {
        if (id === mark.id) {
          parentId = undefined
          break
        }
      }
      parents.set(mark.id, parentId)
    }
    const siblings = children.get(parentId) ?? []
    siblings.push({ ...mark, parentId })
    children.set(parentId, siblings)
  }
  const siblings = (id?: string) => mergeSiblingOrder(children.get(id) ?? [], result, before, after)
  const pending = siblings().reverse()
  const ordered: BookmarkRecord[] = []
  while (pending.length) {
    const row = pending.pop()!
    ordered.push({ ...row, order: ordered.length })
    if (row.kind !== 'heading') continue
    const branch = siblings(row.id)
    for (let i = branch.length - 1; i >= 0; --i) pending.push(branch[i])
  }
  if (ordered.length !== result.size) throw Error('Invalid bookmark hierarchy')
  return ordered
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
      const id = !saved && mark.kind === 'heading' ? mark.id : randomUUID()
      result.set(id, { ...mark, id })
    } else {
      result.set(mark.id, {
        ...saved,
        parentId: survivingParent(original.parentId, after, before) === mark.parentId ? saved.parentId : mark.parentId,
        collapsed: original.collapsed === mark.collapsed ? saved.collapsed : mark.collapsed,
        title: original.title === mark.title ? saved.title : mark.title,
        note: original.note === mark.note ? saved.note : mark.note,
        color: original.color === mark.color ? saved.color : mark.color,
        bold: original.bold === mark.bold ? saved.bold : mark.bold,
        italic: original.italic === mark.italic ? saved.italic : mark.italic,
      })
    }
  }

  return mergedTree(result, before, after)
}

export function saveAnnotations(db: Library, fingerprint: string, changes: AnnotationChanges) {
  const { base, highlights, bookmarks, comments } = changes
  return db.updateAnnotations(fingerprint, changes, current => ({
    highlights: highlights && mergeHighlights(current.highlights, base.highlights, highlights),
    bookmarks: bookmarks && mergeBookmarks(current.bookmarks, base.bookmarks, bookmarks),
    comments: comments && mergeComments(current.comments, base.comments, comments),
  }))
}
