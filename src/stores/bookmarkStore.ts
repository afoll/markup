import { create } from 'zustand'
import { moveBranches, orderedBookmarks, removeEntry } from '../lib/bookmarkTree'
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
    if (bookmark.kind === 'heading') return
    bookmarksByPage.set(pageNum, [...bookmarksByPage.get(pageNum) || [], id])
  })
  return { bookmarks, bookmarksByPage }
}

export const useBookmarkStore = create<BookmarkStore>((set, get) => ({
  ...indexBookmarks([]),
  isDirty: false,

  addBookmark: (data, groupIds) => {
    const bookmark = {
      ...data, id: crypto.randomUUID(), order: get().bookmarks.size, timestamp: Date.now(),
    }
    const items = [...get().bookmarks.values(), bookmark]
    const next = bookmark.parentId ? moveBranches(items, [bookmark.id], bookmark.parentId) : items
    const grouped = bookmark.kind === 'heading' && groupIds?.length
      ? moveBranches(next, groupIds, bookmark.id) : next
    set({ ...indexBookmarks(grouped), isDirty: true })
  },

  removeBookmark: id => {
    const data = removeEntry([...get().bookmarks.values()], id)
    set({ ...indexBookmarks(data), isDirty: true })
  },

  updateBookmark: (id, updates) => {
    const { bookmarks } = get()
    const current = bookmarks.get(id)
    if (!current) return
    let items = [...bookmarks.values()]
    if ('parentId' in updates && current.parentId !== updates.parentId) {
      const moved = moveBranches(items, [id], updates.parentId)
      if (moved === items) return
      items = moved
    }
    // Opening a heading from a search result also reveals its path.
    const reveal = new Set<string>()
    if (updates.collapsed === false) {
      for (let parent = current.parentId; parent; parent = bookmarks.get(parent)?.parentId) reveal.add(parent)
    }
    const data = items.map(b => b.id === id ? { ...b, ...updates } :
      b.collapsed && reveal.has(b.id) ? { ...b, collapsed: false } : b)
    set({ ...indexBookmarks(data), isDirty: true })
  },

  moveBookmarks: (ids, parentId, beforeId) => {
    const items = [...get().bookmarks.values()]
    const next = moveBranches(items, ids, parentId, beforeId)
    if (next !== items) set({ ...indexBookmarks(next), isDirty: true })
  },

  collapseAll: collapsed => {
    const items = [...get().bookmarks.values()].map(item => item.kind === 'heading' ? { ...item, collapsed } : item)
    set({ ...indexBookmarks(items), isDirty: true })
  },

  replaceBookmarks: data => set({ ...indexBookmarks(orderedBookmarks(data)), isDirty: false }),
  getBookmarksForPage: page => (get().bookmarksByPage.get(page) || []).map(id => get().bookmarks.get(id)!),
}))
