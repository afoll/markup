import { viewModes, type ViewMode } from '../../lib/viewModes.ts'
import type { PageDimensions, ViewStore, ZoomMode } from '../../types'

const margin = 20
const gap = 20
const letter = { width: 612, height: 792 }

export interface PageBox extends PageDimensions {
  pageNumber: number
  top: number
  left: number
  scale: number
}

interface LayoutOptions {
  viewport: PageDimensions
  dimensions: Map<number, PageDimensions>
  first: number
  count: number
  mode: ViewMode
  zoomMode: ZoomMode
  zoom: number
}

// Estimate unvisited pages from page one. Only pages entering the render
// window ask PDF.js for their real dimensions, even on a jump to the end.
export function pageLayout({ viewport, dimensions, first, count, mode, zoomMode, zoom }: LayoutOptions) {
  const size = (page: number) => dimensions.get(page) ?? dimensions.get(1) ?? letter
  const availableWidth = Math.max(1, viewport.width - margin * 2)
  const availableHeight = Math.max(1, viewport.height - margin * 2)
  const fit = (width: number, height: number, spacing = 0) => {
    const across = Math.max(1, availableWidth - spacing) / width
    const down = availableHeight / height
    if (zoomMode === 'fit-width') return across
    if (zoomMode === 'fit-height') return down
    if (zoomMode === 'fit-page') return Math.min(across, down)
    return zoom / 100
  }

  const { columns, continuous } = viewModes[mode]
  const pages: PageBox[] = []
  let width = viewport.width
  let top = margin
  for (let i = first; i < first + count; i += columns) {
    const a = size(i)
    // Reserve the empty half of an odd final spread at the same scale.
    const b = columns === 2 ? (i + 1 < first + count ? size(i + 1) : a) : null
    const rowWidth = a.width + (b?.width ?? 0)
    const rowHeight = Math.max(a.height, b?.height ?? 0)
    const spacing = b ? gap : 0
    const scale = fit(rowWidth, rowHeight, spacing)
    const across = rowWidth * scale + spacing
    width = Math.max(width, across + margin * 2)
    // Measure from the center until the widest row is known. Both pages
    // share the top edge, even if one is landscape and the other portrait.
    let left = -across / 2
    for (let j = i; j < Math.min(i + columns, first + count); j++) {
      const page = size(j)
      pages.push({ pageNumber: j, top, left, width: page.width * scale, height: page.height * scale, scale })
      left += page.width * scale + gap
    }
    top += rowHeight * scale + gap
  }
  const contentHeight = top - gap + margin
  const height = Math.max(viewport.height, contentHeight)
  for (const page of pages) {
    page.left += width / 2
    if (count <= columns) page.top += (height - contentHeight) / 2
  }
  return { pages, width, height, viewport, mode, margin, columns, continuous }
}

// The gutter belongs to the nearer row. Return the index of its left page.
export function pageIndexAt(pages: PageBox[], y: number, columns = 1) {
  let low = 0
  let high = Math.ceil(pages.length / columns) - 1
  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    if (pages[(mid + 1) * columns].top - gap / 2 <= y) low = mid + 1
    else high = mid
  }
  return low * columns
}

export function visiblePages(layout: ReturnType<typeof pageLayout>, top: number) {
  if (!layout.continuous) return layout.pages
  const { pages, viewport, columns } = layout
  // Buffer one complete row above and below, excluding gutters.
  const start = Math.max(0, pageIndexAt(pages, top + gap / 2, columns) - columns)
  const end = pageIndexAt(pages, top + viewport.height - gap / 2 - 0.01, columns) + 2 * columns
  return pages.slice(start, end)
}

