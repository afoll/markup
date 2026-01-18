// Global type declarations for the renderer process

interface ElectronAPI {
  openFileDialog: () => Promise<string | null>
  readPdfFile: (filePath: string) => Promise<{ success: boolean; data?: Uint8Array; fileName?: string; error?: string }>
  saveHighlights: (fileUrl: string, highlights: any[]) => Promise<boolean>
  loadHighlights: (fileUrl: string) => Promise<any[]>
  saveBookmarks: (fileUrl: string, bookmarks: any[]) => Promise<boolean>
  loadBookmarks: (fileUrl: string) => Promise<any[]>
  getPreferences: () => Promise<any>
  savePreferences: (preferences: any) => Promise<boolean>
}

interface Window {
  electronAPI?: ElectronAPI
}
