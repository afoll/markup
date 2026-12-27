import { readDocument, useDocumentStore } from '../stores/documentStore'
import { useHighlightStore } from '../stores/highlightStore'
import { useBookmarkStore } from '../stores/bookmarkStore'
import { useViewStore } from '../stores/viewStore'
import { notify, showError, useUIStore } from '../stores/uiStore'
import { formatNotes } from './markdown'
import { watchHistory } from './history'
import { restoreAnnotations, restorePreferences, saveAnnotations, savePosition, watchChanges } from './persistence'
import { useRecognition } from './recognition'
import { startTabs } from './tabs'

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
    await savePosition()
    await window.electronAPI!.openFileDialog()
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

export async function openDroppedFiles(files: File[]) {
  if (!files.length) return
  await savePosition()
  await window.electronAPI!.openDroppedFiles(files)
}

async function openDocument(path: string) {
  const api = window.electronAPI!
  useUIStore.setState({ loading: true, error: null })
  let next: Awaited<ReturnType<typeof readDocument>> | undefined
  try {
    next = await readDocument(path, requestPassword)
    const { annotations, position } = await api.openLibrary(path)
    restoreAnnotations(annotations)
    useDocumentStore.setState(next)
    useViewStore.getState().goToPosition(position.page, position.fraction)
    document.title = next.fileName + ' — Markup'
  } catch (error) {
    void next?.pdfDocument.destroy().catch(console.error)
    await api.cancelOpen().catch(showError)
    if (!(error instanceof Error && error.message === 'Cancelled')) showError(error)
  } finally {
    useUIStore.setState({ loading: false })
  }
}

async function canClose() {
  const name = useDocumentStore.getState().fileName
  if (useUIStore.getState().editor && !confirm('Discard the unfinished bookmark in ' + name + '?')) return false
  const task = useRecognition.getState().task
  if (task?.saving) return false
  if (task && !confirm('Cancel text recognition in ' + name + ' and close?')) return false
  await savePosition()
  return await saveAnnotations() || confirm('Could not save ' + name + '. Close and discard unsaved annotations?')
}

// The native bridge lives for the entire renderer lifetime, independently of
// React's development remounts. Restore preferences before handling launch files.
export async function startReader() {
  const api = window.electronAPI
  if (!api) {
    showError('The desktop bridge is unavailable. Launch Markup through Electron.')
    return
  }
  startTabs()
  await restorePreferences().catch(showError)
  watchHistory()
  watchChanges()
  api.onCloseRequested(canClose)
  api.onOpenFile(openDocument)
}
