import { Highlighter, Strikethrough, Underline } from 'lucide-react'
import type { TextMarkStyle } from '../types'

export const textMarkTools = {
  highlight: { label: 'Highlight', Icon: Highlighter, shortcut: 'H' },
  underline: { label: 'Underline', Icon: Underline, shortcut: 'U' },
  strikethrough: { label: 'Strikethrough', Icon: Strikethrough, shortcut: 'Shift+X' },
}

export const markStyles = Object.keys(textMarkTools) as TextMarkStyle[]
