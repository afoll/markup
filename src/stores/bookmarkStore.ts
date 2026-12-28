import { create } from 'zustand'
import type { CSSProperties } from 'react'
import type { Bookmark, BookmarkStore, BookmarkStyle } from '../types'

export function bookmarkTitleStyle({ color, bold, italic }: BookmarkStyle): CSSProperties {
  // Keep the chosen color for editing and export. Lift dark title colors
  // against dark panels without washing out already bright custom colors.
  return {
    color: color && `light-dark(${color}, oklch(from ${color} max(l, 0.78) c h))`,
    fontWeight: bold ? 700 : 500,
    fontStyle: italic ? 'italic' : 'normal',
  }
}

function indexBookmarks(data: Bookmark[]) {
  const bookmarksByPage = new Map<number, string[]>()
  const bookmarks = new Map<string, Bookmark>()
  data.forEach((bookmark, order) => {
    const { id, pageNum } = bookmark
    bookmarks.set(id, { ...bookmark, order })
    bookmarksByPage.set(pageNum, [...bookmarksByPage.get(pageNum) || [], id])
  })
  return { bookmarks, bookmarksByPage }
}

export const useBookmarkStore = create<BookmarkStore>((set, get) => ({
  ...indexBookmarks([]),
  isDirty: false,

  addBookmark: data => {
    const bookmark = {
      ...data, id: crypto.randomUUID(), order: get().bookmarks.size, timestamp: Date.now(),
    }
    set({ ...indexBookmarks([...get().bookmarks.values(), bookmark]), isDirty: true })
  },

  removeBookmark: id => {
    const data = [...get().bookmarks.values()].filter(b => b.id !== id)
    set({ ...indexBookmarks(data), isDirty: true })
  },

  updateBookmark: (id, updates) => {
    const data = [...get().bookmarks.values()].map(b => b.id === id ? { ...b, ...updates } : b)
    set({ ...indexBookmarks(data), isDirty: true })
  },

  reorderBookmarks: ids => {
    const { bookmarks } = get()
    if (new Set(ids).size !== bookmarks.size || ids.length !== bookmarks.size || !ids.every(id => bookmarks.has(id))) return
    set({ ...indexBookmarks(ids.map(id => bookmarks.get(id)!)), isDirty: true })
  },

  replaceBookmarks: data => set({ ...indexBookmarks(data.sort((a, b) => a.order - b.order)), isDirty: false }),
  getBookmarksForPage: page => (get().bookmarksByPage.get(page) || []).map(id => get().bookmarks.get(id)!),
}))
