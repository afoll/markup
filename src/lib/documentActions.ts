import { readDocument, useDocumentStore } from '../stores/documentStore'
import { useHighlightStore } from '../stores/highlightStore'
import { useBookmarkStore } from '../stores/bookmarkStore'
import { useSearchStore } from '../stores/searchStore'
import { useViewStore } from '../stores/viewStore'
import { notify, showError, useUIStore } from '../stores/uiStore'
import { formatNotes } from './markdown'
import { watchHistory } from './history'
import { restorePreferences, saveAnnotations, savePosition, watchChanges } from './persistence'
import { cancelRecognition } from './recognition'

function requestPassword(retry: boolean) {
  return new Promise<string | null>(resolve => {
    const respond = (value: string | null) => {
      useUIStore.setState({ password: null })
      resolve(value)
    }
    useUIStore.setState({ password: { retry, respond } })
  })
}

export async function chooseDocument() {
  try {
    const path = await window.electronAPI!.openFileDialog()
    if (path) await openDocument(path)
  } catch (error) {
    showError(error)
  }
}

export async function exportNotes() {
  const { fileName, fileUrl } = useDocumentStore.getState()
  if (!fileName || !fileUrl) return
  const bookmarks = [...useBookmarkStore.getState().bookmarks.values()]
  const highlights = [...useHighlightStore.getState().highlights.values()]
  if (!bookmarks.length && !highlights.length) return notify('Add a bookmark or highlight to export your notes.')
  try {
    const saved = await window.electronAPI!.exportMarkdown(fileUrl, formatNotes(fileName, bookmarks, highlights))
    if (saved) notify('Notes exported to Markdown')
  } catch (error) {
    showError(error)
  }
}

function resetPanels() {
  cancelRecognition()
  window.getSelection()?.removeAllRanges()
  useSearchStore.getState().closeSearch()
  useUIStore.setState({ editor: null, menu: null, shortcuts: false, saveError: null, recognitionDialog: false, notice: null })
}

export async function openDocument(path: string) {
  if (useUIStore.getState().loading) return
  if (useUIStore.getState().editor) {
    showError('Finish editing the bookmark before opening another PDF.')
    return
  }
  useUIStore.setState({ loading: true, error: null })
  let next: Awaited<ReturnType<typeof readDocument>> | undefined
  try {
    const api = window.electronAPI!
    next = await readDocument(path, requestPassword)
    if (!(await saveAnnotations())) return
    await savePosition()
    const [h, b, position] = await Promise.all([
      api.loadHighlights(path), api.loadBookmarks(path), api.getSavedPosition(path),
    ])
    if (!h.success || !b.success) throw Error(h.error || b.error || 'Unable to read saved annotations.')
    const previous = useDocumentStore.getState().pdfDocument
    resetPanels()
    useHighlightStore.getState().replaceHighlights(h.highlights)
    useBookmarkStore.getState().replaceBookmarks(b.bookmarks)
    useDocumentStore.setState(next)
    useViewStore.getState().goToPosition(position.page, position.fraction)
    document.title = next.fileName + ' — Markup'
    next = undefined
    void previous?.destroy().catch(console.error)
  } catch (error) {
    if (!(error instanceof Error && error.message === 'Cancelled')) showError(error)
  } finally {
    void next?.pdfDocument.destroy().catch(console.error)
    useUIStore.setState({ loading: false })
  }
}

async function canClose() {
  if (useUIStore.getState().editor && !confirm('Discard the unfinished bookmark?')) return false
  await savePosition()
  return await saveAnnotations() || confirm('Changes could not be saved. Close and discard unsaved annotations?')
}

export async function closeDocument() {
  if (useUIStore.getState().loading || !(await canClose())) return
  resetPanels()
  useHighlightStore.getState().replaceHighlights([])
  useBookmarkStore.getState().replaceBookmarks([])
  useDocumentStore.getState().closeDocument()
  document.title = 'Markup'
}

// The native bridge lives for the entire renderer lifetime, independently of
// React's development remounts. Restore preferences before handling launch files.
export async function startReader() {
  const api = window.electronAPI
  if (!api) {
    showError('The desktop bridge is unavailable. Launch Markup through Electron.')
    return
  }
  await restorePreferences().catch(showError)
  watchHistory()
  watchChanges()
  api.onCloseRequested(canClose)
  api.onOpenFile(openDocument)
}
