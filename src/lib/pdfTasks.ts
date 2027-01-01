import { create } from 'zustand'
import { AnnotationMode, OPS } from 'pdfjs-dist'
import { useDocumentStore } from '../stores/documentStore'
import { notify, showError, useUIStore } from '../stores/uiStore'
import { forgetText, rememberText, setTextSource } from './textCache'
import { activeRecognition, hasText, pageCount, type Recognition } from './recognition'
import { applyRecognition, publishRecognition } from './recognitionState'
import { recognizePage, stopOCR } from './ocr'
import { exportPdf, type AnnotatedCopy } from './exportPdf'

interface Task {
  label: string
  progress?: number
  saving?: boolean
}

export const usePdfTask = create<{ task: Task | null }>(() => ({ task: null }))
let running: AbortController | undefined

export function showRecognition() {
  if (!running) useUIStore.setState({ pdfDialog: 'recognize' })
}

export function showSearchableExport() {
  if (running) return
  const { fingerprint, recognition, numPages } = useDocumentStore.getState()
  if (!fingerprint) return showError('Searchable PDF export is unavailable for password-protected files.')
  const results = activeRecognition(recognition)
  if (results.length === numPages && results.every(([, item]) => !item.replacesText)) {
    return void recognize({ pages: [], savePdf: true })
  }
  useUIStore.setState({ pdfDialog: 'searchable' })
}

export function showAnnotatedExport() {
  if (running) return
  if (!useDocumentStore.getState().fingerprint) return showError('PDF export is unavailable for password-protected files.')
  useUIStore.setState({ pdfDialog: 'annotated' })
}

export function cancelPdfTask() {
  running?.abort()
}

export function clearRecognition() {
  const { pdfDocument, fingerprint } = useDocumentStore.getState()
  if (!pdfDocument) return
  return runTask(async (_signal, current) => {
    if (fingerprint) {
      await forgetText(fingerprint)
      publishRecognition(fingerprint)
    }
    if (!current()) return
    const changes = new Map<number, undefined>()
    for (const page of useDocumentStore.getState().recognition.keys()) changes.set(page, undefined)
    applyRecognition(changes)
    notify('Recognized text cleared. Your annotations are saved.')
  })
}

export function switchTextSource(pages: number[], active: boolean) {
  const { fingerprint, recognition } = useDocumentStore.getState()
  return runTask(async (_signal, current) => {
    const changes = new Map<number, Recognition>()
    const saved: number[] = []
    for (const page of pages) {
      const entry = recognition.get(page)
      if (!entry || entry.active === active) continue
      if (!entry.temporary) saved.push(page)
      changes.set(page, { ...entry, active })
    }
    if (fingerprint && saved.length) {
      await setTextSource(fingerprint, saved, active)
      publishRecognition(fingerprint, saved)
    }
    if (!current()) return
    applyRecognition(changes)
    notify('Using ' + (active ? 'OCR' : 'original') + ' text on ' + pageCount(changes.size) + '.')
  })
}

// Keep a single cancellable job per tab. Once the native chooser opens,
// do not allow the tab to close until the main process finishes the write.
async function runTask(work: (signal: AbortSignal, current: () => boolean) => Promise<void>) {
  const { pdfDocument } = useDocumentStore.getState()
  if (running || !pdfDocument) return
  const controller = new AbortController()
  const { signal } = controller
  running = controller
  useUIStore.setState({ pdfDialog: false, notice: null, error: null })
  const current = () => useDocumentStore.getState().pdfDocument === pdfDocument
  try {
    await work(signal, current)
  } catch (error) {
    if (!signal.aborted && current()) showError(error)
  } finally {
    await stopOCR()
    running = undefined
    usePdfTask.setState({ task: null })
  }
}

