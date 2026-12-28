import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronLeft, ChevronRight, FileText, Library, Monitor, Moon, Sun, X } from 'lucide-react'
import { version } from '../../package.json'
import license from '../../LICENSE?raw'
import type { Appearance } from '../../electron/api'
import { useUIStore, type BookmarkDraft } from '../stores/uiStore'
import { bookmarkTitleStyle, useBookmarkStore } from '../stores/bookmarkStore'
import { useCommentStore } from '../stores/commentStore'
import { useHighlightStore } from '../stores/highlightStore'
import { markStyles, textMarkTools } from './textMarkTools'
import type { BookmarkStyle } from '../types'
import BookmarkFormat from './BookmarkFormat'
import CommentEditor from './CommentEditor'
import { modifier } from '../hooks/useKeyboardShortcuts'
import { useDocumentStore } from '../stores/documentStore'
import { useViewStore } from '../stores/viewStore'
import { recognize, clearRecognition, saveAnnotatedCopy } from '../lib/pdfTasks'

function Dialog({ title, close, children, wide }: { title: string, close: () => void, children: ReactNode, wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    dialog.querySelector('input')?.select()
    return () => dialog.close()
  }, [])
  return (
    <dialog ref={ref} onCancel={close} aria-label={title}
      className={`m-auto ${wide ? 'w-[620px]' : 'w-[390px]'} rounded-2xl p-6 text-sm shadow-xl backdrop:bg-black/20`}>
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-semibold text-lg">{title}</h2>
        <button className="tool" aria-label="Close dialog" onClick={close}><X /></button>
      </div>
      {children}
    </dialog>
  )
}

function AboutDialog() {
  const [view, setView] = useState<'about' | 'license' | 'notices'>('about')
  const [entries, setEntries] = useState<[string, string][]>([])
  const [selected, select] = useState(0)
  const [failed, setFailed] = useState(false)
  const close = () => useUIStore.setState({ pdfDialog: false })
  const notices = view === 'notices'
  async function openNotices() {
    try {
      const { default: list } = await import('virtual:markup-licenses')
      setEntries([...list].sort(([a], [b]) => a.localeCompare(b)))
      setView('notices')
    } catch {
      setFailed(true)
    }
  }
  if (view !== 'about') return (
    <Dialog key={view} wide title={notices ? 'Third-party licenses' : 'Markup license'} close={close}>
      {notices && <select className="field mb-3" aria-label="Component" value={selected}
        onChange={e => select(Number(e.target.value))}>
        {entries.map(([name], i) => <option key={name} value={i}>{name}</option>)}
      </select>}
      <pre key={selected} tabIndex={0} aria-label="License text"
        className="rounded-lg border border-edge bg-panel p-4 h-[min(50vh,420px)] overflow-y-auto whitespace-pre-wrap break-words select-text text-xs leading-relaxed">
        {notices ? entries[selected][1] : license}
      </pre>
      <div className="flex justify-between items-center mt-4">
        <button className="flex items-center gap-1 text-action" onClick={() => setView('about')}><ChevronLeft size={16} />About Markup</button>
        <button className="primary" onClick={close}>Done</button>
      </div>
    </Dialog>
  )
  return (
    <Dialog key={view} title="About Markup" close={close}>
      <div className="flex items-center gap-4 my-5">
        <img src="./icon.png" alt="" draggable={false} className="w-16 rounded-2xl shadow-soft" />
        <div>
          <p className="font-semibold select-text">Version {version}</p>
          <p className="text-[13px] mt-1 text-gray-500">Read, annotate and search PDFs offline.</p>
        </div>
      </div>
      <hr />
      <button className="menu-item" onClick={() => setView('license')}><FileText />Markup license (MIT)<ChevronRight className="ml-auto" /></button>
      <button className="menu-item" onClick={openNotices}><Library />Third-party licenses<ChevronRight className="ml-auto" /></button>
      {failed && <p className="text-danger text-xs" role="alert">Couldn’t load the notices. See THIRD-PARTY-NOTICES.txt in the installation folder.</p>}
      <hr />
      <p className="text-xs leading-relaxed mt-3 text-gray-500">The installation folder also includes the Electron and Chromium license files.</p>
    </Dialog>
  )
}

