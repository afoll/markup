import { create } from 'zustand'
import { useDocumentStore } from '../stores/documentStore'
import { useViewStore } from '../stores/viewStore'
import { notify, showError, useUIStore } from '../stores/uiStore'
import { refreshSearch } from '../stores/searchStore'
import { forgetText, rememberText } from './textCache'
import { recognizePage, stopOCR } from './ocr'
import { exportPdf } from './exportPdf'

interface Task {
  label: string
  progress?: number
  saving?: boolean
}

export const useRecognition = create<{ task: Task | null }>(() => ({ task: null }))
let running: AbortController | undefined

export function showRecognition() {
  if (!running) useUIStore.setState({ recognitionDialog: 'recognize' })
}

export function showPdfExport() {
  if (running) return
  const { fingerprint, recognized, numPages } = useDocumentStore.getState()
  if (!fingerprint) return showError('Searchable PDF export is unavailable for password-protected files.')
  if (recognized.size === numPages) return void recognize('existing', false, true)
  useUIStore.setState({ recognitionDialog: 'export' })
}

export function cancelRecognition() {
  running?.abort()
}

export async function clearRecognition() {
  const { pdfDocument, fingerprint } = useDocumentStore.getState()
  if (running || !pdfDocument) return
  useUIStore.setState({ recognitionDialog: false })
  try {
    if (fingerprint) await forgetText(fingerprint)
    if (pdfDocument !== useDocumentStore.getState().pdfDocument) return
    useDocumentStore.setState({ recognized: new Set(), pageTexts: new Map(), temporaryText: new Map() })
    refreshSearch()
    notify('Recognized text cleared. Your highlights and bookmarks are saved.')
  } catch (error) {
    showError(error)
  }
}

export async function recognize(pages: 'current' | 'all' | 'existing', remember: boolean, savePdf: boolean) {
  const { pdfDocument, fingerprint, getPageText } = useDocumentStore.getState()
  if (running || !pdfDocument) return
  const from = pages === 'current' ? useViewStore.getState().currentPage : 1
  const to = pages === 'existing' ? 0 : pages === 'all' ? pdfDocument.numPages : from
  const total = to - from + 1
  const controller = new AbortController()
  const { signal } = controller
  running = controller
  useUIStore.setState({ recognitionDialog: false, notice: null, error: null })
  let count = 0
  let empty = 0
  let failedCache = false
  const current = () => useDocumentStore.getState().pdfDocument === pdfDocument
  try {
    for (let page = from; page <= to; page++) {
      if (!current() || signal.aborted) break
      const update = (value: number) => {
        const label = 'Recognizing page ' + page + (total > 1 ? ' of ' + total : '')
        if (!signal.aborted) useRecognition.setState({ task: { label, progress: (page - from + value) / total } })
      }
      update(0)
      const text = await getPageText(page)
      if (text.items.some(item => 'str' in item && item.str.trim())) continue
      signal.throwIfAborted()
      const proxy = await pdfDocument.getPage(page)
      const result = await recognizePage(proxy, signal, update)
      if (signal.aborted || !current()) break
      if (!result.items.length) { empty++; continue }
      let saved = false
      if (remember && fingerprint && !failedCache) {
        try {
          await rememberText(fingerprint, page, result)
          saved = true
        } catch {
          failedCache = true
        }
      }
      if (!current()) break
      useDocumentStore.setState(state => {
        const pageTexts = new Map(state.pageTexts)
        pageTexts.delete(page)
        return {
          pageTexts, recognized: new Set(state.recognized).add(page),
          temporaryText: saved ? state.temporaryText : new Map(state.temporaryText).set(page, result),
        }
      })
      count++
    }
    if (signal.aborted || !current()) return
    const recognized = useDocumentStore.getState().recognized.size
    if (savePdf && recognized) {
      useRecognition.setState({ task: { label: 'Preparing searchable PDF…' } })
      await stopOCR()
      signal.throwIfAborted()
      const saved = await exportPdf(signal, () =>
        useRecognition.setState({ task: { label: 'Saving searchable PDF…', saving: true } }))
      if (saved && current()) {
        const pages = recognized === 1 ? '1 page' : recognized + ' pages'
        notify('Searchable PDF saved. Recognized text on ' + pages + '.')
      }
      return
    }
    if (failedCache) notify('Recognized text is available for this session. Local storage failed.')
    else if (count) notify(`Recognized text on ${count} ${count === 1 ? 'page' : 'pages'}.${empty ? ' Some scans had no readable text.' : ''}`)
    else notify(empty ? 'No readable English text found on the scanned pages.' : 'These pages already have searchable text.')
  } catch (error) {
    if (!signal.aborted && current()) showError(error)
  } finally {
    await stopOCR()
    running = undefined
    useRecognition.setState({ task: null })
    if (count && current()) refreshSearch()
  }
}
