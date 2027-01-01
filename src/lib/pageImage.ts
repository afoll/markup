import type { PDFPageProxy } from 'pdfjs-dist'

export interface PageImage {
  box: number[]
  width: number
  height: number
  colorSpace: 'DeviceGray' | 'DeviceRGB'
  filter: 'FlateDecode' | 'DCTDecode'
  bytes: Uint8Array
}

// Keep text scans lossless, especially thin strokes in journal footnotes.
// Only use JPEG when it makes a large photographic page smaller.
async function encode(canvas: HTMLCanvasElement, context: CanvasRenderingContext2D, signal: AbortSignal) {
  const { width, height } = canvas
  const { data } = context.getImageData(0, 0, width, height)
  let gray = true
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] !== data[i + 1] || data[i] !== data[i + 2]) {
      gray = false
      break
    }
  }
  const pixels = new Uint8Array(width * height * (gray ? 1 : 3))
  for (let i = 0, j = 0; i < data.length; i += 4) {
    pixels[j++] = data[i]
    if (!gray) {
      pixels[j++] = data[i + 1]
      pixels[j++] = data[i + 2]
    }
  }
  const stream = new Blob([pixels]).stream().pipeThrough(new CompressionStream('deflate'), { signal })
  const lossless = await new Response(stream).arrayBuffer()
  signal.throwIfAborted()
  if (lossless.byteLength > 2 * 1024 * 1024) {
    const jpeg = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.95))
    if (jpeg && jpeg.size < lossless.byteLength) {
      return { colorSpace: 'DeviceRGB', filter: 'DCTDecode', bytes: new Uint8Array(await jpeg.arrayBuffer()) } as const
    }
  }
  return { colorSpace: gray ? 'DeviceGray' : 'DeviceRGB', filter: 'FlateDecode', bytes: new Uint8Array(lossless) } as const
}

// Render the visible crop upright in PDF coordinates. The copied page keeps
// its original rotation and user unit. Annotations remain separate objects.
export async function pageImage(page: PDFPageProxy, signal: AbortSignal): Promise<PageImage> {
  signal.throwIfAborted()
  const { width, height } = page.getViewport({ scale: 1, rotation: 0 })
  const scale = Math.min(300 / 72, 4096 / Math.max(width, height), Math.sqrt(12000000 / (width * height)))
  const viewport = page.getViewport({ scale, rotation: 0 })
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(viewport.width))
  canvas.height = Math.max(1, Math.round(viewport.height))
  const context = canvas.getContext('2d', { alpha: false, willReadFrequently: true })
  if (!context) throw Error('Could not prepare a page image for export.')
  try {
    const render = page.render({
      canvas, canvasContext: context, viewport, annotationMode: 0, background: 'white',
      transform: [canvas.width / viewport.width, 0, 0, canvas.height / viewport.height, 0, 0],
    })
    const cancel = () => render.cancel()
    signal.addEventListener('abort', cancel, { once: true })
    try { await render.promise } finally { signal.removeEventListener('abort', cancel) }
    signal.throwIfAborted()
    const encoded = await encode(canvas, context, signal)
    return { ...encoded, box: page.view, width: canvas.width, height: canvas.height }
  } finally {
    canvas.width = 0
    page.cleanup()
  }
}
