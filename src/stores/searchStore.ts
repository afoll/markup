import { create } from 'zustand'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { SearchStore, SearchMatch } from '../types'
import { compileQuery, indexPage, matchPage } from '../lib/search'
import { useDocumentStore } from './documentStore'

const indexes = new WeakMap<PDFDocumentProxy, Map<number, ReturnType<typeof indexPage>>>()
let request = 0

// A new OCR result or a switch back to PDF text changes all source offsets.
export function refreshSearch(pageNum?: number) {
  const { pdfDocument } = useDocumentStore.getState()
  if (!pdfDocument) return
  if (pageNum === undefined) indexes.delete(pdfDocument)
  else indexes.get(pdfDocument)?.delete(pageNum)
  const { isActive, query, performSearch } = useSearchStore.getState()
  if (isActive && query.trim()) void performSearch()
}

function emptyResults() {
  return {
    matches: [],
    matchesByPage: new Map<number, SearchMatch[]>(),
    currentMatchIndex: -1,
    pendingMatch: null,
    selectOnArrival: false,
    isSearching: false,
    hasText: false,
    skippedPages: 0,
  }
}

export const useSearchStore = create<SearchStore>((set, get) => {
  function move(delta: number, selectOnArrival = false) {
    const { matches, currentMatchIndex } = get()
    if (!matches.length) return
    const index = (currentMatchIndex + delta + matches.length) % matches.length
    set({ currentMatchIndex: index, pendingMatch: matches[index], selectOnArrival })
  }

  return {
    query: '',
    isActive: false,
    focusRequest: 0,
    caseSensitive: false,
    wholeWord: false,
    ...emptyResults(),

    openSearch: () => set(state => ({ isActive: true, focusRequest: state.focusRequest + 1 })),

    closeSearch: () => {
      request++
      set({ isActive: false, query: '', ...emptyResults() })
    },

    setQuery: query => {
      set({ query })
      void get().performSearch()
    },

    toggleCaseSensitive: () => {
      set(state => ({ caseSensitive: !state.caseSensitive }))
      void get().performSearch()
    },

    toggleWholeWord: () => {
      set(state => ({ wholeWord: !state.wholeWord }))
      void get().performSearch()
    },

    nextMatch: () => move(1),
    previousMatch: () => move(-1),
    selectMatch: () => move(0, true),

    performSearch: async () => {
      const id = ++request
      const { query, caseSensitive, wholeWord } = get()
      const { pdfDocument, getPageText } = useDocumentStore.getState()
      if (!pdfDocument || !query.trim()) {
        set(emptyResults())
        return
      }

      set({ ...emptyResults(), isSearching: true })
      const cancelled = () => id !== request || useDocumentStore.getState().pdfDocument !== pdfDocument
      await new Promise(resolve => setTimeout(resolve, 120))
      if (cancelled()) return

      const index = indexes.get(pdfDocument) ?? new Map<number, ReturnType<typeof indexPage>>()
      indexes.set(pdfDocument, index)
      const pattern = compileQuery(query, caseSensitive, wholeWord)
      const matches: SearchMatch[] = []
      const byPage = new Map<number, SearchMatch[]>()
      let skippedPages = 0
      let hasText = false
      let lastUpdate = performance.now()
      let lastYield = lastUpdate

      for (let pageNum = 1; pageNum <= pdfDocument.numPages; pageNum++) {
        if (cancelled()) return
        let page = index.get(pageNum)
        if (!page) {
          try {
            const content = await getPageText(pageNum)
            if (cancelled()) return
            page = indexPage(content)
            index.set(pageNum, page)
          } catch {
            if (cancelled()) return
            skippedPages++
          }
        }
        if (page) {
          hasText ||= !!page.text.trim()
          const onPage = matchPage(page, pattern, pageNum, matches.length)
          if (onPage.length) {
            byPage.set(pageNum, onPage)
            for (const match of onPage) matches.push(match)
          }
        }

        // Show the first hit immediately, then publish batches without
        // resetting the reader's position as the match count grows.
        const now = performance.now()
        const first = matches.length > 0 && get().currentMatchIndex === -1
        const done = pageNum === pdfDocument.numPages
        if (first || done || now - lastUpdate >= 150) {
          set({
            matches: matches.slice(),
            matchesByPage: new Map(byPage),
            ...(first && { currentMatchIndex: 0, pendingMatch: matches[0] }),
            isSearching: !done,
            skippedPages,
            hasText,
          })
          lastUpdate = now
        }
        // Scanning an already indexed book is synchronous. Yield to the UI
        // periodically so typing and closing the search still cancel the scan.
        if (!done && now - lastYield >= 12) {
          await new Promise(resolve => setTimeout(resolve, 0))
          lastYield = performance.now()
        }
      }
    },
  }
})
