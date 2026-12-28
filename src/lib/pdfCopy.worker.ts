import type { PdfAnnotations } from './annotationGeometry'
import type { OcrLayers } from './searchablePdf'
import { createPdfCopy } from './pdfCopy'

export interface CopyRequest {
  source: Uint8Array
  layers: OcrLayers
  fontUrl: string
  annotations?: PdfAnnotations
}

self.onmessage = async (event: MessageEvent<CopyRequest>) => {
  try {
    const { source, layers, fontUrl, annotations } = event.data
    let ocr
    if (layers.size) {
      const response = await fetch(fontUrl)
      if (!response.ok) throw Error('Could not load the local PDF export font.')
      ocr = { layers, fontBytes: new Uint8Array(await response.arrayBuffer()) }
    }
    const bytes = await createPdfCopy(source, { annotations, ocr })
    self.postMessage({ bytes }, { transfer: [bytes.buffer] })
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'Could not prepare the PDF copy.' })
  }
}
