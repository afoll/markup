import { create } from 'zustand'
import type { HighlightStore, HighlightColor } from '../types'

export const colors: Record<HighlightColor, string> = {
  yellow: '#ffda32', green: '#4bd187', blue: '#4ba6ff', pink: '#ff78ae', orange: '#ff993e',
}

export const useHighlightStore = create<HighlightStore>((set, get) => ({
  highlights: new Map(),
  highlightsByPage: new Map(),
  currentColor: 'yellow',
  highlightMode: false,
  isDirty: false,
  selectedHighlightId: null,

  addHighlight: data => {
    const rects = data.rects.filter(r => r.width > 0 && r.height > 0)
    if (!data.text.trim() || !rects.length) return
    const id = crypto.randomUUID()
    const highlights = new Map(get().highlights)
    const highlightsByPage = new Map(get().highlightsByPage)
    highlights.set(id, { ...data, rects, id, timestamp: Date.now() })
    highlightsByPage.set(data.pageNum, [...highlightsByPage.get(data.pageNum) || [], id])
    set({ highlights, highlightsByPage, isDirty: true })
  },

  removeHighlight: id => {
    const item = get().highlights.get(id)
    if (!item) return
    const highlights = new Map(get().highlights)
    const highlightsByPage = new Map(get().highlightsByPage)
    highlights.delete(id)
    highlightsByPage.set(item.pageNum, highlightsByPage.get(item.pageNum)!.filter(h => h !== id))
    set({ highlights, highlightsByPage, isDirty: true, selectedHighlightId: null })
  },

  updateHighlightColor: (id, color) => {
    const highlight = get().highlights.get(id)
    if (!highlight) return
    set({ highlights: new Map(get().highlights).set(id, { ...highlight, color }), isDirty: true })
  },

  replaceHighlights: data => {
    const highlightsByPage = new Map<number, string[]>()
    for (const h of data) highlightsByPage.set(h.pageNum, [...highlightsByPage.get(h.pageNum) || [], h.id])
    set({
      highlights: new Map(data.map(h => [h.id, h])), highlightsByPage,
      isDirty: false, selectedHighlightId: null, highlightMode: false,
    })
  },

  setHighlightMode: highlightMode => set({ highlightMode }),
  setCurrentColor: currentColor => set({ currentColor }),
  setSelectedHighlight: selectedHighlightId => set({ selectedHighlightId }),
  getHighlightsForPage: page => (get().highlightsByPage.get(page) || []).map(id => get().highlights.get(id)!),
}))
