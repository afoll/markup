import { create } from 'zustand'
import type { ViewStore, ZoomMode, ViewMode } from '../types'
import { useDocumentStore } from './documentStore'

export const useViewStore = create<ViewStore>((set, get) => ({
  currentPage: 1,
  zoom: 100,
  zoomMode: 'fit-width',
  viewMode: 'continuous',
  scrollTop: 0,

  setPage: (page: number) => {
    const { numPages } = useDocumentStore.getState()
    const validPage = Math.max(1, Math.min(page, numPages))
    set({ currentPage: validPage })
  },

  setZoom: (zoom: number, mode: ZoomMode = 'custom') => {
    const validZoom = Math.max(50, Math.min(zoom, 300))
    set({ zoom: validZoom, zoomMode: mode })
  },

  setViewMode: (mode: ViewMode) => {
    set({ viewMode: mode })
  },

  setScrollPosition: (top: number) => {
    set({ scrollTop: top })
  },

  nextPage: () => {
    const { currentPage } = get()
    const { numPages } = useDocumentStore.getState()
    if (currentPage < numPages) {
      set({ currentPage: currentPage + 1 })
    }
  },

  previousPage: () => {
    const { currentPage } = get()
    if (currentPage > 1) {
      set({ currentPage: currentPage - 1 })
    }
  },

  firstPage: () => {
    set({ currentPage: 1 })
  },

  lastPage: () => {
    const { numPages } = useDocumentStore.getState()
    set({ currentPage: numPages })
  },
}))