function saveCopy(signal: AbortSignal, selection?: AnnotatedCopy) {
  const kind = selection ? 'annotated' : 'searchable'
  usePdfTask.setState({ task: { label: 'Preparing ' + kind + ' PDF…' } })
  return exportPdf(signal,
    () => usePdfTask.setState({ task: { label: 'Saving ' + kind + ' PDF…', saving: true } }),
    (page, position, total) => usePdfTask.setState({
      task: { label: 'Rebuilding page ' + page + ' (' + position + ' of ' + total + ')', progress: (position - 1) / total },
    }), selection)
}

export function saveAnnotatedCopy(selection: AnnotatedCopy) {
  return runTask(async (signal, current) => {
    if (await saveCopy(signal, selection) && current()) notify('Annotated PDF saved.')
  })
}

interface RecognitionOptions {
  pages: number[]
  remember?: boolean
  savePdf?: boolean
  override?: boolean
}

export async function recognize({ pages, remember, savePdf, override }: RecognitionOptions) {
  const { pdfDocument, fingerprint, getPageText } = useDocumentStore.getState()
  if (running || !pdfDocument) return
  let count = 0
  let empty = 0
  let failedCache = false
  await runTask(async (signal, current) => {
    for (const [index, page] of pages.entries()) {
      if (!current() || signal.aborted) return
      const update = (value: number) => {
        const label = 'Recognizing page ' + page + (pages.length > 1 ? ' (' + (index + 1) + ' of ' + pages.length + ')' : '')
        if (!signal.aborted) usePdfTask.setState({ task: { label, progress: (index + value) / pages.length } })
      }
      update(0)
      const previous = useDocumentStore.getState().recognition.get(page)
      // Do not silently reactivate deliberately disabled OCR. A forced retry
      // must compare with the PDF, never the currently active OCR result.
      if (!override && previous) continue
      let replacesText = previous?.replacesText
      if (replacesText === undefined) {
        try {
          replacesText = hasText(await getPageText(page))
        } catch (error) {
          if (!override) throw error
          // Failed extraction is not evidence of an empty page. Rebuild it
          // on export rather than appending a second hidden text layer.
          replacesText = true
        }
      }
      if (replacesText && !override) continue
      signal.throwIfAborted()
      const proxy = await pdfDocument.getPage(page)
      if (override && !replacesText) {
        // A malformed font or off-page glyphs can leave extraction empty
        // even when other viewers can still read the old text operators.
        const ops = await proxy.getOperatorList({ annotationMode: AnnotationMode.DISABLE })
        replacesText = ops.fnArray.some(op => op === OPS.showText || op === OPS.showSpacedText)
      }
      const result = await recognizePage(proxy, signal, update)
      if (signal.aborted || !current()) return
      if (!hasText(result)) { empty++; continue }
      let saved = false
      if (remember && fingerprint && !failedCache) {
        try {
          await rememberText(fingerprint, page, result, replacesText)
          saved = true
          publishRecognition(fingerprint, [page])
        } catch {
          failedCache = true
        }
      }
      if (!current()) return
      applyRecognition(new Map([[page, { active: true, replacesText, temporary: saved ? undefined : result }]]))
      count++
    }
    if (signal.aborted || !current()) return
    const recognized = activeRecognition(useDocumentStore.getState().recognition).length
    const warning = failedCache ? ' OCR is temporary because local storage failed.' : ''
    const skipped = empty ? ' Kept the previous text where OCR found nothing.' : ''
    if (savePdf && recognized && !(override && !count)) {
      await stopOCR()
      signal.throwIfAborted()
      const saved = await saveCopy(signal)
      if (current()) {
        if (saved) notify('Searchable PDF saved. Recognized text on ' + pageCount(recognized) + '.' + skipped + warning)
        else if (failedCache) notify(warning.trim())
      }
      return
    }
    if (count) notify('Recognized text on ' + pageCount(count) + '.' + skipped + warning)
    else notify(empty ? 'No readable English text found. Previous text kept.'
      : 'These pages already have text. Select “Recognize pages that already have text” to try OCR.')
  })
}
