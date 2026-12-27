import { useUIStore, showError, notify } from '../stores/uiStore'
import { useViewStore } from '../stores/viewStore'
import { useDocumentStore } from '../stores/documentStore'
import { colors, useHighlightStore } from '../stores/highlightStore'
import { useBookmarkStore } from '../stores/bookmarkStore'
import type { HighlightColor } from '../types'
import type { Annotations } from '../../electron/api'
import { clearHistory } from './history'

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

// Each renderer owns one view. Keep the snapshot behind its unsaved edits
// separate from notifications arriving from other views of this PDF.
let base: Annotations | undefined
let pending: Annotations | undefined

export function restoreAnnotations(snapshot: Annotations) {
  // A sibling can save immediately after the main process opens this tab,
  // before the openLibrary promise has returned its initial snapshot.
  if (pending && pending.revision > snapshot.revision) snapshot = pending
  base = snapshot
  pending = undefined
  useHighlightStore.getState().replaceHighlights(snapshot.highlights)
  useBookmarkStore.getState().replaceBookmarks(snapshot.bookmarks)
}

function dirty() {
  return useHighlightStore.getState().isDirty || useBookmarkStore.getState().isDirty
}

function applyPending() {
  if (!pending || dirty() || useUIStore.getState().editor) return
  const { highlightMode } = useHighlightStore.getState()
  clearHistory()
  useUIStore.setState({ menu: null })
  restoreAnnotations(pending)
  useHighlightStore.setState({ highlightMode })
}

// An edit made during a write leaves a new Map in the store. An older
// acknowledgement may advance the baseline but cannot clear the newer edit.
let saving: Promise<boolean> | null = null
async function saveChanges() {
  const path = useDocumentStore.getState().fileUrl
  if (!path) return true
  try {
    while (dirty()) {
      if (!base) throw Error('The document is not ready to save.')
      const h = useHighlightStore.getState()
      const b = useBookmarkStore.getState()
      const highlights = h.isDirty ? [...h.highlights.values()] : undefined
      const bookmarks = b.isDirty ? [...b.bookmarks.values()] : undefined
      const saved = await window.electronAPI!.saveAnnotations(path, { base, highlights, bookmarks })
      if (!pending && saved.revision === base.revision + 1) {
        base = saved
      } else {
        // The stores don't yet include sibling edits. Diff further writes
        // against the submitted data until the entire local queue drains.
        base = {
          revision: base.revision,
          highlights: highlights ?? base.highlights,
          bookmarks: bookmarks ?? base.bookmarks,
        }
        if (!pending || saved.revision > pending.revision) pending = saved
      }
      if (h.isDirty && h.highlights === useHighlightStore.getState().highlights) useHighlightStore.setState({ isDirty: false })
      if (b.isDirty && b.bookmarks === useBookmarkStore.getState().bookmarks) useBookmarkStore.setState({ isDirty: false })
    }
    if (pending && !useUIStore.getState().editor) notify('Merged changes from another view. Review your annotations.')
    applyPending()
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
type Preferences = ReturnType<typeof preferences>
let lastPrefs: Partial<Preferences> = {}
let lastPage = ''
export async function savePosition() {
  clearTimeout(timer)
  const api = window.electronAPI!
  const path = useDocumentStore.getState().fileUrl
  const { page, fraction } = useViewStore.getState().position
  const currentPage = JSON.stringify([path, page, fraction])
  const prefs = preferences()
  try {
    if (path && currentPage !== lastPage) {
      await api.savePage(path, page, fraction)
      lastPage = currentPage
    }
    // A change in one view should not overwrite unrelated settings last
    // changed in another. Zoom and its mode are one logical preference.
    const changed: Record<string, unknown> = {}
    for (const key of Object.keys(prefs) as (keyof Preferences)[]) {
      if (prefs[key] !== lastPrefs[key]) changed[key] = prefs[key]
    }
    if ('zoom' in changed || 'zoomMode' in changed) {
      changed.zoom = prefs.zoom
      changed.zoomMode = prefs.zoomMode
    }
    if (Object.keys(changed).length) {
      if (!(await api.savePreferences(changed))) throw Error('Could not save reading preferences.')
      lastPrefs = prefs
    }
  } catch (error) {
    showError(error)
  }
}

export function watchChanges() {
  lastPrefs = preferences()
  window.electronAPI!.onAnnotations((path, snapshot) => {
    if (base && path !== useDocumentStore.getState().fileUrl) return
    if (snapshot.revision <= (pending?.revision ?? base?.revision ?? -1)) return
    pending = snapshot
    if (base) applyPending()
  })
  const schedule = () => {
    clearTimeout(timer)
    timer = window.setTimeout(savePosition, 300)
  }
  useDocumentStore.subscribe((s, prev) => {
    if (s.pdfDocument !== prev.pdfDocument) {
      if (!s.pdfDocument) base = pending = undefined
      lastPage = ''
      schedule()
    }
  })
  useViewStore.subscribe((s, prev) => {
    if (s.position !== prev.position || s.zoom !== prev.zoom || s.zoomMode !== prev.zoomMode || s.viewMode !== prev.viewMode) schedule()
  })
  useUIStore.subscribe((s, prev) => {
    if (prev.editor && !s.editor) applyPending()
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
