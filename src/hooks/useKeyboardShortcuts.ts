import { useEffect } from 'react'
import { useViewStore } from '../stores/viewStore'
import { newBookmark, useUIStore } from '../stores/uiStore'
import { useSearchStore } from '../stores/searchStore'
import { useDocumentStore } from '../stores/documentStore'
import { chooseDocument, exportNotes } from '../lib/documentActions'
import { closeTab, cycleTab, duplicateWindow, newTab, newWindow } from '../lib/tabs'
import { changeHistory } from '../lib/history'
import { saveAnnotations } from '../lib/persistence'
import { showAnnotatedExport } from '../lib/pdfTasks'
import { startComment, toggleMark } from './useTextSelection'

export const modifier = /Mac/.test(navigator.platform) ? '⌘' : 'Ctrl'

function onKey(event: KeyboardEvent) {
  const ui = useUIStore.getState()
  if (event.defaultPrevented || event.isComposing || ui.loading || ui.editor || ui.shortcuts || ui.pdfDialog) return
  const key = event.key.toLowerCase()
  const mod = event.ctrlKey || event.metaKey
  const view = useViewStore.getState()
  const search = useSearchStore.getState()
  const input = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement
  const action = (run: () => unknown) => {
    event.preventDefault()
    if (ui.menu) useUIStore.setState({ menu: null })
    run()
  }
  if (mod && !event.altKey) {
    switch (key) {
      case 'o': return action(chooseDocument)
      case 'w': return action(closeTab)
      case 'tab': return action(() => cycleTab(event.shiftKey))
      case 'n': return action(event.shiftKey && useDocumentStore.getState().pdfDocument ? duplicateWindow : newWindow)
      case 't': return action(event.shiftKey
        ? () => useUIStore.setState({ toolbarVisible: !ui.toolbarVisible })
        : newTab)
    }
  }
  if (!input && key === '?') return action(() => useUIStore.setState({ shortcuts: true }))
  if (!useDocumentStore.getState().pdfDocument) return
  if (mod && !event.altKey) {
    switch (key) {
      case 'e': return action(exportNotes)
      case 'z': if (!input) return action(() => changeHistory(event.shiftKey)); return
      case 'y': if (!input) return action(() => changeHistory(true)); return
      case 'f': return action(search.openSearch)
      case 's': return action(event.shiftKey ? showAnnotatedExport : saveAnnotations)
      case 'h': return action(() => {
        if (event.shiftKey) ui.setSidebarTab('highlights')
        else toggleMark('highlight')
      })
      case 'u': if (!input && !event.shiftKey) return action(() => toggleMark('underline')); return
      case 'x': if (!input && event.shiftKey) return action(() => toggleMark('strikethrough')); return
      case 'm': return action(() => event.shiftKey ? ui.setSidebarTab('comments') : startComment())
      case 'b': return action(event.shiftKey ? () => ui.setSidebarTab('bookmarks') : newBookmark)
      case '\\': case '|': return action(() => ui.togglePanel(event.shiftKey ? 'annotations' : 'navigation'))
      case '+': case '=': return action(() => view.setZoom(view.zoom + 10))
      case '-': return action(() => view.setZoom(view.zoom - 10))
      case '0': return action(() => view.setZoom(100))
      case '1': return action(() => view.setZoom(100, 'fit-width'))
      case '2': return action(() => view.setZoom(100, 'fit-page'))
      case '3': return action(() => view.setZoom(100, 'fit-height'))
    }
  }
  if (key === 'escape') {
    if (ui.menu) return action(() => useUIStore.setState({ menu: null }))
    if (ui.error) return action(() => useUIStore.setState({ error: null }))
    if (ui.tool === 'comment') return action(() => useUIStore.setState({ tool: null }))
    if (!window.getSelection()?.isCollapsed) return action(() => window.getSelection()?.removeAllRanges())
    if (search.isActive) return action(search.closeSearch)
    if (ui.tool) return action(() => useUIStore.setState({ tool: null }))
    if (ui.sidebarOpen || ui.annotationsOpen) {
      const side = ui.sidebarOpen && ui.annotationsOpen ? ui.activePanel : ui.sidebarOpen ? 'navigation' : 'annotations'
      return action(() => ui.togglePanel(side))
    }
    if (!ui.toolbarVisible) return action(() => useUIStore.setState({ toolbarVisible: true }))
  }
  if (!input && !mod && event.altKey && !event.shiftKey) {
    if (key === 'arrowleft') return action(view.goBack)
    if (key === 'arrowright') return action(view.goForward)
  }
  if (input || mod || event.altKey || event.shiftKey) return
  switch (key) {
    case 'arrowright': case 'pagedown': return action(view.nextPage)
    case 'arrowleft': case 'pageup': return action(view.previousPage)
    case 'home': return action(view.firstPage)
    case 'end': return action(view.lastPage)
  }
}

export function useKeyboardShortcuts() {
  useEffect(() => {
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
