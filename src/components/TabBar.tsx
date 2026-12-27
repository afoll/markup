import { useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import { AppWindowPlus, File, FileText, Plus, SquareArrowOutUpRight, X } from 'lucide-react'
import { modifier } from '../hooks/useKeyboardShortcuts'
import { closeTab, duplicateWindow, newTab, newWindow, selectTab, useTabs } from '../lib/tabs'
import { useDocumentStore } from '../stores/documentStore'

// Arrow keys explore the strip without changing the PDF. Enter or Space
// activates the focused tab. Ctrl+Tab switches from anywhere in the reader.
function navigateTabs(event: KeyboardEvent<HTMLButtonElement>, id: number) {
  if (event.ctrlKey || event.metaKey || event.altKey) return
  const tabs = Array.from(event.currentTarget.closest('[role="tablist"]')!
    .querySelectorAll<HTMLButtonElement>('[role="tab"]'))
  const current = tabs.indexOf(event.currentTarget)
  switch (event.key) {
    case 'ArrowRight': tabs[(current + 1) % tabs.length].focus(); break
    case 'ArrowLeft': tabs[(current - 1 + tabs.length) % tabs.length].focus(); break
    case 'Home': tabs[0].focus(); break
    case 'End': tabs.at(-1)?.focus(); break
    case 'Delete': void closeTab(id); break
    default: return
  }
  event.preventDefault()
}

export default function TabBar() {
  const { tabs, activeId } = useTabs()
  const hasPdf = useDocumentStore(s => !!s.pdfDocument)
  const strip = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    const list = strip.current!
    const reveal = () => {
      list.querySelector('[aria-selected="true"]')?.parentElement?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
    reveal()
    const resize = new ResizeObserver(reveal)
    resize.observe(list)
    return () => resize.disconnect()
  }, [activeId, tabs.length])

  return (
    <div className="flex items-center h-[42px] shrink-0 px-2 gap-1 bg-[#edf0f4] border-b border-black/5">
      <div ref={strip} role="tablist" aria-label="Documents"
        className="tab-strip flex gap-1 min-w-0 overflow-x-auto overscroll-contain"
        onWheel={e => {
          if (!e.deltaX && !e.ctrlKey) e.currentTarget.scrollLeft += e.deltaY
        }}>
        {tabs.map(({ id, title, path }) => {
          const active = id === activeId
          return (
            <div key={id} role="presentation"
              className={`flex items-center w-56 min-w-36 h-8 rounded-lg pl-0.5 pr-1 ${active
                ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:bg-white/60'}`}
              onAuxClick={e => { if (e.button === 1) void closeTab(id) }}>
              <button role="tab" title={path || title} aria-selected={active}
                aria-controls={active ? 'reader-panel' : undefined} tabIndex={active ? 0 : -1}
                className="flex items-center flex-1 min-w-0 h-full px-2 gap-2 text-[13px] rounded-md aria-selected:font-medium"
                onMouseDown={e => e.preventDefault()} onKeyDown={e => navigateTabs(e, id)} onClick={() => selectTab(id)}>
                {path ? <FileText size={15} className={`shrink-0 ${active ? 'text-blue-600' : ''}`} />
                  : <File size={15} className="shrink-0" />}
                <span className="truncate">{title}</span>
              </button>
              <button aria-label={`Close ${title}`} title={active ? `Close tab (${modifier}+W)` : 'Close tab'}
                className="grid shrink-0 place-items-center rounded-md text-gray-600 w-6 h-6 hover:bg-black/10"
                tabIndex={-1} onClick={() => closeTab(id)}><X size={14} /></button>
            </div>
          )
        })}
      </div>
      <button className="tool" aria-label="New tab" title={`New tab (${modifier}+T)`}
        onClick={newTab}><Plus /></button>
      <div className="ml-auto flex gap-1 items-center shrink-0">
        {hasPdf && <button className="tool !w-auto gap-2 px-2 text-xs font-medium" aria-label="Open in new window"
          title={`Open this PDF in a second window (${modifier}+Shift+N)`} onClick={duplicateWindow}>
          <SquareArrowOutUpRight className="!w-4 !h-4" /><span className="hidden lg:inline">Open in new window</span>
        </button>}
        <button className="tool" aria-label="New window" title={`New window (${modifier}+N)`}
          onClick={newWindow}><AppWindowPlus /></button>
      </div>
    </div>
  )
}
