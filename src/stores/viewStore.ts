import { create } from 'zustand'
import type { ViewStore } from '../types'
import { viewModes } from '../lib/viewModes'
import { useDocumentStore } from './documentStore'

function clampPage(page: number) {
  return Math.max(1, Math.min(Math.round(page), useDocumentStore.getState().numPages))
}

// Read the first selected line before the editor takes focus. The displayed
// page bounds include rotation, so the same fraction works on rotated PDFs.
export function getSelectionPosition(): ViewStore['position'] | null {
  const selection = window.getSelection()
  if (!selection?.rangeCount || selection.isCollapsed) return null
  const range = selection.getRangeAt(0)
  for (const page of document.querySelectorAll<HTMLElement>('.pdf-page-container')) {
    const layer = page.querySelector('.textLayer')
    if (!layer || !range.intersectsNode(layer)) continue
    const clipped = range.cloneRange()
    if (!layer.contains(range.startContainer)) clipped.setStart(layer, 0)
    if (!layer.contains(range.endContainer)) clipped.setEnd(layer, layer.childNodes.length)
    if (!clipped.toString().trim()) continue
    const line = Array.from(clipped.getClientRects()).find(rect => rect.width && rect.height)
    const bounds = page.getBoundingClientRect()
    if (line && bounds.height) {
      return {
        page: Number(page.dataset.page),
        fraction: Math.max(0, Math.min(1, (line.top - bounds.top) / bounds.height)),
      }
    }
  }
  return null
}

function remember({ position, backStack }: ViewStore, target: ViewStore['position'], rect = false) {
  if (!rect && position.page === target.page && position.fraction === target.fraction) return {}
  return { backStack: [...backStack.slice(-99), position], forwardStack: [] }
}

export const useViewStore = create<ViewStore>((set, get) => ({
  currentPage: 1,
  position: { page: 1, fraction: 0 },
  zoom: 100,
  zoomMode: 'fit-width',
  viewMode: 'continuous',
  navigation: { page: 1 },
  backStack: [],
  forwardStack: [],
  goBack: () => {
    const { position, backStack, forwardStack } = get()
    const target = backStack.at(-1)
    if (target) set({
      currentPage: target.page, position: target, navigation: target,
      backStack: backStack.slice(0, -1), forwardStack: [...forwardStack, position],
    })
  },
  goForward: () => {
    const { position, backStack, forwardStack } = get()
    const target = forwardStack.at(-1)
    if (target) set({
      currentPage: target.page, position: target, navigation: target,
      backStack: [...backStack, position], forwardStack: forwardStack.slice(0, -1),
    })
  },

  // Navigation requests are distinct from passive scroll tracking. Publish
  // the destination immediately, before PDF.js measures an unvisited page.
  goToPosition: (pageNumber, fraction) => {
    if (!Number.isFinite(pageNumber)) return
    const page = clampPage(pageNumber)
    const position = { page, fraction: Number.isFinite(fraction) ? Math.max(0, Math.min(fraction, 1)) : 0 }
    set({ ...remember(get(), position), currentPage: page, position, navigation: position })
  },
  goToRect: (pageNumber, rect) => {
    if (!Number.isFinite(pageNumber)) return
    const page = clampPage(pageNumber)
    const position = { page, fraction: 0 }
    set({ ...remember(get(), position, !!rect), currentPage: page, position, navigation: { page, rect } })
  },
  setPage: page => get().goToPosition(page, 0),

  setZoom: (zoom, zoomMode = 'custom') => {
    if (!Number.isFinite(zoom)) return
    set({ zoom: Math.max(25, Math.min(zoom, 500)), zoomMode })
  },

  setViewMode: viewMode => set({ viewMode }),

  nextPage: () => {
    const { currentPage, viewMode, setPage } = get()
    const { columns } = viewModes[viewMode]
    const next = Math.ceil(currentPage / columns) * columns + 1
    if (next <= useDocumentStore.getState().numPages) setPage(next)
  },

  previousPage: () => {
    const { currentPage, viewMode, setPage } = get()
    const { columns } = viewModes[viewMode]
    const prev = (Math.ceil(currentPage / columns) - 2) * columns + 1
    if (prev >= 1) setPage(prev)
  },

  firstPage: () => get().setPage(1),
  lastPage: () => get().setPage(useDocumentStore.getState().numPages),
}))
