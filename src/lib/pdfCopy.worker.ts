import type { PdfAnnotations } from './annotationGeometry'
import type { PageImage } from './pageImage'
import type { OcrLayers } from './searchablePdf'
import { createPdfCopy } from './pdfCopy'

export interface CopyRequest {
  source: Uint8Array
  layers: OcrLayers
  replacements: number[]
  fontUrl: string
  annotations?: PdfAnnotations
}

// Request one compressed page at a time, only after the worker has checked
// for encryption and signatures. Closing the worker cancels pending requests.
function render(page: number) {
  return new Promise<PageImage>(resolve => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = event => {
      port1.close()
      resolve(event.data)
    }
    self.postMessage({ page, port: port2 }, { transfer: [port2] })
  })
}

self.onmessage = async (event: MessageEvent<CopyRequest>) => {
  try {
    const { source, layers, fontUrl, replacements, annotations } = event.data
    let ocr
    if (layers.size) {
      const response = await fetch(fontUrl)
      if (!response.ok) throw Error('Could not load the local PDF export font.')
      ocr = { layers, fontBytes: new Uint8Array(await response.arrayBuffer()), rebuild: { pages: replacements, render } }
    }
    const bytes = await createPdfCopy(source, { annotations, ocr })
    self.postMessage({ bytes }, { transfer: [bytes.buffer] })
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'Could not prepare the PDF copy.' })
  }
}
