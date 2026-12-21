export type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink' | 'orange'
export interface PDFRect {
  x: number
  y: number
  width: number
  height: number
}

export interface HighlightRecord {
  id: string
  pageNum: number
  text: string
  color: HighlightColor
  rects: PDFRect[]
  timestamp: number
}

export interface BookmarkRecord {
  id: string
  pageNum: number
  fraction?: number
  title: string
  note?: string
  order: number
  timestamp: number
}

export interface RecentFile {
  path: string
  name: string
  page: number
}

type Result = { success: boolean; error?: string }

export interface ElectronAPI {
  openFileDialog(): Promise<string | null>
  pathForDroppedFile(file: File): Promise<string>
  onOpenFile(callback: (path: string) => void): () => void
  onCloseRequested(callback: () => Promise<boolean>): () => void
  readPdfFile(filePath: string): Promise<
    { success: true; data: Uint8Array; fileName: string; fingerprint: string } |
    { success: false; error: string; data?: never; fileName?: never; fingerprint?: never }
  >
  exportMarkdown(filePath: string, content: string): Promise<boolean>
  exportSearchablePdf(filePath: string, data: Uint8Array): Promise<boolean>
  saveHighlights(filePath: string, highlights: HighlightRecord[]): Promise<Result>
  loadHighlights(filePath: string): Promise<Result & { highlights: HighlightRecord[] }>
  saveBookmarks(filePath: string, bookmarks: BookmarkRecord[]): Promise<Result>
  loadBookmarks(filePath: string): Promise<Result & { bookmarks: BookmarkRecord[] }>
  getPreferences(): Promise<Record<string, unknown>>
  savePreferences(preferences: Record<string, unknown>): Promise<boolean>
  getRecentFiles(): Promise<RecentFile[]>
  clearRecentFiles(): Promise<void>
  getSavedPosition(filePath: string): Promise<{ page: number; fraction: number }>
  savePage(filePath: string, page: number, fraction?: number): Promise<void>
}
