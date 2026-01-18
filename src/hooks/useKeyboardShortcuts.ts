import { useEffect } from 'react'
import { useViewStore } from '../stores/viewStore'
import { useUIStore } from '../stores/uiStore'
import { useSearchStore } from '../stores/searchStore'

export function useKeyboardShortcuts() {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const { setZoom, nextPage, previousPage, firstPage, lastPage, zoom } = useViewStore.getState()
      const { toggleSidebar } = useUIStore.getState()
      const { isActive: searchActive, closeSearch } = useSearchStore.getState()
      const { saveHighlights, isDirty } = require('../stores/highlightStore').useHighlightStore.getState()

      // Ctrl/Cmd modifier
      const modifier = e.ctrlKey || e.metaKey

      // Open file (Ctrl+O)
      if (modifier && e.key === 'o') {
        console.log('[Shortcuts] Ctrl+O pressed - opening file dialog')
        e.preventDefault()
        window.electronAPI?.openFileDialog().then((filePath) => {
          if (filePath) {
            console.log('[Shortcuts] File selected:', filePath)
            const { loadDocument } = require('../stores/documentStore').useDocumentStore.getState()
            loadDocument(filePath)
          } else {
            console.log('[Shortcuts] No file selected')
          }
        })
        return
      }

      // Find (Ctrl+F)
      if (modifier && e.key === 'f') {
        e.preventDefault()
        useSearchStore.setState({ isActive: true })
        return
      }

      // Save highlights and bookmarks (Ctrl+S / Cmd+S)
      if (modifier && e.key === 's') {
        console.log('[Shortcuts] Ctrl+S pressed - saving...')
        e.preventDefault()
        const { saveBookmarks, isDirty: bookmarksDirty } = require('../stores/bookmarkStore').useBookmarkStore.getState()

        console.log('[Shortcuts] Dirty state - highlights:', isDirty, 'bookmarks:', bookmarksDirty)

        Promise.all([
          isDirty ? saveHighlights() : Promise.resolve(),
          bookmarksDirty ? saveBookmarks() : Promise.resolve()
        ]).then(() => {
          console.log('[Shortcuts] ✓ Save completed successfully')
        }).catch((err: Error) => {
          console.error('[Shortcuts] ✗ Failed to save:', err)
          alert('Failed to save: ' + err.message)
        })
        return
      }

      // Add bookmark (Ctrl+B / Cmd+B)
      if (modifier && e.key === 'b') {
        console.log('[Shortcuts] Ctrl+B pressed')
        e.preventDefault()
        const { currentPage } = useViewStore.getState()
        const { addBookmark } = require('../stores/bookmarkStore').useBookmarkStore.getState()
        const { fileName } = require('../stores/documentStore').useDocumentStore.getState()

        if (fileName) {
          console.log('[Shortcuts] Adding bookmark for page', currentPage)
          addBookmark(currentPage, `Page ${currentPage}`, '')
          // Open sidebar to bookmarks tab
          require('../stores/uiStore').useUIStore.setState({ sidebarTab: 'bookmarks', sidebarOpen: true })
        } else {
          console.log('[Shortcuts] ⚠ No document loaded, cannot add bookmark')
        }
        return
      }

      // Toggle sidebar (Ctrl+\)
      if (modifier && e.key === '\\') {
        e.preventDefault()
        toggleSidebar()
        return
      }

      // Zoom in (Ctrl++)
      if (modifier && (e.key === '+' || e.key === '=')) {
        e.preventDefault()
        setZoom(zoom + 10)
        return
      }

      // Zoom out (Ctrl+-)
      if (modifier && e.key === '-') {
        e.preventDefault()
        setZoom(zoom - 10)
        return
      }

      // Reset zoom (Ctrl+0)
      if (modifier && e.key === '0') {
        e.preventDefault()
        setZoom(100, 'custom')
        return
      }

      // Fit to width (Ctrl+1)
      if (modifier && e.key === '1') {
        e.preventDefault()
        setZoom(100, 'fit-width')
        return
      }

      // Fit to page (Ctrl+2)
      if (modifier && e.key === '2') {
        e.preventDefault()
        setZoom(100, 'fit-page')
        return
      }

      // Close search on Escape
      if (e.key === 'Escape' && searchActive) {
        e.preventDefault()
        closeSearch()
        return
      }

      // Navigation shortcuts (only if not in input)
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return
      }

      // Next page (Arrow Right or Page Down)
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault()
        nextPage()
        return
      }

      // Previous page (Arrow Left or Page Up)
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault()
        previousPage()
        return
      }

      // First page (Home)
      if (e.key === 'Home') {
        e.preventDefault()
        firstPage()
        return
      }

      // Last page (End)
      if (e.key === 'End') {
        e.preventDefault()
        lastPage()
        return
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])
}
