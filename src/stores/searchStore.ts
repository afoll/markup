import { create } from 'zustand'
import type { SearchStore, SearchMatch, PDFRect } from '../types'
import { useDocumentStore } from './documentStore'

export const useSearchStore = create<SearchStore>((set, get) => ({
  query: '',
  isActive: false,
  caseSensitive: false,
  wholeWord: false,
  matches: [],
  currentMatchIndex: -1,

  setQuery: (query: string) => {
    set({ query })
    // Trigger search automatically when query changes
    if (query.trim()) {
      get().performSearch()
    } else {
      set({ matches: [], currentMatchIndex: -1 })
    }
  },

  performSearch: async () => {
    const { query, caseSensitive, wholeWord } = get()
    console.log('[SearchStore] Performing search:', { query, caseSensitive, wholeWord })

    if (!query.trim()) {
      set({ matches: [], currentMatchIndex: -1 })
      return
    }

    const { pdfDocument, getPageText } = useDocumentStore.getState()

    if (!pdfDocument) {
      console.warn('[SearchStore] ⚠ No document loaded')
      return
    }

    const matches: SearchMatch[] = []

    // Search through all pages
    for (let pageNum = 1; pageNum <= pdfDocument.numPages; pageNum++) {
      try {
        const textContent = await getPageText(pageNum)

        // Build full text for the page and track character positions
        let pageText = ''
        const textItems: Array<{
          str: string
          transform: number[]
          width: number
          height: number
          hasEOL: boolean
          fontSize: number
        }> = []
        const charToItemMap: Array<{ itemIndex: number; charIndex: number }> = []

        textContent.items.forEach((item: any) => {
          if (item.str) {
            const itemIndex = textItems.length

            // Store font size and other useful metrics from the transform
            const [scaleX, , , scaleY] = item.transform
            const fontSize = Math.abs(scaleY)

            textItems.push({
              str: item.str,
              transform: item.transform,
              width: item.width,
              height: item.height,
              hasEOL: item.hasEOL || false,
              fontSize: fontSize
            })

            // Map each character position to its text item
            for (let i = 0; i < item.str.length; i++) {
              charToItemMap.push({ itemIndex, charIndex: i })
            }

            pageText += item.str
          }
        })

        // Prepare search query
        let searchQuery = query
        let searchText = pageText

        if (!caseSensitive) {
          searchQuery = searchQuery.toLowerCase()
          searchText = searchText.toLowerCase()
        }

        // Find all matches in the page
        let searchIndex = 0
        let matchIndex = 0

        while (true) {
          const foundIndex = searchText.indexOf(searchQuery, searchIndex)

          if (foundIndex === -1) break

          // Check whole word if needed
          if (wholeWord) {
            const beforeChar = foundIndex > 0 ? searchText[foundIndex - 1] : ' '
            const afterChar = foundIndex + searchQuery.length < searchText.length
              ? searchText[foundIndex + searchQuery.length]
              : ' '

            if (!/\s/.test(beforeChar) || !/\s/.test(afterChar)) {
              searchIndex = foundIndex + 1
              continue
            }
          }

          // Calculate bounding boxes for the match
          const rects: PDFRect[] = []
          const matchLength = query.length
          const matchStartPos = foundIndex
          const matchEndPos = foundIndex + matchLength - 1

          // Track which text items we've already processed
          const processedItems = new Set<number>()

          for (let charPos = matchStartPos; charPos <= matchEndPos; charPos++) {
            if (charPos >= charToItemMap.length) break

            const { itemIndex } = charToItemMap[charPos]

            // Skip if we've already processed this text item
            if (processedItems.has(itemIndex)) continue
            processedItems.add(itemIndex)

            const textItem = textItems[itemIndex]

            // PDF.js transform: [scaleX, skewY, skewX, scaleY, translateX, translateY]
            const [scaleX, , , scaleY, tx, ty] = textItem.transform

            // Find which characters in this text item are part of the match
            let itemMatchStart = textItem.str.length
            let itemMatchEnd = -1

            for (let i = matchStartPos; i <= matchEndPos; i++) {
              if (i < charToItemMap.length && charToItemMap[i].itemIndex === itemIndex) {
                const charIdx = charToItemMap[i].charIndex
                itemMatchStart = Math.min(itemMatchStart, charIdx)
                itemMatchEnd = Math.max(itemMatchEnd, charIdx)
              }
            }

            // Calculate position using character width estimation
            const totalWidth = textItem.width * scaleX
            const height = textItem.height * Math.abs(scaleY)

            // Estimate relative character widths (will be normalized)
            const getRelativeCharWidth = (char: string): number => {
              if (char === ' ') return 0.25
              if ('iljI!|;:,.\'"`'.includes(char)) return 0.4
              if ('mwMW'.includes(char)) return 1.4
              if (char === char.toUpperCase() && char !== char.toLowerCase()) return 1.1
              return 1.0
            }

            // Calculate relative widths for all characters
            const relativeWidths = Array.from(textItem.str).map(getRelativeCharWidth)
            const totalRelativeWidth = relativeWidths.reduce((sum, w) => sum + w, 0)

            // Normalize to actual total width
            const normalizedWidths = relativeWidths.map(w => (w / totalRelativeWidth) * totalWidth)

            // Calculate cumulative width before match start
            let xOffset = 0
            for (let i = 0; i < itemMatchStart; i++) {
              xOffset += normalizedWidths[i]
            }

            // Calculate width of matched portion
            let matchWidth = 0
            for (let i = itemMatchStart; i <= itemMatchEnd; i++) {
              matchWidth += normalizedWidths[i]
            }

            const x = tx + xOffset
            const width = matchWidth

            rects.push({
              x: x,
              y: ty,
              width: width,
              height: height
            })
          }

          matches.push({
            pageNum,
            matchIndex: matches.length,
            text: pageText.substring(foundIndex, foundIndex + query.length),
            rects
          })

          searchIndex = foundIndex + 1
          matchIndex++
        }
      } catch (error) {
        console.error(`Error searching page ${pageNum}:`, error)
      }
    }

    set({
      matches,
      currentMatchIndex: matches.length > 0 ? 0 : -1
    })

    console.log(`[SearchStore] ✓ Found ${matches.length} matches for "${query}"`)
  },

  nextMatch: () => {
    const { matches, currentMatchIndex } = get()
    if (matches.length === 0) return

    const nextIndex = (currentMatchIndex + 1) % matches.length
    console.log('[SearchStore] Next match:', { from: currentMatchIndex, to: nextIndex, total: matches.length })
    set({ currentMatchIndex: nextIndex })
  },

  previousMatch: () => {
    const { matches, currentMatchIndex } = get()
    if (matches.length === 0) return

    const prevIndex = currentMatchIndex <= 0 ? matches.length - 1 : currentMatchIndex - 1
    console.log('[SearchStore] Previous match:', { from: currentMatchIndex, to: prevIndex, total: matches.length })
    set({ currentMatchIndex: prevIndex })
  },

  closeSearch: () => {
    console.log('[SearchStore] Closing search')
    set({
      isActive: false,
      query: '',
      matches: [],
      currentMatchIndex: -1,
    })
  },

  toggleCaseSensitive: () => {
    const state = get()
    const newValue = !state.caseSensitive
    console.log('[SearchStore] Toggle case sensitive:', newValue)
    set({ caseSensitive: newValue })
    // Re-search with new setting
    if (state.query.trim()) {
      state.performSearch()
    }
  },

  toggleWholeWord: () => {
    const state = get()
    const newValue = !state.wholeWord
    console.log('[SearchStore] Toggle whole word:', newValue)
    set({ wholeWord: newValue })
    // Re-search with new setting
    if (state.query.trim()) {
      state.performSearch()
    }
  },
}))
