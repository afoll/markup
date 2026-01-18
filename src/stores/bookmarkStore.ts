import { create } from 'zustand'
import type { BookmarkStore, Bookmark } from '../types'
import { useDocumentStore } from './documentStore'

export const useBookmarkStore = create<BookmarkStore>((set, get) => ({
  bookmarks: new Map(),
  bookmarksByPage: new Map(),
  isDirty: false,

  addBookmark: (pageNum: number, title: string, note?: string) => {
    console.log('[BookmarkStore] Adding bookmark:', { pageNum, title, note })
    // Validate input
    const trimmedTitle = title.trim()
    if (!trimmedTitle) {
      console.warn('[BookmarkStore] ⚠ Invalid bookmark: empty title')
      return
    }

    // Generate unique ID and timestamp
    const id = crypto.randomUUID()
    const timestamp = Date.now()

    // Calculate order based on current bookmark count
    const order = get().bookmarks.size

    const newBookmark: Bookmark = {
      id,
      pageNum,
      title: trimmedTitle,
      note,
      timestamp,
      order
    }

    // Add to bookmarks map
    const newBookmarks = new Map(get().bookmarks)
    newBookmarks.set(id, newBookmark)

    // Add to page index
    const newBookmarksByPage = new Map(get().bookmarksByPage)
    const pageBookmarks = newBookmarksByPage.get(pageNum) || []
    newBookmarksByPage.set(pageNum, [...pageBookmarks, id])

    set({
      bookmarks: newBookmarks,
      bookmarksByPage: newBookmarksByPage,
      isDirty: true
    })
    console.log('[BookmarkStore] ✓ Bookmark added, total:', newBookmarks.size, 'isDirty:', true)
  },

  removeBookmark: (id: string) => {
    console.log('[BookmarkStore] Removing bookmark:', id)
    const bookmark = get().bookmarks.get(id)
    if (!bookmark) {
      console.warn('[BookmarkStore] ⚠ Bookmark not found:', id)
      return
    }

    // Remove from bookmarks map
    const newBookmarks = new Map(get().bookmarks)
    newBookmarks.delete(id)

    // Remove from page index
    const newBookmarksByPage = new Map(get().bookmarksByPage)
    const pageBookmarks = newBookmarksByPage.get(bookmark.pageNum) || []
    newBookmarksByPage.set(
      bookmark.pageNum,
      pageBookmarks.filter(bId => bId !== id)
    )

    // Recalculate order indices for remaining bookmarks
    const allBookmarks = Array.from(newBookmarks.values())
      .sort((a, b) => a.order - b.order)

    allBookmarks.forEach((bm, index) => {
      if (bm.order !== index) {
        newBookmarks.set(bm.id, { ...bm, order: index })
      }
    })

    set({
      bookmarks: newBookmarks,
      bookmarksByPage: newBookmarksByPage,
      isDirty: true
    })
  },

  updateBookmark: (id: string, updates: Partial<Omit<Bookmark, 'id' | 'timestamp'>>) => {
    const bookmark = get().bookmarks.get(id)
    if (!bookmark) {
      console.warn('Bookmark not found:', id)
      return
    }

    // Validate title if being updated
    if (updates.title !== undefined) {
      const trimmedTitle = updates.title.trim()
      if (!trimmedTitle) {
        console.warn('Invalid bookmark: empty title')
        return
      }
      updates.title = trimmedTitle
    }

    const newBookmarks = new Map(get().bookmarks)
    newBookmarks.set(id, { ...bookmark, ...updates })

    set({
      bookmarks: newBookmarks,
      isDirty: true
    })
  },

  reorderBookmarks: (bookmarkIds: string[]) => {
    const currentBookmarks = get().bookmarks

    // Validate that all IDs exist
    const allValid = bookmarkIds.every(id => currentBookmarks.has(id))
    if (!allValid || bookmarkIds.length !== currentBookmarks.size) {
      console.warn('Invalid bookmark IDs for reordering')
      return
    }

    // Update order field for each bookmark
    const newBookmarks = new Map(currentBookmarks)
    bookmarkIds.forEach((id, index) => {
      const bookmark = newBookmarks.get(id)
      if (bookmark) {
        newBookmarks.set(id, { ...bookmark, order: index })
      }
    })

    set({
      bookmarks: newBookmarks,
      isDirty: true
    })
  },

  loadBookmarks: async (fileUrl: string) => {
    if (!window.electronAPI) {
      console.warn('electronAPI not available, bookmarks will not persist')
      return
    }

    try {
      const result = await window.electronAPI.loadBookmarks(fileUrl) as any

      if (!result.success) {
        console.error('Failed to load bookmarks:', result.error)
        return
      }

      const bookmarks = result.bookmarks || []

      // Build maps from loaded bookmarks
      const bookmarksMap = new Map<string, Bookmark>()
      const bookmarksByPageMap = new Map<number, string[]>()

      bookmarks.forEach((bookmark: Bookmark) => {
        bookmarksMap.set(bookmark.id, bookmark)

        const pageBookmarks = bookmarksByPageMap.get(bookmark.pageNum) || []
        bookmarksByPageMap.set(bookmark.pageNum, [...pageBookmarks, bookmark.id])
      })

      set({
        bookmarks: bookmarksMap,
        bookmarksByPage: bookmarksByPageMap,
        isDirty: false
      })

      console.log(`Loaded ${bookmarks.length} bookmarks for ${fileUrl}`)
    } catch (error) {
      console.error('Error loading bookmarks:', error)
    }
  },

  saveBookmarks: async () => {
    console.log('[BookmarkStore] Saving bookmarks...')
    const { fileUrl } = useDocumentStore.getState()

    if (!fileUrl) {
      console.warn('[BookmarkStore] ⚠ No document loaded, cannot save bookmarks')
      return
    }

    if (!window.electronAPI) {
      console.warn('[BookmarkStore] ⚠ electronAPI not available, bookmarks will not persist')
      return
    }

    try {
      const bookmarks = Array.from(get().bookmarks.values())
      console.log('[BookmarkStore] Saving', bookmarks.length, 'bookmarks for', fileUrl)
      const result = await window.electronAPI.saveBookmarks(fileUrl, bookmarks) as any

      if (!result.success) {
        console.error('[BookmarkStore] ✗ Save failed:', result.error)
        throw new Error(result.error || 'Failed to save bookmarks')
      }

      set({ isDirty: false })
      console.log(`[BookmarkStore] ✓ Saved ${bookmarks.length} bookmarks, isDirty: false`)
    } catch (error) {
      console.error('[BookmarkStore] ✗ Error saving bookmarks:', error)
      throw error
    }
  },

  clearBookmarks: () => {
    set({
      bookmarks: new Map(),
      bookmarksByPage: new Map(),
      isDirty: false
    })
  },

  getBookmarksForPage: (pageNum: number) => {
    const bookmarkIds = get().bookmarksByPage.get(pageNum) || []
    return bookmarkIds
      .map(id => get().bookmarks.get(id))
      .filter((b): b is Bookmark => b !== undefined)
      .sort((a, b) => a.order - b.order)
  }
}))
