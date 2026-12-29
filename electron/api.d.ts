export type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink' | 'orange'
export type TextMarkStyle = 'highlight' | 'underline' | 'strikethrough'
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
  style: TextMarkStyle
  rects: PDFRect[]
  timestamp: number
}

export interface CommentRecord {
  id: string
  pageNum: number
  x: number
  y: number
  text: string
  timestamp: number
}

export interface BookmarkStyle {
  color?: string
  bold?: boolean
  italic?: boolean
}

export interface BookmarkRecord extends BookmarkStyle {
  id: string
  kind?: 'heading'
  parentId?: string
  collapsed?: boolean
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

export interface Annotations {
  revision: number
  highlights: HighlightRecord[]
  bookmarks: BookmarkRecord[]
  comments: CommentRecord[]
}

export type AnnotationChanges = {
  base: Annotations
  highlights?: HighlightRecord[]
  bookmarks?: BookmarkRecord[]
  comments?: CommentRecord[]
}

export interface WindowTabs {
  tabs: { id: number; path: string | null; title: string }[]
  activeId: number
}

export interface ReadingPosition {
  page: number
  fraction: number
}

export interface Appearance {
  theme: 'light' | 'dark' | 'system'
  pageColor: 'auto' | 'original' | 'sepia'
}

export type UpdateResult =
  | { status: 'available' | 'current' | 'ahead', latest: string }
  | { status: 'failed' | 'limited' }

export interface ElectronAPI {
  openFileDialog(): Promise<void>
  openDroppedFiles(files: File[]): Promise<void>
  openRecent(path: string): Promise<void>
  onTabsChanged(callback: (tabs: WindowTabs) => void): () => void
  onAppearanceChanged(callback: (appearance: Appearance) => void): () => void
  setAppearance(appearance: Appearance): Promise<void>
  checkForUpdates(): Promise<UpdateResult>
  openReleases(): Promise<void>
  openExternalLink(url: string): Promise<void>
  newTab(): Promise<void>
  selectTab(id: number): Promise<void>
  closeTab(id: number): Promise<void>
  newWindow(): Promise<void>
  duplicateWindow(position: ReadingPosition, sideBySide: boolean): Promise<void>
  moveTabToWindow(): Promise<void>
  onOpenFile(callback: (path: string) => void): () => void
  onCloseRequested(callback: () => Promise<boolean>): () => void
  readPdfFile(filePath: string): Promise<
    { success: true; data: Uint8Array; fileName: string; fingerprint: string } |
    { success: false; error: string; data?: never; fileName?: never; fingerprint?: never }
  >
  exportMarkdown(filePath: string, content: string): Promise<boolean>
  savePdfCopy(filePath: string, data: Uint8Array, kind: 'annotated' | 'searchable'): Promise<boolean>
  cancelOpen(): Promise<void>
  openLibrary(path: string): Promise<{ annotations: Annotations; position: ReadingPosition }>
  saveAnnotations(path: string, changes: AnnotationChanges): Promise<Annotations>
  onAnnotations(callback: (path: string, annotations: Annotations) => void): () => void
  getPreferences(): Promise<Record<string, unknown>>
  savePreferences(preferences: Record<string, unknown>): Promise<boolean>
  getRecentFiles(): Promise<RecentFile[]>
  clearRecentFiles(): Promise<void>
  savePage(filePath: string, page: number, fraction?: number): Promise<void>
}
