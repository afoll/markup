import { create } from 'zustand'
import { useDocumentStore } from '../stores/documentStore'
import { useBookmarkStore } from '../stores/bookmarkStore'
import { useCommentStore, type CommentStore } from '../stores/commentStore'
import { useHighlightStore } from '../stores/highlightStore'
import { notify, useUIStore } from '../stores/uiStore'
import type { HighlightStore, BookmarkStore } from '../types'

// The stores replace Maps on edits. Keep references, including their page
// indexes, rather than copying the document or replaying individual commands.
type Edit =
  | Pick<HighlightStore, 'highlights' | 'highlightsByPage'>
  | Pick<BookmarkStore, 'bookmarks' | 'bookmarksByPage'>
  | Pick<CommentStore, 'comments'>

const past: Edit[] = []
const future: Edit[] = []
let restoring = false
let grouped = false
export const useHistory = create(() => ({ canUndo: false, canRedo: false }))

function update() {
  useHistory.setState({ canUndo: past.length > 0, canRedo: future.length > 0 })
}

function record(edit: Edit) {
  if (restoring) return
  if ('highlights' in edit) {
    // A selection spanning several pages issues one synchronous edit per page.
    if (grouped) return
    grouped = true
    queueMicrotask(() => { grouped = false })
  }
  past.push(edit)
  if (past.length > 50) past.shift()
  future.length = 0
  update()
}

export function watchHistory() {
  useDocumentStore.subscribe((s, prev) => {
    if (s.pdfDocument !== prev.pdfDocument) clearHistory()
  })
  useHighlightStore.subscribe((s, { highlights, highlightsByPage }) => {
    if (s.isDirty && s.highlights !== highlights) record({ highlights, highlightsByPage })
  })
  useBookmarkStore.subscribe((s, { bookmarks, bookmarksByPage }) => {
    if (s.isDirty && s.bookmarks !== bookmarks) record({ bookmarks, bookmarksByPage })
  })
  useCommentStore.subscribe((s, { comments }) => {
    if (s.isDirty && s.comments !== comments) record({ comments })
  })
}

// A whole-map undo must never restore a sibling view's deleted annotations
// or overwrite its recent edits.
export function clearHistory() {
  past.length = future.length = 0
  update()
}

export function changeHistory(redo: boolean) {
  const edit = (redo ? future : past).pop()
  if (!edit) return
  const destination = redo ? past : future
  restoring = true
  try {
    useUIStore.setState({ menu: null })
    if ('highlights' in edit) {
      const { highlights, highlightsByPage } = useHighlightStore.getState()
      destination.push({ highlights, highlightsByPage })
      useHighlightStore.setState({ ...edit, selectedHighlightId: null, isDirty: true })
    } else if ('comments' in edit) {
      destination.push({ comments: useCommentStore.getState().comments })
      useCommentStore.setState({ ...edit, isDirty: true })
    } else {
      const { bookmarks, bookmarksByPage } = useBookmarkStore.getState()
      destination.push({ bookmarks, bookmarksByPage })
      useBookmarkStore.setState({ ...edit, isDirty: true })
    }
    update()
    notify(redo ? 'Change redone' : 'Change undone')
  } finally {
    restoring = false
  }
}
