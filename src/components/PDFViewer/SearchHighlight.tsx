import { useLayoutEffect, useRef } from 'react'
import type { SearchMatch } from '../../types'
import { useSearchStore } from '../../stores/searchStore'
import { useViewStore } from '../../stores/viewStore'
import './searchHighlight.css'

interface SearchHighlightProps {
  pageNumber: number
  scale: number
  textLayer: HTMLDivElement
}

const results = new Highlight()
const active = new Highlight()
active.priority = 1
CSS.highlights.set('find-results', results)
CSS.highlights.set('find-active', active)

// Walk the mounted page just once. Its text nodes have the same UTF-16
// offsets as the indexed TextItems, including spaces but excluding <br>s.
function findRanges(textLayer: HTMLElement, matches: SearchMatch[]) {
  const ranges = new Map<SearchMatch, Range>()
  const walker = document.createTreeWalker(textLayer, NodeFilter.SHOW_TEXT)
  let node = walker.nextNode() as Text | null
  let offset = 0
  for (const match of matches) {
    while (node && offset + node.length <= match.start) {
      offset += node.length
      node = walker.nextNode() as Text | null
    }
    if (!node) break
    const range = new Range()
    range.setStart(node, match.start - offset)
    while (node && offset + node.length < match.end) {
      offset += node.length
      node = walker.nextNode() as Text | null
    }
    if (!node) break
    range.setEnd(node, match.end - offset)
    ranges.set(match, range)
  }
  return ranges
}

function SearchHighlight({ pageNumber, scale, textLayer }: SearchHighlightProps) {
  const matches = useSearchStore(s => s.matchesByPage.get(pageNumber))
  const current = useSearchStore(s => s.matches[s.currentMatchIndex])
  const pending = useSearchStore(s => s.pendingMatch)
  const ranges = useRef(new Map<SearchMatch, Range>())

  useLayoutEffect(() => {
    if (!matches) return
    const page = findRanges(textLayer, matches)
    ranges.current = page
    for (const range of page.values()) results.add(range)
    return () => {
      for (const range of page.values()) results.delete(range)
      page.clear()
    }
  }, [matches, textLayer])

  useLayoutEffect(() => {
    const range = ranges.current.get(current)
    if (!range) return
    active.add(range)
    return () => { active.delete(range) }
  }, [current, matches, textLayer])

  useLayoutEffect(() => {
    // Only consume an explicit jump once. If the page is remounted later
    // during normal scrolling, repaint the matches without moving the view.
    if (!pending || pending.pageNum !== pageNumber || useSearchStore.getState().pendingMatch !== pending) return
    const { selectOnArrival, closeSearch } = useSearchStore.getState()
    useSearchStore.setState({ pendingMatch: null, selectOnArrival: false })
    const bounds = textLayer.parentElement?.getBoundingClientRect()
    const range = ranges.current.get(pending)
    const rect = range?.getClientRects()[0]
    if (bounds && rect) {
      useViewStore.getState().goToRect(pageNumber, {
        x: (rect.left - bounds.left) / scale,
        y: (bounds.bottom - rect.bottom) / scale,
        width: rect.width / scale,
        height: rect.height / scale,
      })
    }
    if (selectOnArrival && range) {
      // Hand the real text range to the reader for keyboard copy, highlight or bookmark.
      textLayer.closest<HTMLElement>('.pdf-viewer')?.focus({ preventScroll: true })
      const selection = window.getSelection()
      selection?.removeAllRanges()
      selection?.addRange(range.cloneRange())
      closeSearch()
    }
  }, [pending, pageNumber, textLayer, scale])

  return null
}

export default SearchHighlight