const shortcuts: [string, string, boolean?][] = [
  ['Open PDF', 'O'], ['New tab', 'T'], ['Close tab', 'W'],
  ['Next tab', 'Tab'], ['Previous tab', 'Shift + Tab'],
  ['New window', 'N'], ['Open in new window', 'Shift + N'], ['Find in document', 'F'],
  ['Select current match in Find', 'Enter'], ['Highlight selection or toggle mode', 'H'],
  ['Underline selection or toggle mode', 'U'], ['Strike through or toggle mode', 'Shift + X'],
  ['Add bookmark', 'B'], ['Show text marks', 'Shift + H'], ['Show bookmarks', 'Shift + B'],
  ['Add a comment', 'M'], ['Show comments', 'Shift + M'],
  ['Toggle navigation', '\\'], ['Toggle annotations', 'Shift + \\'],
  ['Toggle toolbar', 'Shift + T'], ['Save annotations', 'S'],
  ['Save annotated PDF', 'Shift + S'],
  ['Zoom in / out', '+ / −'], ['Actual size', '0'], ['Fit width / page / height', '1 / 2 / 3'],
  ['Export notes', 'E'], ['Undo', 'Z'], ['Redo', 'Shift + Z'],
  ['Previous / next page', '← / →', true], ['First / last page', 'Home / End', true],
]

const themes = [
  ['light', 'Light', Sun], ['dark', 'Dark', Moon], ['system', 'System', Monitor],
] as const

function AppearanceDialog() {
  const appearance = useUIStore(s => s.appearance)
  const [failed, setFailed] = useState(false)
  const close = () => useUIStore.setState({ pdfDialog: false })
  const change = async (patch: Partial<Appearance>) => {
    setFailed(false)
    try {
      await window.electronAPI!.setAppearance({ ...appearance, ...patch })
    } catch {
      setFailed(true)
    }
  }
  return (
    <Dialog title="Appearance" close={close}>
      <fieldset className="grid grid-cols-3 gap-2">
        <legend className="sr-only">Theme for all windows</legend>
        {themes.map(([id, label, Icon]) => (
          <label key={id} className="theme-option">
            <input type="radio" className="sr-only" name="theme" value={id} checked={id === appearance.theme}
              onChange={() => void change({ theme: id })} />
            <Icon size={21} strokeWidth={1.75} />
            {label}
            {id === appearance.theme && <Check className="absolute top-2 right-2" size={14} />}
          </label>
        ))}
      </fieldset>
      <p className="mt-3 text-xs text-gray-500">Applies to all windows. System follows your device’s theme.</p>
      <hr className="my-5" />
      <label className="flex gap-2 items-center font-medium">
        <input type="checkbox" checked={appearance.darkPages}
          onChange={event => void change({ darkPages: event.target.checked })} />
        Darken PDF pages in dark mode
      </label>
      <p className="mt-1.5 ml-5 text-xs leading-relaxed text-gray-500">
        Turn off to see original colors in photos and charts. Saved PDFs always keep their original colors.
      </p>
      {failed && <p role="alert" className="mt-3 text-danger">Could not save your appearance settings.</p>}
      <div className="flex justify-end mt-5"><button className="primary" onClick={close}>Done</button></div>
    </Dialog>
  )
}

