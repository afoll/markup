import { contextBridge, ipcRenderer } from 'electron'

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
contextBridge.exposeInMainWorld('electronAPI', {
  // File operations
  openFileDialog: () => ipcRenderer.invoke('open-file-dialog'),
  readPdfFile: (filePath: string) => ipcRenderer.invoke('read-pdf-file', filePath),

  // Highlight operations
  saveHighlights: (fileUrl: string, highlights: any[]) =>
    ipcRenderer.invoke('save-highlights', fileUrl, highlights),
  loadHighlights: (fileUrl: string) =>
    ipcRenderer.invoke('load-highlights', fileUrl),

  // Bookmark operations
  saveBookmarks: (fileUrl: string, bookmarks: any[]) =>
    ipcRenderer.invoke('save-bookmarks', fileUrl, bookmarks),
  loadBookmarks: (fileUrl: string) =>
    ipcRenderer.invoke('load-bookmarks', fileUrl),

  // Preferences
  getPreferences: () => ipcRenderer.invoke('get-preferences'),
  savePreferences: (preferences: any) =>
    ipcRenderer.invoke('save-preferences', preferences),
})

// Type declaration for TypeScript
export interface ElectronAPI {
  openFileDialog: () => Promise<string | null>
  readPdfFile: (filePath: string) => Promise<{ success: boolean; data?: Uint8Array; fileName?: string; error?: string }>
  saveHighlights: (fileUrl: string, highlights: any[]) => Promise<boolean>
  loadHighlights: (fileUrl: string) => Promise<any[]>
  saveBookmarks: (fileUrl: string, bookmarks: any[]) => Promise<boolean>
  loadBookmarks: (fileUrl: string) => Promise<any[]>
  getPreferences: () => Promise<any>
  savePreferences: (preferences: any) => Promise<boolean>
}

declare global {
  interface Window {
    electronAPI: ElectronAPI
  }
}
