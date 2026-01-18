import { create } from 'zustand'
import type { UIStore, SidebarTab } from '../types'

export const useUIStore = create<UIStore>((set) => ({
  sidebarOpen: false,
  sidebarTab: 'thumbnails',
  sidebarWidth: 250,
  toolbarVisible: true,

  toggleSidebar: () => {
    set((state) => ({ sidebarOpen: !state.sidebarOpen }))
  },

  setSidebarTab: (tab: SidebarTab) => {
    set({ sidebarTab: tab })
  },

  setSidebarWidth: (width: number) => {
    const validWidth = Math.max(200, Math.min(width, 400))
    set({ sidebarWidth: validWidth })
  },

  setToolbarVisible: (visible: boolean) => {
    set({ toolbarVisible: visible })
  },
}))