function AnnotatedPdfDialog() {
  const highlights = useHighlightStore(s => s.highlights)
  const comments = useCommentStore(s => s.comments)
  const bookmarks = useBookmarkStore(s => s.bookmarks)
  const recognized = useDocumentStore(s => s.recognized.size)
  const notes = Array.from(bookmarks.values()).filter(mark => mark.note?.trim()).length
  const marks = Array.from(highlights.values())
  const counts = { highlight: 0, underline: 0, strikethrough: 0 }
  for (const mark of marks) counts[mark.style]++
  const groups = [
    ...markStyles.map(style => [style, textMarkTools[style].label + 's', counts[style]] as const),
    ['comments', 'Comments', comments.size],
    ['bookmarks', 'Bookmarks', bookmarks.size],
  ] as const
  const [selected, setSelected] = useState({ highlight: true, underline: true, strikethrough: true, comments: true, bookmarks: true })
  const canSave = groups.some(([key, , count]) => selected[key] && count > 0)
  const close = () => useUIStore.setState({ pdfDialog: false })
  return (
    <Dialog title="Save annotated PDF" close={close}>
      <form className="space-y-4" onSubmit={event => {
        event.preventDefault()
        if (!canSave) return
        const form = new FormData(event.currentTarget)
        void saveAnnotatedCopy({
          highlights: marks.filter(mark => selected[mark.style]),
          comments: selected.comments ? Array.from(comments.values()) : [],
          bookmarks: selected.bookmarks ? Array.from(bookmarks.values()) : [],
          includeBookmarkNotes: form.has('notes'),
          includeOcr: form.has('ocr'),
        })
      }}>
        <p className="text-gray-600">Anyone with the copy can read what you include. Your original PDF stays unchanged.</p>
        <fieldset className="grid gap-2.5">
          <legend className="sr-only">Include in the copy</legend>
          {groups.map(([key, label, count]) => (
            <label key={key} className={'flex items-center gap-2 ' + (count ? '' : 'text-gray-400')}>
              <input type="checkbox" disabled={!count} checked={!!count && selected[key]}
                onChange={e => setSelected({ ...selected, [key]: e.target.checked })} />
              {label} ({count})
            </label>
          ))}
          {notes > 0 && selected.bookmarks && (
            <label className="flex items-center gap-2 pl-5">
              <input type="checkbox" name="notes" /> Add bookmark notes as comments ({notes})
            </label>
          )}
          {recognized > 0 && (
            <label className="flex items-center gap-2">
              <input type="checkbox" name="ocr" />
              Include recognized text ({recognized} {recognized === 1 ? 'page' : 'pages'})
            </label>
          )}
        </fieldset>
        <p className="text-xs text-gray-500">
          {highlights.size + comments.size + bookmarks.size === 0
            ? 'Add a text mark, comment or bookmark to this document first.'
            : 'The copy keeps existing annotations and bookmarks from the original PDF.'}
        </p>
        <div className="flex items-center justify-end gap-4">
          <button type="button" onClick={close}>Cancel</button>
          <button className="primary disabled:opacity-50" disabled={!canSave}>Save a copy…</button>
        </div>
      </form>
    </Dialog>
  )
}

function SearchablePdfDialog() {
  const count = useDocumentStore(s => s.recognized.size)
  const [complete, setComplete] = useState(!count)
  const close = () => useUIStore.setState({ pdfDialog: false })
  return (
    <Dialog title="Save searchable PDF" close={close}>
      <form className="space-y-4" onSubmit={event => {
        event.preventDefault()
        const remember = new FormData(event.currentTarget).has('remember')
        void recognize(complete ? 'all' : 'existing', remember, true)
      }}>
        <p className="text-gray-600">Save a copy with all the original pages and an invisible text layer. Bookmarks, comments and text marks stay in Markup.</p>
        {count ? <>
          <p>Markup has recognized text on {count} {count === 1 ? 'page' : 'pages'}.</p>
          <label className="flex items-start gap-2">
            <input className="mt-1" type="checkbox" checked={complete} onChange={e => setComplete(e.target.checked)} />
            Recognize remaining scans before saving
          </label>
        </> : <p>Markup will recognize scanned English text on this device before saving. Pages with existing text are skipped.</p>}
        {complete && <label className="flex items-start gap-2">
          <input className="mt-1" type="checkbox" name="remember" defaultChecked />
          Keep recognized text in Markup too
        </label>}
        <p className="text-xs text-gray-500">{complete ? 'Recognition can take a few minutes. Check important quotes against the scan.' : 'Scans without recognized text will remain image-only.'}</p>
        <div className="flex items-center justify-end gap-4">
          <button type="button" onClick={close}>Cancel</button>
          <button className="primary">{complete ? 'Recognize and save…' : 'Save a copy…'}</button>
        </div>
      </form>
    </Dialog>
  )
}

function RecognitionDialog() {
  const page = useViewStore(s => s.currentPage)
  const { fingerprint, recognized, numPages } = useDocumentStore.getState()
  const close = () => useUIStore.setState({ pdfDialog: false })
  return (
    <Dialog title="Recognize text" close={close}>
      <form className="space-y-4" onSubmit={event => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        void recognize(form.get('pages') === 'all' ? 'all' : 'current', form.has('remember'), form.has('export'))
      }}>
        <p className="text-gray-600">Make scanned English text searchable and selectable. Recognition runs on this device and skips pages that already have text.</p>
        <fieldset className="grid gap-2">
          <legend className="sr-only">Pages to recognize</legend>
          <label className="flex items-center gap-2">
            <input type="radio" name="pages" value="current" defaultChecked /> Current page ({page})
          </label>
          {numPages > 1 && <label className="flex items-center gap-2">
            <input type="radio" name="pages" value="all" /> All pages ({numPages})
          </label>}
        </fieldset>
        {fingerprint ? <div className="grid gap-2">
          <label className="flex items-center gap-2">
            <input type="checkbox" name="remember" defaultChecked /> Save recognized text on this computer
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="export" /> Save a searchable PDF when finished
          </label>
        </div> : <p className="text-sm text-gray-500">For password-protected files, recognized text is available only until you close the document.</p>}
        <p className="text-xs text-gray-500">Recognition can make mistakes. Check quotes against the original page.</p>
        <div className="flex items-center justify-end gap-3">
          {recognized.size > 0 && <button type="button" className="mr-auto text-danger text-xs" onClick={() => {
            if (confirm('Clear recognized text for this PDF? Your annotations will be kept.')) void clearRecognition()
          }}>Clear recognized text</button>}
          <button className="primary">Recognize</button>
        </div>
      </form>
    </Dialog>
  )
}

