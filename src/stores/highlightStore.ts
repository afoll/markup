import { create } from 'zustand'
import type { HighlightStore, Highlight } from '../types'
import { useDocumentStore } from './documentStore'

export const useHighlightStore = create<HighlightStore>((set, get) => ({
  highlights: new Map(),
  highlightsByPage: new Map(),
  currentColor: 'yellow',
  isDirty: false,
  selectedHighlightId: null,

  addHighlight: (highlight: Omit<Highlight, 'id' | 'timestamp'>) => {
    console.log('[HighlightStore] Adding highlight:', { pageNum: highlight.pageNum, color: highlight.color, textLength: highlight.text.length, rectsCount: highlight.rects.length })

    // Validate highlight
    if (!highlight.text.trim() || highlight.rects.length === 0) {
      console.warn('[HighlightStore] ⚠ Invalid highlight: empty text or no rects')
      return
    }

    // Validate rects have positive dimensions
    const validRects = highlight.rects.filter(r => r.width > 0 && r.height > 0)
    if (validRects.length === 0) {
      console.warn('[HighlightStore] ⚠ Invalid highlight: all rects have invalid dimensions')
      return
    }

    // Generate unique ID and timestamp
    const id = crypto.randomUUID()
    const timestamp = Date.now()

    const newHighlight: Highlight = {
      ...highlight,
      id,
      timestamp,
      rects: validRects
    }

    // Add to highlights map
    const newHighlights = new Map(get().highlights)
    newHighlights.set(id, newHighlight)

    // Add to page index
    const newHighlightsByPage = new Map(get().highlightsByPage)
    const pageHighlights = newHighlightsByPage.get(highlight.pageNum) || []
    newHighlightsByPage.set(highlight.pageNum, [...pageHighlights, id])

    set({
      highlights: newHighlights,
      highlightsByPage: newHighlightsByPage,
      isDirty: true
    })
    console.log('[HighlightStore] ✓ Highlight added, total:', newHighlights.size, 'isDirty:', true)
  },

  removeHighlight: (id: string) => {
    console.log('[HighlightStore] Removing highlight:', id)
    const highlight = get().highlights.get(id)
    if (!highlight) {
      console.warn('[HighlightStore] ⚠ Highlight not found:', id)
      return
    }

    // Remove from highlights map
    const newHighlights = new Map(get().highlights)
    newHighlights.delete(id)

    // Remove from page index
    const newHighlightsByPage = new Map(get().highlightsByPage)
    const pageHighlights = newHighlightsByPage.get(highlight.pageNum) || []
    newHighlightsByPage.set(
      highlight.pageNum,
      pageHighlights.filter(hId => hId !== id)
    )

    set({
      highlights: newHighlights,
      highlightsByPage: newHighlightsByPage,
      isDirty: true,
      selectedHighlightId: get().selectedHighlightId === id ? null : get().selectedHighlightId
    })
    console.log('[HighlightStore] ✓ Highlight removed, total:', newHighlights.size, 'isDirty:', true)
  },

  updateHighlightColor: (id: string, color) => {
    console.log('[HighlightStore] Updating highlight color:', { id, color })
    const highlight = get().highlights.get(id)
    if (!highlight) {
      console.warn('[HighlightStore] ⚠ Highlight not found:', id)
      return
    }

    const newHighlights = new Map(get().highlights)
    newHighlights.set(id, { ...highlight, color })

    set({
      highlights: newHighlights,
      isDirty: true
    })
    console.log('[HighlightStore] ✓ Color updated, isDirty:', true)
  },

  setCurrentColor: (color) => {
    set({ currentColor: color })
  },

  loadHighlights: async (fileUrl: string) => {
    console.log('[HighlightStore] Loading highlights for:', fileUrl)
    if (!window.electronAPI) {
      console.warn('[HighlightStore] ⚠ electronAPI not available, highlights will not persist')
      return
    }

    try {
      const result = await window.electronAPI.loadHighlights(fileUrl) as any

      if (!result.success) {
        console.error('[HighlightStore] ✗ Failed to load highlights:', result.error)
        return
      }

      const highlights = result.highlights || []

      // Build maps from loaded highlights
      const highlightsMap = new Map<string, Highlight>()
      const highlightsByPageMap = new Map<number, string[]>()

      highlights.forEach((highlight: Highlight) => {
        highlightsMap.set(highlight.id, highlight)

        const pageHighlights = highlightsByPageMap.get(highlight.pageNum) || []
        highlightsByPageMap.set(highlight.pageNum, [...pageHighlights, highlight.id])
      })

      set({
        highlights: highlightsMap,
        highlightsByPage: highlightsByPageMap,
        isDirty: false
      })

      console.log(`[HighlightStore] ✓ Loaded ${highlights.length} highlights for ${fileUrl}`)
    } catch (error) {
      console.error('[HighlightStore] ✗ Error loading highlights:', error)
    }
  },

  saveHighlights: async () => {
    console.log('[HighlightStore] Saving highlights...')
    const { fileUrl } = useDocumentStore.getState()

    if (!fileUrl) {
      console.warn('[HighlightStore] ⚠ No document loaded, cannot save highlights')
      return
    }

    if (!window.electronAPI) {
      console.warn('[HighlightStore] ⚠ electronAPI not available, highlights will not persist')
      return
    }

    try {
      const highlights = Array.from(get().highlights.values())
      console.log('[HighlightStore] Saving', highlights.length, 'highlights for', fileUrl)
      const result = await window.electronAPI.saveHighlights(fileUrl, highlights) as any

      if (!result.success) {
        console.error('[HighlightStore] ✗ Save failed:', result.error)
        throw new Error(result.error || 'Failed to save highlights')
      }

      set({ isDirty: false })
      console.log(`[HighlightStore] ✓ Saved ${highlights.length} highlights, isDirty: false`)
    } catch (error) {
      console.error('[HighlightStore] ✗ Error saving highlights:', error)
      throw error
    }
  },

  clearHighlights: () => {
    set({
      highlights: new Map(),
      highlightsByPage: new Map(),
      isDirty: false,
      selectedHighlightId: null
    })
  },

  setSelectedHighlight: (id: string | null) => {
    set({ selectedHighlightId: id })
  },

  getHighlightsForPage: (pageNum: number) => {
    const highlightIds = get().highlightsByPage.get(pageNum) || []
    return highlightIds
      .map(id => get().highlights.get(id))
      .filter((h): h is Highlight => h !== undefined)
  }
}))
