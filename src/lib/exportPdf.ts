import { exportFontUrl, useDocumentStore } from '../stores/documentStore'
import type { OcrLayers } from './searchablePdf'
import type { TextItem } from 'pdfjs-dist/types/src/display/api'

// Serialize the PDF off the UI thread. Terminating the worker cancels even
// a large parse or font embedding job before the native save dialog appears.
async function buildCopy(source: Uint8Array, layers: OcrLayers, signal: AbortSignal) {
  signal.throwIfAborted()
  const worker = new Worker(new URL('./searchablePdf.worker.ts', import.meta.url), { type: 'module' })
  let abort: () => void
  try {
    return await new Promise<Uint8Array>((resolve, reject) => {
      abort = () => reject(signal.reason)
      signal.addEventListener('abort', abort, { once: true })
      worker.onerror = () => reject(Error('Could not start PDF export. Try reopening Markup.'))
      worker.onmessage = ({ data }) => data.error ? reject(Error(data.error)) : resolve(data.bytes)
      worker.postMessage({ source, layers, fontUrl: exportFontUrl }, [source.buffer])
    })
  } finally {
    signal.removeEventListener('abort', abort!)
    worker.terminate()
  }
}

export async function exportPdf(signal: AbortSignal, onSave: () => void) {
  const { pdfDocument, fileUrl, recognized, getPageText, fingerprint } = useDocumentStore.getState()
  if (!pdfDocument || !fileUrl || !fingerprint) return false
  const layers: OcrLayers = new Map()
  for (const page of recognized) {
    signal.throwIfAborted()
    const text = await getPageText(page)
    // Include only Markup OCR results, never native PDF text a second time.
    layers.set(page, text.items.filter((item): item is TextItem => 'str' in item && item.fontName === 'ocr'))
  }
  signal.throwIfAborted()
  // Work from the exact bytes opened in the reader even if the file changed on disk.
  const bytes = await buildCopy(await pdfDocument.getData(), layers, signal)
  signal.throwIfAborted()
  if (pdfDocument !== useDocumentStore.getState().pdfDocument) return false
  onSave()
  try {
    return await window.electronAPI!.exportSearchablePdf(fileUrl, bytes)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not save the searchable PDF.'
    throw Error(message.replace(/^Error invoking remote method 'export-searchable-pdf': (?:Error: )?/, ''), { cause: error })
  }
}
