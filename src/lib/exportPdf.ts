import { exportFontUrl, useDocumentStore } from '../stores/documentStore'
import type { OcrLayers } from './searchablePdf'
import type { CopyRequest } from './pdfCopy.worker'
import { prepareAnnotations, type AnnotationSelection } from './annotationGeometry'
import { activeRecognition } from './recognition'
import { pageImage, type PageImage } from './pageImage'
import type { TextItem } from 'pdfjs-dist/types/src/display/api'

export type AnnotatedCopy = AnnotationSelection & { includeOcr: boolean }

// Serialize the PDF off the UI thread. Terminating the worker cancels even
// a large parse or font embedding job before the native save dialog appears.
async function buildCopy(request: CopyRequest, signal: AbortSignal, render: (page: number) => Promise<PageImage>) {
  signal.throwIfAborted()
  const worker = new Worker(new URL('./pdfCopy.worker.ts', import.meta.url), { type: 'module' })
  let abort: () => void
  try {
    return await new Promise<Uint8Array>((resolve, reject) => {
      abort = () => reject(signal.reason)
      signal.addEventListener('abort', abort, { once: true })
      worker.onerror = () => reject(Error('Could not start PDF export. Try reopening Markup.'))
      worker.onmessage = ({ data }) => {
        if (data.error) return reject(Error(data.error))
        if (data.port) {
          const port: MessagePort = data.port
          void render(data.page).then(image => {
            if (!signal.aborted) port.postMessage(image, [image.bytes.buffer])
          }).catch(reject).finally(() => port.close())
        } else resolve(data.bytes)
      }
      worker.postMessage(request, [request.source.buffer])
    })
  } finally {
    signal.removeEventListener('abort', abort!)
    worker.terminate()
  }
}

export async function exportPdf(signal: AbortSignal, onSave: () => void,
  onRebuild: (page: number, position: number, total: number) => void, selection?: AnnotatedCopy) {
  const { pdfDocument, fileUrl, recognition, getPageText, fingerprint } = useDocumentStore.getState()
  if (!pdfDocument || !fileUrl || !fingerprint) return false
  const annotations = selection && await prepareAnnotations(pdfDocument, selection, signal)
  const layers: OcrLayers = new Map()
  const replacements: number[] = []
  for (const [page, entry] of selection && !selection.includeOcr ? [] : activeRecognition(recognition)) {
    signal.throwIfAborted()
    const text = await getPageText(page)
    if (entry !== useDocumentStore.getState().recognition.get(page)) {
      throw Error('Recognized text changed during export. Save the copy again.')
    }
    if (entry.replacesText) replacements.push(page)
    // Include only Markup OCR results, never native PDF text a second time.
    layers.set(page, text.items.filter((item): item is TextItem => 'str' in item && item.fontName === 'ocr'))
  }
  signal.throwIfAborted()
  // Work from the exact bytes opened in the reader even if the file changed on disk.
  const request = { source: await pdfDocument.getData(), layers, replacements, fontUrl: exportFontUrl, annotations }
  let position = 0
  const bytes = await buildCopy(request, signal, async page => {
    signal.throwIfAborted()
    onRebuild(page, ++position, replacements.length)
    return pageImage(await pdfDocument.getPage(page), signal)
  })
  signal.throwIfAborted()
  const current = useDocumentStore.getState()
  if (pdfDocument !== current.pdfDocument) return false
  if (layers.size && current.recognition !== recognition) {
    throw Error('Recognized text changed during export. Save the copy again.')
  }
  onSave()
  try {
    return await window.electronAPI!.savePdfCopy(fileUrl, bytes, selection ? 'annotated' : 'searchable')
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not save the PDF copy.'
    throw Error(message.replace(/^Error invoking remote method 'save-pdf-copy': (?:Error: )?/, ''), { cause: error })
  }
}
