import { useLayoutEffect, useRef } from 'react'
import { AlertTriangle, CaseSensitive, ChevronDown, ChevronUp, LoaderCircle, ScanText, Search, TextSelect, WholeWord, X } from 'lucide-react'
import { useSearchStore } from '../../stores/searchStore'
import { useViewStore } from '../../stores/viewStore'
import { modifier } from '../../hooks/useKeyboardShortcuts'

const button = 'grid h-7 w-7 shrink-0 place-items-center rounded-md text-gray-600 hover:bg-gray-100 disabled:pointer-events-none disabled:opacity-35 aria-pressed:bg-blue-50 aria-pressed:text-blue-700 focus-visible:ring-2 focus-visible:ring-blue-500'

function SearchBar({ onRecognize, recognizing }: { onRecognize: () => void, recognizing?: boolean }) {
  const {
    query, setQuery, matches, currentMatchIndex, pendingMatch, nextMatch, previousMatch, selectMatch, closeSearch,
    caseSensitive, wholeWord, toggleCaseSensitive, toggleWholeWord, focusRequest, isSearching, hasText, skippedPages,
  } = useSearchStore()
  const input = useRef<HTMLInputElement>(null)

  useLayoutEffect(() => {
    input.current?.focus()
    input.current?.select()
  }, [focusRequest])

  useLayoutEffect(() => {
    // An off-screen page needs to be mounted before its text range can
    // be measured. SearchHighlight takes care of the final positioning.
    if (!pendingMatch || useSearchStore.getState().pendingMatch !== pendingMatch) return
    const { currentPage, setPage } = useViewStore.getState()
    if (currentPage !== pendingMatch.pageNum) setPage(pendingMatch.pageNum)
  }, [pendingMatch])

  let count = ''
  if (matches.length) count = `${currentMatchIndex + 1} of ${matches.length}`
  else if (isSearching) count = 'Searching…'
  else if (skippedPages) count = 'Search incomplete'
  else if (query.trim()) count = hasText ? 'No matches' : 'No searchable text'

  const warning = `Unable to search ${skippedPages} ${skippedPages === 1 ? 'page' : 'pages'}`

  return (
    <div
      role="search"
      aria-label="Find in document"
      className="absolute top-2 right-2 z-40 flex w-[478px] max-w-[calc(100%-1rem)] animate-fade-in flex-wrap items-center gap-1 rounded-xl border border-black/10 bg-white p-2 shadow-soft-lg"
      onKeyDown={event => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
          event.preventDefault()
          event.stopPropagation()
          closeSearch()
        }
      }}
      onMouseDown={event => {
        // Keep focus in the query when navigation or filters are clicked.
        if ((event.target as Element).closest('button')) {
          event.preventDefault()
          input.current?.focus()
        }
      }}
    >
      <div className="mr-1 flex min-w-[175px] flex-1 items-center gap-2 rounded-md bg-gray-100 px-2 py-1.5 text-gray-500 ring-1 ring-inset ring-gray-200 focus-within:ring-2 focus-within:ring-blue-500">
        {isSearching ? <LoaderCircle size={15} className="shrink-0 animate-spin" /> : <Search size={15} className="shrink-0" />}
        <input
          ref={input}
          type="text"
          aria-label="Find in document"
          value={query}
          onChange={event => setQuery(event.target.value)}
          onKeyDown={event => {
            if (event.nativeEvent.isComposing) return
            if (event.key === 'Enter') {
              event.preventDefault()
              event.stopPropagation()
              if (event.ctrlKey || event.metaKey) selectMatch()
              else if (event.shiftKey) previousMatch()
              else nextMatch()
            }
          }}
          maxLength={1024}
          spellCheck={false}
          placeholder="Find in document"
          className="min-w-0 flex-1 bg-transparent text-sm text-gray-900 placeholder:text-gray-500 focus:outline-none"
        />
        <span role="status" className="shrink-0 text-xs tabular-nums">{count}</span>
        {skippedPages > 0 && (
          <span role="alert" title={warning} className="text-amber-700">
            <span className="sr-only">{warning}</span>
            <AlertTriangle size={14} />
          </span>
        )}
      </div>
      <button className={button} title="Match case" aria-label="Match case" aria-pressed={caseSensitive} onClick={toggleCaseSensitive}>
        <CaseSensitive size={19} />
      </button>
      <button className={button} title="Whole word" aria-label="Whole word" aria-pressed={wholeWord} onClick={toggleWholeWord}>
        <WholeWord size={18} />
      </button>
      <span className="mx-0.5 h-5 w-px bg-gray-200" />
      <button className={button} title="Previous match (Shift+Enter)" aria-label="Previous match" onClick={previousMatch} disabled={!matches.length}>
        <ChevronUp size={17} />
      </button>
      <button className={button} title="Next match (Enter)" aria-label="Next match" onClick={nextMatch} disabled={!matches.length}>
        <ChevronDown size={17} />
      </button>
      <button className={button} title={`Select match (${modifier}+Enter)`} aria-label="Select match" onClick={selectMatch} disabled={!matches.length}>
        <TextSelect size={16} />
      </button>
      <button className={button} title="Close find (Escape)" aria-label="Close find" onClick={closeSearch}>
        <X size={16} />
      </button>
      {!!query.trim() && !isSearching && !hasText && !skippedPages && (
        <button
          className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs font-medium text-blue-700 enabled:hover:bg-blue-50 disabled:text-gray-500"
          onClick={onRecognize}
          disabled={recognizing}
        >
          <ScanText size={15} />
          {recognizing ? 'Recognizing text…' : 'Recognize English text on this device'}
        </button>
      )}
    </div>
  )
}

export default SearchBar
