import { create } from 'zustand'
import { getDocument, GlobalWorkerOptions, PasswordResponses } from 'pdfjs-dist'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import type { DocumentStore } from '../types'
import { getText, recognizedPages } from '../lib/textCache'

GlobalWorkerOptions.workerSrc = worker
const resources = new URL(import.meta.env.DEV ? '/node_modules/pdfjs-dist/' : './', location.href)
export const exportFontUrl = new URL('standard_fonts/LiberationSans-Regular.ttf', resources).href

// Prepare a replacement off-screen. A corrupt file or cancelled password must
// leave the existing PDF, reading position and annotations intact.
export async function readDocument(fileUrl: string, requestPassword: (retry: boolean) => Promise<string | null>) {
  const result = await window.electronAPI!.readPdfFile(fileUrl)
  if (!result.success) throw Error(result.error || 'Unable to read this file.')
  let protectedFile = false
  let cancelled = false
  const task = getDocument({
    data: result.data,
    cMapUrl: new URL('cmaps/', resources).href,
    cMapPacked: true,
    standardFontDataUrl: new URL('standard_fonts/', resources).href,
    wasmUrl: new URL('wasm/', resources).href,
    isEvalSupported: false,
  })
  task.onPassword = async (respond: (value: string | Error) => void, reason: number) => {
    protectedFile = true
    const password = await requestPassword(reason === PasswordResponses.INCORRECT_PASSWORD)
    cancelled = password === null
    respond(password ?? new Error('Cancelled'))
  }
  try {
    const pdfDocument = await task.promise
    const { width, height } = (await pdfDocument.getPage(1)).getViewport({ scale: 1 })
    const fingerprint = protectedFile ? null : result.fingerprint
    const recognized = fingerprint
      ? await recognizedPages(fingerprint).catch(() => new Set<number>())
      : new Set<number>()
    return {
      pdfDocument, fileUrl, fileName: result.fileName || fileUrl, numPages: pdfDocument.numPages,
      fingerprint, recognized, temporaryText: new Map(),
      pageTexts: new Map(), pageDimensions: new Map([[1, { width, height }]]),
    }
  } catch (err) {
    await task.destroy()
    // PDF.js may surface the original PasswordException after a cancelled prompt.
    if (cancelled) throw new Error('Cancelled', { cause: err })
    throw err
  }
}

export const useDocumentStore = create<DocumentStore>((set, get) => ({
  pdfDocument: null,
  fingerprint: null,
  recognized: new Set(),
  temporaryText: new Map(),
  fileUrl: null,
  fileName: null,
  numPages: 0,
  pageTexts: new Map(),
  pageDimensions: new Map(),

  closeDocument: () => {
    void get().pdfDocument?.destroy().catch(console.error)
    set({
      pdfDocument: null, fileUrl: null, fileName: null, numPages: 0,
      fingerprint: null, recognized: new Set(), temporaryText: new Map(),
      pageTexts: new Map(), pageDimensions: new Map(),
    })
  },

  getPageText: async pageNum => {
    const { pdfDocument, pageTexts, fingerprint, recognized, temporaryText } = get()
    if (!pdfDocument) throw Error('No document open')
    const cached = temporaryText.get(pageNum) ?? pageTexts.get(pageNum)
    if (cached) return cached
    const stored = fingerprint && recognized.has(pageNum) ? await getText(fingerprint, pageNum) : null
    const content = stored ?? await (await pdfDocument.getPage(pageNum)).getTextContent()
    if (get().pdfDocument === pdfDocument && get().recognized.has(pageNum) === recognized.has(pageNum)) {
      const texts = new Map(get().pageTexts)
      if (texts.size >= 20) texts.delete(texts.keys().next().value!)
      set({ pageTexts: texts.set(pageNum, content) })
    }
    return content
  },

  getPageDimensions: async pageNum => {
    const { pdfDocument, pageDimensions } = get()
    if (!pdfDocument) throw Error('No document open')
    const cached = pageDimensions.get(pageNum)
    if (cached) return cached
    const page = await pdfDocument.getPage(pageNum)
    const { width, height } = page.getViewport({ scale: 1 })
    if (get().pdfDocument === pdfDocument) {
      set(state => ({ pageDimensions: new Map(state.pageDimensions).set(pageNum, { width, height }) }))
    }
    return { width, height }
  },
}))
