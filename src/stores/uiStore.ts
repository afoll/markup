import { create } from 'zustand'
import type { Appearance } from '../../electron/api'
import type { NavigationTab, AnnotationTab, Panel, Bookmark, TextMarkStyle } from '../types'
import type { CommentDraft } from './commentStore'
import { getSelectionPosition, useViewStore } from './viewStore'

export type BookmarkDraft = Omit<Bookmark, 'id' | 'timestamp' | 'order'> & { id?: string, groupIds?: string[] }
type MenuType = 'highlight' | 'bookmark' | 'comment'
type UI = {
  sidebarOpen: boolean
  sidebarTab: NavigationTab
  sidebarWidth: number
  annotationsOpen: boolean
  annotationsTab: AnnotationTab
  annotationsWidth: number
  activePanel: Panel
  viewportWidth: number
  toolbarVisible: boolean
  loading: boolean
  error: string | null
  saveError: string | null
  password: { retry: boolean, respond: (password: string | null) => void } | null
  editor: BookmarkDraft | CommentDraft | null
  tool: TextMarkStyle | 'comment' | null
  shortcuts: boolean
  pdfDialog: false | 'recognize' | 'recognizeAndSave' | 'searchable' | 'annotated' | 'appearance' | 'about' | 'updates'
  appearance: Appearance
  notice: string | null
  menu: { type: MenuType, id: string, x: number, y: number } | null
  togglePanel: (panel: Panel) => void
  setSidebarTab: (tab: NavigationTab | AnnotationTab) => void
  setPanelWidth: (panel: Panel, width: number) => void
}

// A narrow window temporarily shows only the most recently used panel.
// Keep both open preferences and preferred widths intact through a resize.
export function panelLayout(ui: UI) {
  const compact = ui.viewportWidth < 810 && ui.sidebarOpen && ui.annotationsOpen
  const navigation = ui.sidebarOpen && (!compact || ui.activePanel === 'navigation')
  const annotations = ui.annotationsOpen && (!compact || ui.activePanel === 'annotations')
  const available = ui.viewportWidth - (navigation && annotations ? 360 : 0)
  return { navigation, annotations, maxWidth: Math.min(440, Math.floor(available / 2)) }
}

export const useUIStore = create<UI>(set => ({
  sidebarOpen: false,
  sidebarTab: 'thumbnails',
  sidebarWidth: 266,
  annotationsOpen: false,
  annotationsTab: 'highlights',
  annotationsWidth: 288,
  activePanel: 'navigation',
  viewportWidth: window.innerWidth,
  toolbarVisible: true,
  loading: false,
  error: null,
  saveError: null,
  password: null,
  editor: null,
  tool: null,
  shortcuts: false,
  pdfDialog: false,
  appearance: { theme: 'light', pageColor: 'auto' },
  notice: null,
  menu: null,
  togglePanel: panel => set(s => {
    const visible = panelLayout(s)[panel]
    return panel === 'navigation'
      ? { sidebarOpen: !visible, activePanel: visible ? 'annotations' : 'navigation' }
      : { annotationsOpen: !visible, activePanel: visible ? 'navigation' : 'annotations' }
  }),
  setSidebarTab: tab => set(tab === 'thumbnails' || tab === 'bookmarks' || tab === 'outline'
    ? { sidebarTab: tab, sidebarOpen: true, activePanel: 'navigation' }
    : { annotationsTab: tab, annotationsOpen: true, activePanel: 'annotations' }),
  setPanelWidth: (panel, width) => {
    const size = Math.max(225, Math.min(width, 440))
    set(panel === 'navigation' ? { sidebarWidth: size } : { annotationsWidth: size })
  },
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

export function newHeading(parentId?: string, groupIds?: string[]) {
  const pageNum = useViewStore.getState().currentPage
  useUIStore.setState({ editor: { kind: 'heading', pageNum, title: '', parentId, groupIds }, menu: null, tool: null })
}

export function newBookmark(parentId?: string) {
  const selection = getSelectionPosition()
  const snippet = selection && window.getSelection()?.toString().trim().replace(/\s+/g, ' ')
  const { currentPage, position } = useViewStore.getState()
  // If only the very bottom of the previous sheet is showing, bookmark
  // the page the reader sees in the center unless text was selected.
  const pageNum = selection?.page ?? currentPage
  const fraction = selection?.fraction ?? (position.page === pageNum ? position.fraction : 0)
  const title = snippet ? snippet.slice(0, 80) : `Page ${pageNum}`
  useUIStore.setState({ editor: { pageNum, title, fraction, parentId }, menu: null, tool: null })
}

export function editComment(editor: CommentDraft) {
  window.getSelection()?.removeAllRanges()
  useUIStore.setState({ editor, menu: null, tool: null })
}

export function openMenu(type: MenuType, id: string, event: React.MouseEvent) {
  event.preventDefault()
  const { left, bottom } = event.currentTarget.getBoundingClientRect()
  useUIStore.setState({ menu: { type, id, x: event.clientX || left, y: event.clientY || bottom } })
}
