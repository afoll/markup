import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { ElectronAPI } from '../api'

// Only pass values across the bridge, never an IPC event or caller-supplied
// channel. In particular, only a real, disk-backed File can grant drop access.
const api: ElectronAPI = {
  openFileDialog: () => ipcRenderer.invoke('open-file-dialog'),
  pathForDroppedFile: async file => ipcRenderer.invoke('dropped-file', webUtils.getPathForFile(file)),
  readPdfFile: path => ipcRenderer.invoke('read-pdf-file', path),
  exportMarkdown: (path, content) => ipcRenderer.invoke('export-markdown', path, content),
  exportSearchablePdf: (path, data) => ipcRenderer.invoke('export-searchable-pdf', path, data),

  onOpenFile(callback) {
    const listener = (_event: Electron.IpcRendererEvent, path: string) => callback(path)
    ipcRenderer.on('open-file', listener)
    ipcRenderer.send('open-listening', true)
    return () => {
      ipcRenderer.removeListener('open-file', listener)
      ipcRenderer.send('open-listening', false)
    }
  },

  onCloseRequested(callback) {
    const listener = async () => {
      let accepted = false
      try {
        accepted = await callback()
      } finally {
        ipcRenderer.send('close-response', accepted)
      }
    }
    ipcRenderer.on('close-requested', listener)
    ipcRenderer.send('close-listening', true)
    return () => {
      ipcRenderer.removeListener('close-requested', listener)
      ipcRenderer.send('close-listening', false)
    }
  },

  saveHighlights: (path, highlights) => ipcRenderer.invoke('save-highlights', path, highlights),
  loadHighlights: path => ipcRenderer.invoke('load-highlights', path),
  saveBookmarks: (path, bookmarks) => ipcRenderer.invoke('save-bookmarks', path, bookmarks),
  loadBookmarks: path => ipcRenderer.invoke('load-bookmarks', path),
  getPreferences: () => ipcRenderer.invoke('get-preferences'),
  savePreferences: preferences => ipcRenderer.invoke('save-preferences', preferences),
  getRecentFiles: () => ipcRenderer.invoke('get-recent-files'),
  clearRecentFiles: () => ipcRenderer.invoke('clear-recent-files'),
  getSavedPosition: path => ipcRenderer.invoke('get-saved-position', path),
  savePage: (path, page, fraction) => ipcRenderer.invoke('save-page', path, page, fraction),
}

contextBridge.exposeInMainWorld('electronAPI', api)
