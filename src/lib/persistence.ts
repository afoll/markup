import { useUIStore, showError } from '../stores/uiStore'
import { useViewStore } from '../stores/viewStore'
import { useDocumentStore } from '../stores/documentStore'
import { colors, useHighlightStore } from '../stores/highlightStore'
import { useBookmarkStore } from '../stores/bookmarkStore'
import type { HighlightColor } from '../types'

function preferences() {
  const { sidebarOpen, sidebarTab, sidebarWidth, toolbarVisible } = useUIStore.getState()
  const { zoom, zoomMode, viewMode } = useViewStore.getState()
  return {
    sidebarOpen, sidebarTab, sidebarWidth, toolbarVisible, zoomMode, viewMode,
    zoom: zoomMode === 'custom' ? zoom : 100,
    color: useHighlightStore.getState().currentColor,
  }
}

export async function restorePreferences() {
  const p = await window.electronAPI!.getPreferences()
  const ui = useUIStore.getState()
  const view = useViewStore.getState()
  if (typeof p.sidebarWidth === 'number') ui.setSidebarWidth(p.sidebarWidth)
  if (p.sidebarTab === 'thumbnails' || p.sidebarTab === 'bookmarks' || p.sidebarTab === 'highlights') {
    useUIStore.setState({ sidebarTab: p.sidebarTab })
  }
  if (typeof p.sidebarOpen === 'boolean') useUIStore.setState({ sidebarOpen: p.sidebarOpen })
  if (typeof p.toolbarVisible === 'boolean') useUIStore.setState({ toolbarVisible: p.toolbarVisible })
  if (p.viewMode === 'continuous' || p.viewMode === 'single' || p.viewMode === 'two-page') view.setViewMode(p.viewMode)
  const mode = p.zoomMode
  if (mode === 'fit-width' || mode === 'fit-height' || mode === 'fit-page' || mode === 'custom') {
    view.setZoom(typeof p.zoom === 'number' ? p.zoom : 100, mode)
  }
  if (typeof p.color === 'string' && Object.hasOwn(colors, p.color)) {
    useHighlightStore.getState().setCurrentColor(p.color as HighlightColor)
  }
}

// Serialise snapshots. An edit made during a write leaves a new Map in the
// store, so the old acknowledgement cannot mark the newer revision as saved.
let saving: Promise<boolean> | null = null
async function saveChanges() {
  const path = useDocumentStore.getState().fileUrl
  if (!path) return true
  const api = window.electronAPI!
  try {
    while (useHighlightStore.getState().isDirty || useBookmarkStore.getState().isDirty) {
      const h = useHighlightStore.getState()
      const b = useBookmarkStore.getState()
      if (h.isDirty) {
        const result = await api.saveHighlights(path, [...h.highlights.values()])
        if (!result.success) throw Error(result.error || 'Could not save highlights.')
        if (h.highlights === useHighlightStore.getState().highlights) useHighlightStore.setState({ isDirty: false })
      }
      if (b.isDirty) {
        const result = await api.saveBookmarks(path, [...b.bookmarks.values()])
        if (!result.success) throw Error(result.error || 'Could not save bookmarks.')
        if (b.bookmarks === useBookmarkStore.getState().bookmarks) useBookmarkStore.setState({ isDirty: false })
      }
    }
    useUIStore.setState({ saveError: null })
    return true
  } catch (err) {
    useUIStore.setState({ saveError: err instanceof Error ? err.message : String(err) })
    return false
  }
}

export function saveAnnotations(): Promise<boolean> {
  if (!saving) saving = saveChanges().finally(() => { saving = null })
  return saving
}

let timer: number | undefined
let lastPrefs = ''
let lastPage = ''
export async function savePosition() {
  clearTimeout(timer)
  const api = window.electronAPI!
  const path = useDocumentStore.getState().fileUrl
  const { page, fraction } = useViewStore.getState().position
  const currentPage = JSON.stringify([path, page, fraction])
  const prefs = preferences()
  const currentPrefs = JSON.stringify(prefs)
  try {
    if (path && currentPage !== lastPage) {
      await api.savePage(path, page, fraction)
      lastPage = currentPage
    }
    if (lastPrefs !== currentPrefs) {
      if (!(await api.savePreferences(prefs))) throw Error('Could not save reading preferences.')
      lastPrefs = currentPrefs
    }
  } catch (error) {
    showError(error)
  }
}

export function watchChanges() {
  lastPrefs = JSON.stringify(preferences())
  const schedule = () => {
    clearTimeout(timer)
    timer = window.setTimeout(savePosition, 300)
  }
  useDocumentStore.subscribe((s, prev) => {
    if (s.pdfDocument !== prev.pdfDocument) {
      lastPage = ''
      schedule()
    }
  })
  useViewStore.subscribe((s, prev) => {
    if (s.position !== prev.position || s.zoom !== prev.zoom || s.zoomMode !== prev.zoomMode || s.viewMode !== prev.viewMode) schedule()
  })
  useUIStore.subscribe((s, prev) => {
    if (s.sidebarTab !== prev.sidebarTab || s.sidebarWidth !== prev.sidebarWidth ||
      s.sidebarOpen !== prev.sidebarOpen || s.toolbarVisible !== prev.toolbarVisible) schedule()
  })
  useHighlightStore.subscribe((s, prev) => {
    if (s.currentColor !== prev.currentColor) schedule()
    if (s.isDirty && s.highlights !== prev.highlights) void saveAnnotations()
  })
  useBookmarkStore.subscribe((s, prev) => {
    if (s.isDirty && s.bookmarks !== prev.bookmarks) void saveAnnotations()
  })
}
