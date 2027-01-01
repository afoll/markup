import type { TextContent } from 'pdfjs-dist/types/src/display/api'

// An inactive result is still available for comparison, but it must never
// participate in reading, searching or either type of PDF export.
export interface Recognition {
  active: boolean
  replacesText: boolean
  temporary?: TextContent
}

export function activeRecognition(results: Map<number, Recognition>) {
  return [...results].filter(([, result]) => result.active).sort(([a], [b]) => a - b)
}

export function hasText(content: TextContent) {
  return content.items.some(item => 'str' in item && item.str.trim())
}

// Use PDF page numbers, independent of the page labels or printed folios.
// Reject the entire entry on a typo instead of processing a partial batch.
export function pageRange(value: string, total: number): number[] {
  const selected = new Set<number>()
  for (const part of value.split(',')) {
    const match = /^\s*(\d+)(?:\s*[-–—]\s*(\d+))?\s*$/.exec(part)
    if (!match) return []
    const start = Number(match[1])
    const end = Number(match[2] ?? start)
    if (start < 1 || end < start || end > total) return []
    for (let page = start; page <= end; page++) selected.add(page)
  }
  return [...selected].sort((a, b) => a - b)
}

export const pageCount = (count: number) => count + (count === 1 ? ' page' : ' pages')

// A compact summary of sorted, unique pages for the export warning.
export function pageList(pages: number[]) {
  const groups: string[] = []
  for (let i = 0; i < pages.length; i++) {
    if (groups.length === 6) return groups.join(', ') + ', …'
    const start = pages[i]
    while (pages[i + 1] === pages[i] + 1) i++
    groups.push(start === pages[i] ? String(start) : start + '–' + pages[i])
  }
  return groups.join(', ')
}

export function allPages(total: number) {
  return Array.from({ length: total }, (_, i) => i + 1)
}
