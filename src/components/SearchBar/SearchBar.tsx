import { useEffect, useRef } from 'react'
import { useSearchStore } from '../../stores/searchStore'
import { useViewStore } from '../../stores/viewStore'

function SearchBar() {
  const {
    query,
    setQuery,
    matches,
    currentMatchIndex,
    nextMatch,
    previousMatch,
    closeSearch,
    caseSensitive,
    wholeWord,
    toggleCaseSensitive,
    toggleWholeWord,
  } = useSearchStore()

  const { setPage } = useViewStore()
  const inputRef = useRef<HTMLInputElement>(null)

  // Focus input when search bar opens
  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  // Auto-scroll to current match when it changes
  useEffect(() => {
    if (matches.length > 0 && currentMatchIndex >= 0) {
      const currentMatch = matches[currentMatchIndex]
      if (currentMatch) {
        // Navigate to the page with the match
        setPage(currentMatch.pageNum)

        // TODO: Scroll to the exact position on the page in Phase 5
        console.log(`Navigated to page ${currentMatch.pageNum} for match ${currentMatchIndex + 1}`)
      }
    }
  }, [currentMatchIndex, matches, setPage])

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    nextMatch()
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (e.shiftKey) {
        previousMatch()
      } else {
        nextMatch()
      }
    }
  }

  return (
    <div className="absolute top-16 right-4 bg-white rounded-lg shadow-soft-lg border border-gray-200 p-3 w-80 animate-fade-in z-50">
      <form onSubmit={handleSubmit} className="space-y-2">
        {/* Search Input */}
        <div className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Find in document..."
            className="flex-1 px-3 py-1.5 text-sm border border-gray-300 rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
          />

          <button
            type="button"
            onClick={closeSearch}
            className="icon-button"
            title="Close (Escape)"
          >
            <svg
              className="w-4 h-4"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        </div>

        {/* Match Counter and Navigation */}
        <div className="flex items-center justify-between">
          <div className="text-xs text-gray-600">
            {matches.length > 0
              ? `${currentMatchIndex + 1} of ${matches.length}`
              : query
              ? 'No matches'
              : ''}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={previousMatch}
              disabled={matches.length === 0}
              className="icon-button disabled:opacity-30 disabled:cursor-not-allowed text-xs"
              title="Previous (Shift+Enter)"
            >
              <svg
                className="w-4 h-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M5 15l7-7 7 7"
                />
              </svg>
            </button>

            <button
              type="button"
              onClick={nextMatch}
              disabled={matches.length === 0}
              className="icon-button disabled:opacity-30 disabled:cursor-not-allowed text-xs"
              title="Next (Enter)"
            >
              <svg
                className="w-4 h-4"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M19 9l-7 7-7-7"
                />
              </svg>
            </button>
          </div>
        </div>

        {/* Options */}
        <div className="flex items-center gap-3 pt-1 text-xs">
          <label className="flex items-center gap-1 cursor-pointer">
            <input
              type="checkbox"
              checked={caseSensitive}
              onChange={toggleCaseSensitive}
              className="rounded"
            />
            <span className="text-gray-700">Match case</span>
          </label>

          <label className="flex items-center gap-1 cursor-pointer">
            <input
              type="checkbox"
              checked={wholeWord}
              onChange={toggleWholeWord}
              className="rounded"
            />
            <span className="text-gray-700">Whole word</span>
          </label>
        </div>
      </form>
    </div>
  )
}

export default SearchBar
