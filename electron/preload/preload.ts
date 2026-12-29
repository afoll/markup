import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { ElectronAPI } from '../api'

function listen<T extends unknown[]>(channel: string, callback: (...args: T) => void) {
  const listener = (_event: Electron.IpcRendererEvent, ...args: T) => callback(...args)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

// Only pass values across the bridge, never an IPC event or caller-supplied
// channel. In particular, only a real, disk-backed File can grant drop access.
const api: ElectronAPI = {
  openFileDialog: () => ipcRenderer.invoke('open-file-dialog'),
  openDroppedFiles: async files => ipcRenderer.invoke('dropped-files', files.map(file => webUtils.getPathForFile(file))),
  openRecent: path => ipcRenderer.invoke('open-recent', path),
  newTab: () => ipcRenderer.invoke('new-tab'),
  selectTab: id => ipcRenderer.invoke('select-tab', id),
  closeTab: id => ipcRenderer.invoke('close-tab', id),
  newWindow: () => ipcRenderer.invoke('new-window'),
  duplicateWindow: (position, sideBySide) => ipcRenderer.invoke('duplicate-window', position, sideBySide),
  moveTabToWindow: () => ipcRenderer.invoke('move-tab'),
  onTabsChanged(callback) {
    const unsubscribe = listen('tabs-changed', callback)
    ipcRenderer.send('tabs-listening')
    return unsubscribe
  },
  onAppearanceChanged(callback) {
    const unsubscribe = listen('appearance-changed', callback)
    ipcRenderer.send('appearance-listening')
    return unsubscribe
  },
  setAppearance: appearance => ipcRenderer.invoke('set-appearance', appearance),
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  openReleases: () => ipcRenderer.invoke('open-releases'),
  openExternalLink: url => ipcRenderer.invoke('open-external-link', url),
  readPdfFile: path => ipcRenderer.invoke('read-pdf-file', path),
  exportMarkdown: (path, content) => ipcRenderer.invoke('export-markdown', path, content),
  savePdfCopy: (path, data, kind) => ipcRenderer.invoke('save-pdf-copy', path, data, kind),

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

  cancelOpen: () => ipcRenderer.invoke('cancel-open'),
  openLibrary: path => ipcRenderer.invoke('open-library', path),
  saveAnnotations: (path, changes) => ipcRenderer.invoke('save-annotations', path, changes),
  onAnnotations: callback => listen('annotations', callback),
  getPreferences: () => ipcRenderer.invoke('get-preferences'),
  savePreferences: preferences => ipcRenderer.invoke('save-preferences', preferences),
  getRecentFiles: () => ipcRenderer.invoke('get-recent-files'),
  clearRecentFiles: () => ipcRenderer.invoke('clear-recent-files'),
  savePage: (path, page, fraction) => ipcRenderer.invoke('save-page', path, page, fraction),
}

contextBridge.exposeInMainWorld('electronAPI', api)
