import { useState } from 'react'
import { useDocumentStore } from '../stores/documentStore'
import { useViewStore } from '../stores/viewStore'
import { clearRecognition, recognize, switchTextSource } from '../lib/pdfTasks'
import { activeRecognition, allPages, pageCount, pageList, pageRange } from '../lib/recognition'

export function RebuildNotice({ pages }: { pages?: number[] }) {
  const scope = !pages ? 'pages with replaced text' : pages.length === 1 ? 'page ' + pages[0]
    : pageCount(pages.length) + ' (' + pageList(pages) + ')'
  return (
    <p className="rounded-lg bg-panel border border-edge p-3 text-[13px] leading-5 text-gray-600">
      <strong className="text-ink">Rebuild {scope} in the copy. </strong>
      Each rebuilt page becomes an image with only Markup’s OCR text. The file may be larger and fine details may soften at high zoom.
    </p>
  )
}

export default function RecognitionForm({ close, save }: { close: () => void, save: boolean }) {
  const current = useViewStore(s => s.currentPage)
  const numPages = useDocumentStore(s => s.numPages)
  const fingerprint = useDocumentStore(s => s.fingerprint)
  const recognition = useDocumentStore(s => s.recognition)
  const [mode, setMode] = useState<'current' | 'all' | 'range'>('current')
  const [range, setRange] = useState('')
  const [override, setOverride] = useState(false)
  const [savePdf, setSavePdf] = useState(save)
  const [remember, setRemember] = useState(!!fingerprint)
  const pages = mode === 'current' ? [current] : mode === 'all' ? allPages(numPages) : pageRange(range, numPages)
  const invalid = !pages.length && !!range.trim()
  const results = pages.filter(n => recognition.has(n))
  const active = results.filter(n => recognition.get(n)?.active).length
  const enabled = activeRecognition(recognition)
  const replacements = enabled.filter(([, entry]) => entry.replacesText).map(([number]) => number)
  const rebuild = savePdf && (override || replacements.length > 0)
  const reuse = !override && results.length === pages.length && !!pages.length
  const done = reuse && !savePdf
  const action = reuse ? (rebuild ? 'Save rebuilt copy…' : 'Save a copy…') : savePdf ? 'Recognize and save…' : 'Recognize'

  return (
    <form className="space-y-4" onSubmit={event => {
      event.preventDefault()
      if (!pages.length) return
      if (done) return close()
      void recognize({ pages, remember, savePdf, override })
    }}>
      <p className="text-gray-600">Recognize English text on this device for searching, copying and marking passages. Your PDF stays unchanged.</p>
      <fieldset className="space-y-2">
        <legend className="sr-only">Pages to recognize</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="pages" checked={mode === 'current'} onChange={() => setMode('current')} /> Current page ({current})
        </label>
        {numPages > 1 && <>
          <label className="flex items-center gap-2">
            <input type="radio" name="pages" checked={mode === 'all'} onChange={() => setMode('all')} /> All pages ({numPages})
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2">
              <input type="radio" name="pages" checked={mode === 'range'} onChange={() => setMode('range')} /> Page range
            </label>
            <input className="field py-1.5 min-w-24 max-w-52 flex-1" value={range} placeholder="e.g. 2–5, 8, 10"
              aria-label="Page numbers" maxLength={1024} spellCheck={false}
              aria-invalid={invalid} aria-describedby={invalid ? 'page-error' : undefined}
              onFocus={() => setMode('range')} onChange={e => { setMode('range'); setRange(e.target.value) }} />
            {mode === 'range' && pages.length > 0 && <span className="text-xs text-gray-500">{pageCount(pages.length)}</span>}
          </div>
          {invalid && <p className="text-danger text-[13px]" id="page-error" role="alert">
            Enter pages from 1 to {numPages} in ascending ranges, separated by commas.
          </p>}
        </>}
      </fieldset>
      {results.length > 0 && (
        <div className="rounded-xl bg-panel p-3 border border-edge space-y-2">
          <p className="text-[13px] text-gray-600">
            {pages.length === 1 ? 'This page uses ' + (active ? 'Markup OCR.' : 'the original PDF text.')
              : 'Using OCR on ' + active + ' of ' + results.length + ' selected pages with recognition results.'}
            {' '}Switch without running OCR again.
          </p>
          <div className="flex gap-2 flex-wrap">
            {[false, true].map(enable => {
              const selected = enable ? active === results.length : active === 0
              return <button key={String(enable)} type="button" aria-pressed={selected} disabled={selected}
                className="px-3 py-1.5 bg-surface text-[13px] rounded-lg border border-edge enabled:hover:bg-hover aria-pressed:text-action aria-pressed:border-marker aria-pressed:bg-active disabled:opacity-100"
                onClick={() => void switchTextSource(results, enable)}>
                {enable ? 'Use OCR text' : 'Use original text'}
              </button>
            })}
          </div>
        </div>
      )}
      <div className="space-y-2.5 border-t border-edge pt-4">
        <label className="flex items-center gap-2 font-medium">
          <input type="checkbox" checked={override} onChange={e => setOverride(e.target.checked)} />
          Recognize pages that already have text
        </label>
        <p className="pl-5 text-[13px] text-gray-600">
          {override ? 'Run fresh OCR on every selected page. You can switch back to the original text here.'
            : 'Turn this on if text is garbled, incomplete or hard to select.'}
        </p>
        {fingerprint ? <>
          {!reuse && <label className="flex items-center gap-2">
            <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} /> Save recognized text on this computer
          </label>}
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={savePdf} onChange={e => setSavePdf(e.target.checked)} />
            {reuse ? 'Save a searchable PDF' : 'Save a searchable PDF when finished'}
          </label>
        </> : <p className="text-xs text-gray-500">For password-protected files, recognized text is available only until you close the document.</p>}
      </div>
      {rebuild && <RebuildNotice pages={override ? undefined : replacements} />}
      {reuse && savePdf && !enabled.length && <p className="text-warning text-[13px]">Choose Use OCR text or run fresh OCR before saving.</p>}
      <p className="text-xs text-gray-500">{savePdf && 'The copy includes the whole document and all active OCR. '}Check important quotes against the page.</p>
      <div className="flex flex-wrap items-center justify-end gap-4">
        {recognition.size > 0 && <button type="button" className="mr-auto text-danger text-[13px]" onClick={() => {
          if (confirm('Clear recognized text for this PDF? Your annotations will be kept.')) void clearRecognition()
        }}>Clear recognized text</button>}
        {!done && <button type="button" onClick={close}>Cancel</button>}
        <button disabled={!pages.length || (reuse && savePdf && !enabled.length)} className="primary">{done ? 'Done' : action}</button>
      </div>
    </form>
  )
}
