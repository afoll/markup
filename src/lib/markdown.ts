import type { Bookmark, Highlight, PageComment } from '../types'

// Treat note contents and PDF text as plain text. A PDF can contain Markdown
// syntax, raw HTML, or remote image links that must stay inert in an export.
function literal(text: string) {
  return text.trim().replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/[\\`*_{}[\]#|~]/g, '\\$&').replace(/^([+-]) /gm, '\\$1 ')
}

export function formatNotes(name: string, bookmarks: Bookmark[], highlights: Highlight[], comments: PageComment[] = []) {
  const lines = ['# ' + literal(name), '']
  if (bookmarks.length) {
    lines.push('## Bookmarks', '')
    for (const mark of bookmarks) {
      const emphasis = (mark.bold ? '**' : '') + (mark.italic ? '*' : '')
      lines.push(`### ${emphasis}${literal(mark.title)}${emphasis} · Page ${mark.pageNum}`, '')
      if (mark.note) lines.push(literal(mark.note).replace(/\r?\n/g, '  \n'), '')
    }
  }
  if (highlights.length) {
    const mixed = highlights.some(h => h.style !== 'highlight')
    lines.push(mixed ? '## Text marks' : '## Highlights', '')
    let page = 0
    for (const h of [...highlights].sort((a, b) => a.pageNum - b.pageNum || b.rects[0].y - a.rects[0].y)) {
      if (h.pageNum !== page) {
        page = h.pageNum
        lines.push(`### Page ${page}`, '')
      }
      const color = h.color.charAt(0).toUpperCase() + h.color.slice(1)
      const label = mixed ? color + ' ' + h.style : color
      lines.push(`**${label}** · ${new Date(h.timestamp).toISOString().slice(0, 10)}`, '',
        '> ' + literal(h.text).replace(/\r?\n/g, '\n> '), '')
    }
  }
  if (comments.length) {
    lines.push('## Comments', '')
    let page = 0
    for (const comment of [...comments].sort((a, b) => a.pageNum - b.pageNum || b.y - a.y || a.x - b.x)) {
      if (comment.pageNum !== page) {
        page = comment.pageNum
        lines.push(`### Page ${page}`, '')
      }
      lines.push('- ' + literal(comment.text).replace(/\r?\n/g, '  \n  '), '')
    }
  }
  return lines.join('\n')
}
