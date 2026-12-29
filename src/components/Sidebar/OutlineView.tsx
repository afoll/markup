import { useEffect, useState } from 'react'
import { ChevronDown, ChevronRight, ExternalLink, ListTree } from 'lucide-react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { pdfLinkTarget } from '../../lib/pdfDestinations'
import { followPdfLink } from '../../lib/pdfNavigation'
import { visibleTree, type TreeItem } from '../../lib/bookmarkTree'
import { useDocumentStore } from '../../stores/documentStore'
import { useUIStore } from '../../stores/uiStore'
import { FoldAll, TreeSearch } from './TreeTools'

type Chapter = Awaited<ReturnType<PDFDocumentProxy['getOutline']>>[number]
interface Row extends TreeItem {
  chapter: Chapter
  branch: boolean
}

// Preserve the reader's expansion choices while switching sidebar tabs.
// Each document owns its outline independently, even for duplicate windows.
const outlines = new WeakMap<PDFDocumentProxy, Row[]>()

function flatten(chapters: Chapter[]) {
  const rows: Row[] = []
  const pending: { chapter: Chapter, parentId?: string }[] = chapters.map(chapter => ({ chapter })).reverse()
  const seen = new Set<Chapter>()
  while (pending.length) {
    const { chapter, parentId } = pending.pop()!
    if (!chapter || seen.has(chapter)) continue
    seen.add(chapter)
    const id = String(rows.length)
    const children = chapter.items ?? []
    rows.push({
      id, parentId, chapter, title: chapter.title?.trim() || 'Untitled section',
      branch: children.length > 0, collapsed: (chapter.count ?? 0) < 0,
    })
    for (let i = children.length - 1; i >= 0; i--) pending.push({ chapter: children[i], parentId: id })
  }
  return rows
}

export default function OutlineView() {
  const pdf = useDocumentStore(s => s.pdfDocument)!
  const [rows, setRows] = useState(() => outlines.get(pdf))
  const [query, setQuery] = useState('')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (outlines.has(pdf)) return
    let active = true
    pdf.getOutline().then(result => {
      if (!active) return
      const data = flatten(result ?? [])
      outlines.set(pdf, data)
      setRows(data)
    }).catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [pdf])

  if (!rows?.length) return (
    <div className="text-sm text-gray-500 text-center mx-5 mt-20">
      <ListTree size={27} className="mx-auto mb-3" />
      {failed ? 'Couldn’t read this outline.' : !rows ? 'Loading outline…' : 'This PDF has no outline.'}
      {(failed || rows) && <button className="block mx-auto text-action text-xs mt-2"
        onClick={() => useUIStore.getState().setSidebarTab('bookmarks')}>Go to bookmarks</button>}
    </div>
  )
  const fold = (collapsed: boolean, id?: string) => {
    const updated = rows.map(row => row.branch && (!id || row.id === id) ? { ...row, collapsed } : row)
    outlines.set(pdf, updated)
    setRows(updated)
  }
  const filtering = !!query.trim()
  const visible = visibleTree(rows, query)
  const branches = rows.filter(r => r.branch)
  return (
    <section className="min-h-0 flex flex-col flex-1 animate-fade-in">
      <div className="flex items-center justify-between mx-3 mt-1 mb-2 h-8">
        <h2 className="ml-1 font-semibold text-sm">Document outline</h2>
        {!filtering && branches.length > 0 && <FoldAll folded={branches.every(r => r.collapsed)} onChange={fold} />}
      </div>
      <TreeSearch name="outline" query={query} setQuery={setQuery} />
      <div className="overflow-y-auto px-2 pb-4">
        {!visible.length && <p className="text-sm text-center text-gray-500 mt-8">No matches</p>}
        {visible.map(({ item: row, depth }) => {
          const { chapter, title, branch, collapsed } = row
          const target = pdfLinkTarget(chapter)
          const url = target && 'url' in target ? target.url : null
          const open = filtering || !collapsed
          const toggle = () => fold(open, row.id)
          return (
            <div key={row.id} style={{ marginLeft: Math.min(depth, 6) * 13 }}
              className="flex items-start rounded-lg hover:bg-surface focus-within:bg-surface">
              {branch && !filtering ? (
                <button className="tool !w-6 mt-0.5" onClick={toggle} aria-expanded={open}
                  aria-label={`${open ? 'Collapse' : 'Expand'} ${title}`}>
                  {open ? <ChevronDown /> : <ChevronRight />}
                </button>
              ) : <span className="w-6 shrink-0" />}
              <button className="text-left py-2 pr-2 flex-1 min-w-0 break-words text-[13px] leading-5 enabled:hover:text-action"
                style={{ fontWeight: chapter.bold ? 700 : 500, fontStyle: chapter.italic ? 'italic' : 'normal' }}
                disabled={!target && (!branch || filtering)} title={url || title}
                onClick={() => target ? void followPdfLink(pdf, chapter) : toggle()}>
                {title}{url && <ExternalLink size={13} className="ml-1 inline text-gray-500" />}
              </button>
            </div>
          )
        })}
      </div>
    </section>
  )
}
