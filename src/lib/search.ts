import type { TextContent } from 'pdfjs-dist/types/src/display/api'
import type { SearchMatch } from '../types'

interface IndexedPage {
  text: string
  offsets: Uint32Array
}

function foldPunctuation(text: string) {
  return text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[‐‑]/g, '-')
}

// PDF.js emits line breaks separately and divides a word across multiple
// TextItems when the font changes. Keep the source positions as we normalize
// so that a match can be painted using the browser's actual text metrics.
export function indexPage({ items }: TextContent): IndexedPage {
  const source = items.map(item => 'str' in item ? item.str + (item.hasEOL ? '\n' : '') : '').join('')
  const offsets = new Uint32Array(source.length)
  const text: string[] = []
  let position = 0
  for (let i = 0; i < source.length; i++) {
    const char = source[i]
    const isBreak = char === '\n'
    const offset = position
    if (!isBreak) position++

    if (isBreak && /[-‐\u00ad]/.test(source[i - 1]) && /\p{L}/u.test(source[i - 2] ?? '') && /\p{L}/u.test(source[i + 1] ?? '')) {
      // Join a word split at the end of a line, e.g. "wit-\nnesses".
      if (source[i - 1] !== '\u00ad') text.pop()
      continue
    }
    if (char === '\u00ad') continue

    const value = /\s/.test(char) ? ' ' : char
    if (value === ' ' && text[text.length - 1] === ' ') continue
    offsets[text.length] = offset
    text.push(value)
  }
  return { text: foldPunctuation(text.join('')), offsets }
}

export function compileQuery(query: string, caseSensitive: boolean, wholeWord: boolean) {
  const literal = foldPunctuation(query.trim().replace(/\s+/g, ' ')).replace(/[.*+?^$()|[\]{}\\]/g, '\\$&')
  // RegExp's Unicode case folding preserves source offsets even if a
  // character's lower-case form would occupy more than one code unit.
  const word = String.raw`[\p{L}\p{M}\p{N}_]`
  const pattern = wholeWord ? '(?<!' + word + ')' + literal + '(?!' + word + ')' : literal
  return new RegExp(pattern, caseSensitive ? 'gu' : 'giu')
}

export function matchPage(page: IndexedPage, query: RegExp, pageNum: number, firstIndex: number) {
  const matches: SearchMatch[] = []
  for (const result of page.text.matchAll(query)) {
    matches.push({
      pageNum,
      matchIndex: firstIndex + matches.length,
      start: page.offsets[result.index],
      end: page.offsets[result.index + result[0].length - 1] + 1,
    })
  }
  return matches
}
