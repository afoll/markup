import { create } from 'zustand'
import * as pdfjsLib from 'pdfjs-dist'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { TextContent } from 'pdfjs-dist/types/src/display/api'
import type { DocumentStore, PageDimensions } from '../types'

// Configure PDF.js worker
// Use local worker file served by Vite
pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.js'

export const useDocumentStore = create<DocumentStore>((set, get) => ({
  pdfDocument: null,
  fileUrl: null,
  fileName: null,
  numPages: 0,
  pageTexts: new Map(),
  pageDimensions: new Map(),

  loadDocument: async (fileUrl: string) => {
    console.log('[DocumentStore] Loading document:', fileUrl)
    try {
      // Security: Enforce HTTPS for remote URLs
      if (fileUrl.startsWith('http:')) {
        const error = 'Insecure HTTP URLs are not allowed. Please use HTTPS for security.'
        console.error('[DocumentStore]', error)
        alert(error)
        throw new Error(error)
      }

      let documentSource: string | Uint8Array = fileUrl
      let fileName = fileUrl.split('/').pop() || fileUrl.split('\\').pop() || 'document.pdf'

      // For local files in Electron, read via IPC
      if (window.electronAPI && !fileUrl.startsWith('http') && !fileUrl.startsWith('blob:')) {
        console.log('[DocumentStore] Reading PDF file via IPC:', fileUrl)
        const result = await window.electronAPI.readPdfFile(fileUrl)

        if (!result.success) {
          console.error('[DocumentStore] Failed to read PDF:', result.error)
          throw new Error(result.error || 'Failed to read PDF file')
        }

        documentSource = result.data!
        fileName = result.fileName || fileName
        console.log('[DocumentStore] PDF file read successfully:', fileName)
      }

      console.log('[DocumentStore] Initializing PDF.js...')
      const loadingTask = pdfjsLib.getDocument(documentSource)
      const pdf = await loadingTask.promise
      console.log('[DocumentStore] PDF loaded, pages:', pdf.numPages)

      set({
        pdfDocument: pdf,
        fileUrl,
        fileName,
        numPages: pdf.numPages,
        pageTexts: new Map(),
        pageDimensions: new Map(),
      })

      // Load highlights for this document
      console.log('[DocumentStore] Loading highlights for document...')
      const { loadHighlights } = require('./highlightStore').useHighlightStore.getState()
      loadHighlights(fileUrl).catch((err: Error) => {
        console.error('[DocumentStore] Failed to load highlights:', err)
        // Non-critical error, continue
      })

      // Load bookmarks for this document
      console.log('[DocumentStore] Loading bookmarks for document...')
      const { loadBookmarks } = require('./bookmarkStore').useBookmarkStore.getState()
      loadBookmarks(fileUrl).catch((err: Error) => {
        console.error('[DocumentStore] Failed to load bookmarks:', err)
        // Non-critical error, continue
      })

      console.log('[DocumentStore] ✓ PDF loaded successfully:', fileName, 'Pages:', pdf.numPages)
    } catch (error) {
      console.error('Error loading PDF:', error)
      alert(`Failed to load PDF: ${error instanceof Error ? error.message : 'Unknown error'}`)
      throw error
    }
  },

  closeDocument: async () => {
    // Prompt to save if there are unsaved bookmarks
    const { isDirty: bookmarksDirty, saveBookmarks, clearBookmarks } = require('./bookmarkStore').useBookmarkStore.getState()
    if (bookmarksDirty) {
      const shouldSave = confirm('You have unsaved bookmarks. Save before closing?')
      if (shouldSave) {
        try {
          await saveBookmarks()
        } catch (error) {
          console.error('Failed to save bookmarks:', error)
          alert('Failed to save bookmarks.')
        }
      }
    }

    // Prompt to save if there are unsaved highlights
    const { isDirty, saveHighlights, clearHighlights } = require('./highlightStore').useHighlightStore.getState()
    if (isDirty) {
      const shouldSave = confirm('You have unsaved highlights. Save before closing?')
      if (shouldSave) {
        try {
          await saveHighlights()
        } catch (error) {
          console.error('Failed to save highlights:', error)
          alert('Failed to save highlights.')
        }
      }
    }

    // Clear state
    clearBookmarks()
    clearHighlights()

    // Destroy PDF document
    const { pdfDocument } = get()
    if (pdfDocument) {
      pdfDocument.destroy()
    }

    set({
      pdfDocument: null,
      fileUrl: null,
      fileName: null,
      numPages: 0,
      pageTexts: new Map(),
      pageDimensions: new Map(),
    })
  },

  getPageText: async (pageNum: number) => {
    const { pdfDocument, pageTexts } = get()

    if (!pdfDocument) {
      throw new Error('No document loaded')
    }

    // Check cache first
    if (pageTexts.has(pageNum)) {
      return pageTexts.get(pageNum)!
    }

    // Load and cache
    const page = await pdfDocument.getPage(pageNum)
    const textContent = await page.getTextContent()

    const newPageTexts = new Map(pageTexts)
    newPageTexts.set(pageNum, textContent)
    set({ pageTexts: newPageTexts })

    return textContent
  },

  getPageDimensions: async (pageNum: number) => {
    const { pdfDocument, pageDimensions } = get()

    if (!pdfDocument) {
      throw new Error('No document loaded')
    }

    // Check cache first
    if (pageDimensions.has(pageNum)) {
      return pageDimensions.get(pageNum)!
    }

    // Load and cache
    const page = await pdfDocument.getPage(pageNum)
    const viewport = page.getViewport({ scale: 1 })
    const dimensions: PageDimensions = {
      width: viewport.width,
      height: viewport.height,
    }

    const newPageDimensions = new Map(pageDimensions)
    newPageDimensions.set(pageNum, dimensions)
    set({ pageDimensions: newPageDimensions })

    return dimensions
  },
}))
