/// <reference types="vite/client" />

type ElectronAPI = import('../electron/api').ElectronAPI
type RecentFile = import('../electron/api').RecentFile

interface Window {
  electronAPI?: ElectronAPI
}
