import type { PDFDocumentProxy } from 'pdfjs-dist'
import type { Recognition } from '../lib/recognition'
import type { ViewMode } from '../lib/viewModes'
import type { TextContent } from 'pdfjs-dist/types/src/display/api'
import type { BookmarkRecord as Bookmark, HighlightRecord as Highlight, HighlightColor, PDFRect } from '../../electron/api'
export type { TextMarkStyle } from '../../electron/api'
export type { Bookmark, Highlight, HighlightColor, PDFRect }
export type { BookmarkStyle, CommentRecord as PageComment } from '../../electron/api'

// PDF Types
export interface PageDimensions {
  width: number
  height: number
}

// View Types
export type ZoomMode = 'custom' | 'fit-width' | 'fit-height' | 'fit-page'

// Search Types
export interface SearchMatch {
  pageNum: number
  matchIndex: number
  // Half-open UTF-16 offsets in the PDF.js text layer, excluding <br>s.
  start: number
  end: number
}

// Store Types
export interface DocumentStore {
  pdfDocument: PDFDocumentProxy | null
  fingerprint: string | null
  recognition: Map<number, Recognition>
  fileUrl: string | null
  fileName: string | null
  numPages: number
  pageTexts: Map<number, TextContent>
  pageDimensions: Map<number, PageDimensions>

  getPageText: (pageNum: number) => Promise<TextContent>
  getPageDimensions: (pageNum: number) => Promise<PageDimensions>
}

export interface ViewStore {
  currentPage: number
  position: { page: number, fraction: number }
  zoom: number
  zoomMode: ZoomMode
  viewMode: ViewMode
  navigation: { page: number, fraction?: number, rect?: PDFRect }
  backStack: ViewStore['position'][]
  forwardStack: ViewStore['position'][]
  goBack: () => void
  goForward: () => void

  setPage: (page: number) => void
  goToPosition: (page: number, fraction: number) => void
  goToRect: (page: number, rect?: PDFRect) => void
  setZoom: (zoom: number, mode?: ZoomMode) => void
  setViewMode: (mode: ViewMode) => void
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
  updateHighlight: (id: string, patch: Partial<Pick<Highlight, 'color' | 'style'>>) => void
  setCurrentColor: (color: HighlightColor) => void
  replaceHighlights: (data: Highlight[]) => void
  setSelectedHighlight: (id: string | null) => void
  getHighlightsForPage: (pageNum: number) => Highlight[]
}

export interface BookmarkStore {
  bookmarks: Map<string, Bookmark>
  bookmarksByPage: Map<number, string[]>
  isDirty: boolean

  addBookmark: (bookmark: Omit<Bookmark, 'id' | 'timestamp' | 'order'>, groupIds?: string[]) => void
  removeBookmark: (id: string) => void
  updateBookmark: (id: string, updates: Partial<Omit<Bookmark, 'id' | 'timestamp'>>) => void
  moveBookmarks: (ids: string[], parentId?: string, beforeId?: string) => void
  collapseAll: (collapsed: boolean) => void
  replaceBookmarks: (data: Bookmark[]) => void
  getBookmarksForPage: (pageNum: number) => Bookmark[]
}

export interface SearchStore {
  query: string
  isActive: boolean
  focusRequest: number
  caseSensitive: boolean
  wholeWord: boolean
  matches: SearchMatch[]
  matchesByPage: Map<number, SearchMatch[]>
  currentMatchIndex: number
  pendingMatch: SearchMatch | null
  selectOnArrival: boolean
  isSearching: boolean
  hasText: boolean
  skippedPages: number

  openSearch: () => void
  setQuery: (query: string) => void
  performSearch: () => Promise<void>
  nextMatch: () => void
  previousMatch: () => void
  selectMatch: () => void
  closeSearch: () => void
  toggleCaseSensitive: () => void
  toggleWholeWord: () => void
}

export type NavigationTab = 'thumbnails' | 'outline' | 'bookmarks'
export type AnnotationTab = 'highlights' | 'comments'
export type Panel = 'navigation' | 'annotations'
