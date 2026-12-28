/// <reference types="vite/client" />

declare module 'virtual:markup-licenses' {
  const entries: [string, string][]
  export default entries
}

type ElectronAPI = import('../electron/api').ElectronAPI
type RecentFile = import('../electron/api').RecentFile

interface Window {
  electronAPI?: ElectronAPI
}
