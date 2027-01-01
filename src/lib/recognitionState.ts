import { useDocumentStore } from '../stores/documentStore'
import { refreshSearch } from '../stores/searchStore'
import { showError } from '../stores/uiStore'
import { recognizedPages } from './textCache'
import type { Recognition } from './recognition'

// A different result, even another OCR pass on the same page, must recreate
// the text layer and invalidate the search index built from the previous one.
export function applyRecognition(changes: Map<number, Recognition | undefined>) {
  if (!changes.size) return
  useDocumentStore.setState(state => {
    const recognition = new Map(state.recognition)
    const pageTexts = new Map(state.pageTexts)
    for (const [page, result] of changes) {
      if (result) recognition.set(page, result)
      else recognition.delete(page)
      pageTexts.delete(page)
    }
    return { recognition, pageTexts }
  })
  refreshSearch(changes.size === 1 ? changes.keys().next().value : undefined)
}

// Other views share the same IndexedDB. Send only invalidations, never
// article text, and leave session-only results private to their tab.
const channel = new BroadcastChannel('markup-recognition')
export function publishRecognition(id: string, pages?: number[]) {
  channel.postMessage({ id, pages })
}

channel.onmessage = async ({ data: { id, pages } }) => {
  const { pdfDocument, fingerprint, recognition } = useDocumentStore.getState()
  if (!fingerprint || fingerprint !== id) return
  try {
    const saved = await recognizedPages(id)
    const current = useDocumentStore.getState()
    if (current.pdfDocument !== pdfDocument) return
    const changes = new Map<number, Recognition | undefined>()
    for (const page of pages ?? new Set([...saved.keys(), ...recognition.keys()])) {
      const result = current.recognition.get(page)
      if (!result?.temporary && recognition.get(page) === result) changes.set(page, saved.get(page))
    }
    applyRecognition(changes)
  } catch (error) {
    showError(error)
  }
}
