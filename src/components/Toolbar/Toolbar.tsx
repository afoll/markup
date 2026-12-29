import { useEffect, useState, type ReactNode, type ButtonHTMLAttributes } from 'react'
import {
  ArrowLeft, ArrowRight, Bookmark, BookOpen, Check, ChevronDown, ChevronLeft, ChevronRight, Ellipsis, File, Info, SunMoon,
  FolderOpen, GalleryVertical, Keyboard, MessageSquarePlus, Minus, PanelLeft, PanelRight, PanelTop, RefreshCw,
  Plus, Search, X, FileDown, FilePenLine, ScanText, Undo2, Redo2, FileSearch, SquareArrowOutUpRight, AppWindow, Columns2,
} from 'lucide-react'
import { useDocumentStore } from '../../stores/documentStore'
import { useViewStore } from '../../stores/viewStore'
import { viewModeFor, viewModes } from '../../lib/viewModes'
import { newBookmark, panelLayout, useUIStore } from '../../stores/uiStore'
import { useHighlightStore, colors } from '../../stores/highlightStore'
import { useBookmarkStore } from '../../stores/bookmarkStore'
import { useCommentStore } from '../../stores/commentStore'
import { useSearchStore } from '../../stores/searchStore'
import { chooseDocument, exportNotes } from '../../lib/documentActions'
import { closeTab, duplicateWindow, moveTabToWindow, useTabs, viewSideBySide } from '../../lib/tabs'
import { useHistory, changeHistory } from '../../lib/history'
import { showAnnotatedExport, showSearchableExport, showRecognition, usePdfTask } from '../../lib/pdfTasks'
import { modifier } from '../../hooks/useKeyboardShortcuts'
import { markSelection, startComment, toggleMark } from '../../hooks/useTextSelection'
import { markStyles, textMarkTools } from '../textMarkTools'
import { Swatches } from '../FloatingColorPicker/FloatingColorPicker'

function Tool({ label, shortcut, children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string, shortcut?: string, children: ReactNode
}) {
  return (
    <button aria-label={label} title={shortcut ? `${label} (${modifier}+${shortcut})` : label}
      className="tool" {...props}>{children}</button>
  )
}

function Jump() {
  const currentPage = useViewStore(s => s.currentPage)
  const numPages = useDocumentStore(s => s.numPages)
  return (
    <form className="flex items-center gap-1 md:gap-2 text-[13px] tabular-nums" onSubmit={event => {
      event.preventDefault()
      const input = event.currentTarget.querySelector('input')!
      const page = Number(input.value)
      if (Number.isInteger(page) && page > 0 && page <= numPages) useViewStore.getState().setPage(page)
      input.blur()
    }}>
      <input key={currentPage} defaultValue={currentPage} inputMode="numeric" aria-label="Page number"
        className="bg-gray-100 py-1 rounded-md w-12 text-center font-medium"
        onFocus={e => e.target.select()} onBlur={e => { e.target.value = String(currentPage) }}
        onKeyDown={e => {
          if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.blur() }
        }} />
      <span className="text-gray-500 mr-1 whitespace-nowrap">/ {numPages}</span>
    </form>
  )
}

const layouts = [[1, 'Single page', File], [2, 'Two pages', BookOpen]] as const

const fit = [['fit-width', 'Fit width'], ['fit-page', 'Fit page'], ['fit-height', 'Fit height']] as const

function ZoomMenu({ close }: { close: () => void }) {
  const { zoom, zoomMode, setZoom } = useViewStore()
  return (
    <div className="popover top-full mt-2 left-1/2 -translate-x-1/2 w-44">
      {fit.map(([id, label], i) => (
        <button className="menu-item" key={id} aria-pressed={zoomMode === id}
          onClick={() => { setZoom(100, id); close() }}>
          {label}<span className="ml-auto text-xs opacity-70">{modifier}+{i + 1}</span>
        </button>
      ))}
      <hr />
      <div className="grid grid-cols-2">
        {[50, 75, 100, 125, 150, 200].map(n => (
          <button className="menu-item justify-center" key={n} aria-pressed={zoomMode === 'custom' && zoom === n}
            onClick={() => { setZoom(n); close() }}>{n}%</button>
        ))}
      </div>
      <hr />
      <form className="flex items-center gap-2 px-1 pb-1" onSubmit={e => {
        e.preventDefault()
        setZoom(Number(new FormData(e.currentTarget).get('amount')))
        close()
      }}>
        <input className="field !py-1" type="number" name="amount" aria-label="Custom zoom percentage"
          min={25} max={500} required defaultValue={Math.round(zoom)} onFocus={e => e.target.select()} />
        % <Tool label="Apply zoom"><Check /></Tool>
      </form>
    </div>
  )
}

