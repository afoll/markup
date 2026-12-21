import { create } from 'zustand'
import type { SidebarTab, Bookmark } from '../types'
import { getSelectionPosition, useViewStore } from './viewStore'

type BookmarkDraft = Pick<Bookmark, 'title' | 'note' | 'pageNum' | 'fraction'> & { id?: string }
type UI = {
  sidebarOpen: boolean
  sidebarTab: SidebarTab
  sidebarWidth: number
  toolbarVisible: boolean
  loading: boolean
  error: string | null
  saveError: string | null
  password: { retry: boolean, respond: (password: string | null) => void } | null
  editor: BookmarkDraft | null
  shortcuts: boolean
  recognitionDialog: false | 'recognize' | 'export'
  notice: string | null
  menu: { type: 'highlight' | 'bookmark', id: string, x: number, y: number } | null
  toggleSidebar: () => void
  setSidebarTab: (sidebarTab: SidebarTab) => void
  setSidebarWidth: (width: number) => void
}

export const useUIStore = create<UI>(set => ({
  sidebarOpen: false,
  sidebarTab: 'thumbnails',
  sidebarWidth: 266,
  toolbarVisible: true,
  loading: false,
  error: null,
  saveError: null,
  password: null,
  editor: null,
  shortcuts: false,
  recognitionDialog: false,
  notice: null,
  menu: null,
  toggleSidebar: () => set(s => ({ sidebarOpen: !s.sidebarOpen })),
  setSidebarTab: sidebarTab => set({ sidebarTab, sidebarOpen: true }),
  setSidebarWidth: width => set({ sidebarWidth: Math.max(225, Math.min(width, 440)) }),
}))

export function showError(err: unknown) {
  useUIStore.setState({ error: err instanceof Error ? err.message : String(err) })
}

let noticeTimeout: number
export function notify(notice: string) {
  window.clearTimeout(noticeTimeout)
  useUIStore.setState({ notice })
  noticeTimeout = window.setTimeout(() => useUIStore.setState({ notice: null }), 3300)
}

export function newBookmark() {
  const selection = getSelectionPosition()
  const snippet = selection && window.getSelection()?.toString().trim().replace(/\s+/g, ' ')
  const { currentPage, position } = useViewStore.getState()
  // If only the very bottom of the previous sheet is showing, bookmark
  // the page the reader sees in the center unless text was selected.
  const pageNum = selection?.page ?? currentPage
  const fraction = selection?.fraction ?? (position.page === pageNum ? position.fraction : 0)
  const title = snippet ? snippet.slice(0, 80) : `Page ${pageNum}`
  useUIStore.setState({ editor: { pageNum, title, fraction }, menu: null })
}

export function openMenu(type: 'highlight' | 'bookmark', id: string, event: React.MouseEvent) {
  event.preventDefault()
  const { left, bottom } = event.currentTarget.getBoundingClientRect()
  useUIStore.setState({ menu: { type, id, x: event.clientX || left, y: event.clientY || bottom } })
}
