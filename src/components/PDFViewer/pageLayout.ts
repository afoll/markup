import type { PageDimensions, ViewMode, ViewStore, ZoomMode } from '../../types'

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

  const pages: PageBox[] = []
  let width = viewport.width
  let height = viewport.height
  if (mode === 'two-page') {
    const a = size(first)
    const b = count === 2 ? size(first + 1) : a
    const scale = fit(a.width + b.width, Math.max(a.height, b.height), gap)
    const spread = (a.width + b.width) * scale + gap
    width = Math.max(width, spread + margin * 2)
    height = Math.max(height, Math.max(a.height, b.height) * scale + margin * 2)
    let left = (width - spread) / 2
    for (let i = first; i < first + count; i++) {
      const page = size(i)
      const w = page.width * scale
      const h = page.height * scale
      pages.push({ pageNumber: i, top: (height - h) / 2, left, width: w, height: h, scale })
      left += w + gap
    }
  } else {
    let top = margin
    for (let i = first; i < first + count; i++) {
      const page = size(i)
      const scale = fit(page.width, page.height)
      const w = page.width * scale
      const h = page.height * scale
      pages.push({ pageNumber: i, top, left: 0, width: w, height: h, scale })
      top += h + gap
      width = Math.max(width, w + margin * 2)
    }
    height = Math.max(height, top - gap + margin)
    for (const page of pages) page.left = (width - page.width) / 2
    if (count === 1) pages[0].top = (height - pages[0].height) / 2
  }
  return { pages, width, height, viewport, mode, margin }
}

// The gap belongs to the nearer page. This also clamps positions outside
// the document, e.g. when the viewport extends beyond the first/last sheet.
export function pageIndexAt(pages: PageBox[], y: number) {
  let low = 0
  let high = pages.length - 1
  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    if (pages[mid + 1].top - gap / 2 <= y) low = mid + 1
    else high = mid
  }
  return low
}

export function visiblePages(layout: ReturnType<typeof pageLayout>, top: number) {
  if (layout.mode !== 'continuous') return layout.pages
  const { pages, viewport } = layout
  // Skip the gutter above and below: a sheet exactly at the bottom edge
  // is already the buffer, not an additional visible page.
  const start = Math.max(0, pageIndexAt(pages, top + gap / 2) - 1)
  const end = pageIndexAt(pages, top + viewport.height - gap / 2 - 0.01) + 2
  return pages.slice(start, end)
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
  const { mode, pages, viewport, height } = layout
  const atEnd = top > 0 && top + viewport.height >= height - 1
  const active = pages[activePage - pages[0].pageNumber]
  const fits = active && active.top >= top && active.top + active.height <= top + viewport.height + 1
  const index = mode === 'continuous' && !atEnd && !preferActive && !fits
    ? pageIndexAt(pages, top + gap / 2)
    : activePage - pages[0].pageNumber
  const page = pages[index] ?? pages[0]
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
  const index = mode === 'continuous'
    ? pageIndexAt(old.pages, y)
    : (old.pages.length > 1 && x >= old.pages[1].left ? 1 : 0)
  const before = old.pages[index]
  const after = pages[index]
  return {
    left: after.left + (x - before.left) * after.width / before.width - pointer.x,
    top: after.top + (y - before.top) * after.height / before.height - pointer.y,
  }
}