export default function Toolbar() {
  const multipleTabs = useTabs(s => s.tabs.length > 1)
  const numPages = useDocumentStore(s => s.numPages)
  const currentPage = useViewStore(s => s.currentPage)
  const zoom = useViewStore(s => s.zoom)
  const viewMode = useViewStore(s => s.viewMode)
  const canGoBack = useViewStore(s => s.backStack.length > 0)
  const canGoForward = useViewStore(s => s.forwardStack.length > 0)
  const { nextPage, previousPage, setZoom, setViewMode, goBack, goForward } = useViewStore.getState()
  const { canUndo, canRedo } = useHistory()
  const taskLabel = usePdfTask(s => s.task?.label)
  const ui = useUIStore()
  const { togglePanel, toolbarVisible, saveError, tool } = ui
  const panels = panelLayout(ui)
  const { currentColor, setCurrentColor, isDirty } = useHighlightStore()
  const markStyle = tool && tool !== 'comment' ? tool : 'highlight'
  const compact = ui.viewportWidth < 860
  const bookmarkDirty = useBookmarkStore(s => s.isDirty)
  const commentDirty = useCommentStore(s => s.isDirty)
  const marked = useBookmarkStore(s => !!s.bookmarksByPage.get(currentPage)?.length)
  const isActive = useSearchStore(s => s.isActive)
  const openSearch = useSearchStore(s => s.openSearch)
  const [menu, setMenu] = useState<string | null>(null)
  const [peek, setPeek] = useState(false)
  const toggle = (id: string) => setMenu(menu === id ? null : id)
  const close = () => setMenu(null)
  const { columns, continuous } = viewModes[viewMode]
  const Layout = columns === 2 ? BookOpen : File

  useEffect(() => {
    if (!menu) return
    const pointer = (e: PointerEvent) => {
      if (!(e.target as Element).closest('[data-popover="' + menu + '"]')) close()
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); close() }
    }
    document.addEventListener('pointerdown', pointer)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', pointer)
      document.removeEventListener('keydown', escape)
    }
  }, [menu])

  if (!toolbarVisible && !peek) return (
    <>
      <div className="absolute top-0 inset-x-0 h-2 z-30" onMouseEnter={() => setPeek(true)} />
      <button className="tool absolute right-5 top-3 z-30 bg-surface shadow-soft opacity-60 hover:opacity-100"
        aria-label="Show toolbar" title={`Show toolbar (${modifier}+Shift+T)`}
        onClick={() => useUIStore.setState({ toolbarVisible: true })}><PanelTop /></button>
    </>
  )

  return (
    <header onMouseLeave={() => { if (!menu) setPeek(false) }}
      className={`${toolbarVisible ? 'relative' : 'absolute inset-x-0 top-0 animate-fade-in'} reader-toolbar z-[45] bg-surface h-[54px] flex shrink-0 items-center px-1 md:px-3 md:gap-1 border-b border-edge shadow-toolbar`}>
      <Tool label="Toggle navigation" aria-expanded={panels.navigation} shortcut={'\\'} onClick={() => togglePanel('navigation')}><PanelLeft /></Tool>
      <Tool label="Open PDF" shortcut="O" onClick={chooseDocument}><FolderOpen /></Tool>
      <Tool label="Go back" title="Go back (Alt+←)" className="tool hidden lg:inline-flex" disabled={!canGoBack} onClick={goBack}><ArrowLeft /></Tool>
      <Tool label="Go forward" title="Go forward (Alt+→)" className="tool hidden lg:inline-flex" disabled={!canGoForward} onClick={goForward}><ArrowRight /></Tool>
      <div className="flex-1 min-w-0">
        {(isDirty || bookmarkDirty || commentDirty) && <span className="max-md:sr-only ml-2 text-xs text-gray-500" role="status">{saveError ? 'Unsaved' : 'Saving…'}</span>}
      </div>
      <div className="flex items-center md:gap-1">
        <Tool label="Previous page" disabled={currentPage <= columns} onClick={previousPage}><ChevronLeft /></Tool>
        <Jump />
        <Tool label="Next page" onClick={nextPage} disabled={Math.ceil(currentPage / columns) >= Math.ceil(numPages / columns)}><ChevronRight /></Tool>
      </div>
      <i className="divider hidden sm:block" />
      <Tool label="Zoom out" className="tool hidden sm:inline-flex" shortcut="−" disabled={zoom <= 25} onClick={() => setZoom(zoom - 10)}><Minus /></Tool>
      <div className="relative" data-popover="zoom">
        <Tool label="Zoom" className="tool !w-16 md:!w-[76px] gap-1 text-[13px] tabular-nums" aria-expanded={menu === 'zoom'} onClick={() => toggle('zoom')}>
          {Math.round(zoom)}% <ChevronDown className="!w-3" />
        </Tool>
        {menu === 'zoom' && <ZoomMenu close={close} />}
      </div>
      <Tool label="Zoom in" className="tool hidden sm:inline-flex" shortcut="+" disabled={zoom >= 500} onClick={() => setZoom(zoom + 10)}><Plus /></Tool>
      <div className="relative" data-popover="layout">
        <Tool label="Page layout" className="tool lg:w-auto lg:px-2 gap-1.5" aria-expanded={menu === 'layout'} onClick={() => toggle('layout')}>
          <Layout /><span className="hidden lg:inline text-[13px]">Layout</span><ChevronDown className="hidden lg:block !w-3" />
        </Tool>
        {menu === 'layout' && <div className="popover top-full mt-2 right-0 w-60">
          {layouts.map(([n, label, Icon]) => (
            <button key={n} className="menu-item" aria-pressed={n === columns}
              onClick={() => {
                // Fit both pages on entry even if the single sheet was magnified.
                if (columns === 1 && n === 2) {
                  setZoom(100, 'fit-page')
                  useViewStore.getState().setPage(currentPage)
                }
                setViewMode(viewModeFor(n, continuous))
                close()
              }}>
              <Icon />{label}{n === columns && <Check className="ml-auto" />}
            </button>
          ))}
          <hr />
          <button className="menu-item" role="switch" aria-checked={continuous}
            onClick={() => setViewMode(viewModeFor(columns, !continuous))}>
            <GalleryVertical />Continuous scrolling
            <span aria-hidden="true" className={`ml-auto flex rounded-full w-8 p-0.5 ${continuous ? 'bg-blue-600 justify-end' : 'bg-gray-400'}`}>
              <span className="size-3.5 rounded-full bg-white" />
            </span>
          </button>
        </div>}
      </div>
      <div className="flex-1 min-w-0" />
      <i className="divider hidden sm:block" />
      <div className="flex items-center relative" data-popover="colors" onMouseDown={e => e.preventDefault()}>
        {(compact ? [markStyle] : markStyles).map(style => {
          const { label, shortcut, Icon } = textMarkTools[style]
          return (
            <Tool key={style} label={label + ' mode'} shortcut={shortcut} aria-pressed={tool === style}
              onClick={() => { toggleMark(style); close() }}>
              <Icon />
              {markStyle === style && <span className="absolute bottom-0.5 h-[3px] w-5 rounded" style={{ backgroundColor: colors[currentColor] }} />}
            </Tool>
          )
        })}
        <Tool label={compact ? 'Text tools and color' : 'Text mark color'} className="tool !w-5" aria-expanded={menu === 'colors'}
          onClick={() => toggle('colors')}><ChevronDown className="!w-3" /></Tool>
        {menu === 'colors' && (
          <div className="popover top-full mt-2 right-0">
            {compact && <>
              {markStyles.map(style => {
                const { label, shortcut, Icon } = textMarkTools[style]
                return <button key={style} className="menu-item" aria-pressed={tool === style}
                  onClick={() => { toggleMark(style); close() }}>
                  <Icon />{label}<span className="ml-auto text-xs opacity-70">{modifier}+{shortcut}</span>
                </button>
              })}
              <hr />
            </>}
            <Swatches selectedColor={currentColor} markStyle={markStyle}
              onColorSelect={color => { setCurrentColor(color); markSelection(markStyle); close() }} />
          </div>
        )}
      </div>
      <Tool label="Add a comment" shortcut="M" aria-pressed={tool === 'comment'}
        onMouseDown={e => e.preventDefault()} onClick={() => startComment()}><MessageSquarePlus /></Tool>
      <Tool label="Add bookmark" shortcut="B" onClick={() => newBookmark()} onMouseDown={e => e.preventDefault()}>
        <Bookmark className={marked ? 'fill-current text-marker' : ''} />
      </Tool>
      <Tool label="Find in document" shortcut="F" aria-pressed={isActive} onClick={openSearch}><Search /></Tool>
      <Tool label="Toggle annotations" aria-expanded={panels.annotations} shortcut={'Shift+\\'} onClick={() => togglePanel('annotations')}><PanelRight /></Tool>
      <div className="relative" data-popover="more">
        <Tool label="More options" aria-expanded={menu === 'more'} onClick={() => toggle('more')}><Ellipsis /></Tool>
        {menu === 'more' && <div className="popover top-full mt-2 right-0 w-72 max-h-[calc(100vh-7rem)] overflow-y-auto" onClick={close}>
          <button className="menu-item lg:hidden" aria-label="Go back" disabled={!canGoBack} onClick={goBack}><ArrowLeft />Go back<kbd className="ml-auto">Alt+←</kbd></button>
          <button className="menu-item lg:hidden" aria-label="Go forward" disabled={!canGoForward} onClick={goForward}><ArrowRight />Go forward<kbd className="ml-auto">Alt+→</kbd></button>
          <button className="menu-item" onClick={duplicateWindow}><SquareArrowOutUpRight />Open in new window<kbd className="ml-auto">{modifier}+Shift+N</kbd></button>
          <button className="menu-item" onClick={viewSideBySide}><Columns2 />View side by side</button>
          {multipleTabs && <button className="menu-item" onClick={moveTabToWindow}><AppWindow />Move tab to new window</button>}
          <hr />
          <button className="menu-item" disabled={!!taskLabel} onClick={showAnnotatedExport}>
            <FilePenLine />Save annotated PDF…<kbd className="ml-auto">{modifier}+Shift+S</kbd>
          </button>
          <button className="menu-item" onClick={exportNotes}><FileDown />Export notes…<kbd className="ml-auto">{modifier}+E</kbd></button>
          <button className="menu-item" disabled={!!taskLabel} onClick={showRecognition}><ScanText />Recognize text…</button>
          <button className="menu-item" disabled={!!taskLabel} onClick={showSearchableExport}><FileSearch />Save searchable PDF…</button>
          <hr />
          <button className="menu-item" disabled={!canUndo} onClick={() => changeHistory(false)}><Undo2 />Undo<kbd className="ml-auto">{modifier}+Z</kbd></button>
          <button className="menu-item" disabled={!canRedo} onClick={() => changeHistory(true)}><Redo2 />Redo<kbd className="ml-auto">{modifier}+Shift+Z</kbd></button>
          <hr />
          <button className="menu-item" onClick={() => useUIStore.setState({ pdfDialog: 'appearance' })}><SunMoon />Appearance…</button>
          <button className="menu-item" onClick={() => {
            setPeek(false)
            useUIStore.setState({ toolbarVisible: !toolbarVisible })
          }}><PanelTop />{toolbarVisible ? 'Auto-hide toolbar' : 'Keep toolbar visible'}<kbd className="ml-auto">{modifier}+Shift+T</kbd></button>
          <button className="menu-item" onClick={() => useUIStore.setState({ shortcuts: true })}><Keyboard />Keyboard shortcuts</button>
          <button className="menu-item" onClick={() => useUIStore.setState({ pdfDialog: 'updates' })}><RefreshCw />Check for updates</button>
          <button className="menu-item" onClick={() => useUIStore.setState({ pdfDialog: 'about' })}><Info />About Markup</button>
          <hr />
          <button className="menu-item" onClick={() => closeTab()}><X />Close tab<kbd className="ml-auto">{modifier}+W</kbd></button>
        </div>}
      </div>
    </header>
  )
}
