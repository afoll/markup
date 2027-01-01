import type { PDFPageProxy } from 'pdfjs-dist'
import type { TextContent, TextItem } from 'pdfjs-dist/types/src/display/api'
import type { Line, Worker } from 'tesseract.js'

type Viewport = ReturnType<PDFPageProxy['getViewport']>

let engine: Promise<Worker> | undefined
let active: { cancel: () => void, progress?: (fraction: number) => void } | undefined

async function startWorker() {
  const { default: tesseract } = await import('tesseract.js')
  const assets = new URL('./ocr/', location.href)
  // Tesseract reports some initialization failures via errorHandler only.
  const worker = await new Promise<Worker>((resolve, reject) => {
    tesseract.createWorker('eng', tesseract.OEM.LSTM_ONLY, {
      workerPath: new URL('worker.min.js', assets).href,
      workerBlobURL: false,
      corePath: new URL('tesseract-core-lstm.wasm.js', assets).href,
      langPath: assets.href,
      cacheMethod: 'none',
      logger: ({ status, progress }) => {
        if (status === 'recognizing text') active?.progress?.(0.1 + 0.9 * Math.min(1, progress))
      },
      errorHandler: error => reject(new Error(String(error))),
    }).then(resolve, reject)
  })
  try {
    await worker.setParameters({ tessedit_pageseg_mode: tesseract.PSM.AUTO, user_defined_dpi: '216' })
    return worker
  } catch (error) {
    await worker.terminate()
    throw error
  }
}

// Share a single engine across a sequential batch. The caller releases it
// in the batch's finally block, including when the document is replaced.
export function stopOCR() {
  active?.cancel()
  const previous = engine
  engine = undefined
  return previous?.then(worker => worker.terminate()).catch(() => {})
}

export async function recognizePage(
  page: PDFPageProxy, signal: AbortSignal, onProgress?: (fraction: number) => void,
): Promise<TextContent> {
  signal.throwIfAborted()
  if (active) throw new Error('Another page is already being recognized.')
  const { width, height } = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: Math.min(3, 1900 / Math.max(width, height)) })
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(viewport.width)
  canvas.height = Math.ceil(viewport.height)
  // Annotations are separate PDF objects. Never OCR a sticky note or widget
  // into the page text in addition to retaining the original annotation.
  const render = page.render({ canvas, viewport, annotationMode: 0 })

  // terminate() alone leaves Tesseract's pending recognize promise hanging.
  // Race each stage so cancellation also works during worker startup.
  const cancelled = new Promise<never>((_, reject) => {
    active = {
      progress: onProgress,
      cancel: () => {
        reject(signal.reason ?? new DOMException('Recognition cancelled', 'AbortError'))
        render.cancel()
      },
    }
  })
  signal.addEventListener('abort', stopOCR, { once: true })
  try {
    await Promise.race([render.promise, cancelled])
    onProgress?.(0.1)
    signal.throwIfAborted()
    engine ??= startWorker()
    const worker = await Promise.race([engine, cancelled])
    signal.throwIfAborted()
    const result = await Promise.race([worker.recognize(canvas, {}, { blocks: true }), cancelled])
    const lines = (result.data.blocks ?? []).flatMap(block => block.paragraphs.flatMap(p => p.lines))
    return recognizedText(lines, viewport)
  } finally {
    signal.removeEventListener('abort', stopOCR)
    active = undefined
    canvas.width = 0
    // A batch may render hundreds of scanned pages outside the viewport.
    // Let PDF.js release their decoded images after each page.
    page.cleanup()
  }
}

// Convert upright OCR pixels back through the same viewport used for
// rasterization. A cropped or rotated PDF needs both the baseline origin
// and its two basis vectors transformed into the original PDF coordinates.
export function recognizedText(lines: Line[], viewport: Viewport): TextContent {
  const items: TextItem[] = []
  const ratio = viewport.scale * viewport.userUnit
  for (const line of lines) {
    const words = line.words.filter(({ text, bbox }) => text.trim() && bbox.x1 > bbox.x0)
    const pixels = line.bbox.y1 - line.bbox.y0
    if (!words.length || pixels <= 0) continue
    const baseline = line.bbox.y0 + 0.8 * pixels
    const height = pixels / ratio
    const [x, y] = viewport.convertToPdfPoint(0, baseline)
    const [rightX, rightY] = viewport.convertToPdfPoint(pixels, baseline)
    const [upX, upY] = viewport.convertToPdfPoint(0, baseline - pixels)
    for (const [i, word] of words.entries()) {
      const { x0, x1 } = word.bbox
      const [tx, ty] = viewport.convertToPdfPoint(x0, baseline)
      const next = words[i + 1]
      const space = next ? Math.min(pixels * 0.45, Math.max(0, next.bbox.x0 - x1)) : 0
      items.push({
        str: word.text.trim() + (next ? ' ' : ''),
        transform: [rightX - x, rightY - y, upX - x, upY - y, tx, ty],
        width: (x1 - x0 + space) / ratio,
        height,
        dir: 'ltr',
        fontName: 'ocr',
        hasEOL: !next,
      })
    }
  }
  return {
    items, lang: 'en',
    styles: { ocr: { fontFamily: 'serif', ascent: 0.8, descent: -0.2, vertical: false } },
  }
}
