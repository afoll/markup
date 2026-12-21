import { createSearchablePdf, type OcrLayers } from './searchablePdf'

self.onmessage = async (event: MessageEvent<{ source: Uint8Array, layers: OcrLayers, fontUrl: string }>) => {
  try {
    const { source, layers, fontUrl } = event.data
    const response = await fetch(fontUrl)
    if (!response.ok) throw Error('Could not load the local PDF export font.')
    const bytes = await createSearchablePdf(source, layers, new Uint8Array(await response.arrayBuffer()))
    self.postMessage({ bytes }, { transfer: [bytes.buffer] })
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'Could not prepare the searchable PDF.' })
  }
}