// Keep a selected right page active while scrolling within its spread.
// At high zoom the horizontal pan can determine the active sheet instead.
export function pageInView(layout: ScrollState['layout'], top: number, left: number, currentPage: number) {
  const { pages, viewport, columns, height } = layout
  const y = top <= 0 ? 0 : top + viewport.height >= height - 1 ? height : top + viewport.height / 2
  const index = pageIndexAt(pages, y, columns)
  const first = pages[index]
  const second = columns === 2 && pages[index + 1]
  if (!second) return first.pageNumber
  if (layout.width > viewport.width + 1) {
    const x = left + viewport.width / 2
    if (x >= second.left) return second.pageNumber
    if (x <= first.left + first.width) return first.pageNumber
  }
  return currentPage === second.pageNumber ? currentPage : first.pageNumber
}

export interface ScrollState {
  layout: ReturnType<typeof pageLayout>
  left: number
  top: number
  navigation: ViewStore['navigation']
  position: ViewStore['position']
  pending: boolean
}

export interface Point { x: number, y: number }

// Keep the line at the viewport's top edge, independently of the page
// indicator (which tracks the middle). At the end of a short last sheet,
// the preceding page can be visible above the requested page.
export function positionAt(layout: ScrollState['layout'], top: number, activePage: number, preferActive = false) {
  const { continuous, columns, pages, viewport, height } = layout
  const atEnd = top > 0 && top + viewport.height >= height - 1
  const active = pages[activePage - pages[0].pageNumber]
  const fits = active && active.top >= top && active.top + active.height <= top + viewport.height + 1
  let page = active ?? pages[0]
  if (continuous && !atEnd && !preferActive && !fits) {
    const row = pageIndexAt(pages, top + gap / 2, columns)
    const column = (activePage - pages[0].pageNumber) % columns
    page = pages[row + column] ?? pages[row]
  }
  return {
    page: page.pageNumber,
    fraction: Math.min(1, Math.max(0, (top - page.top) / page.height)),
  }
}

function pageOffset(page: PageBox, fraction = 0) {
  return fraction > 0 ? page.top + fraction * page.height : page.top - margin
}

export function restorePosition(
  previous: ScrollState | null,
  layout: ScrollState['layout'],
  navigation: ViewStore['navigation'],
  currentPage: number,
  pointer: Point | null,
) {
  const { viewport, pages, mode, margin } = layout
  const page = pages[currentPage - pages[0].pageNumber] ?? pages[0]
  if (!previous || previous.navigation !== navigation || previous.pending) {
    const rect = navigation.page === currentPage && navigation.rect
    if (rect) {
      return {
        left: page.left + (rect.x + rect.width / 2) * page.scale - viewport.width / 2,
        top: page.top + page.height - (rect.y + rect.height / 2) * page.scale - viewport.height / 2,
      }
    }
    return {
      left: page.left - margin,
      top: pageOffset(page, navigation.fraction),
    }
  }

  const old = previous.layout
  if (!pointer || old.mode !== mode) {
    // A resize, toolbar zoom or newly measured page should keep the same
    // line at the top. Reuse the original fraction to avoid rounding drift.
    const { position } = previous
    const anchor = pages[position.page - pages[0].pageNumber]
    const top = anchor ? pageOffset(anchor, position.fraction) : pageOffset(page)
    if (old.mode !== mode) return { left: page.left - margin, top }

    // If a fitted spread is enlarged, focus the selected sheet rather than
    // the binding. Preserve an existing horizontal pan when already zoomed.
    const before = old.pages[page.pageNumber - old.pages[0].pageNumber]
    const center = old.width <= old.viewport.width
      ? 0.5 : (previous.left + old.viewport.width / 2 - before.left) / before.width
    return { left: page.left + center * page.width - viewport.width / 2, top }
  }

  // Pinch zoom anchors the pointer, which may be over a neighboring sheet.
  const x = previous.left + pointer.x
  const y = previous.top + pointer.y
  let index = pageIndexAt(old.pages, y, old.columns)
  const right = old.columns === 2 && old.pages[index + 1]
  if (right && x >= right.left) index++
  const before = old.pages[index]
  const after = pages[index]
  return {
    left: after.left + (x - before.left) * after.width / before.width - pointer.x,
    top: after.top + (y - before.top) * after.height / before.height - pointer.y,
  }
}