function BookmarkEditor({ editor }: { editor: BookmarkDraft }) {
  const { color, bold, italic } = editor
  const [style, setStyle] = useState<BookmarkStyle>({ color, bold, italic })
  const close = () => useUIStore.setState({ editor: null })
  return (
    <Dialog title={editor.id ? 'Edit bookmark' : 'Add bookmark'} close={close}>
      <form className="space-y-4" onSubmit={event => {
        event.preventDefault()
        const data = new FormData(event.currentTarget)
        const title = String(data.get('title')).trim() || `Page ${editor.pageNum}`
        const note = String(data.get('note')).trim()
        const { addBookmark, updateBookmark } = useBookmarkStore.getState()
        if (editor.id) updateBookmark(editor.id, { title, note, ...style })
        else addBookmark({ pageNum: editor.pageNum, fraction: editor.fraction, title, note, ...style })
        close()
      }}>
        <div>
          <label className="block mb-1.5">Title
            <input className="field mt-1.5" autoFocus name="title" maxLength={240}
              style={bookmarkTitleStyle(style)} defaultValue={editor.title} placeholder={`Page ${editor.pageNum}`}
              onKeyDown={event => {
                if (!(event.ctrlKey || event.metaKey) || event.altKey) return
                const key = event.key.toLowerCase()
                if (key !== 'b' && key !== 'i') return
                event.preventDefault()
                const field = key === 'b' ? 'bold' : 'italic'
                setStyle({ ...style, [field]: style[field] ? undefined : true })
              }} />
          </label>
          <BookmarkFormat value={style} change={patch => setStyle({ ...style, ...patch })} custom />
        </div>
        <label className="block">Note <span className="text-gray-500">(optional)</span>
          <textarea className="field mt-1.5 resize-none" name="note" rows={3} defaultValue={editor.note} />
        </label>
        <div className="flex items-center justify-between">
          <span className="text-gray-500">Page {editor.pageNum}</span>
          <button className="primary">{editor.id ? 'Save changes' : 'Add bookmark'}</button>
        </div>
      </form>
    </Dialog>
  )
}

export default function Dialogs() {
  const { password, editor, shortcuts: showShortcuts, pdfDialog } = useUIStore()
  if (password) return (
    <Dialog key="password" title="Unlock PDF" close={() => password.respond(null)}>
      <form onSubmit={event => {
        event.preventDefault()
        password.respond(String(new FormData(event.currentTarget).get('password')))
      }}>
        <label>Document password
          <input type="password" className="field mt-2" autoFocus required name="password" autoComplete="off" />
        </label>
        {password.retry && <p role="alert" className="text-danger mt-2">Incorrect password. Try again.</p>}
        <button className="primary mt-5 w-full">Unlock</button>
      </form>
    </Dialog>
  )
  if (pdfDialog === 'appearance') return <AppearanceDialog />
  if (pdfDialog === 'about') return <AboutDialog />
  if (pdfDialog === 'searchable') return <SearchablePdfDialog />
  if (pdfDialog === 'annotated') return <AnnotatedPdfDialog />
  if (pdfDialog === 'recognize') return <RecognitionDialog />
  if (editor) return 'title' in editor ? <BookmarkEditor editor={editor} /> : <CommentEditor editor={editor} />
  if (showShortcuts) return (
    <Dialog key="shortcuts" title="Keyboard shortcuts" close={() => useUIStore.setState({ shortcuts: false })}>
      <dl className="text-[13px] max-h-[calc(100vh-9rem)] overflow-y-auto pr-1">
        {shortcuts.map(([label, key, plain]) => (
          <div key={label} className="flex justify-between items-center py-1.5 border-t border-gray-100">
            <dt>{label}</dt><dd><kbd>{!plain && modifier + ' + '}{key}</kbd></dd>
          </div>
        ))}
      </dl>
    </Dialog>
  )
  return null
}
