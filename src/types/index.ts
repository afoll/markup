import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { TextContent } from 'pdfjs-dist/types/src/display/api'

// PDF Types
export interface PDFDocument {
  proxy: PDFDocumentProxy | null
  numPages: number
  fileName: string | null
  fileUrl: string | null
}

export interface PDFRect {
  x: number
  y: number
  width: number
  height: number
}

export interface PageDimensions {
  width: number
  height: number
}

// View Types
export type ZoomMode = 'custom' | 'fit-width' | 'fit-height' | 'fit-page'
export type ViewMode = 'single' | 'continuous' | 'two-page'

// Highlight Types
export type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink' | 'orange'

export interface Highlight {
  id: string
  pageNum: number
  text: string
  color: HighlightColor
  rects: PDFRect[]
  timestamp: number
}

// Bookmark Types
export interface Bookmark {
  id: string
  pageNum: number
  title: string
  note?: string
  timestamp: number
  order: number
}

// Search Types
export interface SearchMatch {
  pageNum: number
  matchIndex: number
  text: string
  rects: PDFRect[]
}

// Store Types
export interface DocumentStore {
  pdfDocument: PDFDocumentProxy | null
  fileUrl: string | null
  fileName: string | null
  numPages: number
  pageTexts: Map<number, TextContent>
  pageDimensions: Map<number, PageDimensions>

  loadDocument: (fileUrl: string) => Promise<void>
  closeDocument: () => void
  getPageText: (pageNum: number) => Promise<TextContent>
  getPageDimensions: (pageNum: number) => Promise<PageDimensions>
}

export interface ViewStore {
  currentPage: number
  zoom: number
  zoomMode: ZoomMode
  viewMode: ViewMode
  scrollTop: number

  setPage: (page: number) => void
  setZoom: (zoom: number, mode?: ZoomMode) => void
  setViewMode: (mode: ViewMode) => void
  setScrollPosition: (top: number) => void
  nextPage: () => void
  previousPage: () => void
  firstPage: () => void
  lastPage: () => void
}

export interface HighlightStore {
  highlights: Map<string, Highlight>
  highlightsByPage: Map<number, string[]>
  currentColor: HighlightColor
  isDirty: boolean
  selectedHighlightId: string | null

  addHighlight: (highlight: Omit<Highlight, 'id' | 'timestamp'>) => void
  removeHighlight: (id: string) => void
  updateHighlightColor: (id: string, color: HighlightColor) => void
  setCurrentColor: (color: HighlightColor) => void
  loadHighlights: (fileUrl: string) => Promise<void>
  saveHighlights: () => Promise<void>
  clearHighlights: () => void
  setSelectedHighlight: (id: string | null) => void
  getHighlightsForPage: (pageNum: number) => Highlight[]
}

export interface BookmarkStore {
  bookmarks: Map<string, Bookmark>
  bookmarksByPage: Map<number, string[]>
  isDirty: boolean

  addBookmark: (pageNum: number, title: string, note?: string) => void
  removeBookmark: (id: string) => void
  updateBookmark: (id: string, updates: Partial<Omit<Bookmark, 'id' | 'timestamp'>>) => void
  reorderBookmarks: (bookmarkIds: string[]) => void
  loadBookmarks: (fileUrl: string) => Promise<void>
  saveBookmarks: () => Promise<void>
  clearBookmarks: () => void
  getBookmarksForPage: (pageNum: number) => Bookmark[]
}

export interface SearchStore {
  query: string
  isActive: boolean
  caseSensitive: boolean
  wholeWord: boolean
  matches: SearchMatch[]
  currentMatchIndex: number

  setQuery: (query: string) => void
  performSearch: () => Promise<void>
  nextMatch: () => void
  previousMatch: () => void
  closeSearch: () => void
  toggleCaseSensitive: () => void
  toggleWholeWord: () => void
}

export type SidebarTab = 'thumbnails' | 'bookmarks' | 'highlights'

export interface UIStore {
  sidebarOpen: boolean
  sidebarTab: SidebarTab
  sidebarWidth: number
  toolbarVisible: boolean

  toggleSidebar: () => void
  setSidebarTab: (tab: SidebarTab) => void
  setSidebarWidth: (width: number) => void
  setToolbarVisible: (visible: boolean) => void
}
